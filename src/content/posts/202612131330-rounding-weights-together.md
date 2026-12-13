---
title: A tour of quantization tricks
date: '2026-12-13T13:30:00Z'
description: Scaling, rotations, codebooks, trellises, 4-bit floats and the KV cache, with live figures.
interactive: true
---

[How a weight fits in 4 bits](/posts/202611211800-how-a-weight-fits-in-4-bits/) took one recipe from start to finish: groups of 64, a Hadamard rotation, one shared codebook, and GPTQ. This article is the map around that recipe. It walks through the other tricks that published methods use, one figure at a time, and it started as notes from two long conversations about them.

Most tricks fall into four families:

| Family | What it does | Methods in this article |
| --- | --- | --- |
| [Scaling](#scaling-tricks) | Multiply some channels up and others down, so the parts that matter round better | AWQ, SmoothQuant, OmniQuant, OS+, AffineQuant |
| [Rotations](#rotations) | Turn each group so its size spreads evenly, with no outliers left | QuIP, QuIP#, QuaRot, SpinQuant, DuQuant |
| [Smarter grids](#smarter-grids-and-codebooks) | Put the levels where the weights are: fitted levels, codebooks, trellises, small floats | NF4, SqueezeLLM, GPTVQ, QuIP#, AQLM, QTIP, MXFP4, NVFP4 |
| [Calibration-free](#no-calibration-data-hqq) | Fit the rounding to the weights alone, with no sample inputs | HQQ |

The fourth family looks like a mixed bag, and it is: it is grouped by what it does without (sample inputs), not by how it rounds. The families are tools. What they are aimed at is a separate choice: the **weights**, the **activations** (the numbers flowing between layers), or the **KV cache** (the keys and values a model keeps for every token it has seen). Most methods quantize only the weights. Activations and the KV cache come up in [SmoothQuant](#smoothquant-move-the-size-from-inputs-to-weights) and in [their own section](#the-kv-cache).

The figures are live: move the sliders, press the buttons, drag the 3D view. Every number under a figure is computed in your browser from the points it draws. Collapsed "detours" hold side topics, and margin notes point to published work (on a narrow screen, tap the number).

## How a model gets quantized

A model is not rounded all at once. Methods like GPTQ go one layer at a time: run a few hundred sample inputs (the *calibration data*) through the model, collect what reaches the layer, and round that layer's weights so that its outputs on those inputs change as little as possible. Then move on. In common implementations, the inputs for the next layer come out of the layers already rounded, so each layer is fitted to the errors of the ones before it and can make up for some of them.[^gptq]

[^gptq]: GPTQ is [Frantar et al., 2022](https://arxiv.org/abs/2210.17323). The last article's [GPTQ section](/posts/202611211800-how-a-weight-fits-in-4-bits/#rounding-smarter-gptq) used 40 chat questions as calibration data and brought SmolLM2-135M's perplexity from 9.6 to 8.1–8.9, against 7.2 for the 32-bit model.

That is the cheap end. Methods that train go further: they tune all the rounding choices of a block, or of the whole model, together, by gradient descent on a loss. That costs far more and usually gets more out of very low bits.

Not every layer gets the same treatment, either:

- **The embedding table and the output head** are often kept at 8 bits or more, because rounding them tends to hurt more than their share of the weights suggests. The last article kept the embedding at 8 bits too.
- **Some layers get more bits than others.** llama.cpp's mixed formats, for example, give some of the feed-forward down-projections and attention value matrices more bits than the rest of the model.
- **Convolution layers** get one scale per output channel (per filter), not one for the whole layer. Filters can differ in size by orders of magnitude, and one shared scale wipes out the small ones.

## Scaling tricks

### AWQ: make the important weights bigger

Not all weights matter equally. A weight that meets a large input contributes a lot to the layer's output, and so does its rounding error: the error is multiplied by the input. [AWQ](https://arxiv.org/abs/2306.00978) (Activation-aware Weight Quantization) finds these weights by looking at the inputs, not at the weights: the input channels that are largest on average over the calibration data. Keeping just 1% of the weights at full precision already helps a lot, but mixed precision is awkward for the hardware. So AWQ protects them by scaling instead.

Think of rounding as reading a length off a ruler with marks every 1. A weight of 0.4 reads as 0, an error of 0.4, and if its input is 10, the output is off by 4. Now enlarge the photo twice before measuring: 0.4 becomes 0.8, which reads as 1, and shrinking back gives 0.5, an error of only 0.1. The output is off by 1. In the model, "enlarging" means multiplying that weight's input channel by $s$ in the weights and dividing the input by $s$, which can be folded into the layer before. Before rounding, nothing changes; after, that weight's error is divided by $s$.

The catch: scale a weight up far enough and it becomes the largest in its group, so it sets the group's step, and every other weight rounds more coarsely. Slide $s$ and watch both effects:

<figure class="widget wide" id="awq" data-widget="awq">
  <figcaption><strong>Scaling one important weight.</strong> A group of 64 weights from a bell curve, rounded to 3 bits with one step set by the largest. The red weight's input is 10 times larger than the others', so its error counts 100 times as much in the output. It is multiplied by <em>s</em> before rounding and divided by <em>s</em> after. The curve averages 2,000 random groups.</figcaption>
  <div class="sx-controls">
    <label>Scale <em>s</em> <input type="range" min="100" max="800" step="25" value="100" data-k="s"> <output data-o="s"></output></label>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-awq" viewBox="0 0 640 340" role="img" aria-label="A group of weights on a grid of levels, and a curve of the output's rounding error against the scale s"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

The error from the important weight falls quickly, and the error from the other 63 stays flat until the scaled weight starts to set the step, then climbs. The total is lowest around $s = 2$. The AWQ paper saw the same shape on a real model: rounding OPT-6.7B to 3 bits in groups of 128, perplexity went from 23.54 at $s = 1$ to 11.92 at $s = 2$, and back up to 12.36 at $s = 4$.

AWQ picks a scale for every input channel at once, $s_j = \bar{x}_j^{\,\alpha}$, where $\bar{x}_j$ is channel $j$'s average input size, and searches 20 values of $\alpha$ between 0 and 1 for the one whose layer outputs change least on the calibration data. There is no gradient and no reconstruction, which makes it fast and hard to overfit.

### SmoothQuant: move the size from inputs to weights

So far only the weights were rounded, and the inputs stayed in 16-bit numbers. Rounding the inputs too, to 8 bits (*W8A8*), lets the hardware multiply 8-bit integers, which is faster and moves half the bytes. Inputs are harder than weights for two reasons. They are not known ahead of time, so their scales are either fixed from calibration data (*static*) or measured as they arrive (*dynamic*). And they have outliers in a few fixed channels: [SmoothQuant](https://arxiv.org/abs/2211.10438) reports channels about 100 times larger than the rest, and "if one channel has an outlier, it persistently appears in all tokens."

A scale per input channel would fix that, but integer matrix multiplication cannot use one: the scale has to come out of each sum, so it can only be one per token (row of the inputs) or one for the whole tensor. One per token helps, but a token's step is still set by its loudest channel.

SmoothQuant moves the size across instead. It divides input channel $j$ by

$$s_j = \frac{\max |X_j|^{\alpha}}{\max |W_j|^{1-\alpha}}$$

and multiplies the matching row of the weights by the same $s_j$, so the product is unchanged before rounding. With $\alpha = 0.5$, the two share the difficulty evenly; the inputs get calmer and the weights, which round easily, get a little rougher.

<figure class="widget wide" id="smooth" data-widget="smooth">
  <figcaption><strong>Smoothing the inputs of one layer.</strong> 64 tokens' inputs over 64 channels, two of them about 30 times larger in every token, times a 64 × 64 weight matrix. The heatmaps show the sizes of the first 16 tokens and channels; the darker, the larger. Inputs round with one step per tensor or per token; weights round to 8 bits per output column. The error is the layer output's.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="How inputs are rounded"><button data-x="tensor" aria-pressed="true">per tensor</button><button data-x="token" aria-pressed="false">per token</button></span>
    <label>Input bits <input type="range" min="4" max="8" step="1" value="8" data-k="bits"> <output data-o="bits"></output></label>
  </div>
  <div class="sx-controls">
    <button data-k="smooth" aria-pressed="true">smooth</button>
    <label><em>α</em> <input type="range" min="0" max="100" step="5" value="50" data-k="a"> <output data-o="a"></output></label>
    <button data-act="new">new layer</button>
  </div>
  <svg class="sx-smooth" viewBox="0 0 640 380" role="img" aria-label="Heatmaps of the inputs before and after smoothing, and a curve of the output's error against alpha"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

Per token beats per tensor, and smoothing beats both. Push $\alpha$ to 1 and the weights take all of the size; the error climbs again, because now the weights have outlier rows. Drop the input bits to 4 and even the smoothed layer struggles: that is where rotations come in.

<details class="detour">
<summary>Detour: other scaling tricks</summary>

AWQ and SmoothQuant pick their scales with a formula and a small search. Later methods learn them:

- [OmniQuant](https://arxiv.org/abs/2308.13137) learns, block by block with gradient descent on calibration data, both a SmoothQuant-style scale per channel and where to clip each weight row.
- [OS+](https://arxiv.org/abs/2304.09145) (Outlier Suppression+) shifts each channel to center it before scaling, because some outlier channels are lopsided, not just large.
- [AffineQuant](https://arxiv.org/abs/2403.12544) replaces the per-channel scale (a diagonal matrix) with a full learned matrix. That is one step away from the next family: a rotation is a full matrix too.

</details>

## Rotations

The last article's [step 2](/posts/202611211800-how-a-weight-fits-in-4-bits/#step-2-rotate-the-group) rotated each group with a Hadamard matrix before rounding. A rotation keeps a group's total size but can spread it. With the 4 × 4 Hadamard matrix scaled to be a rotation,

$$\tfrac{1}{2}\begin{pmatrix} 1 & 1 & 1 & 1 \\ 1 & -1 & 1 & -1 \\ 1 & 1 & -1 & -1 \\ 1 & -1 & -1 & 1 \end{pmatrix} \begin{pmatrix} 8 \\ 0 \\ 0 \\ 0 \end{pmatrix} = \begin{pmatrix} 4 \\ 4 \\ 4 \\ 4 \end{pmatrix},$$

an outlier of 8 becomes four values of 4, and the step can shrink by half. The published methods differ in which rotation they use and in what they rotate:

| Method | Rotation | Rounds |
| --- | --- | --- |
| [QuIP](https://arxiv.org/abs/2307.13304) | Random orthogonal matrices, to make the weights "incoherent" (no large entries) | Weights, down to 2 bits |
| [QuIP#](https://arxiv.org/abs/2402.04396) | Random Hadamard: a Hadamard matrix with random signs, fast to apply | Weights, 2–4 bits, with an E8 codebook |
| [QuaRot](https://arxiv.org/abs/2404.00456) | Hadamard, folded into the weights where possible | Weights, activations and KV cache at 4 bits |
| [SpinQuant](https://arxiv.org/abs/2405.16406) | Rotations learned on calibration data | Weights, activations and KV cache at 4 bits |
| [DuQuant](https://arxiv.org/abs/2406.01721) | Small rotations plus a reshuffle of channels between blocks | Weights and activations at 4 bits |

They fall into two camps. One pushes the **weights alone** as low as 2 bits, for models that must fit in little memory: QuIP, QuIP#, and the codebook and trellis methods below. The other rounds **everything at 4 bits** (*W4A4KV4*), so that the hardware can multiply in 4 bits too: QuaRot, SpinQuant, DuQuant. Rotating the activations is what makes the second camp possible. A rotation spreads an outlier channel across all channels of a token, which is exactly what per-token rounding needs.

## Smarter grids and codebooks

The last article fitted 16 levels to the weights instead of spreading them evenly. That is the smallest step of this family. The bigger steps round several weights together, to a codebook of points: [vector quantization](https://en.wikipedia.org/wiki/Vector_quantization).

### One weight at a time

A quick recap of the last article. With 4 levels, a weight costs 2 bits. Spreading the levels evenly from the smallest weight to the largest wastes them on the tails, so [Lloyd's algorithm](/posts/202611211800-how-a-weight-fits-in-4-bits/#lloyd) moves them to where the weights are: close together near zero, far apart in the tails.

Now take two weights of a group and draw them as one point, $(w_1, w_2)$. The last article did this too, to show what a rotation does. Rounding each weight on its own rounds the point to a *grid*: every combination of a level of $w_1$ and a level of $w_2$. With 4 levels each there are $4 \times 4 = 16$ grid points, and a pair costs $2 + 2 = 4$ bits.

Vector quantization drops the grid. It keeps any 16 points, placed where the pairs are, and stores which one each pair rounds to. That index takes 4 bits too, so both schemes cost exactly the same. The points are fitted with [k-means](https://en.wikipedia.org/wiki/K-means_clustering), which is Lloyd's algorithm in two dimensions: send every pair to its nearest point, move each point to the average of its pairs, repeat.[^lbg]

[^lbg]: Using k-means to design a vector quantizer is the [Linde–Buzo–Gray algorithm](https://en.wikipedia.org/wiki/Linde%E2%80%93Buzo%E2%80%93Gray_algorithm) (1980). The figures here start it with [k-means++](https://en.wikipedia.org/wiki/K-means%2B%2B), which picks the first points far apart.

<figure class="widget wide" id="pairs" data-widget="vq2d" data-scene="round">
  <figcaption><strong>Rounding pairs of weights.</strong> The blue dots are 1,500 pairs of independent weights from a bell curve. The gold points are where a pair can be stored, and each pair goes to the nearest one. A grid comes from each weight's own levels: evenly spaced, or fitted with Lloyd's algorithm. A codebook is fitted to the pairs. A hollow point gets under a quarter of a fair share of pairs. The bars on the right count the pairs each point gets.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="How to round"><button data-q="even" aria-pressed="false">even grid</button><button data-q="fitted" aria-pressed="true">fitted grid</button><button data-q="book" aria-pressed="false">codebook</button></span>
    <label>Bits per weight <input type="range" min="1" max="3" step="1" value="2" data-k="b"> <output data-o="b"></output></label>
  </div>
  <div class="sx-controls">
    <button data-k="zones" aria-pressed="false">zones</button>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vq" viewBox="0 0 640 360" role="img" aria-label="A round cloud of pairs of weights, with the points they round to, and bars counting how many pairs each point gets"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

Switch between the three, and turn on the zones: each zone holds the pairs that round to the same point.

- **The even grid** puts most of its points far out, where almost no pair lands. That is the old problem of evenly spaced levels, now in two directions at once.
- **The fitted grid** uses every level of each weight: each row and each column of the grid gets plenty of pairs. Its corners do not. A corner needs both weights to be large at the same time, and for independent weights that is rare.
- **The codebook** puts its points inside the cloud, and almost every point gets a fair share. Its zones are no longer squares but rounder cells, closer to a honeycomb.

The table under the figure lists all three at the current bits, so you can compare them without switching. At 2 bits per weight the codebook wins, but only by a little. For independent weights from a bell curve, the fitted grid is already a good quantizer, and a codebook of 16 points has little room to do better.

### The corners of the box

Why does the grid waste its corners? A grid is a product of two lists, so its points always fill a rectangle. A cloud of independent bell-curve pairs is round. The rectangle's corners stick out of the circle, and the points there serve almost nobody.

The waste grows with the number of weights in a group. In three dimensions a cube has 8 corners, in four it has 16, and the share of a cube that lies inside its largest ball shrinks fast:

$$\frac{\text{ball}}{\text{cube}}: \quad \frac{\pi}{4} \approx 79\% \ (2\text{D}), \qquad \frac{\pi}{6} \approx 52\% \ (3\text{D}), \qquad \frac{\pi^2}{32} \approx 31\% \ (4\text{D}), \qquad \frac{\pi^4}{6144} \approx 1.6\% \ (8\text{D}).$$

A codebook does not have to be a box, so it can put all its points where the weights are.

<details class="detour">
<summary>Detour: where the gain comes from</summary>

Quantization theory splits the advantage of rounding groups together into three parts.[^gains]

- **Shape.** A codebook can follow the outline of the cloud, so no points sit in empty corners. This is the gain the figure above shows.
- **Space filling.** Even in the middle of the cloud, square zones are not the best shape. Rounder zones, such as hexagons in 2D, keep every pair a little closer to its point on average. Turn on the zones in the figure and look at the codebook's cells.
- **Memory.** When the weights of a group are correlated, a codebook can follow the correlation. A grid cannot. This is the next section.

For independent bell-curve weights, with many bits and groups as large as you like, the first two together could cut the mean squared rounding error of the best one-at-a-time levels to about $1/2.72$ of it (4.35 dB, of which space filling is at most 1.53 dB). With 2 bits and groups of a few weights, the figures in this article get only a small part of that. Correlation is where small groups win the most.

</details>

[^gains]: The split into space-filling, shape and memory advantages is from Lookabaugh and Gray, *High-resolution quantization theory and the vector quantizer advantage*, IEEE Transactions on Information Theory, 1989. The 2.72 is $\sqrt{3}\pi/2$, the gap between the best one-at-a-time levels for a bell curve at high rate (Panter and Dite) and the best possible.

### Weights that move together

The weights in the figure above are independent. When two weights tend to move together, the cloud of pairs is no longer round but a tilted ellipse, and a grid that follows the axes fits it badly. Drag the slider to make them move together, and compare:

<figure class="widget wide" id="tilted" data-widget="vq2d" data-scene="tilted">
  <figcaption><strong>Rounding pairs that move together.</strong> 1,500 pairs whose two weights are correlated, so the cloud is a tilted ellipse. The fitted grid uses each weight's own Lloyd levels. The turned grid first rotates the pair by 45 degrees with the 2 × 2 Hadamard matrix, fits the levels in the turned coordinates, and turns the grid back. "Bits moved" also splits the bits of the pair between the long and the short direction, whichever way rounds best. The codebook is fitted to the pairs.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="How to round"><button data-q="fitted" aria-pressed="true">fitted grid</button><button data-q="turned" aria-pressed="false">turned grid</button><button data-q="moved" aria-pressed="false">turned, bits moved</button><button data-q="book" aria-pressed="false">codebook</button></span>
  </div>
  <div class="sx-controls">
    <label>Correlation <input type="range" min="0" max="95" step="5" value="80" data-k="rho"> <output data-o="rho"></output></label>
    <label>Bits per weight <input type="range" min="1" max="3" step="1" value="2" data-k="b"> <output data-o="b"></output></label>
  </div>
  <div class="sx-controls">
    <button data-k="zones" aria-pressed="false">zones</button>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vq" viewBox="0 0 640 360" role="img" aria-label="A tilted cloud of pairs of weights, with the points they round to, and bars counting how many pairs each point gets"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

- **The fitted grid** loses many points now. Its levels still fit each weight on its own, but the pairs lie along the diagonal, so two whole corners of the box stay empty. Slide the correlation down to zero and they fill up again.
- **The turned grid** uses every point again, because the 45-degree turn lines the grid up with the ellipse. Yet its error hardly moves. The turn makes one direction long and the other short, and the short one gets as many levels as the long one, most of them wasted on a thin sliver.
- **Moving the bits** fixes that: give the long direction more levels and the short one fewer, with the same total. The error drops most of the way to the codebook's. This is [transform coding](https://en.wikipedia.org/wiki/Transform_coding), the idea behind JPEG: rotate so that the energy gathers in a few coordinates, then spend the bits there.
- **The codebook** still rounds best. It follows the ellipse without being told which way it points or how to split the bits.

Two honest caveats. Here the tilt lies exactly along the diagonal, which is the direction the 2 × 2 Hadamard matrix turns onto an axis. A real correlation can point anywhere, and only a rotation fitted to it, such as [PCA](https://en.wikipedia.org/wiki/Principal_component_analysis), lines up with it. And the last article used rotation for the opposite reason: not to gather energy but to spread an outlier across its group, so that the group looks like a round bell cloud. That is the case of the first figure, where a grid's only losses are its corners and the shape of its zones. It is also why [QuIP#](https://arxiv.org/abs/2402.04396) rotates first and then rounds with a codebook made for a round cloud.

### Three weights at a time

Groups of three show more corners. Here 700 groups of three weights move together along the diagonal $(1, 1, 1)$, with heavy tails along it, so a few groups reach far out. Both ways get 64 points, 6 bits for each group, 2 bits per weight. One weight at a time, each weight gets 4 levels fitted by Lloyd's algorithm: see the gold ticks on the axes, close together near zero and wide apart in the tails. Their grid has $4 \times 4 \times 4 = 64$ points. All three at once, k-means fits 64 points to the groups:

<figure class="widget wide" id="three" data-widget="vq3d">
  <figcaption><strong>Rounding groups of three.</strong> Each blue dot is a group of three weights, drawn as a point in 3D. Gold points are where a group can be stored, and the hollow ones get under a quarter of a fair share of groups. Drag to turn the view.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="How to round"><button data-q="grid" aria-pressed="true">One weight at a time</button><button data-q="book" aria-pressed="false">All three at once</button></span>
  </div>
  <div class="sx-controls">
    <button data-k="snap" aria-pressed="false">snapping lines</button>
    <button data-act="spin" aria-pressed="false">spin</button>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vq3" viewBox="0 0 640 380" role="img" aria-label="A 3D cloud of groups of three weights, stretched along the diagonal, with the 64 points they can round to"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

Turn the view until you look down the diagonal, and then across it. The grid fills a cube, but the groups fill a thin spindle through two of its corners, so most of the grid's points serve almost no group. The codebook lines its points up along the spindle, packs them where the groups crowd near the middle, and sends a few out into the tails. Turn on the snapping lines to see how far each group moves.

### The price of rounding together

So why not round much bigger groups? Because the codebook grows exponentially. At 2 bits per weight, a group of $d$ weights needs $2^{2d} = 4^d$ points: 16 for pairs, 256 for groups of four, 65,536 for groups of eight. The figure fits a codebook for each group size and measures it on fresh groups, so that a big codebook cannot just memorize the groups it was fitted to:

<figure class="widget wide" data-widget="vqcost">
  <figcaption><strong>What bigger groups buy, and what they cost.</strong> Rounding error at 2 bits per weight on 4,000 fresh groups, one weight at a time (each weight's own Lloyd levels) and the group at once (k-means), for groups of 1 to 4 weights. The table shows how the codebook grows, including groups of 8, which are too slow to fit here.</figcaption>
  <div class="sx-controls">
    <button data-k="corr" aria-pressed="true">weights move together</button>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vqc" viewBox="0 0 640 300" role="img" aria-label="Bars of the rounding error for groups of 1 to 4 weights, one weight at a time against the group at once"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

- **The gain grows with the group,** and much faster when the weights move together. Turn the correlation off: for independent weights, a group of four gains only a little.
- **Rounding gets slow.** Finding the nearest of $4^d$ points means checking all of them, for every group. That cost is paid once, when the model is quantized, so it can be borne.
- **Reading back stays cheap, if the table fits.** Decoding a group is one look-up in the codebook. But a model is decoded again for every word it writes, and a codebook of 65,536 points of 8 numbers takes 1 MiB in 16-bit numbers. The single codebook of the last article took 64 bytes. A table that big no longer sits in the fastest memory next to the arithmetic, and every look-up becomes a trip further out.

### What real methods do

Methods that quantize large language models to 2–4 bits sit at different points of this trade-off:

| Method | Rounds | Codebook | How it keeps the cost down |
| --- | --- | --- | --- |
| [NF4](https://arxiv.org/abs/2305.14314) | One weight at a time | 16 levels at the quantiles of a bell curve, shared, with a scale per block | One tiny table for everything, like step 3 of the last article |
| [SqueezeLLM](https://arxiv.org/abs/2306.07629) | One weight at a time | Levels fitted per row, with the weights that matter most pulling hardest | Still scalar; keeps a few outliers aside, stored exactly |
| [GPTVQ](https://arxiv.org/abs/2402.15319) | Small groups | Codebooks fitted to blocks of the matrix | Rounds a few columns at a time and nudges the rest, as GPTQ does |
| [QuIP#](https://arxiv.org/abs/2402.04396) | Groups of 8 | Points of the [E8 lattice](https://en.wikipedia.org/wiki/E8_lattice), the densest packing of balls in 8D | A random Hadamard rotation first; 65,536 points rebuilt from a table of 256 by flipping signs |
| [AQLM](https://arxiv.org/abs/2401.06118) | Groups, typically of 8 | Each group is the sum of entries from a few learned codebooks | Additive codes: several small tables add up to a huge codebook |
| [QTIP](https://arxiv.org/abs/2406.11235) | Long sequences | A trellis: neighbouring weights share bits of their codes | No table at all for very long "groups"; codes are computed |

The pattern: the closer a method gets to rounding large groups together, the more of its design goes into a codebook that is huge in effect but small in memory and quick to decode.


### Trellises: QTIP

A codebook for groups of 8 at 2 bits has 65,536 points. [QTIP](https://arxiv.org/abs/2406.11235) goes much further, to "groups" of hundreds of weights, without any table, by giving up one freedom: neighbouring weights must share bits.

The stored bits form one long stream. Each weight reads 2 new bits, and its *state* is the last $L$ bits of the stream, so it keeps $L - 2$ bits from the weights before it. The weight's value is computed from its state: QTIP's "1MAD" code multiplies the state into a 32-bit number, adds a constant, and sums the number's four bytes, which comes out close to a bell curve. Choosing the stream is a shortest-path problem through the $2^L$ states, which the [Viterbi algorithm](https://en.wikipedia.org/wiki/Viterbi_algorithm) solves exactly. Each weight still costs 2 bits, but it can take any of $2^L$ values, as long as it agrees with its neighbours.

<figure class="widget wide" id="trellis" data-widget="trellis">
  <figcaption><strong>A bitshift trellis at 2 bits per weight.</strong> 1,024 weights from a bell curve, rounded by the best 2-bit grid (Lloyd's 4 levels, gold) and by a trellis whose state is the last <em>L</em> bits (blue), with values from QTIP's 1MAD code. The bars compare their errors with the lowest that any 2-bit code can reach on such weights, 1/16. Larger trellises take longer to run.</figcaption>
  <div class="sx-controls">
    <label>State bits <em>L</em> <input type="range" min="4" max="12" step="2" value="8" data-k="L"> <output data-o="L"></output></label>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-trellis" viewBox="0 0 640 380" role="img" aria-label="Weights with their rounded values from a grid and from a trellis, and bars of the rounding error for each trellis size"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

With small $L$ the trellis does worse than the grid: its few values are spread by a hash, not fitted. From $L = 8$ on it beats the grid clearly, and at $L = 12$ it is not far from the limit. QTIP's main results use $L = 16$, 65,536 states. Two costs remain:

- **Finding the bits** takes about $2^L$ comparisons per weight, more than any codebook search above. It is paid once.
- **Reading a weight back** is a few arithmetic instructions on its 16-bit window of the stream, with no table to fetch. That is what lets QTIP decode at over 80% of the GPU's memory bandwidth. QTIP also has a variant that looks up a tiny 2 KiB table, for a better fit, and handles where a stream starts and ends with an approximation that costs two Viterbi runs.

### Small floats: MXFP4 and NVFP4

New GPUs multiply 4-bit numbers directly, and the 4-bit numbers they use are tiny floats, not integers. FP4 (E2M1: a sign, 2 bits of exponent, 1 of mantissa) has 15 values: 0, ±0.5, ±1, ±1.5, ±2, ±3, ±4, ±6. Seen as a grid, that is a non-uniform one, close together near zero and far apart further out, like Lloyd's levels for a bell curve. Each block of weights shares a scale, and the two standard formats differ in the block and the scale:

- **[MXFP4](https://arxiv.org/abs/2310.10537)**, from the Open Compute Project's microscaling (MX) formats: blocks of 32, and a scale that must be a power of two (8 bits, E8M0). 4.25 bits per weight.
- **[NVFP4](https://developer.nvidia.com/blog/introducing-nvfp4-for-efficient-and-accurate-low-precision-inference/)**, NVIDIA's: blocks of 16, and a scale that is itself an 8-bit float (E4M3), plus one 32-bit scale for the whole tensor. About 4.5 bits per weight.

<figure class="widget wide" id="fp4" data-widget="fp4">
  <figcaption><strong>Three 4-bit formats on one block of 32 weights.</strong> Each row shows the values the format can store for this block (ticks) and where each weight rounds to (red lines). INT4 has 15 even levels with a 16-bit scale per block of 32. MXFP4's power-of-two scale is chosen as the MX spec says, so the largest weight lands between 4 and 8, and anything above 6 clips. NVFP4 splits the block into two halves of 16 (blue and purple), each with its own scale. The table averages 3,000 blocks.</figcaption>
  <div class="sx-controls">
    <button data-k="outlier" aria-pressed="false">one weight 4× larger</button>
    <button data-act="new">new block</button>
  </div>
  <svg class="sx-fp4" viewBox="0 0 640 240" role="img" aria-label="One block of weights on three rows of representable values, one row per format"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

- **MXFP4's power-of-two scale costs it.** A power of two can only land within a factor of two of the right size, so on most blocks the grid is either too wide or clips the largest weight. On plain bell-curve blocks it rounds worse than INT4, while saving a quarter of a bit.
- **NVFP4's float scale fits each block.** With half the block size, an outlier spoils only 16 weights, and the gap to the others widens.

OpenAI's [gpt-oss](https://arxiv.org/abs/2508.10925) models shipped with the weights of their mixture-of-experts layers, over 90% of all parameters, in MXFP4 after training: 4.25 bits per parameter, so the 120-billion-parameter model fits on one 80 GB GPU and the 20-billion one runs in 16 GB.

## No calibration data: HQQ

Every method so far looks at sample inputs. [HQQ](https://mobiusml.github.io/hqq_blog/) (Half-Quadratic Quantization) does not: it fits the rounding to the weights alone. That makes it fast, under 5 minutes for Llama-2-70B by its authors' count, and it cannot overfit to the calibration set because there is none.

HQQ keeps the usual asymmetric format: a step $s$ and a zero-point $z$ per group, so a weight is stored as $\mathrm{round}(w/s + z)$. It sets the step from the group's smallest and largest weight, keeps it fixed, and optimizes **only the zero-point**, which slides the grid of levels left or right. Its loss is not the squared error but an $\ell_p$ norm with $p = 0.7$, which cares less about a few large errors than about many small ones. Each round rounds the weights, shrinks the errors toward zero, and resets the zero-point to the average that fits what remains; it stops when the error stops falling.

<figure class="widget wide" id="hqq" data-widget="hqq">
  <figcaption><strong>Sliding the grid.</strong> One group of 64 weights (dots, in units of their spread), and the levels each method rounds them to. The step is the same in every row; only the grid's position differs. The curve shows the rounding error as the grid slides up to half a step either way, with each method's choice marked. "Best slide" tries 401 positions. The table averages 2,000 groups.</figcaption>
  <div class="sx-controls">
    <label>Bits <input type="range" min="2" max="4" step="1" value="3" data-k="b"> <output data-o="b"></output></label>
    <button data-k="outlier" aria-pressed="false">one weight 6× the spread</button>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-hqq" viewBox="0 0 640 360" role="img" aria-label="A group of weights with three grids of levels, and a curve of the rounding error against where the grid sits"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

On bell-curve groups, sliding the grid buys little: the best slide takes off about 6–7% of the error, and HQQ about half of that. In this figure, with weights the size of a real model's (spread 0.02), the shrink step sets every error to zero, so each update is the plain average. So HQQ's case is not that it rounds each group much better. It is that it gets close to the calibrated methods with none of their cost: on Llama-2-7B at 4 bits, its authors report a Wikitext-2 perplexity of 5.30 (groups of 64), against 5.41 for GPTQ and 5.32 for AWQ (groups of 128), and at 3 bits 5.82 against GPTQ's 6.10.

## The KV cache

While a model writes, it keeps a key and a value for every layer, every key-value head and every token it has seen, so that the next token can attend to them. For a model shaped like Llama 3.1 8B (32 layers, 8 key-value heads of 128 numbers), that is 65,536 numbers per token, 128 KiB at 16 bits. Long contexts and many sequences at once add up fast:

<figure class="widget wide" id="kvsize" data-widget="kvsize">
  <figcaption><strong>Weights against the KV cache.</strong> Memory for a model shaped like Llama 3.1 8B: its 8 billion weights at 16 bits and at 4.5 bits, and its KV cache at 16, 8 and 2 bits. The 8-bit and 2-bit sizes include a 16-bit scale for every 32 numbers (and a zero-point at 2 bits), and the 2-bit size keeps the last 128 tokens at 16 bits, as KIVI does.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="KV cache bits"><button data-kv="16" aria-pressed="true">16-bit cache</button><button data-kv="8" aria-pressed="false">8-bit</button><button data-kv="2" aria-pressed="false">2-bit</button></span>
  </div>
  <div class="sx-controls">
    <label>Context <input type="range" min="10" max="17" step="1" value="15" data-k="ctx"> <output data-o="ctx"></output></label>
    <label>Sequences at once <input type="range" min="1" max="16" step="1" value="1" data-k="batch"> <output data-o="batch"></output></label>
  </div>
  <svg class="sx-kv" viewBox="0 0 640 180" role="img" aria-label="Bars of the memory taken by the weights and by the KV cache"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

At 128K tokens, a single sequence's 16-bit cache is about as large as the 16-bit model itself. Rounding the cache is a lot like rounding activations: it is written while the model runs, so its scales are computed on the fly. [KIVI](https://arxiv.org/abs/2402.02750) rounds it to 2 bits with no tuning, and its key observation is about which way to group:

- **Keys** have "a few fixed channels whose magnitudes are very large," like SmoothQuant's activations. Grouped along a token, one large channel sets the step for all others. Grouped along a channel, each channel gets its own step. So keys are rounded per channel.
- **Values** have no such channels, and each token's value is used as a whole in the attention's weighted sum. So values are rounded per token.

A group along a channel needs 32 tokens before it can be rounded, so KIVI keeps the newest tokens (128 by default) at full precision until a group fills.

<figure class="widget wide" id="kivi" data-widget="kivi">
  <figcaption><strong>Which way to group.</strong> Made-up keys and values for one head, 128 tokens × 64 channels: the keys with three large channels in every token and an offset per channel, the values with some tokens larger than others. Red is positive and blue negative. Each is rounded with a scale and zero-point per group of 32 numbers, grouped along a token or along a channel.</figcaption>
  <div class="sx-controls">
    <label>Bits <input type="range" min="2" max="4" step="1" value="2" data-k="b"> <output data-o="b"></output></label>
    <button data-act="new">new cache</button>
  </div>
  <svg class="sx-kivi" viewBox="0 0 640 350" role="img" aria-label="Heatmaps of keys and values, and bars of the rounding error for each way of grouping"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

KIVI reports a 2.6 times lower peak memory, batches up to 4 times larger, and 2.35 to 3.47 times the throughput on real models. The figure only shows why the grouping matters; its keys and values are drawn to match KIVI's description, not taken from a model.

## Topics not covered yet

The conversations stopped before these. Each deserves its own article; here is where they fit.

- **Quantization-aware training (QAT).** Everything above rounds a trained model. QAT keeps rounding in the loop while training, so the model learns weights that round well. [LLM-QAT](https://arxiv.org/abs/2305.17888) does this for large language models, training on text the model generates itself, so it needs no original training data.
- **Low-rank fixes.** Round the model, then add a small pair of 16-bit matrices that learns to correct it. [QLoRA](https://arxiv.org/abs/2305.14314) fine-tunes such adapters on top of a frozen 4-bit (NF4) model. [LoftQ](https://arxiv.org/abs/2310.08659) starts the adapters so that rounded weights plus adapters already match the original. HQQ+ adds a trained adapter to HQQ's 1- and 2-bit models.
- **Pruning with quantization.** Setting weights to zero and rounding the rest stack. [SparseGPT](https://arxiv.org/abs/2301.00774) prunes in one shot, GPTQ-style, including the 2-of-every-4 pattern that GPUs can skip, and combines it with rounding.
- **Training at very low bits from the start.** [BitNet b1.58](https://arxiv.org/abs/2402.17764) trains with every weight in {−1, 0, 1}, about 1.58 bits, and 8-bit activations. Its matrix products need no multiplications at all.
- **Rounding gradients.** In training spread over many machines, the gradients they exchange can be rounded too; [QSGD](https://arxiv.org/abs/1610.02132) is the classic example.
- **Distilling into a rounded student.** A full-precision teacher model can train a smaller, rounded student to match its outputs, the idea of [Hinton et al.](https://arxiv.org/abs/1503.02531) applied to quantization by [Polino et al.](https://arxiv.org/abs/1802.05668)

## What it adds up to

- **The families are tools; the targets are separate.** Scaling, rotations, smarter grids and calibration-free fitting can each be aimed at weights, activations or the KV cache.
- **Scaling protects what matters.** AWQ scales up the weights that meet large inputs, as far as the group's step allows. SmoothQuant moves outlier channels from the inputs into the weights, which round more easily.
- **Rotations spread outliers.** That lets the weights alone go down to 2 bits, or lets weights, activations and the KV cache all go to 4 bits.
- **A smarter grid puts its points where the weights are.** A fitted codebook wins a little on independent weights and a lot on correlated ones, but it grows as $4^d$. Lattices, sums of small codebooks and trellises keep the effect and drop the table. Small floats are a hardware-friendly grid, and how they are scaled matters as much as the 4 bits.
- **Sample inputs are not always needed.** HQQ fits only the zero-point, on the weights alone, and gets close to the calibrated methods at 4 and 3 bits.
- **The KV cache can outgrow the model.** Rounding it to 2 bits works if keys are grouped per channel and values per token.

What the figures do and do not show: the weights, inputs and caches here are made up, drawn from bell curves with outliers and correlations set by hand. Nothing in this article was measured on SmolLM2 or any other model; the numbers from real models are the papers' own, as cited. The numbers under each figure are computed in your browser from the points it draws.
