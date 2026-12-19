---
title: Making room for outliers
date: '2026-12-13T13:15:00Z'
description: AWQ and SmoothQuant scale channels, and rotations spread outliers out, so the parts that matter round better; plus HQQ, which rounds with no sample inputs. Part 2 of 4, with live figures.
interactive: true
---

This is part 2 of a four-part series[^reading] on quantization tricks, which builds on the earlier post [How a weight fits in 4 bits](/posts/202611211800-how-a-weight-fits-in-4-bits/).

Some weights matter more than others, and a few stick out. [Part 1](/posts/202612131300-layer-by-layer-row-by-row/) cut a model into layers, rows and groups, and gave each group its own step. One large weight still sets that step for every other weight in its group. And an error on a weight that meets large inputs costs more than an error on the rest. This part changes the weights before they are rounded, so that the parts that matter most round better. The idea these tricks share comes first. Then three questions follow, and the sections below take them in order:

- Which weights matter most, and how can we protect them? [Scaling](#scaling-tricks).
- What can we do about the few numbers that stick out? [Rotations](#rotations).
- Do we need sample inputs for any of this? [HQQ](#no-calibration-data-hqq) does without.

[^reading]: How to read the series: the figures are live, so move the sliders, press the buttons and drag the 3D views. Every number under a figure is computed in your browser from the points it draws. Collapsed "detours" hold side topics, and margin notes like this one point to published work (on a narrow screen, tap the number).

|  | Part | What it covers | Methods |
| --- | --- | --- | --- |
| <span class="fam-icon fam-rows" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fr1" x="4" y="4" width="16" height="4" rx="1"/><rect class="fr2" x="4" y="10" width="16" height="4" rx="1"/><rect class="fr3" x="4" y="16" width="16" height="4" rx="1"/></svg></span> | [1. Layer by layer, row by row](/posts/202612131300-layer-by-layer-row-by-row/) | How a model is cut up for rounding: one step per layer, per row or per group | Round-to-nearest, GPTQ, llama.cpp k-quants |
| <span class="fam-icon fam-scale" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-a" x="4" y="6" width="5" height="12" rx="1"/><rect class="fi-b" x="15" y="6" width="5" height="12" rx="1"/></svg></span> <span class="fam-icon fam-rot" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-spin" x="6" y="6" width="12" height="12" rx="1.5"/></svg></span> <span class="fam-icon fam-free" aria-hidden="true"><svg viewBox="0 0 24 24"><line x1="3" y1="12" x2="21" y2="12"/><g class="fi-slide"><line x1="6" y1="7" x2="6" y2="17"/><line x1="12" y1="7" x2="12" y2="17"/><line x1="18" y1="7" x2="18" y2="17"/></g></svg></span> | **2. Making room for outliers** (this post) | Scaling channels and rotating groups so outliers fit; rounding with no sample inputs | AWQ, SmoothQuant, OmniQuant, OS+, AffineQuant, QuIP, QuIP#, QuaRot, SpinQuant, DuQuant, HQQ |
| <span class="fam-icon fam-grid" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="fi-d1" cx="6" cy="6" r="2.2"/><circle class="fi-d2" cx="18" cy="6" r="2.2"/><circle class="fi-d3" cx="6" cy="18" r="2.2"/><circle class="fi-d4" cx="18" cy="18" r="2.2"/></svg></span> | 3. Rounding weights together | Putting the levels where the weights are: fitted levels and codebooks | NF4, SqueezeLLM, GPTVQ, QuIP#, AQLM |
| <span class="fam-icon fam-fmt" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fb-s" x="1.5" y="7" width="4.5" height="10" rx=".8"/><rect class="fb-e1" x="7" y="7" width="4.5" height="10" rx=".8"/><rect class="fb-e2" x="12.5" y="7" width="4.5" height="10" rx=".8"/><rect class="fb-m" x="18" y="7" width="4.5" height="10" rx=".8"/></svg></span> | 4. New number formats and the cache | Trellises, 4-bit floats, and rounding the KV cache | QTIP, MXFP4, NVFP4, KIVI |

## Change the weights, round, change back

Every trick in this part follows one recipe: change the weights, round them, then undo the change. Only the change differs:

| Trick | Before rounding | After rounding |
| --- | --- | --- |
| [Scaling](#scaling-tricks) | Multiply some weights by a number $s$ | Divide them by $s$ |
| [Rotations](#rotations) | Multiply a group of weights by a rotation matrix | Rotate them back (multiply by its transpose) |
| [HQQ](#no-calibration-data-hqq) | Divide by the step, then slide by a tuned zero-point | Slide back, then multiply by the step |

Why does this help, if the change back puts the weights where they were? Because the rounding happens in between. A good change puts the weights where rounding hurts them less. The change back is exact, so the only error left is that smaller rounding error.

Think of rounding as reading a length off a ruler whose marks are 1 apart. Lengths between the marks get read as the nearest mark. To measure something small in a photo more exactly, you could enlarge the photo first, read the ruler, and divide by how much you enlarged it. That is the simplest change, scaling. Step through it on one weight:

<figure class="widget wide" id="ruler" data-widget="ruler">
  <figcaption><strong>Enlarge, round, shrink back.</strong> A weight of 0.4 whose input is 10, rounded to a ruler with marks every 1, without and with a scale of 2.</figcaption>
  <div class="sx-controls">
    <button data-act="prev">back</button>
    <button data-act="next">next</button>
  </div>
  <svg class="sx-ruler" viewBox="0 0 640 170" role="img" aria-label="A weight on a ruler of rounding levels, scaled up before rounding and back down after"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

Rotations and HQQ follow the same steps with a different change. The sections below take the three in turn.

## Scaling tricks

As the scale grows, the error first falls and then rises again, so every scaling trick has to search for the best scale. Why does it rise? Scaling up an important weight shrinks its own rounding error. But the weights in a group share one step, set by the largest. Once the scaled weight sets the step, every other weight in the group rounds on that coarser step. Slide $s$ and watch both effects:

<figure class="widget wide" id="awq" data-widget="awq">
  <figcaption><strong>Scaling one important weight.</strong> A group of 32 weights from a bell curve, rounded to 3 bits with one step set by the largest. A dot's size shows how much that weight's rounding error counts in the layer's output. The red weight is the important one: its error counts 100 times as much as a typical weight's. It is multiplied by <em>s</em> before rounding and divided by <em>s</em> after. The curve averages 2,000 random groups.</figcaption>
  <div class="sx-controls">
    <label>Scale <em>s</em> <input type="range" min="100" max="800" step="25" value="100" data-k="s"> <output data-o="s"></output></label>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-awq" viewBox="0 0 640 340" role="img" aria-label="A group of weights on a grid of levels, and a curve of the output's rounding error against the scale s"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

The error from the important weight falls quickly. The error from the other 31 stays flat until the scaled weight starts to set the step, and then it climbs. The total is lowest around $s = 2$.[^awqcase] Too small a scale protects too little, and too large a scale hurts the rest of the group. That is why most of the work in a scaling trick goes into finding the scale. The tricks below differ in which weights they treat as important, and in how they search for the scale:

| Trick | What it scales | Which numbers it helps round | How it finds the scale | Effort to find |
| --- | --- | --- | --- | --- |
| <span class="fam-icon tr-awq" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="2" y="12" width="4" height="8" rx="1"/><rect class="ta-imp" x="11" y="14" width="4" height="6" rx="1"/><rect x="18" y="11" width="4" height="9" rx="1"/></svg></span> [AWQ](#awq-make-the-important-weights-bigger) | One scale per input channel | Weights | A formula, with one knob searched on calibration data | Low: a small search |
| <span class="fam-icon tr-smooth" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="ts-x" x="5" y="4" width="6" height="16" rx="1"/><rect class="ts-w" x="13" y="13" width="6" height="7" rx="1"/></svg></span> [SmoothQuant](#smoothquant-move-the-size-from-inputs-to-weights) | One scale per input channel, moved from the inputs into the weights | Inputs | A formula with one knob | Lowest: one pass over calibration data |
| <span class="fam-icon tr-osplus" aria-hidden="true"><svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><rect class="to-bar" x="5" y="9" width="14" height="6" rx="1"/></svg></span> [OS+](#os-center-each-channel-then-scale) | A shift and a scale per channel | Inputs | Shift from each channel's range, scale searched | Low: a small search |
| <span class="fam-icon tr-omni" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="tm-bar" x="3" y="9" width="18" height="6" rx="1"/><line class="tm-l" x1="3" y1="5" x2="3" y2="19"/><line class="tm-r" x1="21" y1="5" x2="21" y2="19"/></svg></span> [OmniQuant](#omniquant-learn-the-scales-by-training) | Scales and shifts | Weights and inputs | Learned by gradient descent, block by block | High: training |
| <span class="fam-icon tr-affine" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3.0" y="3.0" width="5" height="5" rx=".8"/><rect class="tf-off" x="9.5" y="3.0" width="5" height="5" rx=".8"/><rect class="tf-off" x="16.0" y="3.0" width="5" height="5" rx=".8"/><rect class="tf-off" x="3.0" y="9.5" width="5" height="5" rx=".8"/><rect x="9.5" y="9.5" width="5" height="5" rx=".8"/><rect class="tf-off" x="16.0" y="9.5" width="5" height="5" rx=".8"/><rect class="tf-off" x="3.0" y="16.0" width="5" height="5" rx=".8"/><rect class="tf-off" x="9.5" y="16.0" width="5" height="5" rx=".8"/><rect x="16.0" y="16.0" width="5" height="5" rx=".8"/></svg></span> [AffineQuant](#affinequant-a-full-matrix-instead-of-one-scale-per-channel) | A full invertible matrix | Weights and inputs | Learned by gradient descent, block by block | Highest: training more numbers |


[^awqcase]: The [AWQ paper](https://arxiv.org/abs/2306.00978) saw the same shape on a real model: rounding OPT-6.7B to 3 bits in groups of 128, perplexity went from 23.54 at $s = 1$ to 11.92 at $s = 2$, and back up to 12.36 at $s = 4$.

### AWQ: make the important weights bigger

Not all weights matter equally. A weight's rounding error is multiplied by its input, so an error on a weight that meets large inputs costs more in the layer's output. [AWQ](https://arxiv.org/abs/2306.00978) (Activation-aware Weight Quantization) finds these weights by looking at their inputs. It picks the input channels that are largest on average over the [calibration data](/posts/202612131300-layer-by-layer-row-by-row/#one-layer-at-a-time), the few hundred sample inputs from part 1.

Its authors found that keeping just 1% of the weights at full precision already helps a lot. But a matrix that mixes 16-bit and 4-bit weights is awkward for the hardware, which wants every number in a block to have the same format. So AWQ protects these weights by scaling instead: it [enlarges them, rounds, and shrinks them back](#change-the-weights-round-change-back).

<figure class="widget wide" id="awqkeep" data-widget="awqkeep">
  <figcaption><strong>Keep the important weights, or scale them.</strong> Six input channels; channel 3's inputs are the largest. Each column of weights is one group, rounded to 3 bits. The red bars under the numbers show how far rounding moved each weight; the bars on the right show how much each row adds to the error in the layer's output, and the dashed outlines show it with plain rounding.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="How to round"><button data-aw="plain" aria-pressed="false">Round all</button><button data-aw="keep" aria-pressed="false">Keep row 3 in 16 bits</button><button data-aw="awq" aria-pressed="true">Scale row 3 (AWQ)</button></span>
  </div>
  <div class="sx-controls">
    <button data-act="prev">back</button>
    <button data-act="next">next</button>
    <button data-act="play">▶ play</button>
  </div>
  <svg class="sx-awqkeep" viewBox="0 0 640 290" role="img" aria-label="A 6 by 6 weight matrix with each input channel's average size on the left and each row's share of the output error on the right, stepped through plain rounding, keeping one row in 16 bits, or scaling that row before rounding"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

In the model, "enlarging" a weight means multiplying it by $s$. The layer's output must stay the same, so the weight's input gets divided by $s$,[^fold] because $(s\,w)\cdot(x/s) = w\,x$. Before rounding, nothing changes; after, that weight's error is divided by $s$.

[^fold]: Doesn't that add a division every time the model runs? No. The input is the output of the step before, often a [normalization layer](https://arxiv.org/abs/1910.07467) or another linear layer. That step already multiplies each channel by a fixed number. So we divide that number by $s$ once, ahead of time, and the model runs as fast as before. This is what "folding" the division into the layer before means.

AWQ has to find the [best scale](#scaling-tricks) for each channel. It picks a scale for every input channel at once, $s_j = \bar{x}_j^{\,\alpha}$, where $\bar{x}_j$ is channel $j$’s average input size, and searches 20 values of $\alpha$ between 0 and 1 for the one whose layer outputs change least on the calibration data. It trains nothing and solves no equations, so it is fast. It is also hard for it to fit the calibration data too closely ([overfit](https://en.wikipedia.org/wiki/Overfitting)), because one knob is all it tunes.

### SmoothQuant: move the size from inputs to weights

Rounding the inputs too makes the arithmetic faster. So far only the weights were rounded, and the inputs stayed in 16-bit numbers. That saves memory, but the arithmetic stays in 16 bits: before multiplying, the chip turns the weights back into 16-bit numbers. Rounding the inputs to 8 bits as well (*W8A8*: 8-bit weights and 8-bit activations) lets the hardware multiply 8-bit integers. That runs about twice as fast on current GPUs and moves half the bytes.[^w8a8]

Inputs are harder to round than weights, for two reasons:

- **They are not known ahead of time.** A row of weights sets its own step, but each new prompt brings new inputs. So we either guess the step from calibration data and accept that larger inputs get cut (*static*), or measure each input as it arrives, which adds work every time the model runs (*dynamic*).
- **A few channels always have much larger inputs than the rest.** [SmoothQuant](https://arxiv.org/abs/2211.10438) reports channels about 100 times larger than the rest, and "if one channel has an outlier, it persistently appears in all tokens."

SmoothQuant deals with the second reason.

[^whyfixed]: Why the same few? Researchers are still working this out, but the leading explanation is attention heads that want to do nothing. Attention's [softmax](https://en.wikipedia.org/wiki/Softmax_function) always hands out weights that add up to 1, so a head cannot simply switch off. Instead, it learns to put almost all of its weight on one token that carries little meaning, such as the first token or a full stop (an [attention sink](https://arxiv.org/abs/2309.17453)). Pushing a softmax that close to 1 and 0 takes very large numbers, and the model builds them in a few hidden dimensions it keeps for this job ([Bondarenko et al., 2023](https://arxiv.org/abs/2306.12929); [Sun et al., 2024](https://arxiv.org/abs/2402.17762)). So the outliers are part of how the model works, which is why they show up in the same dimensions for nearly every token.

[^w8a8]: On an NVIDIA H100, for example, 8-bit integer math peaks at about 1,979 trillion operations per second and 16-bit floats at about 989, both without sparsity. SmoothQuant reports up to 1.56 times faster inference and half the memory with W8A8.

Picture a layer's inputs as a heat map, with one row per [token](https://en.wikipedia.org/wiki/Large_language_model#Tokenization) and one column per [hidden dimension](https://en.wikipedia.org/wiki/Transformer_(deep_learning_architecture)). In a large language model, out of thousands of columns, a handful stand out in nearly every row, and always the same handful.[^whyfixed] These are [outliers](https://en.wikipedia.org/wiki/Outlier), but fixed ones. Round each row with one step set by its largest value, and the step is so coarse that most of the other values in the row round to zero.

A scale per input channel would fix that, but fast integer [matrix multiplication](https://en.wikipedia.org/wiki/Matrix_multiplication) cannot use one. Each output number is a sum over the input channels.

From here on, we write a layer as inputs $X$ times weights $W$. So $W$ has one row per input channel and one column per output channel. [Part 1](/posts/202612131300-layer-by-layer-row-by-row/) gave each output channel its own step and drew it as one step per row; in this layout, that is one step per column of $W$.

<details class="detour">
<summary>What can fast multiplications use, then?</summary>

Ideally, the chip computes the whole sum in small integers and multiplies by the scales once, at the end. That works only for a scale that every term of the sum shares: one for the whole tensor, one per token (a row of the inputs), or one per output channel (a column of the weights). Pick each case:

<figure class="widget wide" id="matscale" data-widget="matscale">
  <figcaption><strong>Scales that every term shares.</strong> Inputs X (3 tokens × 4 input channels) times weights W (4 input channels × 5 output channels). The arrows along each matrix's edges name its two directions. The highlighted cells share one scale; the formula is the gold output number, written out, with the scale in color.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="Which values share a scale"><button data-ms="tensor" aria-pressed="false">whole tensor</button><button data-ms="token" aria-pressed="true">per token</button><button data-ms="output" aria-pressed="false">per output channel</button></span>
  </div>
  <svg class="sx-mat" viewBox="0 0 640 214" role="img" aria-label="Two matrices multiplied, with the values that share one scale highlighted, and the sum for one output number, where the shared scale moves out of the sum"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

</details>

A scale per input channel is different in every term, so it cannot be pulled out of the sum. Luckily, multiplication [commutes](https://en.wikipedia.org/wiki/Commutative_property), so we can move each channel's scale into the weights instead:

<figure class="widget wide" id="matscale-channel" data-widget="matscale">
  <figcaption><strong>A scale per input channel, and where it can go instead.</strong> The same layer as above: inputs X (3 tokens × 4 input channels) times weights W (4 input channels × 5 output channels). The formula is the gold output number, written out, with the scales in color.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="Where the channel's scale sits"><button data-ms="channel" aria-pressed="true">per input channel</button><button data-ms="fold" aria-pressed="false">folded into the weights</button></span>
  </div>
  <svg class="sx-mat" viewBox="0 0 640 214" role="img" aria-label="Two matrices multiplied, with each input channel's scale either in a column of the inputs or in the matching row of the weights, and the sum for one output number"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

SmoothQuant moves the size across this way. It divides input channel $j$ by

$$
s_j = \frac{\max |X_j|^{\alpha}}{\max |W_j|^{1-\alpha}}
$$

and multiplies the matching row of the weights by the same $s_j$, so the product is unchanged before rounding. With $\alpha = 0.5$, the two share the difficulty evenly. The inputs get calmer, and the weights, which round easily, get a little rougher.

<figure class="widget wide" id="smooth" data-widget="smooth">
  <figcaption><strong>Smoothing the inputs of one layer.</strong> 64 tokens' inputs over 64 channels, two of them about 30 times larger in every token, times a 64 × 64 weight matrix. The heatmaps show the sizes of the first 16 rows and columns of each matrix; the darker, the larger. Below: inputs round with one step per tensor or per token, weights to 8 bits per output channel, and the error is the layer output's.</figcaption>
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
  <details class="detour"><summary>Hmm, two rows in W got spiky?</summary><p>Yes. Smoothing moves size from X to W; it does not remove it. Columns 5 and 12 of X got smaller, and rows 5 and 12 of W got larger by the same factor. Now the largest weights sit in those two rows, and the largest weights set the step that the other weights round to.</p><p>So each channel's scale helps X and hurts W at the same time. SmoothQuant sets this balance with one formula and one α for all channels, and each channel's scale looks only at that channel's own numbers. Keep this question for later: we come back to whether the scales can do better in <a href="#omniquant-learn-the-scales-by-training">OmniQuant</a>.</p></details>
</figure>

Per token beats per tensor, and smoothing beats both. Push $\alpha$ to 1 and the weights take all of the size. The error climbs again, because now the weights have outlier rows. Drop the input bits to 4 and even the smoothed layer struggles.

So a scale per channel, picked from the calibration data, helps both the weights (AWQ) and the inputs (SmoothQuant).

### OS+: center each channel, then scale

Some outlier channels are also lopsided: their values sit far to one side of zero, for example between 3 and 9. A step that is the same on both sides of zero then wastes every level below zero. [OS+](https://arxiv.org/abs/2304.09145) (Outlier Suppression+) first shifts each input channel so that its range is centered on zero, here to between −3 and 3. Then it scales the channels like SmoothQuant. It sets each shift from the channel's range on the calibration data, then runs a quick search for the scales.

Here is OS+ on one layer's inputs, next to SmoothQuant alone:

<figure class="widget wide" id="scalers-osplus" data-widget="scalers">
  <figcaption><strong>OS+ next to SmoothQuant.</strong> Switch between them to see what the shift adds. Left: each of 8 input channels over 48 tokens, one dot per token, with a <a href="https://en.wikipedia.org/wiki/Violin_plot">violin</a> that is wider where more values fall; channel 5 is large and channel 3 sits off to one side. Right: the largest weight in each matching row of W. The dashed gold lines mark the largest input, which sets a per-tensor step.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="Method"><button data-sc="smooth" aria-pressed="false">SmoothQuant only</button><button data-sc="osplus" aria-pressed="true">OS+: shift, then scale</button></span>
    <button data-act="play">↻ replay</button>
    <button data-act="new">new layer</button>
  </div>
  <svg class="sx-scalers" viewBox="0 0 640 250" role="img" aria-label="Bars of each input channel's range and each weight row's size, before and after a scaling method"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

<details class="detour">
<summary>Does the shift cost extra work when the model runs?</summary>

Write the shift as $z$; then $x\,w = (x - z)\,w + z\,w$. The second part, $z\,w$, does not depend on the input, so it is added to the layer's [bias](https://en.wikipedia.org/wiki/Artificial_neuron) once, ahead of time.

</details>

### OmniQuant: learn the scales by training

AWQ, SmoothQuant and OS+ set their scales with a formula and a short search. [OmniQuant](https://arxiv.org/abs/2308.13137) replaces the formula with [gradient descent](https://en.wikipedia.org/wiki/Gradient_descent)[^ste]: it learns the scale and the shift of each input channel, as in SmoothQuant and OS+. It also learns how far to clip each column of $W$: letting the few largest weights clip to the top level gives every other weight a finer step, as [part 1](/posts/202612131300-layer-by-layer-row-by-row/#inside-a-layer-one-step-per-row) mentioned. The figures below show the scales and shifts.

<details class="detour">
<summary>What is gradient descent?</summary>

Gradient descent is easiest to picture as skiing downhill. Think of every possible choice of these numbers as a point on a mountain, and the error that choice gives as the height of the ground there. The gradient at a point tells which way the ground rises fastest, so a step the opposite way lowers the error the most. Take a step, look again, and repeat, and you end up at the bottom of a valley.

<figure class="photo" style="max-width: 24rem; margin-left: auto; margin-right: auto">
  <img src="/vault-assets/skiing-downhill-banff-sunshine.jpg" alt="A skier in a red jacket goes down a steep snowy slope, with mountains and other skiers in the valley below" width="928" height="1160" loading="lazy">
  <figcaption>From where you stand, go the way the slope falls fastest. Photo by <a href="https://unsplash.com/@sunshinevillage">Banff Sunshine Village</a> on <a href="https://unsplash.com/photos/person-in-red-jacket-and-black-pants-riding-ski-blades-on-snow-covered-mountain-during-daytime-Q-uE75wr-8E">Unsplash</a>.</figcaption>
</figure>

</details>

OmniQuant works on one transformer block at a time, as in the diagram below.

<figure class="photo wide">
  <img src="/vault-assets/omniquant-block-by-block.jpg" alt="Diagram of OmniQuant working block by block: blocks 1 to 3 are done and frozen, block 4 is active, and later blocks wait. Calibration data runs through the active block twice, once with the original weights and once with rounded weights. The two outputs are compared, and the numbers are adjusted until the outputs match." width="1344" height="756" loading="lazy">
  <figcaption>OmniQuant works through the model one block at a time, and tunes each block until its rounded output matches the original.</figcaption>
</figure>

With two numbers at a time, the error for every pair of values fits on the page as a map, seen from above like a mountain:

<figure class="widget wide" id="gdmap" data-widget="gdmap">
  <figcaption><strong>Gradient descent on scales and shifts.</strong> A toy layer with 3 input channels. Channel 1's inputs are about 16 times larger than the others and sit off to one side. Each tab learns one kind of number for channels 1 and 2; OmniQuant learns both at once. On the map, the color is the output error after rounding to 4 bits (darker is worse), and the gray arrows point downhill. The red ball takes one step at a time with <a href="https://arxiv.org/abs/1412.6980">Adam</a>, the kind of gradient descent OmniQuant uses. Click the map to start somewhere else. Below the map: the inputs and weights at the ball's current step, with only this tab's change applied.</figcaption>
  <details class="detour"><summary>Why does channel 0 stay fixed?</summary><p>Scaling every channel by the same amount changes nothing: the step grows by the same amount, so the error stays the same. With only two channels, only the ratio of their two scales would matter, and the map would be plain stripes with no lowest point. A third channel that stays fixed gives the other two something to be compared with, so each point on the map is a different layer.</p></details>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="What to learn"><button data-gd="scale" aria-pressed="true">Scales</button><button data-gd="shift" aria-pressed="false">Shifts</button></span>
  </div>
  <div class="sx-controls">
    <button data-act="prev">back</button>
    <button data-act="next">next</button>
    <button data-act="play">▶ play</button>
    <button data-act="restart">↺ start over</button>
  </div>
  <svg class="sx-gdmap" viewBox="0 0 640 470" role="img" aria-label="A map of the error over two numbers, with arrows pointing downhill and a ball that steps down to the lowest point, next to a line of the error after each step, and below them violins of the inputs and weights at the current step"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
  <p class="sx-note">The map shows the expected rounding error, which changes smoothly as the numbers change. The real error jumps whenever a value crosses a rounding boundary, so it has no useful gradient. The side note above says how OmniQuant gets one anyway.</p>
</figure>

Why train, when SmoothQuant has a formula? Because one channel's scale changes how finely every other channel is rounded.

Take channel 5, the large one. Scaling it divides column 5 of $X$ by $s$ and multiplies row 5 of $W$ by $s$, so $X$ times $W$ stays the same. The formula picks $s$ from channel 5's own numbers.[^formula] But rounding works on a whole matrix at once: all of $X$ shares one step, set by its largest value, and all of $W$ shares one step, set by its largest weight.[^steps]

So a larger $s$ helps all of $X$: its largest value gets smaller, and so does its step. But once row 5 holds $W$’s largest weight, a larger $s$ hurts all of $W$, because its step grows. The best $s$ balances the two, and where that is depends on every other channel. A formula for one channel cannot see this. Training measures the error of the whole block's output, so it can. Here every channel keeps SmoothQuant's formula scale except channel 5. Slide its $s$ and watch which values set the two steps:

<figure class="widget wide" id="coupling" data-widget="coupling">
  <figcaption><strong>Why the scales should be set together.</strong> One layer: 16 tokens' inputs over 6 channels, channel 5 about ten times larger, times a 6 × 10 weight matrix. Both round to 4 bits, with one step for all of X and one for all of W. Every channel keeps SmoothQuant's formula scale except channel 5. Left: X and W after scaling, each shaded on its own scale (the more gold, the larger); blue frames mark column 5 of X and row 5 of W. Top right: each matrix's step, which its largest value sets. Bottom right: the error in the layer's output.</figcaption>
  <div class="sx-controls">
    <label>Channel 5's <em>s</em> <input type="range" min="0" max="60" step="1" value="30" data-k="s"> <output data-o="s"></output></label>
    <button data-act="formula">formula's pick</button>
    <button data-act="best">lowest error</button>
    <button data-act="new">new layer</button>
  </div>
  <svg class="sx-coupling" viewBox="0 0 640 268" role="img" aria-label="Heat maps of the inputs and the weights after scaling, with the largest value of each outlined, next to two charts against channel 5's scale: each matrix's step, and the error in the output"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

Here is OmniQuant on the same kind of layer, next to SmoothQuant's formula:

<figure class="widget wide" id="scalers-omni" data-widget="scalers">
  <figcaption><strong>OmniQuant next to SmoothQuant.</strong> OmniQuant starts from no scaling and learns the scales step by step. Left: each of 8 input channels over 48 tokens, one dot per token, with a <a href="https://en.wikipedia.org/wiki/Violin_plot">violin</a> that is wider where more values fall; channel 5 is large and channel 3 sits off to one side. Right: the largest weight in each matching row of W. The dashed gold lines mark the largest input, which sets a per-tensor step.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="Method"><button data-sc="smooth" aria-pressed="false">SmoothQuant formula</button><button data-sc="omni" aria-pressed="true">OmniQuant: learned</button></span>
    <button data-act="play">↻ replay</button>
    <button data-act="new">new layer</button>
  </div>
  <svg class="sx-scalers" viewBox="0 0 640 250" role="img" aria-label="Bars of each input channel's range and each weight row's size, before and after a scaling method"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

The cost is time. With 128 calibration samples, the paper reports 1 to 16 hours on one GPU for models of 7 to 70 billion parameters.

[^formula]: [AWQ's formula](#awq-make-the-important-weights-bigger) sets $s_j$ from channel $j$’s average input size alone, with one $\alpha$ for all channels. [SmoothQuant's](#smoothquant-move-the-size-from-inputs-to-weights) sets it from channel $j$’s largest input and the largest weight in row $j$ of $W$.

[^steps]: Values that share a step all round to whole multiples of it, and the largest of them sets its size: at 4 bits, the step is that value divided by 7. Real layers give each column of $W$ its own step, as in [part 1](/posts/202612131300-layer-by-layer-row-by-row/#inside-a-layer-one-step-per-row). The same trade-off then happens in each column.

[^incoh]: A matrix $W$ with $m \times n$ entries is *$\mu$-incoherent* when no entry is more than $\mu$ times the average size: $\max |W_{ij}| \le \mu \, \lVert W \rVert_F / \sqrt{mn}$. A random rotation makes $\mu$ small, about $\sqrt{\log n}$, however spiky $W$ was. [QuIP](https://arxiv.org/abs/2307.13304) borrows the word from [matrix completion](https://arxiv.org/abs/0805.4471), where a similar bound limits the entries of a matrix's singular vectors.

[^e8]: QuIP# rounds each group of 8 weights at once, to the nearest of 65,536 points taken from the [E8 lattice](https://en.wikipedia.org/wiki/E8_lattice), the densest way to pack equal balls in 8 dimensions. Part 3 shows how rounding groups of weights together works.

[^ste]: Rounding is flat almost everywhere, so its slope is zero and gives gradient descent nothing to follow. Methods like OmniQuant pretend that rounding has a slope of 1 when they compute gradients. This trick is called the [straight-through estimator](https://arxiv.org/abs/1308.3432).

### AffineQuant: a full matrix instead of one scale per channel

One scale per channel is a [diagonal matrix](https://en.wikipedia.org/wiki/Diagonal_matrix): $X W = (X S^{-1})(S W)$, with the scales on the diagonal of $S$ and zeros everywhere else. Those zeros keep each channel on its own. A scale can only move an outlier's size between its own input channel and its own row of $W$: shrink it in $X$, and it grows in $W$. The size never leaves that one channel. So $X$ or $W$ still has one channel that sticks out, and that channel still sets the step for every value it is rounded with.

[AffineQuant](https://arxiv.org/abs/2403.12544) lets those zeros become numbers too. It learns a full matrix $A$ and uses $X W = (X A^{-1})(A W)$. Now each new channel of $X A^{-1}$ is a blend of several old ones, so the outlier's size can be shared out over several channels. No channel sticks out as much as before, so the step gets finer for all of them. A diagonal matrix is also a full matrix, just one with many zeros. So the best full matrix is at least as good as the best plain scales, at least on the calibration data.

It learns $A$ the same way as OmniQuant, block by block. Only an [invertible](https://en.wikipedia.org/wiki/Invertible_matrix) matrix can be undone, so training starts with plain scales on the diagonal and lets the other entries in a little at a time, which keeps $A$ invertible. With 4-bit weights and 4-bit inputs on LLaMA2-7B, the paper reports a [perplexity](https://en.wikipedia.org/wiki/Perplexity) of 15.76 on the C4 data set, against 18.02 for OmniQuant.

The full matrix has to fold into the model, like plain scales. Between two linear layers, $A^{-1}$ folds into the first layer's weights. But a [normalization layer](https://arxiv.org/abs/1910.07467) multiplies each channel by its own number, so it can absorb plain scales and only plain scales. So when AffineQuant rounds the inputs too, it learns plain scales after each normalization layer and full matrices only where they fold into weights. The model then runs as fast as before.

Here is that sharing on the same kind of layer. Switch between plain scales and the full matrix, and watch channel 5's size spread into channels 1, 3 and 6:

<figure class="widget wide" id="scalers-affine" data-widget="scalers">
  <figcaption><strong>AffineQuant next to plain scales.</strong> The grid on the right is the learned matrix A. Left: each of 8 input channels over 48 tokens, one dot per token, with a <a href="https://en.wikipedia.org/wiki/Violin_plot">violin</a> that is wider where more values fall; channel 5 is large and channel 3 sits off to one side. Right: the largest weight in each matching row of W. The dashed gold lines mark the largest input, which sets a per-tensor step.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="Method"><button data-sc="smooth" aria-pressed="false">Scales only (diagonal)</button><button data-sc="affine" aria-pressed="true">AffineQuant: full matrix</button></span>
    <button data-act="play">↻ replay</button>
    <button data-act="new">new layer</button>
  </div>
  <svg class="sx-scalers" viewBox="0 0 640 250" role="img" aria-label="Bars of each input channel's range and each weight row's size, before and after a scaling method"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

A full matrix that mixes channels brings us one step closer to [rotations](#rotations), the next section, because a rotation is also a full matrix that mixes channels.


## Rotations

Scaling changes the size of whole channels, but an outlier stays where it is. That is why the smoothed layer above still struggles at 4 bits. A rotation goes further: it mixes the numbers across channels before rounding, and mixes them back after, so that one outlier's size is shared by many weights.

The earlier post already did this in its [step 2](/posts/202611211800-how-a-weight-fits-in-4-bits/#step-2-rotate-the-group): it rotated each group with a Hadamard matrix before rounding. A rotation (an [orthogonal matrix](https://en.wikipedia.org/wiki/Orthogonal_matrix)) keeps a group's total size but can spread it. With the 4 × 4 Hadamard matrix scaled to be a rotation,

$$
\tfrac{1}{2}\begin{pmatrix} 1 & 1 & 1 & 1 \\ 1 & -1 & 1 & -1 \\ 1 & 1 & -1 & -1 \\ 1 & -1 & -1 & 1 \end{pmatrix} \begin{pmatrix} 8 \\ 0 \\ 0 \\ 0 \end{pmatrix} = \begin{pmatrix} 4 \\ 4 \\ 4 \\ 4 \end{pmatrix},
$$

an outlier of 8 becomes four values of 4, and the step can shrink by half.

That is the main thing rotations buy: they spread outliers. Once no weight sticks out, a group of weights looks like a round, bell-shaped cloud. A shared grid or codebook made for such a cloud then fits it well, as part 3 shows.

How does one rotation mix a whole row? The [earlier post](/posts/202611211800-how-a-weight-fits-in-4-bits/#step-2-rotate-the-group) turned groups of two weights as points in 2D. A rotation of many weights is built from exactly such turns: each one mixes just two weights, and enough of them, in the right order, make any rotation. A Hadamard matrix is built this way, and that is also how it is applied fast. Here is one row of 16 weights with one outlier, rotated one 2D turn at a time:

<figure class="widget wide" id="rotturns" data-widget="rotturns" style="--bar: var(--sx-blue); --pair: var(--sx-gold); --faint: var(--sx-rule); --red: var(--sx-red); --green: var(--sx-green)">
  <figcaption><strong>Building a rotation from 2D turns.</strong> One row of 16 weights, with one outlier (weight 6). The row rounds to 3 bits, with one step set by its largest weight. Every row of the layer gets the same turns.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="Method"><button data-m="quarot" aria-pressed="true">QuaRot</button><button data-m="quipsharp" aria-pressed="false">QuIP#</button><button data-m="quip" aria-pressed="false">QuIP</button><button data-m="duquant" aria-pressed="false">DuQuant</button><button data-m="spin" aria-pressed="false">SpinQuant</button></span>
  </div>
  <p class="sx-note sx-mnote" style="color: var(--text)"></p>
  <div class="sx-controls">
    <button data-act="start" title="Back to the start">⏮</button>
    <button data-act="prev" title="One move back">◀ back</button>
    <button data-act="play" aria-pressed="false">▶ play</button>
    <button data-act="next" title="One move forward">next ▶</button>
    <button data-act="end" title="Jump to the end">⏭</button>
    <button data-act="new">new row</button>
  </div>
  <p class="sx-cap2"><strong>The recipe.</strong> One column per move, with one dot per weight (1 at the top, 16 at the bottom) and a line joining the two weights that the move turns, like the moves written down for solving a Rubik's cube. The black line marks where the animation is: click or drag on the recipe to jump to a move. Point at a weight in any row below to light it up in all of them.</p>
  <svg class="sx-rt3" viewBox="0 392 760 128" style="cursor: pointer" tabindex="0" role="slider" aria-label="Move" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0"></svg>
  <p class="sx-cap2"><strong>The weights.</strong> Left: the row's 16 weights as bars; the pair being turned is gold. The dashed red lines mark the largest weight, which sets the step, and the faint lines are the rounding levels. Right: the pair as a point in 2D, as in the <a href="/posts/202611211800-how-a-weight-fits-in-4-bits/#step-2-rotate-the-group">earlier post</a>, drawn as a line from the origin. The gold arrows show where the move will take it, and the dashed red square is the row's range.</p>
  <svg class="sx-rt1" viewBox="0 30 760 255" role="img" aria-label="A row of 16 weights as bars, and a 2D view of the pair being turned"></svg>
  <details class="detour"><summary>Why do some moves end with a dashed arrow?</summary>
    <p>The dashed arrow is a sign flip. It shows up in the Hadamard moves (QuaRot, QuIP# and DuQuant), because the 2 × 2 Hadamard matrix is a 45° turn followed by a flip of the second weight's sign:</p>
    <p style="text-align: center">(1/√2) · [[1, 1], [1, −1]] &nbsp;=&nbsp; flip the second sign · turn by −45°</p>
    <p>A flip mirrors the point across the horizontal axis. The square of rounding levels is the same on both sides of that axis, so the point stays exactly as far inside it. No size changes, so the step does not change either. <strong>All the spreading is done by the curved arrow, the turn.</strong></p>
    <p>And a turn does not always help. It helps when one weight of the pair is much larger than the other: (8, 0) turns into (5.7, 5.7). But when the two are already about the same size, it can make things worse: (4, 4) turns into (5.7, 0). The Hadamard rounds work well on one outlier because each round pairs a large weight with a small one.</p>
    <p>So why does the Hadamard matrix flip at all, if a pure 45° turn spreads just as well? Because with the flip, the matrix is its own inverse: applying it twice gives back the original weights. The same fast code then rotates and un-rotates. For rounding, a turn and a turn plus a flip are equally good, because both keep every size. Papers call both "rotations".</p>
  </details>
  <p class="sx-cap2"><strong>What a turn keeps, and what it changes.</strong> Left: the row's total size (the sum of the squared weights), split into one piece per weight. A turn only re-splits it. Right: the rounding error after each move.</p>
  <svg class="sx-rt2" viewBox="0 285 760 105" role="img" aria-label="A bar of the row's total size split into one piece per weight, and a chart of the rounding error after each move"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
  <p class="sx-note sx-caveat" hidden></p>
</figure>

The published methods differ in which rotation they use and in what they rotate:

| Method | Rotation | Rounds |
| --- | --- | --- |
| [QuIP](https://arxiv.org/abs/2307.13304) | Random orthogonal matrices, to make the weights *incoherent*[^incoh] (no large entries) | Weights, down to 2 bits |
| [QuIP#](https://arxiv.org/abs/2402.04396) | Random Hadamard: a Hadamard matrix with random signs, fast to apply | Weights, 2–4 bits, with an E8 codebook[^e8] |
| [QuaRot](https://arxiv.org/abs/2404.00456) | Hadamard, folded into the weights where possible | Weights, activations and KV cache at 4 bits |
| [SpinQuant](https://arxiv.org/abs/2405.16406) | Rotations learned on calibration data | Weights, activations and KV cache at 4 bits |
| [DuQuant](https://arxiv.org/abs/2406.01721) | Small rotations (blocks of 128), each built step by step to spread the largest outlier, plus a reshuffle of channels between blocks | Weights and activations at 4 bits |

They fall into two camps:

- **Weights alone, as low as 2 bits,** for models that must fit in little memory: QuIP, QuIP#, and the codebook and trellis methods of part 3 and part 4.
- **Everything at 4 bits** (*W4A4KV4*: weights, activations and the KV cache), so that the hardware can multiply in 4 bits too: QuaRot, SpinQuant, DuQuant.

Rotating the activations is what makes the second camp possible. A rotation spreads an outlier channel across all channels of a token, which is exactly what per-token rounding needs.

## No calibration data: HQQ

Rounding can work without any sample inputs. The scaling methods and most rotations above need calibration data; [HQQ](https://mobiusml.github.io/hqq_blog/) (Half-Quadratic Quantization) fits the rounding to the weights alone. That has two benefits. It is fast: a few minutes for [Llama-2-70B](https://arxiv.org/abs/2307.09288), over 50 times faster than GPTQ, by its authors' count. And it cannot fit itself too closely to a calibration set, because there is none.

What does it fit, then? HQQ keeps the usual asymmetric format: a step $s$ and a zero-point $z$ per group, so a weight is stored as $\mathrm{round}(w/s + z)$ and read back as $(q - z)\,s$, where $q$ is the stored whole number. That division and slide are its change [before rounding](#change-the-weights-round-change-back). It sets the step from the group's smallest and largest weight and keeps it fixed. Then it tunes **only the zero-point**, which slides the grid of levels left or right.

What does it tune the zero-point for? An [$\ell_p$ norm](https://en.wikipedia.org/wiki/Lp_space) with $p = 0.7$, in place of the usual squared error. This norm pushes most errors close to zero and lets a few of them stay large. Each round of fitting rounds the weights, shrinks the errors toward zero, and resets the zero-point to the average that fits what remains. It stops when the error stops falling.

<figure class="widget wide" id="hqqsteps" data-widget="hqqsteps">
  <figcaption><strong>HQQ, one step at a time.</strong> A toy group of 16 weights (blue dots, one per row, sorted) at 2 bits, so the grid has 4 levels (gold lines). The step stays fixed. Each round has three steps: round every weight to its nearest level (open circles; the gray lines are the errors), shrink the errors (the red part of an error is the part HQQ forgives, and the red circles are the weights minus that part), and slide the grid to fit the red circles on average. Right: the mean error after each round.</figcaption>
  <div class="sx-controls">
    <button data-act="restart">↺ start over</button>
    <button data-act="prev">◀ back</button>
    <button data-act="play" aria-pressed="false">▶ play</button>
    <button data-act="next">next ▶</button>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-hqqsteps" viewBox="0 0 640 230" role="img" aria-label="Sixteen weights in rows over a grid of four levels, with each weight's rounding error, the forgiven part of it in red, and a chart of the mean error after each round"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
  <p class="sx-note">The weights here are in units of their spread, so the shrink step has errors to forgive. At a real model's size it sets every error to zero; the side note under the next figure says more. In about half of all groups the first slide already raises the error, and HQQ stops after one round; "new weights" passes over those and draws groups that take at least 3 rounds.</p>
</figure>

### How does it fare?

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

On bell-curve groups, sliding the grid buys little. The best slide takes off about 6–7% of the error, and HQQ about half of that.[^hqqshrink]

[^hqqshrink]: In this figure the weights are the size of a real model's (spread 0.02). At that size HQQ's shrink step sets every error to zero, so each update of the zero-point is the plain average.

So why use HQQ? Because it gets close to the calibrated methods with none of their cost. On Llama-2-7B at 4 bits with groups of 64, its authors report a [Wikitext-2](https://arxiv.org/abs/1609.07843) [perplexity](https://en.wikipedia.org/wiki/Perplexity) of 5.30 (lower is better), next to 5.28 for AWQ and 5.38 for GPTQ. At 3 bits with groups of 64, HQQ reports 5.82 and GPTQ 6.10.

## What it adds up to

- **Scaling protects what matters.** AWQ scales up the weights that meet large inputs, as far as the group's step allows. SmoothQuant moves outlier channels from the inputs into the weights, which round more easily.
- **Rotations spread outliers.** That lets the weights alone go down to 2 bits, or lets weights, activations and the KV cache all go to 4 bits.
- **Some tricks work on the weights alone.** HQQ fits only the zero-point, with no sample inputs. It comes close to AWQ at 4 bits and does better than GPTQ at 3 bits.

About the figures: the weights and inputs here are made up, drawn from bell curves with outliers set by hand. Nothing in this series was measured on SmolLM2 or any other model; the numbers from real models are the papers' own, as cited.

Next, part 3 rounds several weights together, to a codebook.
