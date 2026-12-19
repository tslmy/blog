---
title: Rounding weights together
date: '2026-12-19T14:10:00Z'
description: From one weight at a time to codebooks for pairs and triples, and what NF4, SqueezeLLM, HQQ, GPTVQ, QuIP# and AQLM do. Part 3 of 4, with live figures.
interactive: true
---

This is part 3 of a four-part series[^reading] on quantization tricks, which builds on the earlier post [How a weight fits in 4 bits](/posts/202611211800-how-a-weight-fits-in-4-bits/).

Rounding several weights together can beat rounding them one at a time, for the same number of bits. [Part 2](/posts/202612131315-making-room-for-outliers/) scaled channels and rotated groups, but it still rounded each weight on its own, to a grid of levels. The earlier post already fitted its 16 levels to the weights, in place of spreading them evenly. This part goes one step further, to [vector quantization](https://en.wikipedia.org/wiki/Vector_quantization): it rounds a whole group of weights to one point of a codebook. Three questions follow, in order:

- Where does rounding together gain? [In three ways](#where-the-gain-comes-from): in the corners of the grid, in the shape of each zone, and on weights that move together.
- What does it cost? [A codebook that grows fast](#the-price-of-rounding-together).
- How do real methods keep the gain and drop the cost? [What real methods do](#what-real-methods-do).

[^reading]: How to read the series: the figures are live, so move the sliders, press the buttons and drag the 3D views. Every number under a figure is computed in your browser from the points it draws. Collapsed "detours" hold side topics, and margin notes like this one point to published work (on a narrow screen, tap the number).

|  | Part | What it covers | Methods |
| --- | --- | --- | --- |
| <span class="fam-icon fam-rows" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fr1" x="4" y="4" width="16" height="4" rx="1"/><rect class="fr2" x="4" y="10" width="16" height="4" rx="1"/><rect class="fr3" x="4" y="16" width="16" height="4" rx="1"/></svg></span> | [1. Layer by layer, row by row](/posts/202612131300-layer-by-layer-row-by-row/) | How a model is cut up for rounding: one step per layer, per row or per group | Round-to-nearest, GPTQ, llama.cpp k-quants |
| <span class="fam-icon fam-scale" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-a" x="4" y="6" width="5" height="12" rx="1"/><rect class="fi-b" x="15" y="6" width="5" height="12" rx="1"/></svg></span> <span class="fam-icon fam-rot" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fi-spin" x="6" y="6" width="12" height="12" rx="1.5"/></svg></span> | [2. Making room for outliers](/posts/202612131315-making-room-for-outliers/) | Scaling channels and rotating groups so outliers fit | AWQ, SmoothQuant, OmniQuant, OS+, AffineQuant, QuIP, QuIP#, QuaRot, SpinQuant, DuQuant |
| <span class="fam-icon fam-grid" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="fi-d1" cx="6" cy="6" r="2.2"/><circle class="fi-d2" cx="18" cy="6" r="2.2"/><circle class="fi-d3" cx="6" cy="18" r="2.2"/><circle class="fi-d4" cx="18" cy="18" r="2.2"/></svg></span> <span class="fam-icon fam-free" aria-hidden="true"><svg viewBox="0 0 24 24"><line x1="3" y1="12" x2="21" y2="12"/><g class="fi-slide"><line x1="6" y1="7" x2="6" y2="17"/><line x1="12" y1="7" x2="12" y2="17"/><line x1="18" y1="7" x2="18" y2="17"/></g></svg></span> | **3. Rounding weights together** (this post) | Putting the levels where the weights are: fitted levels, a slid grid and codebooks | NF4, SqueezeLLM, HQQ, GPTVQ, QuIP#, AQLM |
| <span class="fam-icon fam-fmt" aria-hidden="true"><svg viewBox="0 0 24 24"><rect class="fb-s" x="1.5" y="7" width="4.5" height="10" rx=".8"/><rect class="fb-e1" x="7" y="7" width="4.5" height="10" rx=".8"/><rect class="fb-e2" x="12.5" y="7" width="4.5" height="10" rx=".8"/><rect class="fb-m" x="18" y="7" width="4.5" height="10" rx=".8"/></svg></span> | 4. New number formats and the cache | Trellises, 4-bit floats, and rounding the KV cache | QTIP, MXFP4, NVFP4, KIVI |

## Rounding pairs of weights

Imagine a layer of 3,000 weights, grouped in pairs. Draw each pair as one point, $(w_1, w_2)$. The earlier post drew pairs the same way, to show what a rotation does.

Rounding each weight on its own rounds the point to a *grid*. Give each weight 4 levels, so 2 bits. The grid is every combination of a level of $w_1$ and a level of $w_2$: $4 \times 4 = 16$ points, and a pair costs $2 + 2 = 4$ bits. The levels can be spread evenly from the smallest weight to the largest. Or they can be fitted with [Lloyd's algorithm](/posts/202611211800-how-a-weight-fits-in-4-bits/#lloyd), as in the earlier post: close together near zero, far apart in the tails.

Vector quantization drops the grid. It keeps any 16 points, placed where the pairs are, and stores which one each pair rounds to. That index takes 4 bits too, so both schemes cost exactly the same. The points are fitted with [k-means](https://en.wikipedia.org/wiki/K-means_clustering), which is Lloyd's algorithm in two dimensions: send every pair to its nearest point, move each point to the average of its pairs, repeat.[^lbg]

[^lbg]: Using k-means to design a vector quantizer is the [Linde–Buzo–Gray algorithm](https://en.wikipedia.org/wiki/Linde%E2%80%93Buzo%E2%80%93Gray_algorithm) (1980). The figures here start it with [k-means++](https://en.wikipedia.org/wiki/K-means%2B%2B), which picks the first points far apart.

<figure class="widget wide" id="pairs" data-widget="vq2d" data-scene="round">
  <figcaption><strong>Rounding pairs of weights.</strong> 1,500 pairs of independent weights from a bell curve, rounded three ways, side by side. The gold points are where a pair can be stored, and each pair goes to the nearest one. Each zone holds the pairs that round to the same point, shaded by how many it gets: the darker, the more. A hollow point gets under a quarter of a fair share. The strips under and beside the two grids count the pairs that each level of <em>w</em><sub>1</sub> and <em>w</em><sub>2</sub> gets. Each error is measured on 1,500 fresh pairs from the same bell curve, so a codebook gets no credit for fitting the very pairs it was fitted to.</figcaption>
  <div class="sx-controls">
    <label>Bits per weight <input type="range" min="1" max="3" step="1" value="2" data-k="b"> <output data-o="b"></output></label>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vq" viewBox="0 0 640 330" role="img" aria-label="A round cloud of pairs of weights, rounded by an even grid, a fitted grid and a codebook, with zones shaded by how many pairs they get"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

<figure class="widget wide" id="triples" data-widget="vq3d" data-scene="round">
  <figcaption><strong>Rounding groups of three weights.</strong> The same three ways, one dimension up: 700 groups of three independent weights from a bell curve, each drawn as a point in 3D. Each way gets 64 points, so a group costs 6 bits, 2 per weight. The gold ticks on the axes are each weight's own levels for the two grids. Hollow points get under a quarter of a fair share of groups. Each way is fitted on 3,000 groups, the 700 drawn and more like them, and its error is measured on 3,000 fresh ones. Drag to turn the view.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="How to round"><button data-q="even" aria-pressed="false">Even grid</button><button data-q="grid" aria-pressed="true">Fitted grid</button><button data-q="book" aria-pressed="false">Codebook</button></span>
  </div>
  <div class="sx-controls">
    <button data-k="snap" aria-pressed="false">snapping lines</button>
    <button data-act="spin" aria-pressed="false">spin</button>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vq3" viewBox="0 0 640 380" role="img" aria-label="A round 3D cloud of groups of three weights, with the 64 points they can round to"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

Compare the three ways, in pairs and in groups of three:

- **The even grid** puts most of its points far out, where almost no pair lands. That is the old problem of evenly spaced levels, now in two directions at once.
- **The fitted grid** uses every level of each weight: each row and each column of the grid gets plenty of pairs. Its corners stay nearly empty. A corner needs both weights to be large at the same time, and for independent weights that is rare.
- **The codebook** puts its points inside the cloud, and almost every point gets a fair share. Its zones are rounder cells, closer to a honeycomb.

At 2 bits per weight, the codebook wins only by a little in pairs, and a little more in groups of three. For independent weights from a [bell curve](https://en.wikipedia.org/wiki/Normal_distribution), the fitted grid is already a good quantizer, and a codebook of 16 points has little room to do better. Codebooks earn their cost in two cases, both coming up below: when groups get bigger, and when the weights move together. In short:

| | Even grid | Fitted grid | Codebook |
| --- | --- | --- | --- |
| Stores, besides each weight's 2 bits[^cost] | A step (and a zero-point) per group of 64: 16 to 32 bits, so 0.25 to 0.5 bits per weight | 4 levels for each weight of a pair: 2 × 4 × 16 = 128 bits, shared by all pairs | All 16 points: 16 × 2 × 16 = 512 bits, shared by all pairs; $4^d$ points for groups of $d$ |
| Time to round a group | One division per weight | Nearest of 4 levels, per weight, after a few passes of Lloyd's algorithm to fit them | Distance to all 16 points ($4^d$ for groups of $d$), after many passes of k-means to fit them |
| Fits best | Weights spread evenly; the simplest and fastest hardware | Independent bell-curve weights | Weights that move together; clouds of any shape |
| Used by | INT4 and INT8 formats | NF4, the earlier post | GPTVQ, AQLM; QuIP# uses a lattice |

[^cost]: A format's size per weight is all of its bits divided by the number of weights: each weight's index, plus what the format stores once per group, row or layer. Numbers here are 16 bits each. A table shared by a whole layer of 4,096 × 4,096 weights costs almost nothing at 16 points, but at 65,536 points of 8 numbers (1 MiB) it adds 0.5 bits per weight. Time is counted in comparisons: a codebook compares each group with every point, so rounding slows down as the codebook grows. The figure in [the price of rounding together](#the-price-of-rounding-together) times this in your browser.

## Where the gain comes from

Rounding weights together gains in three ways, which quantization theory calls shape, space filling and memory.[^gains]

- **Shape.** A codebook can follow the outline of the cloud, so no points sit in empty corners. [The corners of the grid](#the-corners-of-the-grid) shows this gain.
- **Space filling.** Even in the middle of the cloud, rounder zones, such as hexagons in 2D, keep every pair a little closer to its point on average than square zones do. Look at the codebook's zones in the pairs figure above.
- **Memory.** When the weights of a group are correlated, a codebook can follow the correlation, and a grid cannot. [Weights that move together](#weights-that-move-together) shows this gain.

For independent bell-curve weights, with many bits and groups as large as you like, shape and space filling together could cut the mean squared rounding error of the best one-at-a-time levels to about $1/2.72$ of it (4.35 dB,[^db] of which space filling is at most 1.53 dB). With 2 bits and groups of a few weights, the figures in this article get only a small part of that. Correlation is where small groups win the most.

[^db]: A [decibel](https://en.wikipedia.org/wiki/Decibel) (dB) compares two errors on a log scale: ten times the base-10 logarithm of their ratio. 4.35 dB is a factor of 2.72. Each extra bit per weight is worth about 6 dB.

[^gains]: The split into space-filling, shape and memory advantages is from Lookabaugh and Gray, [*High-resolution quantization theory and the vector quantizer advantage*](https://doi.org/10.1109/18.42217), IEEE Transactions on Information Theory, 1989. The 2.72 is $\sqrt{3}\pi/2$, the gap between the best one-at-a-time levels for a bell curve at high rate (Panter and Dite) and the best possible. "Error" here is the [mean squared error](https://en.wikipedia.org/wiki/Mean_squared_error).

### The corners of the grid

A grid wastes its corners because it is a box, and the cloud is round. A grid is a product of two lists, so its points always fill a rectangle. A cloud of independent bell-curve pairs is round. The rectangle's corners stick out of the circle, and the points there serve almost nobody.

The waste grows with the number of weights in a group. In three dimensions a cube has 8 corners, in four it has 16, and the share of a cube that lies inside its largest ball shrinks fast:

$$
\frac{\text{ball}}{\text{cube}}: \quad \frac{\pi}{4} \approx 79\% \ (2\text{D}), \qquad \frac{\pi}{6} \approx 52\% \ (3\text{D}),
$$

$$
\frac{\pi^2}{32} \approx 31\% \ (4\text{D}), \qquad \frac{\pi^4}{6144} \approx 1.6\% \ (8\text{D}).
$$

A codebook can take any shape, so it can put all its points where the weights are.

<details class="detour">
<summary>What about spheres that share the same center?</summary>

A round cloud suggests that layout: points on several spheres that share the same center. Store each group as two parts, its length (how far it is from the center) and its direction (where it points). The length gets a few levels of its own, and the direction is rounded to points spread over a sphere. This is called *gain-shape* quantization.

- **It matches a round cloud.** There are no corners to waste, and in many dimensions the lengths of bell-curve groups bunch up near one value, so a handful of lengths is enough.
- **It is used, though mostly outside weights.** The [Opus](https://en.wikipedia.org/wiki/Opus_(audio_format)) audio codec rounds the shape of each sound band with [pyramid vector quantization](https://en.wikipedia.org/wiki/Pyramid_vector_quantization). For the KV cache, [PolarQuant](https://arxiv.org/abs/2502.02617) rotates the keys at random, writes them in polar coordinates, and rounds only the angles, so it needs no scale or zero-point per block.
- **The costs:** decoding needs a little trigonometry or a table, and the direction's codebook still grows fast with the number of dimensions. Weight methods have mostly gone with lattices and codebooks instead, which reach the same round shape.

</details>

### Weights that move together

Rounding together pays most when weights move together. So far the weights were independent. When two weights tend to move together, the cloud of pairs stretches into a tilted ellipse, and a grid that follows the axes fits it badly. Drag the slider to make them move together, and compare:

<figure class="widget wide" id="tilted" data-widget="vq2d" data-scene="tilted">
  <figcaption><strong>Rounding pairs that move together.</strong> 1,500 pairs whose two weights are correlated, so the cloud is a tilted ellipse, rounded four ways side by side. The fitted grid uses each weight's own Lloyd levels. The turned grid first rotates the pair by 45 degrees with the 2 × 2 Hadamard matrix, fits the levels in the turned coordinates, and turns the grid back. "Bits moved" also splits the bits of the pair between the long and the short direction, whichever way rounds best. The codebook is fitted to the pairs. Zones are shaded, and errors measured on fresh pairs, as above.</figcaption>
  <div class="sx-controls">
    <label>Correlation <input type="range" min="0" max="95" step="5" value="80" data-k="rho"> <output data-o="rho"></output></label>
    <label>Bits per weight <input type="range" min="1" max="3" step="1" value="2" data-k="b"> <output data-o="b"></output></label>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vq" viewBox="0 0 640 300" role="img" aria-label="A tilted cloud of pairs of weights, rounded four ways, with zones shaded by how many pairs they get"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
</figure>

- **The fitted grid** wastes many points now. Its levels still fit each weight on its own, but the pairs lie along the diagonal, so two whole corners of the box stay empty. Slide the correlation down to zero and they fill up again.
- **The turned grid** uses every point again, because the 45-degree turn lines the grid up with the ellipse. Yet its error hardly moves. The turn makes one direction long and the other short, and the short one gets as many levels as the long one, most of them wasted on a thin sliver.
- **Moving the bits** fixes that: give the long direction more levels and the short one fewer, with the same total. The error drops most of the way to the codebook's. This is [transform coding](https://en.wikipedia.org/wiki/Transform_coding), the idea behind [JPEG](https://en.wikipedia.org/wiki/JPEG): rotate so that the energy[^energy] gathers in a few coordinates, then spend the bits there.
- **The codebook** still rounds best. It follows the ellipse without being told which way it points or how to split the bits.

Two caveats:

- **The tilt here is the easy one.** It lies exactly along the diagonal, which is the direction the 2 × 2 Hadamard matrix turns onto an axis. A real correlation can point anywhere, and only a rotation fitted to it, such as [PCA](https://en.wikipedia.org/wiki/Principal_component_analysis), lines up with it.
- **The earlier post rotated for the opposite reason.** PCA gathers energy into a few directions. The earlier post's rotation spread an outlier across its group, so that the group looks like a round bell cloud. That is the case of the first figure, where a grid's only losses are its corners and the shape of its zones. It is also why [QuIP#](#quip-a-lattice-after-a-rotation) rotates first and then rounds each group of 8 weights to the [E8 lattice](https://en.wikipedia.org/wiki/E8_lattice), a codebook made for a round cloud.

[^energy]: *Energy* is a word from [signal processing](https://en.wikipedia.org/wiki/Energy_(signal_processing)): a signal's energy is the sum of its squared values. For a group of weights, it is $w_1^2 + w_2^2 + \dots$, the squared length of the group's point. [Part 2](/posts/202612131315-making-room-for-outliers/#rotations) called this the row's total size. A rotation keeps the total and only moves it between coordinates ([Parseval's theorem](https://en.wikipedia.org/wiki/Parseval%27s_theorem) says the same for the Fourier transform). The name comes from physics, where the power of an electrical signal grows with the square of its voltage.

### Three weights that move together

Groups of three show more corners. Here 700 groups of three weights move together along the diagonal $(1, 1, 1)$, with heavy tails along it, so a few groups reach far out. Both ways of rounding get 64 points: 6 bits for each group, 2 bits per weight.

- **One weight at a time,** each weight gets 4 levels fitted by Lloyd's algorithm: the gold ticks on the axes, close together near zero and wide apart in the tails. Their grid has $4 \times 4 \times 4 = 64$ points.
- **All three at once,** k-means fits 64 points to the groups.

<figure class="widget wide" id="three" data-widget="vq3d">
  <figcaption><strong>Rounding groups of three.</strong> Each blue dot is a group of three weights, drawn as a point in 3D. Gold points are where a group can be stored, and the hollow ones get under a quarter of a fair share of groups. As above, each way is fitted on 3,000 groups and measured on 3,000 fresh ones. Drag to turn the view.</figcaption>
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

Bigger groups gain more, but the codebook grows exponentially with the group. At 2 bits per weight, a group of $d$ weights needs $2^{2d} = 4^d$ points: 16 for pairs, 256 for groups of four, 65,536 for groups of eight.

<figure class="widget wide" id="vqsurf" data-widget="vqsurf">
  <figcaption><strong>What bigger groups buy, and what they cost.</strong> Rounding error at 2 bits per weight, for groups of 1 to 4 weights and a correlation from 0 to 0.9 between the weights of a group. Each of the 24 cells fits its own codebook in your browser, so the surface fills in over a few seconds. Drag to turn the view. The table shows how the codebook grows and how long fitting it took here; groups of 8 are too slow to fit here, so their time is estimated from groups of 4, with 256 times as many points, each twice as long.</figcaption>
  <div class="sx-controls">
    <button data-act="spin" aria-pressed="false">spin</button>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vq3" viewBox="0 0 640 400" role="img" aria-label="Two surfaces of rounding error over group size and correlation: a flat one for rounding one weight at a time, and one that drops for rounding the group at once"></svg>
  <table class="sx-stat"></table>
  <p class="sx-note sx-readout" aria-live="polite">&nbsp;</p>
  <p class="sx-note">Each codebook is fitted on 2,000 groups and measured on 2,000 fresh ones, so that a big codebook cannot simply memorize the groups it was fitted to.</p>
</figure>

- **The gain grows with the group,** and much faster when the weights move together. Along the edge where the correlation is 0, a group of four gains only a little.
- **Rounding gets slow.** Finding the nearest of $4^d$ points means checking all of them, for every group. That cost is paid once, when the model is quantized, so it is affordable.
- **Reading back gets expensive once the table outgrows the cache.** Decoding a group is one look-up in the codebook, and a model decodes its weights again for every word it writes. A small table, like the earlier post's 64-byte codebook, sits in the fastest memory next to the arithmetic, the [cache](https://en.wikipedia.org/wiki/CPU_cache). A codebook of 65,536 points of 8 numbers takes 1 MiB in 16-bit numbers. Once a table no longer fits in the cache, every look-up becomes a trip further out. As a rough guide on a CPU, the fastest cache answers in about a nanosecond, and main memory in about 100.

## What real methods do

Methods that quantize large language models to 2–4 bits sit at different points of this trade-off:

| Method | Rounds | Codebook | How it keeps the cost down |
| --- | --- | --- | --- |
| [NF4](#nf4-fixed-levels-at-a-bell-curves-quantiles) | One weight at a time | 16 levels at the quantiles of a bell curve, shared, with a scale per block | One tiny table for everything, like step 3 of the earlier post |
| [SqueezeLLM](#squeezellm-levels-fitted-to-each-row) | One weight at a time | Levels fitted per row, with the weights that matter most pulling hardest | Still scalar; keeps a few outliers aside, stored exactly |
| [HQQ](#hqq-sliding-the-grid-with-no-sample-inputs) | One weight at a time | An even grid per group, slid to fit the weights | Needs no sample inputs; tunes only the zero-point, in minutes |
| [GPTVQ](#gptvq-codebooks-with-gptqs-error-fixes) | Small groups | Codebooks fitted to blocks of the matrix | Rounds a few columns at a time and nudges the rest, as GPTQ does |
| [QuIP#](#quip-a-lattice-after-a-rotation) | Groups of 8 | Points of the [E8 lattice](https://en.wikipedia.org/wiki/E8_lattice), the densest packing of balls in 8D | A random Hadamard rotation first; 65,536 points rebuilt from a table of 256 by flipping signs |
| [AQLM](#aqlm-sums-of-small-codebooks) | Groups, typically of 8 | Each group is the sum of entries from a few learned codebooks | Additive codes: several small tables add up to a huge codebook |
| QTIP | Long sequences | A trellis: neighboring weights share bits of their codes | Codes are computed from the bits, with a tiny table or none, even for groups of hundreds of weights; part 4 covers it |

Each method gets its own section below, in the order of the table.

### NF4: fixed levels at a bell curve's quantiles

NF4 rounds one weight at a time, with one small table for the whole model. Its 16 levels sit at the [quantiles](https://en.wikipedia.org/wiki/Quantile) of a bell curve, so each level holds about the same share of the weights.[^bell] Each block of 64 weights is first divided by its largest weight in absolute value, so the same 16 levels fit every block. Nothing is fitted to the model, which makes NF4 fast to apply. It is the format that [QLoRA](https://arxiv.org/abs/2305.14314) trains its adapters on, and the same idea as the shared codebook in [step 3](/posts/202611211800-how-a-weight-fits-in-4-bits/#step-3-one-codebook-for-every-group) of the earlier post.

[^bell]: This works when each block's weights follow a bell curve centered at zero. [QLoRA](https://arxiv.org/abs/2305.14314) builds NF4 on that shape, because trained weights usually have it. Dividing by the largest weight sets only the width of the curve; the shape stays as it is. In a block with heavier tails or two bumps, some levels sit where few weights are, and NF4 has no way to move them. SqueezeLLM, next, fits the levels to each row instead.

<figure class="widget wide" id="vm-nf4" data-widget="vqmethods" data-method="nf4">
  <figcaption><strong>NF4.</strong> One block of 64 made-up weights, divided by its largest, and NF4's 16 levels (gold) next to 16 even levels (gray). The rounding error of each is below.</figcaption>
  <div class="sx-controls">
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vqm" viewBox="0 0 640 280" role="img" aria-label="One block of weights over NF4's levels and over even levels"></svg>
</figure>

### SqueezeLLM: levels fitted to each row

[SqueezeLLM](https://arxiv.org/abs/2306.07629) also rounds one weight at a time, but fits the levels to each row. It runs k-means on each row's weights, in one dimension. Each weight pulls on the levels as hard as its *sensitivity*: an estimate of how much the model's output changes when that weight moves.[^fisher] A few extreme or very sensitive weights, under 1% of them, are kept aside in full precision, in a small [sparse matrix](https://en.wikipedia.org/wiki/Sparse_matrix). That keeps them from stretching the levels for everyone else.

[^fisher]: SqueezeLLM estimates sensitivity from the [Fisher information](https://en.wikipedia.org/wiki/Fisher_information): for each weight, the average squared gradient of the loss over the calibration samples.

<figure class="widget wide" id="vm-squeeze" data-widget="vqmethods" data-method="squeeze">
  <figcaption><strong>SqueezeLLM.</strong> One row of made-up weights. A dot's size is its sensitivity. The gold levels are fitted by k-means with each weight counting as much as its sensitivity; the two red weights are kept aside in full precision.</figcaption>
  <div class="sx-controls">
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vqm" viewBox="0 0 640 280" role="img" aria-label="One row of weights, sized by sensitivity, with levels fitted to them and two outliers kept aside"></svg>
</figure>

### HQQ: sliding the grid, with no sample inputs

Rounding can work without any sample inputs. SqueezeLLM above, GPTVQ below and the [scaling tricks](/posts/202612131315-making-room-for-outliers/#scaling-tricks) of part 2 need calibration data; [HQQ](https://mobiusml.github.io/hqq_blog/) (Half-Quadratic Quantization) fits the rounding to the weights alone. That has two benefits. It is fast: a few minutes for [Llama-2-70B](https://arxiv.org/abs/2307.09288), over 50 times faster than GPTQ, by its authors' count. And it cannot fit itself too closely to a calibration set, because there is none.

What does it fit, then? HQQ keeps the usual asymmetric format: a step $s$ and a zero-point $z$ per group, so a weight is stored as $\mathrm{round}(w/s + z)$ and read back as $(q - z)\,s$, where $q$ is the stored whole number. It sets the step from the group's smallest and largest weight and keeps it fixed. Then it tunes **only the zero-point**, which slides the grid of levels left or right. So HQQ, like NF4 and SqueezeLLM above, decides where the levels go, one weight at a time.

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

#### How does it fare?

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

[^hqqshrink]: This figure works with weights the size of a real model's (spread 0.02) and draws them in units of their spread. At that size HQQ's shrink step sets every error to zero, so each update of the zero-point is the plain average.

So why use HQQ? Because it gets close to the calibrated methods with none of their cost. On Llama-2-7B at 4 bits with groups of 64, its authors report a [Wikitext-2](https://arxiv.org/abs/1609.07843) [perplexity](https://en.wikipedia.org/wiki/Perplexity) of 5.30 (lower is better), next to 5.28 for AWQ and 5.38 for GPTQ. At 3 bits with groups of 64, HQQ reports 5.82 and GPTQ 6.10.

### GPTVQ: codebooks with GPTQ's error fixes

[GPTVQ](https://arxiv.org/abs/2402.15319) rounds small groups to fitted codebooks, and fixes errors as it goes. It borrows the method of [GPTQ](https://arxiv.org/abs/2210.17323)[^gptq-earlier]: round a layer's weights a few columns at a time, and nudge the columns not yet rounded to make up for each error. GPTQ rounds one column at a time, to a grid. GPTVQ rounds two or four columns at a time, each row's few weights as one point, to a codebook fitted to that block of the matrix. Press next step to walk through it.

[^gptq-earlier]: The earlier post used GPTQ to round SmolLM2, in its section [Rounding smarter: GPTQ](/posts/202611211800-how-a-weight-fits-in-4-bits/#rounding-smarter-gptq).

<figure class="widget wide" id="vm-gptvq" data-widget="vqmethods" data-method="gptvq">
  <figcaption><strong>GPTVQ.</strong> A made-up layer of 64 rows and 12 columns, rounded two columns at a time, run step by step in your browser. Right: each row's pair of weights in the current two columns, as points, with the pair's 2D codebook of 16 points (2 bits per weight) in gold. Each step pushes its error into the columns still waiting, so their colors and points move.</figcaption>
  <div class="sx-controls">
    <button data-act="step">next step</button>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vqm" viewBox="0 0 640 316" role="img" aria-label="A weight matrix rounded two columns at a time, with each row's pair of weights as a point and a 2D codebook"></svg>
</figure>

### QuIP#: a lattice after a rotation

[QuIP#](https://arxiv.org/abs/2402.04396) rounds groups of 8 to a lattice. It first applies a random Hadamard rotation, as [part 2](/posts/202612131315-making-room-for-outliers/#rotations) showed, which spreads outliers and makes groups of 8 weights look like one round cloud. Then it rounds each group to the nearest point of the [E8 lattice](https://en.wikipedia.org/wiki/E8_lattice), the densest way to pack equal balls in 8 dimensions. Lattice points sit in a fixed, regular pattern, so they need no fitting. Its codebook, E8P, has 65,536 points but stores only 256 of them: the rest come from flipping signs and a small shift.

<figure class="widget wide" id="vm-quipsharp" data-widget="vqmethods" data-method="quipsharp">
  <figcaption><strong>QuIP#.</strong> Two smaller cousins of the E8 lattice: the hexagonal lattice in 2D and the <a href="https://en.wikipedia.org/wiki/Close-packing_of_equal_spheres">face-centered cubic</a> lattice in 3D, with made-up groups of weights rounded to them. The gray circles and spheres, each half as wide as the distance between neighbors, touch and never overlap: that is the packing these lattices are known for.</figcaption>
  <div class="sx-controls">
    <span class="sx-seg" role="group" aria-label="View"><button data-dim="2" aria-pressed="true">2D</button><button data-dim="3" aria-pressed="false">3D</button></span>
    <button data-k="balls" aria-pressed="true">circles and spheres</button>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vqm" viewBox="0 0 640 280" role="img" aria-label="Pairs of weights rounded to a hexagonal lattice"></svg>
</figure>

### AQLM: sums of small codebooks

[AQLM](https://arxiv.org/abs/2401.06118) (Additive Quantization of Language Models) stores each group of 8 weights as a sum. It picks one point from each of a few codebooks and adds them. Two codebooks of 256 points give 256 × 256 = 65,536 possible sums from only 512 stored points. AQLM fits the codebooks and each group's choices together, layer by layer, and then fine-tunes each block of the model. Its 2-bit models use groups of 8 with either one codebook of 65,536 points or two codebooks of 256.

<figure class="widget wide" id="vm-aqlm" data-widget="vqmethods" data-method="aqlm">
  <figcaption><strong>AQLM.</strong> Two made-up codebooks of 4 points each (blue and purple) give 4 × 4 = 16 sums (gold) from 8 stored points. Each purple line adds a point of codebook 2 to a point of codebook 1 (hollow blue). A pair of weights then rounds to the nearest sum. Press play to watch the sums being built.</figcaption>
  <div class="sx-controls">
    <button data-act="play" aria-pressed="false">▶ play</button>
    <button data-act="new">new weights</button>
  </div>
  <svg class="sx-vqm" viewBox="0 0 640 280" role="img" aria-label="Two small codebooks and the sixteen sums they make"></svg>
</figure>

The pattern: the closer a method gets to rounding large groups together, the more of its design goes into a codebook that is huge in effect but small in memory and quick to decode.

## What it adds up to

- **A codebook puts its points where the weights are.** It gains through shape, space filling and memory: a little on independent weights, a lot on weights that move together. But it grows as $4^d$.[^madeup]
- **Some methods still round one weight at a time, with better levels.** NF4 uses fixed levels for a bell curve, SqueezeLLM fits levels to each row, and HQQ slides an even grid with no sample inputs. HQQ comes close to AWQ at 4 bits and does better than GPTQ at 3 bits.
- **The others round groups and keep the codebook small:** small fitted codebooks with GPTQ's error fixes (GPTVQ), a lattice rebuilt from a few points (QuIP#), or sums of small codebooks (AQLM).

[^madeup]: The figures in this part use made-up weights, drawn from bell curves with outliers and correlations set by hand. Nothing in this series was measured on SmolLM2 or any other model; the numbers from real models are the papers' own, as cited.

Next, part 4 drops the table entirely with a trellis, and looks at the 4-bit floats of new GPUs and at the KV cache.
