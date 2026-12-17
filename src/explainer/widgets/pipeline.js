import { $, sv, svgLine, svgText } from '../core/dom.js';
import { choice } from '../core/controls.js';

// How a model is rounded: layer by layer, row by row inside a layer, group by group inside a row. Laid out after a
// whiteboard sketch: sample inputs (the calibration data) flow in from the left through three layers; the black arrows
// between layers are one layer's outputs and the next layer's inputs (its activations). Under each layer, a bracket marks
// where those inputs are intercepted, and a curved arrow carries them back up to round that layer. Each layer is drawn as
// a small weight matrix of R rows, each cut into G groups; a group lights up while its step is set and its weights rounded.
// Two scans: one group at a time (to read), or the way a GPU runs GPTQ: one column of groups at a time, across every row
// at once. Layers go in order either way, because each layer's inputs come out of the layers already rounded.
const L = 3, R = 4, G = 3, N = L * R * G, LX = [132, 252, 372], LW = 70, TOP = 58, BOT = 222, SLANT = 14, ROWS = [104, 136, 168];
const V0 = 0.07, V1 = 0.74;                              // the part of a layer's height that holds its grid of groups
const PALE = 'color-mix(in srgb, var(--muted) 14%, var(--bg))', DONE = 'color-mix(in srgb, var(--sx-gold) 40%, var(--bg))';

// The scan's ticks: each tick is the list of [layer, row, group] cells rounded in it.
const ticks = (mode) => {
  const out = [];
  for (let l = 0; l < L; l++) {
    if (mode === 'seq') for (let r = 0; r < R; r++) for (let g = 0; g < G; g++) out.push([[l, r, g]]);
    else for (let g = 0; g < G; g++) out.push([...Array(R)].map((_, r) => [l, r, g]));
  }
  return out;
};

const intercept = (l) => (l === 0
  ? 'Layer 1\'s inputs are intercepted first, straight from the samples. '
  : `Layer ${l + 1}'s inputs are intercepted first; they come out of the rounded layer${l > 1 ? 's' : ''} before it, errors and all. `);

const say = (mode, list, t) => {
  if (t === 0) return `Start: a trained model in 16-bit numbers, and a few hundred sample inputs, the calibration data. Each layer here has ${R} rows of ${G} groups; a real layer in SmolLM2-135M has 576 rows of 9 groups of 64.`;
  if (t > list.length) return mode === 'seq'
    ? `Done: ${N} steps, one for each group, found one after another. Switch to "As on a GPU" to see the order a GPU uses.`
    : `Done in ${list.length} ticks instead of ${N}, with the same ${N} steps. Layers still go in order, because each layer's inputs come out of the rounded layers before it. With plain rounding, nothing ties one group to another, so a GPU can round all of a layer's groups at once.`;
  const [l, r, g] = list[t - 1][0], first = mode === 'seq' ? r === 0 && g === 0 : g === 0, lead = first ? intercept(l) : '';
  if (mode === 'seq') return `${lead}Layer ${l + 1}, row ${r + 1}, group ${g + 1}: set this group's step from its own largest weight, and round its weights.`;
  return `${lead}Layer ${l + 1}, group ${g + 1} of every row at once: each row still gets its own step for this group, and the GPU finds them together.${l === 0 && g === 0 ? ' GPTQ goes left to right because it passes each group\'s rounding error on to the weights not yet rounded.' : ''}`;
};

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), prev = $(fig, '[data-act=prev]'), next = $(fig, '[data-act=next]'), play = $(fig, '[data-act=play]');
  let t = 0, timer = 0;
  const stop = () => { clearInterval(timer); timer = 0; play.textContent = '▶ play'; };
  const mode = choice(fig, 'scan', () => { stop(); list = ticks(mode.value); t = 0; draw(); });
  let list = ticks(mode.value);
  const arrow = (x1, y, x2, color, w = 1.4) => [svgLine(x1, y, x2 - 5, y, '', `stroke:${color};stroke-width:${w}`), sv('path', { d: `M${x2 - 6},${y - 4}l6,4l-6,4z` }, `fill:${color}`)];
  // A point on layer i's panel, which is seen at an angle: u runs left to right, v top to bottom, both from 0 to 1.
  const at = (i, u, v) => { const top = TOP + SLANT * u, bot = BOT - SLANT * u; return [LX[i] + LW * u, top + (bot - top) * v]; };
  const quad = (i, u0, u1, v0, v1) => [at(i, u0, v0), at(i, u1, v0), at(i, u1, v1), at(i, u0, v1)].map(([x, y], j) => `${j ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ' Z';
  const key = (l, r, g) => `${l},${r},${g}`;
  const draw = () => {
    // Which cells are rounded, and which are being rounded in this tick.
    const done = new Set(), now = new Set();
    list.slice(0, t > list.length ? list.length : Math.max(0, t - 1)).forEach((cells) => cells.forEach((c) => done.add(key(...c))));
    if (t >= 1 && t <= list.length) list[t - 1].forEach((c) => now.add(key(...c)));
    const cur = t === 0 ? -1 : t > list.length ? L : list[t - 1][0][0];
    const kids = [];
    // Sample inputs come in from the left.
    [['Sample data 1', ROWS[0]], ['Sample data 2', ROWS[2]]].forEach(([s, y]) => {
      kids.push(svgText(8, y - 7, s, 'start', 'lbl rowname'), ...arrow(8, y, LX[0] - 3, 'var(--sx-blue)', 1.8));
    });
    kids.push(svgText(50, 200, '⋮', 'middle', 'lbl val'));
    // The three layers, as panels seen at an angle, each holding a grid of rows and groups.
    for (let i = 0; i < L; i++) {
      const x = LX[i], layerDone = i < cur, layerNow = i === cur;
      const stroke = layerDone || layerNow ? 'var(--sx-gold)' : 'var(--sx-green)';
      kids.push(sv('path', { d: `M${x},${TOP} L${x + LW},${TOP + SLANT} L${x + LW},${BOT - SLANT} L${x},${BOT} Z` }, `fill:var(--bg);stroke:${stroke};stroke-width:${layerNow ? 3 : 2};stroke-linejoin:round`));
      for (let r = 0; r < R; r++) for (let g = 0; g < G; g++) {
        const k = key(i, r, g), isNow = now.has(k), pad = 0.06;
        const u0 = (g + pad) / G, u1 = (g + 1 - pad) / G, v0 = V0 + (V1 - V0) * (r + pad * 2) / R, v1 = V0 + (V1 - V0) * (r + 1 - pad * 2) / R;
        const fill = isNow ? 'var(--sx-gold)' : done.has(k) ? DONE : PALE;
        kids.push(sv('path', { d: quad(i, u0, u1, v0, v1) }, `fill:${fill};stroke:${isNow ? 'var(--text)' : 'none'};stroke-width:1.4`));
      }
      kids.push(svgText(x + 2, TOP - 8, `Layer ${i + 1}`, 'start', 'lbl rowname'),
        svgText(x + LW / 2, at(i, 0.5, 0.88)[1] + 4, layerDone ? '4-bit' : layerNow ? 'rounding' : '16-bit', 'middle'));
      // Black arrows out of the layer: its outputs, the next layer's inputs.
      const end = i < L - 1 ? LX[i + 1] - 3 : x + LW + 30;
      ROWS.forEach((y) => kids.push(...arrow(x + LW + 4, y, end, 'var(--text)')));
    }
    kids.push(svgText(8, 30, '3 layers in one model', 'start', 'lbl val'));
    // A key to the grid.
    const KX = 476, KY = 26;
    kids.push(svgText(KX, KY, 'In each layer:', 'start', 'lbl val'),
      svgText(KX, KY + 15, `${R} rows, each cut into`, 'start'), svgText(KX, KY + 30, `${G} groups; each group gets`, 'start'), svgText(KX, KY + 45, 'its own step.', 'start'));
    [[PALE, '16-bit, not rounded yet'], ['var(--sx-gold)', 'being rounded now'], [DONE, 'rounded to 4 bits']].forEach(([fill, s], j) => {
      const y = KY + 70 + j * 20;
      kids.push(sv('rect', { x: KX, y: y - 11, width: 18, height: 14, rx: 2 }, `fill:${fill};stroke:${j === 1 ? 'var(--text)' : 'none'};stroke-width:1.4`), svgText(KX + 26, y, s, 'start'));
    });
    // What the black arrows are.
    kids.push(svgText(476, 196, 'Black arrows: outputs of', 'start', 'lbl val'), svgText(476, 210, 'one layer, inputs', 'start'), svgText(476, 224, '("activations") of the next.', 'start'));
    // Intercept the inputs of each layer, and use them to round that layer.
    kids.push(svgText(8, 268, 'Intercept', 'start', 'lbl rowname'));
    const spans = [[LX[0] - 34, LX[0] - 4], [LX[0] + LW + 4, LX[1] - 4], [LX[1] + LW + 4, LX[2] - 4]];
    spans.forEach(([a, b], i) => {
      const on = i === cur, col = on ? 'var(--sx-blue)' : 'color-mix(in srgb, var(--sx-blue) 35%, var(--bg))', w = on ? 2.2 : 1.4, cx = (a + b) / 2;
      kids.push(sv('path', { d: `M${a},236 v10 H${b} v-10 M${cx},246 v8` }, `fill:none;stroke:${col};stroke-width:${w}`),
        svgText(cx, 268, i === 0 ? 'here…' : i === 1 ? '…here, and…' : '…here.', 'middle', on ? 'lbl val' : 'lbl'));
      // A curved arrow from the intercepted inputs back up into the layer they round.
      const [tx, by] = at(i, 32 / LW, 1), ty = by + 4;
      kids.push(sv('path', { d: `M${cx + 4},276 C${cx + 14},300 ${tx + 30},298 ${tx},${ty + 2}` }, `fill:none;stroke:${col};stroke-width:${w}`),
        sv('path', { d: `M${tx},${ty} l-4.5,8 l9,0 z`, transform: `rotate(-20 ${tx} ${ty})` }, `fill:${col}`),
        svgText(cx + 40, 314, 'used to quantize', 'middle', 'lbl', on ? 'fill:var(--sx-blue)' : 'opacity:.55'));
    });
    kids.push(svgText(556, 268, `${done.size + now.size} of ${N} steps found`, 'middle', 'lbl val'));
    svg.replaceChildren(...kids);
    note.textContent = say(mode.value, list, t);
    prev.disabled = t === 0; next.disabled = t > list.length;
  };
  const go = (s) => { t = Math.max(0, Math.min(list.length + 1, s)); draw(); };
  prev.addEventListener('click', () => { stop(); go(t - 1); });
  next.addEventListener('click', () => { stop(); go(t + 1); });
  play.addEventListener('click', () => {
    if (timer) { stop(); return; }
    play.textContent = '❚❚ pause'; if (t > list.length) go(0);
    timer = setInterval(() => { if (t > list.length) { stop(); return; } go(t + 1); }, mode.value === 'seq' ? 450 : 1200);
  });
  draw();
};
