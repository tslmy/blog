---
title: New number formats and the cache
date: '2026-12-13T13:45:00Z'
description: QTIP trellises, the MXFP4 and NVFP4 formats, rounding the KV cache, and what the series adds up to. Part 4 of 4, with live figures.
interactive: true
---

This is the last part of a series about the tricks that published quantization methods use, beyond the one recipe of [How a weight fits in 4 bits](/posts/202611211800-how-a-weight-fits-in-4-bits/). [Part 3](/posts/202612131330-rounding-weights-together/) rounded several weights together, to a codebook that grows quickly with the size of the group. This part starts with a way around that table, moves to the 4-bit floats of new GPUs, and ends with the KV cache and a wrap-up of the whole series.

|  | Part | What it covers | Methods |
| --- | --- | --- | --- |
| <span class="fam-icon fam-scale" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-a" x="4" y="6" width="5" height="12" rx="1"/><rect class="fi-b" x="15" y="6" width="5" height="12" rx="1"/></svg></span> | [1. Making room for outliers](/posts/202612131300-making-room-for-outliers/) | Layer by layer; scaling channels so the parts that matter round better | GPTQ, AWQ, SmoothQuant, OmniQuant, OS+, AffineQuant |
| <span class="fam-icon fam-rot" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-spin" x="6" y="6" width="12" height="12" rx="1.5"/></svg></span> <span class="fam-icon fam-free" aria-hidden="true"><svg viewBox="0 0 24 24"><line x1="3" y1="12" x2="21" y2="12"/><g class="fi-slide"><line x1="6" y1="7" x2="6" y2="17"/><line x1="12" y1="7" x2="12" y2="17"/><line x1="18" y1="7" x2="18" y2="17"/></g></svg></span> | [2. Rotations, and rounding with no sample data](/posts/202612131315-rotations/) | Rotating groups so outliers spread out; rounding with no sample inputs | QuIP, QuIP#, QuaRot, SpinQuant, DuQuant, HQQ |
| <span class="fam-icon fam-grid" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="fi-d1" cx="6" cy="6" r="2.2"/><circle class="fi-d2" cx="18" cy="6" r="2.2"/><circle class="fi-d3" cx="6" cy="18" r="2.2"/><circle class="fi-d4" cx="18" cy="18" r="2.2"/></svg></span> | [3. Rounding weights together](/posts/202612131330-rounding-weights-together/) | Putting the levels where the weights are: fitted levels and codebooks | NF4, SqueezeLLM, GPTVQ, QuIP#, AQLM |
| <span class="fam-icon fam-grid" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="fi-d1" cx="6" cy="6" r="2.2"/><circle class="fi-d2" cx="18" cy="6" r="2.2"/><circle class="fi-d3" cx="6" cy="18" r="2.2"/><circle class="fi-d4" cx="18" cy="18" r="2.2"/></svg></span> | **4. New number formats and the cache** (this post) | Trellises, 4-bit floats, and rounding the KV cache | QTIP, MXFP4, NVFP4, KIVI |

The figures are live: move the sliders, press the buttons, drag the 3D view. Every number under a figure is computed in your browser from the points it draws. Collapsed "detours" hold side topics, and margin notes point to published work (on a narrow screen, tap the number).

## Trellises: QTIP

A codebook for groups of 8 at 2 bits has 65,536 points. [QTIP](https://arxiv.org/abs/2406.11235) goes much further, to "groups" of hundreds of weights, without any table, by giving up one freedom: neighbouring weights must share bits.

The stored bits form one long stream. Each weight reads 2 new bits, and its *state* is the last $L$ bits of the stream, so it keeps $L - 2$ bits from the weights before it. The weight's value is computed from its state: QTIP's "1MAD" code multiplies the state into a 32-bit number, adds a constant, and sums the number's four bytes, which comes out close to a bell curve. Choosing the stream is a shortest-path problem through the $2^L$ states, which the [Viterbi algorithm](https://en.wikipedia.org/wiki/Viterbi_algorithm) solves exactly. Each weight still costs 2 bits, but it can take any of $2^L$ values, as long as it agrees with its neighbours.

The name comes from the drawing. Put the states of each step in a column, and draw every allowed move from one column to the next: the lines cross like a garden [trellis](https://en.wikipedia.org/wiki/Trellis_(graph)), the lattice of wooden strips that plants climb. A choice of bits is a path through it. Here is a tiny one, with 4 states and 1 new bit per weight:

<figure class="widget wide" id="trellisdiag" data-widget="trellisdiag">
  <figcaption><strong>A trellis with 4 states.</strong> Each column is one weight; each dot is a state, which stands for one value. From every state, 1 new bit picks one of two moves. The gold path is the one Viterbi finds: the values closest to the weights below that the moves allow.</figcaption>
  <div class="sx-controls">
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-trd" viewBox="0 0 640 280" role="img" aria-label="A trellis of 4 states over 9 weights, with the best path through it"></svg>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

QTIP's trellis is the same idea with far more states.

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

- **Finding the bits** takes about $2^L$ comparisons per weight, more than any codebook search in [part 3](/posts/202612131330-rounding-weights-together/). It is paid once.
- **Reading a weight back** is a few arithmetic instructions on its 16-bit window of the stream, with no table to fetch. That is what lets QTIP decode at over 80% of the GPU's [memory bandwidth](https://en.wikipedia.org/wiki/Memory_bandwidth). QTIP also has a variant that looks up a tiny 2 KiB table, for a better fit, and handles where a stream starts and ends with an approximation that costs two Viterbi runs.

## Small floats: MXFP4 and NVFP4

New GPUs multiply 4-bit numbers directly, and the 4-bit numbers they use are tiny [floats](https://en.wikipedia.org/wiki/Floating-point_arithmetic), not integers. FP4 (E2M1: a sign, 2 bits of exponent, 1 of [mantissa](https://en.wikipedia.org/wiki/Significand)) has 15 values: 0, ±0.5, ±1, ±1.5, ±2, ±3, ±4, ±6. Seen as a grid, that is a non-uniform one, close together near zero and far apart further out, like Lloyd's levels for a bell curve. Each block of weights shares a scale, and the two standard formats differ in the block and the scale:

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

OpenAI's [gpt-oss](https://arxiv.org/abs/2508.10925) models shipped with the weights of their [mixture-of-experts](https://en.wikipedia.org/wiki/Mixture_of_experts) layers, over 90% of all parameters, in MXFP4 after training: 4.25 bits per parameter, so the 120-billion-parameter model fits on one 80 GB GPU and the 20-billion one runs in 16 GB.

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

- **Keys** have "a few fixed channels whose magnitudes are very large," like [SmoothQuant's](/posts/202612131300-making-room-for-outliers/#smoothquant-move-the-size-from-inputs-to-weights) activations. Grouped along a token, one large channel sets the step for all others. Grouped along a channel, each channel gets its own step. So keys are rounded per channel.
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

- **Quantization-aware training (QAT).** Everything in this series rounds a trained model. QAT keeps rounding in the loop while training, so the model learns weights that round well. [LLM-QAT](https://arxiv.org/abs/2305.17888) does this for large language models, training on text the model generates itself, so it needs no original training data.
- **Low-rank fixes.** Round the model, then add a small pair of 16-bit matrices that learns to correct it. [QLoRA](https://arxiv.org/abs/2305.14314) fine-tunes such adapters on top of a frozen 4-bit (NF4) model. [LoftQ](https://arxiv.org/abs/2310.08659) starts the adapters so that rounded weights plus adapters already match the original. HQQ+ adds a trained adapter to HQQ's 1- and 2-bit models.
- **Pruning with quantization.** Setting weights to zero and rounding the rest stack. [SparseGPT](https://arxiv.org/abs/2301.00774) prunes in one shot, GPTQ-style, including the 2-of-every-4 pattern that GPUs can skip, and combines it with rounding.
- **Training at very low bits from the start.** [BitNet b1.58](https://arxiv.org/abs/2402.17764) trains with every weight in {−1, 0, 1}, about 1.58 bits, and 8-bit activations. Its matrix products need no multiplications at all.
- **Rounding gradients.** In training spread over many machines, the gradients they exchange can be rounded too; [QSGD](https://arxiv.org/abs/1610.02132) is the classic example.
- **Distilling into a rounded student.** A full-precision teacher model can train a smaller, rounded student to match its outputs, the idea of [Hinton et al.](https://arxiv.org/abs/1503.02531) applied to quantization by [Polino et al.](https://arxiv.org/abs/1802.05668)

## What the series adds up to

- **The families are tools; the targets are separate.** Scaling ([part 1](/posts/202612131300-making-room-for-outliers/)), rotations and calibration-free fitting ([part 2](/posts/202612131315-rotations/)), and smarter grids ([parts 3](/posts/202612131330-rounding-weights-together/) and 4) can each be aimed at weights, activations or the KV cache.
- **Scaling protects what matters.** AWQ scales up the weights that meet large inputs, as far as the group's step allows. SmoothQuant moves outlier channels from the inputs into the weights, which round more easily.
- **Rotations spread outliers.** That lets the weights alone go down to 2 bits, or lets weights, activations and the KV cache all go to 4 bits.
- **A smarter grid puts its points where the weights are.** A fitted codebook wins a little on independent weights and a lot on correlated ones, but it grows as $4^d$. Lattices, sums of small codebooks and trellises keep the effect and drop the table. Small floats are a hardware-friendly grid, and how they are scaled matters as much as the 4 bits.
- **Sample inputs are not always needed.** HQQ fits only the zero-point, on the weights alone, and gets close to the calibrated methods at 4 and 3 bits.
- **The KV cache can outgrow the model.** Rounding it to 2 bits works if keys are grouped per channel and values per token.

What the figures do and do not show: the weights, inputs and caches here are made up, drawn from bell curves with outliers and correlations set by hand. Nothing in this series was measured on SmolLM2 or any other model; the numbers from real models are the papers' own, as cited.
