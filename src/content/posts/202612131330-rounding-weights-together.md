---
title: Rounding weights together
date: '2026-12-13T13:30:00Z'
description: From one weight at a time to codebooks for pairs and triples, and what NF4, GPTVQ, QuIP# and AQLM do. Part 3 of 4, with live figures.
interactive: true
---

This is part 3 of a series about the tricks that published quantization methods use, beyond the one recipe of [How a weight fits in 4 bits](/posts/202611211800-how-a-weight-fits-in-4-bits/). [Part 1](/posts/202612131300-making-room-for-outliers/) scaled channels and [part 2](/posts/202612131315-rotations/) rotated groups; both still round one weight at a time on an even grid. This part changes the grid.

|  | Part | What it covers | Methods |
| --- | --- | --- | --- |
| <span class="fam-icon fam-scale" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-a" x="4" y="6" width="5" height="12" rx="1"/><rect class="fi-b" x="15" y="6" width="5" height="12" rx="1"/></svg></span> | [1. Making room for outliers](/posts/202612131300-making-room-for-outliers/) | Layer by layer; scaling channels so the parts that matter round better | GPTQ, AWQ, SmoothQuant, OmniQuant, OS+, AffineQuant |
| <span class="fam-icon fam-rot" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-spin" x="6" y="6" width="12" height="12" rx="1.5"/></svg></span> <span class="fam-icon fam-free" aria-hidden="true"><svg viewBox="0 0 24 24"><line x1="3" y1="12" x2="21" y2="12"/><g class="fi-slide"><line x1="6" y1="7" x2="6" y2="17"/><line x1="12" y1="7" x2="12" y2="17"/><line x1="18" y1="7" x2="18" y2="17"/></g></svg></span> | [2. Rotations, and rounding with no sample data](/posts/202612131315-rotations/) | Rotating groups so outliers spread out; rounding with no sample inputs | QuIP, QuIP#, QuaRot, SpinQuant, DuQuant, HQQ |
| <span class="fam-icon fam-grid" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="fi-d1" cx="6" cy="6" r="2.2"/><circle class="fi-d2" cx="18" cy="6" r="2.2"/><circle class="fi-d3" cx="6" cy="18" r="2.2"/><circle class="fi-d4" cx="18" cy="18" r="2.2"/></svg></span> | **3. Rounding weights together** (this post) | Putting the levels where the weights are: fitted levels and codebooks | NF4, SqueezeLLM, GPTVQ, QuIP#, AQLM |
| <span class="fam-icon fam-grid" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="fi-d1" cx="6" cy="6" r="2.2"/><circle class="fi-d2" cx="18" cy="6" r="2.2"/><circle class="fi-d3" cx="6" cy="18" r="2.2"/><circle class="fi-d4" cx="18" cy="18" r="2.2"/></svg></span> | [4. New number formats and the cache](/posts/202612131345-new-number-formats-and-the-cache/) | Trellises, 4-bit floats, and rounding the KV cache | QTIP, MXFP4, NVFP4, KIVI |

The last article fitted 16 levels to the weights instead of spreading them evenly. That is the smallest step of this family. The bigger steps round several weights together, to a codebook of points: [vector quantization](https://en.wikipedia.org/wiki/Vector_quantization).

The figures are live: move the sliders, press the buttons, drag the 3D view. Every number under a figure is computed in your browser from the points it draws. Collapsed "detours" hold side topics, and margin notes point to published work (on a narrow screen, tap the number).

## One weight at a time

A quick recap of the last article. With 4 levels, a weight costs 2 bits. Spreading the levels evenly from the smallest weight to the largest wastes them on the tails, so [Lloyd's algorithm](/posts/202611211800-how-a-weight-fits-in-4-bits/#lloyd) moves them to where the weights are: close together near zero, far apart in the tails.

Now imagine a layer of 3,000 weights, grouped in pairs. Draw each pair as one point, $(w_1, w_2)$. The last article did this too, to show what a rotation does. Rounding each weight on its own rounds the point to a *grid*: every combination of a level of $w_1$ and a level of $w_2$. With 4 levels each there are $4 \times 4 = 16$ grid points, and a pair costs $2 + 2 = 4$ bits.

Vector quantization drops the grid. It keeps any 16 points, placed where the pairs are, and stores which one each pair rounds to. That index takes 4 bits too, so both schemes cost exactly the same. The points are fitted with [k-means](https://en.wikipedia.org/wiki/K-means_clustering), which is Lloyd's algorithm in two dimensions: send every pair to its nearest point, move each point to the average of its pairs, repeat.[^lbg]

[^lbg]: Using k-means to design a vector quantizer is the [Linde–Buzo–Gray algorithm](https://en.wikipedia.org/wiki/Linde%E2%80%93Buzo%E2%80%93Gray_algorithm) (1980). The figures here start it with [k-means++](https://en.wikipedia.org/wiki/K-means%2B%2B), which picks the first points far apart.

<figure class="widget wide" id="pairs" data-widget="vq2d" data-scene="round">
  <figcaption><strong>Rounding pairs of weights.</strong> 1,500 pairs of independent weights from a bell curve, rounded three ways, side by side. The gold points are where a pair can be stored, and each pair goes to the nearest one. Each zone holds the pairs that round to the same point, shaded by how many it gets: the darker, the more. A hollow point gets under a quarter of a fair share. The strips under and beside the two grids count the pairs that each level of <em>w</em><sub>1</sub> and <em>w</em><sub>2</sub> gets.</figcaption>
  <div class="sx-controls">
    <label>Bits per weight <input type="range" min="1" max="3" step="1" value="2" data-k="b"> <output data-o="b"></output></label>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vq" viewBox="0 0 640 330" role="img" aria-label="A round cloud of pairs of weights, rounded by an even grid, a fitted grid and a codebook, with zones shaded by how many pairs they get"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

Compare the three panels:

- **The even grid** puts most of its points far out, where almost no pair lands. That is the old problem of evenly spaced levels, now in two directions at once.
- **The fitted grid** uses every level of each weight: each row and each column of the grid gets plenty of pairs. Its corners do not. A corner needs both weights to be large at the same time, and for independent weights that is rare.
- **The codebook** puts its points inside the cloud, and almost every point gets a fair share. Its zones are no longer squares but rounder cells, closer to a honeycomb.

At 2 bits per weight the codebook wins, but only by a little. That does not make codebooks pointless; it shows where they pay. For independent weights from a [bell curve](https://en.wikipedia.org/wiki/Normal_distribution), the fitted grid is already a good quantizer, and a codebook of 16 points has little room to do better. Codebooks earn their cost when the weights move together and when groups get bigger, both coming up below. In short:

| | Even grid | Fitted grid | Codebook |
| --- | --- | --- | --- |
| Stores | A step (and a zero-point) per group | A list of levels for each weight | Every point |
| Rounding a group | One division per weight | Nearest level, per weight | Nearest of all points |
| Fits best | Weights spread evenly; the simplest and fastest hardware | Independent bell-curve weights | Weights that move together; clouds of any shape |
| Used by | INT4 and INT8 formats | NF4, the last article | GPTVQ, AQLM; QuIP# uses a lattice |

## The corners of the box

Why does the grid waste its corners? A grid is a product of two lists, so its points always fill a rectangle. A cloud of independent bell-curve pairs is round. The rectangle's corners stick out of the circle, and the points there serve almost nobody.

The waste grows with the number of weights in a group. In three dimensions a cube has 8 corners, in four it has 16, and the share of a cube that lies inside its largest ball shrinks fast:

$$
\frac{\text{ball}}{\text{cube}}: \quad \frac{\pi}{4} \approx 79\% \ (2\text{D}), \qquad \frac{\pi}{6} \approx 52\% \ (3\text{D}),
$$

$$
\frac{\pi^2}{32} \approx 31\% \ (4\text{D}), \qquad \frac{\pi^4}{6144} \approx 1.6\% \ (8\text{D}).
$$

A codebook does not have to be a box, so it can put all its points where the weights are.

<details class="detour">
<summary>Detour: rounding the length and the direction apart</summary>

A round cloud suggests another layout: points on several spheres that share the same center. Store each group as two parts, its length (how far it is from the center) and its direction (where it points). The length gets a few levels of its own, and the direction is rounded to points spread over a sphere. This is called *gain-shape* quantization.

- **It matches a round cloud.** There are no corners to waste, and in many dimensions the lengths of bell-curve groups bunch up near one value, so a handful of lengths is enough.
- **It is used, though mostly outside weights.** The [Opus](https://en.wikipedia.org/wiki/Opus_(audio_format)) audio codec rounds the shape of each sound band with [pyramid vector quantization](https://en.wikipedia.org/wiki/Pyramid_vector_quantization). For the KV cache, [PolarQuant](https://arxiv.org/abs/2502.02617) rotates the keys at random, writes them in polar coordinates, and rounds only the angles, so it needs no scale or zero-point per block.
- **The costs:** decoding needs a little trigonometry or a table, and the direction's codebook still grows fast with the number of dimensions. Weight methods have mostly gone with lattices and codebooks instead, which reach the same round shape.

</details>

<details class="detour">
<summary>Detour: where the gain comes from</summary>

Quantization theory splits the advantage of rounding groups together into three parts.[^gains]

- **Shape.** A codebook can follow the outline of the cloud, so no points sit in empty corners. This is the gain the figure above shows.
- **Space filling.** Even in the middle of the cloud, square zones are not the best shape. Rounder zones, such as hexagons in 2D, keep every pair a little closer to its point on average. Look at the codebook's zones in the figure.
- **Memory.** When the weights of a group are correlated, a codebook can follow the correlation. A grid cannot. This is the next section.

For independent bell-curve weights, with many bits and groups as large as you like, the first two together could cut the mean squared rounding error of the best one-at-a-time levels to about $1/2.72$ of it (4.35 dB,[^db] of which space filling is at most 1.53 dB). With 2 bits and groups of a few weights, the figures in this article get only a small part of that. Correlation is where small groups win the most.

</details>

[^db]: A [decibel](https://en.wikipedia.org/wiki/Decibel) (dB) compares two errors on a log scale: ten times the base-10 logarithm of their ratio. 4.35 dB is a factor of 2.72. Each extra bit per weight is worth about 6 dB.

[^gains]: The split into space-filling, shape and memory advantages is from Lookabaugh and Gray, [*High-resolution quantization theory and the vector quantizer advantage*](https://doi.org/10.1109/18.42217), IEEE Transactions on Information Theory, 1989. The 2.72 is $\sqrt{3}\pi/2$, the gap between the best one-at-a-time levels for a bell curve at high rate (Panter and Dite) and the best possible. "Error" here is the [mean squared error](https://en.wikipedia.org/wiki/Mean_squared_error).

## Weights that move together

The weights in the figure above are independent. When two weights tend to move together, the cloud of pairs is no longer round but a tilted ellipse, and a grid that follows the axes fits it badly. Drag the slider to make them move together, and compare:

<figure class="widget wide" id="tilted" data-widget="vq2d" data-scene="tilted">
  <figcaption><strong>Rounding pairs that move together.</strong> 1,500 pairs whose two weights are correlated, so the cloud is a tilted ellipse, rounded four ways side by side. The fitted grid uses each weight's own Lloyd levels. The turned grid first rotates the pair by 45 degrees with the 2 × 2 Hadamard matrix, fits the levels in the turned coordinates, and turns the grid back. "Bits moved" also splits the bits of the pair between the long and the short direction, whichever way rounds best. The codebook is fitted to the pairs. Zones are shaded as above.</figcaption>
  <div class="sx-controls">
    <label>Correlation <input type="range" min="0" max="95" step="5" value="80" data-k="rho"> <output data-o="rho"></output></label>
    <label>Bits per weight <input type="range" min="1" max="3" step="1" value="2" data-k="b"> <output data-o="b"></output></label>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vq" viewBox="0 0 640 300" role="img" aria-label="A tilted cloud of pairs of weights, rounded four ways, with zones shaded by how many pairs they get"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

- **The fitted grid** loses many points now. Its levels still fit each weight on its own, but the pairs lie along the diagonal, so two whole corners of the box stay empty. Slide the correlation down to zero and they fill up again.
- **The turned grid** uses every point again, because the 45-degree turn lines the grid up with the ellipse. Yet its error hardly moves. The turn makes one direction long and the other short, and the short one gets as many levels as the long one, most of them wasted on a thin sliver.
- **Moving the bits** fixes that: give the long direction more levels and the short one fewer, with the same total. The error drops most of the way to the codebook's. This is [transform coding](https://en.wikipedia.org/wiki/Transform_coding), the idea behind [JPEG](https://en.wikipedia.org/wiki/JPEG): rotate so that the energy gathers in a few coordinates, then spend the bits there.
- **The codebook** still rounds best. It follows the ellipse without being told which way it points or how to split the bits.

Two honest caveats. Here the tilt lies exactly along the diagonal, which is the direction the 2 × 2 Hadamard matrix turns onto an axis. A real correlation can point anywhere, and only a rotation fitted to it, such as [PCA](https://en.wikipedia.org/wiki/Principal_component_analysis), lines up with it. And the last article used rotation for the opposite of what PCA does here: not to gather energy into a few directions, but to spread an outlier across its group, so that the group looks like a round bell cloud. That is the case of the first figure, where a grid's only losses are its corners and the shape of its zones. It is also why [QuIP#](https://arxiv.org/abs/2402.04396) rotates first and then rounds with a codebook made for a round cloud.

## Three weights at a time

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

## The price of rounding together

So why not round much bigger groups? Because the codebook grows exponentially. At 2 bits per weight, a group of $d$ weights needs $2^{2d} = 4^d$ points: 16 for pairs, 256 for groups of four, 65,536 for groups of eight. The figure fits a codebook for each group size and measures it on fresh groups, so that a big codebook cannot just memorize the groups it was fitted to:

<figure class="widget wide" data-widget="vqcost">
  <figcaption><strong>What bigger groups buy, and what they cost.</strong> Rounding error at 2 bits per weight on 4,000 fresh groups, one weight at a time (each weight's own Lloyd levels) and the group at once (k-means), for groups of 1 to 4 weights. The table shows how the codebook grows and how long fitting it took in your browser. Groups of 8 are too slow to fit here; their time is estimated from groups of 4, with 256 times as many points, each twice as long.</figcaption>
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
- **Reading back stays cheap, if the table fits.** Decoding a group is one look-up in the codebook. But a model is decoded again for every word it writes, and a codebook of 65,536 points of 8 numbers takes 1 MiB in 16-bit numbers. The single codebook of the last article took 64 bytes. A table that big no longer sits in the fastest memory next to the arithmetic, and every look-up becomes a trip further out. As a rough guide, the fastest cache answers in about a nanosecond, and main memory in about 100.

## What real methods do

Methods that quantize large language models to 2–4 bits sit at different points of this trade-off:

| Method | Rounds | Codebook | How it keeps the cost down |
| --- | --- | --- | --- |
| [NF4](https://arxiv.org/abs/2305.14314) | One weight at a time | 16 levels at the quantiles of a bell curve, shared, with a scale per block | One tiny table for everything, like step 3 of the last article |
| [SqueezeLLM](https://arxiv.org/abs/2306.07629) | One weight at a time | Levels fitted per row, with the weights that matter most pulling hardest | Still scalar; keeps a few outliers aside, stored exactly |
| [GPTVQ](https://arxiv.org/abs/2402.15319) | Small groups | Codebooks fitted to blocks of the matrix | Rounds a few columns at a time and nudges the rest, as GPTQ does |
| [QuIP#](https://arxiv.org/abs/2402.04396) | Groups of 8 | Points of the [E8 lattice](https://en.wikipedia.org/wiki/E8_lattice), the densest packing of balls in 8D | A random Hadamard rotation first; 65,536 points rebuilt from a table of 256 by flipping signs |
| [AQLM](https://arxiv.org/abs/2401.06118) | Groups, typically of 8 | Each group is the sum of entries from a few learned codebooks | Additive codes: several small tables add up to a huge codebook |
| [QTIP](https://arxiv.org/abs/2406.11235) | Long sequences | A trellis: neighbouring weights share bits of their codes | No table at all for very long "groups"; codes are computed ([part 4](/posts/202612131345-new-number-formats-and-the-cache/#trellises-qtip)) |

Each of the first five, in one small picture:

<figure class="widget wide" id="vqmethods" data-widget="vqmethods">
  <figcaption><strong>The methods, one picture each.</strong> Made-up weights, drawn to show each method's idea, not its real sizes.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="Method"><button data-vm="nf4" aria-pressed="true">NF4</button><button data-vm="squeeze" aria-pressed="false">SqueezeLLM</button><button data-vm="gptvq" aria-pressed="false">GPTVQ</button><button data-vm="quipsharp" aria-pressed="false">QuIP#</button><button data-vm="aqlm" aria-pressed="false">AQLM</button></span>
    <button data-act="step">next step</button>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vqm" viewBox="0 0 640 280" role="img" aria-label="A picture of how one quantization method rounds its weights"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

The pattern: the closer a method gets to rounding large groups together, the more of its design goes into a codebook that is huge in effect but small in memory and quick to decode.

## What it adds up to

- **A smarter grid puts its points where the weights are.** A fitted codebook wins a little on independent weights and a lot on correlated ones, but it grows as $4^d$.
- **Real methods keep the effect and drop the table:** a shared table of levels (NF4), a lattice rebuilt from a few points (QuIP#), or sums of small codebooks (AQLM).

What the figures do and do not show: the weights here are made up, drawn from bell curves with outliers and correlations set by hand. Nothing in this series was measured on SmolLM2 or any other model; the numbers from real models are the papers' own, as cited.

Next, [part 4](/posts/202612131345-new-number-formats-and-the-cache/) drops the table entirely with a trellis, and looks at the 4-bit floats of new GPUs and at the KV cache.
