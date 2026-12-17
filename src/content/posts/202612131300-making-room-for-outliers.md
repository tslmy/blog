---
title: Making room for outliers
date: '2026-12-13T13:00:00Z'
description: How a model is rounded layer by layer, and how AWQ and SmoothQuant scale channels so the parts that matter round better. Part 1 of 4, with live figures.
interactive: true
---

[How a weight fits in 4 bits](/posts/202611211800-how-a-weight-fits-in-4-bits/) took one recipe from start to finish: groups of 64, a [Hadamard](https://en.wikipedia.org/wiki/Hadamard_matrix) rotation, one shared codebook, and GPTQ. This series is the map around that recipe, in four parts of about ten minutes each. It walks through the other tricks that published methods use, one figure at a time.

|  | Part | What it covers | Methods |
| --- | --- | --- | --- |
| <span class="fam-icon fam-scale" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-a" x="4" y="6" width="5" height="12" rx="1"/><rect class="fi-b" x="15" y="6" width="5" height="12" rx="1"/></svg></span> | **1. Making room for outliers** (this post) | Layer by layer; scaling channels so the parts that matter round better | GPTQ, AWQ, SmoothQuant, OmniQuant, OS+, AffineQuant |
| <span class="fam-icon fam-rot" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-spin" x="6" y="6" width="12" height="12" rx="1.5"/></svg></span> <span class="fam-icon fam-free" aria-hidden="true"><svg viewBox="0 0 24 24"><line x1="3" y1="12" x2="21" y2="12"/><g class="fi-slide"><line x1="6" y1="7" x2="6" y2="17"/><line x1="12" y1="7" x2="12" y2="17"/><line x1="18" y1="7" x2="18" y2="17"/></g></svg></span> | [2. Rotations, and rounding with no sample data](/posts/202612131315-rotations/) | Rotating groups so outliers spread out; rounding with no sample inputs | QuIP, QuIP#, QuaRot, SpinQuant, DuQuant, HQQ |
| <span class="fam-icon fam-grid" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="fi-d1" cx="6" cy="6" r="2.2"/><circle class="fi-d2" cx="18" cy="6" r="2.2"/><circle class="fi-d3" cx="6" cy="18" r="2.2"/><circle class="fi-d4" cx="18" cy="18" r="2.2"/></svg></span> | [3. Rounding weights together](/posts/202612131330-rounding-weights-together/) | Putting the levels where the weights are: fitted levels and codebooks | NF4, SqueezeLLM, GPTVQ, QuIP#, AQLM |
| <span class="fam-icon fam-grid" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="fi-d1" cx="6" cy="6" r="2.2"/><circle class="fi-d2" cx="18" cy="6" r="2.2"/><circle class="fi-d3" cx="6" cy="18" r="2.2"/><circle class="fi-d4" cx="18" cy="18" r="2.2"/></svg></span> | [4. New number formats and the cache](/posts/202612131345-new-number-formats-and-the-cache/) | Trellises, 4-bit floats, and rounding the KV cache | QTIP, MXFP4, NVFP4, KIVI |

Most tricks fall into four families. **Scaling** multiplies some channels up and others down (this post). **Rotations** turn each group so that its size spreads evenly, and **calibration-free** methods fit the rounding with no sample inputs ([part 2](/posts/202612131315-rotations/)). **Smarter grids** put the levels where the weights are ([parts 3](/posts/202612131330-rounding-weights-together/) and [4](/posts/202612131345-new-number-formats-and-the-cache/)).

The families are tools. What they are aimed at is a separate choice: the **weights**, the **[activations](https://en.wikipedia.org/wiki/Activation_function)** (the numbers flowing between layers), or the **KV cache** (the keys and values that [attention](https://en.wikipedia.org/wiki/Attention_(machine_learning)) keeps for every [token](https://en.wikipedia.org/wiki/Large_language_model#Tokenization) the model has seen). Most methods quantize only the weights. Activations come up in [SmoothQuant](#smoothquant-move-the-size-from-inputs-to-weights) below, and the KV cache in [part 4](/posts/202612131345-new-number-formats-and-the-cache/#the-kv-cache).

The figures are live: move the sliders, press the buttons, drag the 3D view. Every number under a figure is computed in your browser from the points it draws. Collapsed "detours" hold side topics, and margin notes point to published work (on a narrow screen, tap the number).

## How a model gets quantized

A model is not rounded all at once. Methods like GPTQ go one layer at a time: run a few hundred sample inputs (the *calibration data*) through the model, collect what reaches the layer, and round that layer's weights so that its outputs on those inputs change as little as possible. Then move on. In common implementations, the inputs for the next layer come out of the layers already rounded, so each layer is fitted to the errors of the ones before it and can make up for some of them.[^gptq]

<figure class="widget wide" id="pipeline" data-widget="pipeline">
  <figcaption><strong>Rounding a model one layer at a time.</strong> Three layers and a stack of sample inputs. Step through: the inputs of each layer are intercepted and used to round that layer, and what reaches it has passed through the layers rounded before. The circle zooms into a few of the layer's weights.</figcaption>
  <div class="sx-controls">
    <button data-act="prev">back</button>
    <button data-act="next">next</button>
    <button data-act="play" aria-pressed="false">play</button>
  </div>
  <svg class="sx-pipe" viewBox="0 0 640 322" role="img" aria-label="Three layers of a model with sample inputs flowing through them; the inputs of each layer are intercepted and used to round that layer, one layer after another"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

[^gptq]: GPTQ is [Frantar et al., 2022](https://arxiv.org/abs/2210.17323). The last article's [GPTQ section](/posts/202611211800-how-a-weight-fits-in-4-bits/#rounding-smarter-gptq) used 40 chat questions as calibration data and brought SmolLM2-135M's [perplexity](https://en.wikipedia.org/wiki/Perplexity) from 9.6 to 8.1–8.9, against 7.2 for the 32-bit model.

That is the cheap end. Methods that train go further: they tune all the rounding choices of a block, or of the whole model, together, by [gradient descent](https://en.wikipedia.org/wiki/Gradient_descent) on a loss. That costs far more and usually gets more out of very low bits.

Not every layer gets the same treatment, either:

- **The [embedding](https://en.wikipedia.org/wiki/Word_embedding) table and the output head** are often kept at 8 bits or more, because rounding them tends to hurt more than their share of the weights suggests. The last article kept the embedding at 8 bits too.
- **Some layers get more bits than others.** llama.cpp's mixed "k-quant" formats do this.[^kquant] Its popular Q4_K_M[^q4km] stores most weights with about 4.5 bits, but gives 6 bits to the output head, and to the attention value matrices and feed-forward down-projections of the first and last eighth of the layers and of every third layer in between.
- **[Convolution](https://en.wikipedia.org/wiki/Convolutional_neural_network) layers** get one scale per output channel (per filter), not one for the whole layer. Filters can differ in size by orders of magnitude, and one shared scale wipes out the small ones.

[^kquant]: The k-quants came in [llama.cpp pull request 1684](https://github.com/ggml-org/llama.cpp/pull/1684). Which tensor gets which format is decided in llama.cpp's `llama-quant.cpp`; the rule for Q4_K_M described here is the one in its current code. Exact details change between versions.
[^q4km]: The name has three parts. **Q4**: the base format rounds each weight to 4 bits. **K**: a "[k-quant](https://github.com/ggml-org/llama.cpp/pull/1684)" (the pull request that added them explains each format; the [block layout](https://github.com/ggml-org/llama.cpp/blob/master/ggml/src/ggml-common.h) is in llama.cpp's code). 256 weights form a super-block of 8 blocks of 32. Each block has its own scale and minimum (a weight is the scale times its 4-bit number, plus the minimum), both rounded to 6 bits, and the super-block has one 16-bit scale and minimum for those. Those 128 bits of scales on top of 256 × 4 bits of weights are the extra half bit. **M**: the "medium" mix. Q4_K_S, the "small" mix, gives only a few of the first layers 5 bits instead, so the file is smaller and a little less accurate. For 3 bits there are S, M and L mixes; for 4 bits only S and M.

A picture helps with the words. An image has 3 *channels* (red, green and blue), and a convolution layer has a set of *filters*. Each filter is a small block of weights, 3 × 3 pixels deep through all input channels, that slides over the image and makes one *output channel*. So a filter is one output channel's weights, and a per-channel scale is a per-filter scale:

<figure class="widget wide" id="conv" data-widget="conv">
  <figcaption><strong>Channels, filters, and one scale per filter.</strong> Top: a small picture with 3 input channels, 4 filters of 3 × 3 × 3 weights, and the 4 output channels they make, each drawn from its real numbers. Each slice of a filter sits beside the input channel it is applied to, and each output channel has the color of the filter that makes it. Positive numbers are in color, negative ones in gray, and stronger means larger. The filters show their weights after rounding to 4 bits, and the outputs are computed from those rounded weights. Bottom: each filter's 27 weights on a number line. The filters differ in size by up to 60 times, as real ones can. Hollow dots are weights that round to zero. Point at or tap a filter, an output channel, a number line or a table row to pick out one filter. Tap again to let go.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="Where the step comes from"><button data-sc="layer" aria-pressed="true">one step for the layer</button><button data-sc="filter" aria-pressed="false">one step per filter</button></span>
    <button data-act="new">new filters</button>
  </div>
  <svg class="sx-conv" viewBox="0 0 640 418" role="img" aria-label="A convolution layer drawn as heatmaps: an input picture with 3 channels, 4 filters and their 4 output channels, then each filter's weights on number lines, rounded with one step for the layer or one step per filter"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

## Scaling tricks

### AWQ: make the important weights bigger

Not all weights matter equally. A weight that meets a large input contributes a lot to the layer's output, and so does its rounding error: the error is multiplied by the input. [AWQ](https://arxiv.org/abs/2306.00978) (Activation-aware Weight Quantization) finds these weights by looking at the inputs, not at the weights: the input channels that are largest on average over the calibration data. Keeping just 1% of the weights at full precision already helps a lot, but mixed precision is awkward for the hardware. So AWQ protects them by scaling instead.

Think of rounding as reading a length off a ruler whose marks are 1 apart. Lengths between the marks get read as the nearest mark. To measure something small in a photo more exactly, you could enlarge the photo first, read the ruler, and divide by how much you enlarged it. AWQ does that to one weight. Step through it:

<figure class="widget wide" id="ruler" data-widget="ruler">
  <figcaption><strong>AWQ's trick on one weight.</strong> A weight of 0.4 whose input is 10, rounded to a ruler with marks every 1, without and with a scale of 2.</figcaption>
  <div class="sx-controls">
    <button data-act="prev">back</button>
    <button data-act="next">next</button>
  </div>
  <svg class="sx-ruler" viewBox="0 0 640 170" role="img" aria-label="A weight on a ruler of rounding levels, scaled up before rounding and back down after"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

In the model, "enlarging" means multiplying that weight by $s$ and dividing its input by $s$, and the division can be folded into the layer before. Before rounding, nothing changes; after, that weight's error is divided by $s$.

The catch: scaling a weight so much that it begins to set the group's step hurts every other weight in the group, because they all round on that coarser step. Slide $s$ and watch both effects:

<figure class="widget wide" id="awq" data-widget="awq">
  <figcaption><strong>Scaling one important weight.</strong> A group of 32 weights from a bell curve, rounded to 3 bits with one step set by the largest. A dot's size shows the size of the input that weight meets. The red weight's input is 10 times larger than the others' typical one, so its error counts about 100 times as much in the output. It is multiplied by <em>s</em> before rounding and divided by <em>s</em> after. The curve averages 2,000 random groups.</figcaption>
  <div class="sx-controls">
    <label>Scale <em>s</em> <input type="range" min="100" max="800" step="25" value="100" data-k="s"> <output data-o="s"></output></label>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-awq" viewBox="0 0 640 340" role="img" aria-label="A group of weights on a grid of levels, and a curve of the output's rounding error against the scale s"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

The error from the important weight falls quickly, and the error from the other 31 stays flat until the scaled weight starts to set the step, then climbs. The total is lowest around $s = 2$.[^awqcase]

[^awqcase]: The AWQ paper saw the same shape on a real model: rounding OPT-6.7B to 3 bits in groups of 128, perplexity went from 23.54 at $s = 1$ to 11.92 at $s = 2$, and back up to 12.36 at $s = 4$.

AWQ picks a scale for every input channel at once, $s_j = \bar{x}_j^{\,\alpha}$, where $\bar{x}_j$ is channel $j$'s average input size, and searches 20 values of $\alpha$ between 0 and 1 for the one whose layer outputs change least on the calibration data. There is no gradient and no reconstruction, which makes it fast and hard to overfit.

### SmoothQuant: move the size from inputs to weights

So far only the weights were rounded, and the inputs stayed in 16-bit numbers. That saves memory but not arithmetic: before multiplying, the weights are turned back into 16-bit numbers. Rounding the inputs too, to 8 bits (*W8A8*), lets the hardware multiply 8-bit integers, which runs about twice as fast on current GPUs and moves half the bytes.[^w8a8] Inputs are harder than weights for two reasons. They are not known ahead of time, so their scales are either fixed from calibration data (*static*) or measured as they arrive (*dynamic*). And they have outliers in a few fixed channels: [SmoothQuant](https://arxiv.org/abs/2211.10438) reports channels about 100 times larger than the rest, and "if one channel has an outlier, it persistently appears in all tokens."

[^w8a8]: On an NVIDIA H100, for example, 8-bit integer math peaks at about 1,979 trillion operations per second and 16-bit floats at about 989, both without sparsity. SmoothQuant reports up to 1.56 times faster inference and half the memory with W8A8.

Think of a spreadsheet of houses. One column is the price, in the hundreds of thousands; the others count rooms, floors and parking spaces. Every row has one huge number, always in the same column. Round each row with one step set by its largest number, and every count of rooms rounds to zero. A large language model's inputs look like that: out of thousands of [hidden dimensions](https://en.wikipedia.org/wiki/Transformer_(deep_learning_architecture)), a handful are large in nearly every token, and always the same handful. These are [outliers](https://en.wikipedia.org/wiki/Outlier), but fixed ones.

A scale per input channel would fix that, but fast integer [matrix multiplication](https://en.wikipedia.org/wiki/Matrix_multiplication) cannot use one. Each output number is a sum over the input channels. The chip computes the whole sum in small integers and multiplies by the scales once, at the end. That works only for a scale that every term of the sum shares: one per token (a row of the inputs), one per output (a column of the weights), or one for the whole tensor. A scale per input channel is different in every term, so it cannot be pulled out of the sum. Pick each case:

<figure class="widget wide" id="matscale" data-widget="matscale">
  <figcaption><strong>Which scales come out of the sum.</strong> Inputs X (tokens × input channels) times weights W (input channels × outputs). The highlighted line shows one scale's reach; the formula is the gold output number, written out.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="Where the scale sits"><button data-ms="token" aria-pressed="true">per token</button><button data-ms="output" aria-pressed="false">per output</button><button data-ms="channel" aria-pressed="false">per input channel</button><button data-ms="fold" aria-pressed="false">folded into W</button></span>
  </div>
  <svg class="sx-mat" viewBox="0 0 640 190" role="img" aria-label="Two matrices multiplied, with the place of a scale highlighted, and the sum for one output number"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

One per token helps, but a token's step is still set by its loudest channel.

SmoothQuant moves the size across instead. It divides input channel $j$ by

$$
s_j = \frac{\max |X_j|^{\alpha}}{\max |W_j|^{1-\alpha}}
$$

and multiplies the matching row of the weights by the same $s_j$, so the product is unchanged before rounding: this is the "folded into W" case above. With $\alpha = 0.5$, the two share the difficulty evenly; the inputs get calmer and the weights, which round easily, get a little rougher.

<figure class="widget wide" id="smooth" data-widget="smooth">
  <figcaption><strong>Smoothing the inputs of one layer.</strong> 64 tokens' inputs over 64 channels, two of them about 30 times larger in every token, times a 64 × 64 weight matrix. The heatmaps show the sizes of the first 16 rows and columns of each matrix; the darker, the larger. Below: inputs round with one step per tensor or per token, weights to 8 bits per output column, and the error is the layer output's.</figcaption>
  <div class="sx-controls">
    <button data-k="smooth" aria-pressed="true">smooth</button>
    <label><em>α</em> <input type="range" min="0" max="100" step="5" value="50" data-k="a"> <output data-o="a"></output></label>
    <button data-act="new">new layer</button>
  </div>
  <svg class="sx-smooth" viewBox="0 0 640 238" role="img" aria-label="Heatmaps of the inputs and the weights, before and after smoothing"></svg>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="How inputs are rounded"><button data-x="tensor" aria-pressed="true">inputs per tensor</button><button data-x="token" aria-pressed="false">inputs per token</button></span>
    <label>Input bits <input type="range" min="4" max="8" step="1" value="8" data-k="bits"> <output data-o="bits"></output></label>
  </div>
  <svg class="sx-smooth2" viewBox="0 0 640 165" role="img" aria-label="A curve of the layer output's error against alpha"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

Per token beats per tensor, and smoothing beats both. Push $\alpha$ to 1 and the weights take all of the size; the error climbs again, because now the weights have outlier rows. Drop the input bits to 4 and even the smoothed layer struggles: that is where rotations come in.

<details class="detour">
<summary>Detour: other scaling tricks</summary>

AWQ and SmoothQuant pick their scales with a formula and a small search. Later methods learn them:

- [OmniQuant](https://arxiv.org/abs/2308.13137) learns, block by block with gradient descent on calibration data, both a SmoothQuant-style scale per channel and where to clip each weight row.
- [OS+](https://arxiv.org/abs/2304.09145) (Outlier Suppression+) shifts each channel to center it before scaling, because some outlier channels are lopsided, not just large.
- [AffineQuant](https://arxiv.org/abs/2403.12544) replaces the per-channel scale (a diagonal matrix) with a full learned matrix. That is one step away from the next family, in [part 2](/posts/202612131315-rotations/): a rotation is a full matrix too.

Each one, played on the same 8 input channels:

<figure class="widget wide" id="scalers" data-widget="scalers">
  <figcaption><strong>Four ways to even out the inputs.</strong> Left: the range of each of 8 input channels over 48 tokens; channel 5 is large and channel 3 sits off to one side. Right: the largest weight in each matching row of W. The dashed gold lines mark the largest input, which sets a per-tensor step.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="Method"><button data-sc="smooth" aria-pressed="true">SmoothQuant</button><button data-sc="osplus" aria-pressed="false">OS+</button><button data-sc="omni" aria-pressed="false">OmniQuant</button><button data-sc="affine" aria-pressed="false">AffineQuant</button></span>
    <button data-act="play" aria-pressed="false">play again</button>
    <button data-act="new">new layer</button>
  </div>
  <svg class="sx-scalers" viewBox="0 0 640 250" role="img" aria-label="Bars of each input channel's range and each weight row's size, before and after a scaling method"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

| Method | What it changes | How it is chosen | Effort to find |
| --- | --- | --- | --- |
| SmoothQuant | One scale per input channel | A formula with one knob, $\alpha$ | Lowest: one pass over calibration data |
| AWQ | One scale per input channel, for the weights' sake | A formula, with $\alpha$ searched on calibration data | Low: a small search |
| OS+ | A shift and a scale per channel | Shift from each channel's range, scale searched | Low: a small search |
| OmniQuant | Scales, shifts and clipping | Learned by gradient descent, block by block | High: training |
| AffineQuant | A full invertible matrix | Learned by gradient descent, block by block | Highest: training more numbers |

</details>

## What it adds up to

- **Most methods round one layer at a time,** on sample inputs that have passed through the layers already rounded.
- **Scaling protects what matters.** AWQ scales up the weights that meet large inputs, as far as the group's step allows. SmoothQuant moves outlier channels from the inputs into the weights, which round more easily.

What the figures do and do not show: the weights and inputs here are made up, drawn from bell curves with outliers set by hand. Nothing in this series was measured on SmolLM2 or any other model; the numbers from real models are the papers' own, as cited.

Next, [part 2](/posts/202612131315-rotations/) spreads outliers out instead of scaling them, with rotations.
