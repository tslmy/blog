---
title: Layer by layer, row by row
date: '2026-12-17T07:39:57Z'
description: Before any trick, how a model is cut up for rounding, one layer, one row and one group at a time, and why each row gets its own step. Part 1 of 4, with live figures.
interactive: true
---

[How a weight fits in 4 bits](/posts/202611211800-how-a-weight-fits-in-4-bits/) took one recipe from start to finish: groups of 64, a [Hadamard](https://en.wikipedia.org/wiki/Hadamard_matrix) rotation, one shared codebook, and GPTQ. This series[^reading] is the map around that recipe, in four parts of about ten minutes each. It walks through the other tricks that published methods use, one figure at a time.

[^reading]: How to read the series: the figures are live, so move the sliders, press the buttons and drag the 3D views. Every number under a figure is computed in your browser from the points it draws. Collapsed "detours" hold side topics, and margin notes like this one point to published work (on a narrow screen, tap the number).

Most tricks fall into five families:

- <span class="fam-icon fam-scale" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-a" x="4" y="6" width="5" height="12" rx="1"/><rect class="fi-b" x="15" y="6" width="5" height="12" rx="1"/></svg></span> **Scaling** multiplies some channels up and others down ([part 2](/posts/202612131315-making-room-for-outliers/#scaling-tricks)).
- <span class="fam-icon fam-rot" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-spin" x="6" y="6" width="12" height="12" rx="1.5"/></svg></span> **Rotations** turn each group so that its size spreads evenly ([part 2](/posts/202612131315-making-room-for-outliers/#rotations)).
- <span class="fam-icon fam-grid" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="fi-d1" cx="6" cy="6" r="2.2"/><circle class="fi-d2" cx="18" cy="6" r="2.2"/><circle class="fi-d3" cx="6" cy="18" r="2.2"/><circle class="fi-d4" cx="18" cy="18" r="2.2"/></svg></span> **Smarter grids** put the levels where the weights are ([part 3](/posts/202612131330-rounding-weights-together/)).
- <span class="fam-icon fam-free" aria-hidden="true"><svg viewBox="0 0 24 24"><line x1="3" y1="12" x2="21" y2="12"/><g class="fi-slide"><line x1="6" y1="7" x2="6" y2="17"/><line x1="12" y1="7" x2="12" y2="17"/><line x1="18" y1="7" x2="18" y2="17"/></g></svg></span> **Calibration-free** methods fit the rounding with no sample inputs ([part 3](/posts/202612131330-rounding-weights-together/#hqq-sliding-the-grid-with-no-sample-inputs)).
- <span class="fam-icon fam-fmt" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fb-s" x="1.5" y="7" width="4.5" height="10" rx=".8"/><rect class="fb-e1" x="7" y="7" width="4.5" height="10" rx=".8"/><rect class="fb-e2" x="12.5" y="7" width="4.5" height="10" rx=".8"/><rect class="fb-m" x="18" y="7" width="4.5" height="10" rx=".8"/></svg></span> **New number formats** build a better grid into the way each number is stored, as a trellis code or a small float (part 4).

|  | Part | What it covers | Methods |
| --- | --- | --- | --- |
| <span class="fam-icon fam-rows" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fr1" x="4" y="4" width="16" height="4" rx="1"/><rect class="fr2" x="4" y="10" width="16" height="4" rx="1"/><rect class="fr3" x="4" y="16" width="16" height="4" rx="1"/></svg></span> | **1. Layer by layer, row by row** (this post) | How a model is cut up for rounding: one step per layer, per row or per group | Round-to-nearest, GPTQ, llama.cpp k-quants |
| <span class="fam-icon fam-scale" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-a" x="4" y="6" width="5" height="12" rx="1"/><rect class="fi-b" x="15" y="6" width="5" height="12" rx="1"/></svg></span> <span class="fam-icon fam-rot" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-spin" x="6" y="6" width="12" height="12" rx="1.5"/></svg></span> | [2. Making room for outliers](/posts/202612131315-making-room-for-outliers/) | Scaling channels and rotating groups so outliers fit | AWQ, SmoothQuant, OmniQuant, OS+, AffineQuant, QuIP, QuIP#, QuaRot, SpinQuant, DuQuant |
| <span class="fam-icon fam-grid" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="fi-d1" cx="6" cy="6" r="2.2"/><circle class="fi-d2" cx="18" cy="6" r="2.2"/><circle class="fi-d3" cx="6" cy="18" r="2.2"/><circle class="fi-d4" cx="18" cy="18" r="2.2"/></svg></span> <span class="fam-icon fam-free" aria-hidden="true"><svg viewBox="0 0 24 24"><line x1="3" y1="12" x2="21" y2="12"/><g class="fi-slide"><line x1="6" y1="7" x2="6" y2="17"/><line x1="12" y1="7" x2="12" y2="17"/><line x1="18" y1="7" x2="18" y2="17"/></g></svg></span> | [3. Rounding weights together](/posts/202612131330-rounding-weights-together/) | Putting the levels where the weights are: fitted levels, a slid grid and codebooks | NF4, SqueezeLLM, HQQ, GPTVQ, QuIP#, AQLM |
| <span class="fam-icon fam-fmt" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fb-s" x="1.5" y="7" width="4.5" height="10" rx=".8"/><rect class="fb-e1" x="7" y="7" width="4.5" height="10" rx=".8"/><rect class="fb-e2" x="12.5" y="7" width="4.5" height="10" rx=".8"/><rect class="fb-m" x="18" y="7" width="4.5" height="10" rx=".8"/></svg></span> | 4. New number formats and the cache | Trellises, 4-bit floats, and rounding the KV cache | QTIP, MXFP4, NVFP4, KIVI |

The families are tools. What they are aimed at, the *target*, is a separate choice. Most methods quantize only the weights:

| Target | What it is | Why round it | Where in this series |
| --- | --- | --- | --- |
| **Weights** | The model's learned numbers, fixed after training | They are most of the file, and every one is read for every token | All four parts |
| **[Activations](https://en.wikipedia.org/wiki/Activation_function)** | The numbers flowing between layers, new for every input | With weights and inputs both in whole numbers, the chip can multiply faster | [SmoothQuant](/posts/202612131315-making-room-for-outliers/#smoothquant-move-the-size-from-inputs-to-weights), in part 2 |
| **KV cache** | The keys and values that [attention](https://en.wikipedia.org/wiki/Attention_(machine_learning)) keeps for every [token](https://en.wikipedia.org/wiki/Large_language_model#Tokenization) the model has seen | It grows with the length of the text, and for long texts can outgrow the weights | Part 4 |

<details class="detour">
<summary>Yet another choice: how many bits to quantize into</summary>

The number of bits is yet another choice, and it need not be the same everywhere in a model. The [embedding](https://en.wikipedia.org/wiki/Word_embedding) table and the output head often keep 8 bits or more, because rounding them tends to hurt more than their share of the weights suggests.[^emb8]

Among the other layers, some can get more bits than others too. llama.cpp's mixed "k-quant" formats do this.[^kquant] Its popular Q4_K_M[^q4km] stores most weights with about 4.5 bits, but gives 6 bits to the output head, and to the attention value matrices and feed-forward down-projections of the first and last eighth of the layers and of every third layer in between.

Some figures in this series have a slider for the number of bits. In real life, the number of bits is much harder to change than moving a slider. Chips are fast only at a few widths, such as 8 and 4 bits; an odd width like 3 or 5 bits has to be packed across bytes and unpacked again before each multiply, which costs time. The file format and the program that runs the model must support the width too. And layers react differently to fewer bits, so a mix like Q4_K_M is chosen by measuring the error of each choice, not by feel.

</details>

To start this series with something simple, let's look at the weights alone first.

## Layer by layer, filter by filter

We rarely quantize a whole model at once. The [last article](/posts/202611211800-how-a-weight-fits-in-4-bits/#step-1-cut-each-row-into-groups) gave each group of 64 weights its own step, but it skipped the two levels above groups. We go through the model one layer at a time; inside each layer, row by row; and only inside each row, group by group. Each level down stores more steps and keeps more of the small weights. This section fills in the two levels that the last article skipped: layers first, then rows.

### One layer at a time

Methods like GPTQ work through the model in order. They run a few hundred sample inputs (the *calibration data*) through the model, collect what reaches each layer, and round that layer's weights so that its outputs on those inputs change as little as possible. Then they move on to the next layer. In common implementations, the inputs for the next layer come out of the layers already rounded, so each layer is fitted to the errors of the ones before it and can make up for some of them.[^gptq]

<figure class="widget wide" id="pipeline" data-widget="pipeline">
  <figcaption><strong>Rounding a model: layer by layer, row by row, group by group.</strong> Three small layers, each with 4 rows of 3 groups, and a stack of sample inputs. The inputs of each layer are intercepted and used to round that layer, and what reaches it has passed through the layers rounded before. Play the scan one group at a time, or in the order a GPU runs it.</figcaption>
  <div class="sx-controls">
    <span class="sx-rowlabel">Scan</span>
    <span class="sx-seg" role="group" aria-label="Scan order">
      <button data-scan="seq" aria-pressed="true">One group at a time</button><button data-scan="gpu" aria-pressed="false">As on a GPU</button>
    </span>
  </div>
  <div class="sx-controls">
    <button data-act="prev">back</button>
    <button data-act="next">next</button>
    <button data-act="play">▶ play</button>
  </div>
  <svg class="sx-pipe" viewBox="0 0 640 322" role="img" aria-label="Three layers of a model, each a grid of rows and groups, with sample inputs flowing through them; the inputs of each layer are intercepted and used to round that layer, group by group, one layer after another"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

[^gptq]: GPTQ is [Frantar et al., 2022](https://arxiv.org/abs/2210.17323). The last article's [GPTQ section](/posts/202611211800-how-a-weight-fits-in-4-bits/#rounding-smarter-gptq) used 40 chat questions as calibration data and brought SmolLM2-135M's [perplexity](https://en.wikipedia.org/wiki/Perplexity) from 9.6 to 8.1–8.9, against 7.2 for the 32-bit model.

That is the cheap end. Methods that train go further: they tune all the rounding choices of a block, or of the whole model, together, by [gradient descent](https://en.wikipedia.org/wiki/Gradient_descent) on a loss. That costs far more and usually gets more out of very low bits.

### Inside a layer: one step per row

Inside a layer, the usual cut is one step per row. This holds for any layer that multiplies its input by a matrix of weights: each row of the matrix makes one output, and each row gets its own step instead of one for the whole matrix. In a language model, these are the *linear layers*. About 79% of the weights in [SmolLM2-135M](https://huggingface.co/HuggingFaceTB/SmolLM2-135M), the LLM that [the last article](/posts/202611211800-how-a-weight-fits-in-4-bits/) quantized, are in linear layers, and the embedding table holds the rest.[^share] So this one choice touches most of the model.

[^share]: Counted from the published layer sizes. SmolLM2-135M has 134.5 million weights: 106.2 million in the linear layers of its 30 blocks (attention and feed-forward), 28.3 million in the embedding table, which the output head reuses, and a few thousand in normalization.

For illustration, we'll change the subject a bit. A weight matrix is hard to draw in a way that shows why its rows need their own steps. A convolution layer is easier, and it follows the same rule. [Convolution layers](https://en.wikipedia.org/wiki/Convolutional_neural_network) hold most of the weights of an image model, just as linear layers do in a language model: about 92% of the weights of [ResNet-50](https://arxiv.org/abs/1512.03385), a classic image model.[^resnet] So this section borrows a picture, though the rest of the series is about language models.

[^resnet]: Counted from the published layer sizes. ResNet-50 has 25.6 million weights: 23.5 million in convolutions, 2 million in its last, linear layer and a few thousand in its normalization layers.

<details class="detour">
<summary>How a convolution layer works</summary>

A picture has 3 *channels*: red, green and blue. A convolution layer has a set of *filters*. Each filter is a small block of weights, 3 × 3 pixels and as deep as the input channels, that slides over the picture and makes one *output channel*.

<figure class="widget wide" id="convslide" data-widget="convslide">
  <figcaption><strong>How one filter makes one output channel.</strong> Left: a small made-up picture split into its 3 input channels, each with a 3 × 3 window on it, and under each channel the slice of the filter that is applied to it. At each step the window moves by one pixel. The 9 pixels in each window are multiplied by the 9 weights of that channel's slice, and all 27 products are added up (Σ) into one cell of the output channel on the right. Positive numbers are in color, negative ones in gray, and stronger means larger. Press play to run all 16 positions, or step to move one at a time. Tap an output cell to jump to its window.</figcaption>
  <div class="sx-controls">
    <button data-act="play" aria-pressed="false">play</button>
    <button data-act="step">step</button>
  </div>
  <svg class="sx-convslide" viewBox="0 0 640 200" role="img" aria-label="A 3 by 3 window sliding over the 3 channels of a 6 by 6 picture; at each position the products of pixels and filter weights are added into one cell of a 4 by 4 output channel"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

Lay a filter's 27 weights out in a line and you have one row of a linear layer, so one step per filter is one step per row.

<figure class="widget wide" id="unroll" data-widget="unroll">
  <figcaption><strong>A filter laid out as one row.</strong> Top: one filter as its 3 slices of 3 × 3 weights, one slice per input channel. The weights then move into one line of 27, slice by slice and row by row: one row of a linear layer with 27 inputs. Point at or tap a cell to find the same weight in the block and in the line.</figcaption>
  <div class="sx-controls">
    <button data-act="play" aria-pressed="false">unfold again</button>
  </div>
  <svg class="sx-unroll" viewBox="0 0 640 190" role="img" aria-label="A filter's 3 slices of 3 by 3 weights moving into one line of 27 weights"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

</details>

<figure class="widget wide" id="conv-plain" data-widget="conv" data-view="plain">
  <figcaption><strong>A convolution layer, before rounding.</strong> Top: a small made-up picture split into its 3 input channels (red, green and blue), 4 filters of 3 × 3 × 3 weights (the box: together they are one layer), and the 4 output channels they make, each drawn from its real numbers. Each slice of a filter sits beside the input channel it is applied to, and each output channel has the color of the filter that makes it. Positive numbers are in color, negative ones in gray, and stronger means larger. Bottom: each filter's 27 weights on one number line. The filters differ in size by about 70 times, as real ones can. Point at or tap a filter, an output channel, a number line or a row of the table below to pick out one filter. Tap again to let go.</figcaption>
  <svg class="sx-conv" viewBox="0 0 640 442" role="img" aria-label="A convolution layer drawn as heatmaps: a small color picture split into its 3 channels, 4 filters and their 4 output channels, then each filter's weights on one shared number line"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

To round, the next two figures use the simplest recipe, [*symmetric round-to-nearest*](https://maartengrootendorst.com/blog/quantization/#symmetric-quantization): divide each weight by a *step* (the distance between two levels, also called the scale), round to the nearest whole number from −7 to 7 (at 4 bits), and multiply back. The step is chosen so that the largest weight lands on the top level.

<details class="detour">
<summary>Other recipes change one of these choices, but they all have a step to set</summary>

The common changes, and where this series meets them:

- **A zero-point:** *asymmetric* rounding shifts the levels to run from the smallest weight to the largest, instead of centering them on zero. The k-quants above store such a minimum, and HQQ, in [part 3](/posts/202612131330-rounding-weights-together/#hqq-sliding-the-grid-with-no-sample-inputs), tunes it.
- **A smaller step:** letting the few largest weights clip to the top level gives every other weight finer levels. OmniQuant, in [part 2](/posts/202612131315-making-room-for-outliers/#omniquant-learn-the-scales-by-training), learns where to clip.
- **Uneven levels:** NF4 and codebooks put the levels where the weights are, in [part 3](/posts/202612131330-rounding-weights-together/#rounding-pairs-of-weights).
- **A limited step:** MXFP4 only allows powers of two, in part 4.

</details>

Whatever the recipe, the question is which weights share a step:

- **One step for the layer:** all four filters share one step, set by the largest weight in the whole layer, which is in filter 1. The small filters' weights are all smaller than half a step, so they round to zero, and the output channels those filters make are wiped out.

<figure class="widget wide" id="conv" data-widget="conv" data-view="layer">
  <figcaption><strong>One step for the layer.</strong> The same layer, with every filter rounded using one step, set by the largest weight in the whole layer (ringed, with a thick border in its filter). The outputs are computed from the rounded weights. Each small arrow on the number lines points from a weight to the level it rounds to (weights already very close to a level get none), and hollow dots are weights that round to zero. The bits slider and the new filters button change this figure and the next one together. Point at or tap a filter, an output channel, a number line or a row of the table below to pick out one filter. Tap again to let go.</figcaption>
  <div class="sx-controls">
    <label>Bits <input type="range" min="2" max="8" step="1" value="4" data-k="b"> <output data-o="b"></output></label>
    <button data-act="new">new filters</button>
  </div>
  <svg class="sx-conv" viewBox="0 0 640 442" role="img" aria-label="The convolution layer rounded with one step for the whole layer: the small filters and their output channels go blank"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

- **One step per filter:** each filter gets a step that fits its own largest weight, so even the smallest filter is spread over all 15 levels and keeps its shape. It costs one extra number per filter, which is little next to its 27 weights.

<figure class="widget wide" id="conv-filter" data-widget="conv" data-view="filter">
  <figcaption><strong>One step per filter.</strong> The same layer, with each filter rounded using its own step, set by its own largest weight (ringed, with a thick border). Each number line is zoomed to its own filter's size. The arrows and hollow dots mean the same as above. The bits slider and the new filters button change this figure and the one above together. Point at or tap a filter, an output channel, a number line or a row of the table below to pick out one filter. Tap again to let go.</figcaption>
  <div class="sx-controls">
    <label>Bits <input type="range" min="2" max="8" step="1" value="4" data-k="b"> <output data-o="b"></output></label>
    <button data-act="new">new filters</button>
  </div>
  <svg class="sx-conv" viewBox="0 0 640 442" role="img" aria-label="The convolution layer rounded with one step per filter: every filter and output channel keeps its shape"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

<table class="sx-stat sx-conv-errors" id="conv-errors"></table>

So in general, one step per filter is more accurate than one step for the layer, and it copes with filters of any size.

<details class="detour">
<summary>So why would anyone use one step for the whole layer?</summary>

One step for the whole layer is the cheapest for the chip. A layer's output is a sum of weight × input products. If all the weights share one step and all the inputs share another, both steps come out of the sum: the chip adds up products of small whole numbers and multiplies by the two steps once at the end.

A step per filter (per row) is nearly as cheap, because each filter makes its own output channel, and its step comes out of that channel's sum.[^perin] So the usual recipe, recommended in Google's [2018 quantization whitepaper](https://arxiv.org/abs/1806.08342), is one step per filter for the weights and one step for the whole layer for the inputs. The inputs' single step comes back in [SmoothQuant](/posts/202612131315-making-room-for-outliers/#smoothquant-move-the-size-from-inputs-to-weights), in [part 2](/posts/202612131315-making-room-for-outliers/#smoothquant-move-the-size-from-inputs-to-weights).

</details>

<details class="detour">
<summary>Have you tried sliding the "bits" slider?</summary>

More bits help one step for the layer only partly. Slide the bits: filters 2 and 3 mostly recover by 8 bits, but filter 4, about 70 times smaller than filter 1, still loses most of its weights. With one step per filter, every filter does about as well as the others at any number of bits.

At 8 bits, with 255 levels, one step for the layer is often good enough, though not for every model. At 4 bits, with 15, it fails, as the table above shows.

</details>

[^perin]: A step per *input* channel would not be as cheap: it would change from one product to the next inside the sum, so it cannot be taken out of it.

[^emb8]: The [last article](/posts/202611211800-how-a-weight-fits-in-4-bits/#rounding-smarter-gptq) did this too: its first 4-bit version of SmolLM2-135M kept the embedding at 8 bits (the "Before" row of its last table).
[^kquant]: The k-quants came in [llama.cpp pull request 1684](https://github.com/ggml-org/llama.cpp/pull/1684). Which tensor gets which format is decided in llama.cpp's `llama-quant.cpp`; the rule for Q4_K_M described here is the one in its current code. Exact details change between versions.
[^q4km]: The name has three parts. **Q4**: the base format rounds each weight to 4 bits. **K**: a "[k-quant](https://github.com/ggml-org/llama.cpp/pull/1684)" (the pull request that added them explains each format; the [block layout](https://github.com/ggml-org/llama.cpp/blob/master/ggml/src/ggml-common.h) is in llama.cpp's code). 256 weights form a super-block of 8 blocks of 32. Each block has its own scale and minimum (a weight is the scale times its 4-bit number, plus the minimum), both rounded to 6 bits, and the super-block has one 16-bit scale and minimum for those. Those 128 bits of scales on top of 256 × 4 bits of weights are the extra half bit. **M**: the "medium" mix. Q4_K_S, the "small" mix, gives only a few of the first layers 5 bits instead, so the file is smaller and a little less accurate. For 3 bits there are S, M and L mixes; for 4 bits only S and M.
## What it adds up to

- **Most methods round one layer at a time,** on sample inputs that have passed through the layers already rounded.
- **Inside a layer, each row gets its own step,** and inside a row, each group of 64 or so weights. One step for the whole layer is cheaper for the chip, but at 4 bits it loses the small filters.

What the figures do and do not show: the weights here are made up, drawn from bell curves with sizes set by hand. Nothing in this series was measured on SmolLM2 or any other model; the numbers from real models are the papers' own, as cited.

Choosing which weights share a step does not change the weights themselves. [Part 2](/posts/202612131315-making-room-for-outliers/) does: before rounding, it scales some channels up and others down, or rotates them, so that the parts that matter most round better.
