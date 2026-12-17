import { choice, reseedable } from '../core/controls.js';
import { $, focusable, sv, svgLine, svgText } from '../core/dom.js';
import { gauss, rng } from '../core/random.js';
import { fillTable } from '../core/table.js';

// What "channels" and "filters" are in a convolution layer, and why each filter gets its own scale. The top shows a small
// picture with 3 input channels (red, green, blue), 4 filters of 3 x 3 x 3 weights, and the 4 output channels they make, all
// drawn as heatmaps of their actual numbers. Slice c of every filter sits in the row of input channel c, the channel it is
// applied to. The filters are drawn as rounded in the chosen mode, and the outputs are computed with those rounded weights,
// so a filter that rounds to zero leaves a blank output channel. The bottom puts each filter's 27 weights on a number line.
// Hovering or tapping a filter, an output, a number line or a table row highlights everything that belongs to that filter.
const C = 3, N = 6, K = 3, M = N - K + 1;               // input channels, picture size, filter size, output size
const SIZE = [1, .3, .06, .015];                        // typical weight of each filter: they differ a lot, as in real models
const LV = 7;                                           // 4 bits, symmetric: levels -7..7
const INCOL = ['var(--pc7)', 'var(--pc5)', 'var(--pc0)'], INNAME = ['R', 'G', 'B'];
const FCOL = ['var(--pc6)', 'var(--pc3)', 'var(--pc4)', 'var(--pc2)'];   // filter f and the output channel it makes share a colour
// A heatmap cell: positive values in the item's own colour, negative ones in grey, stronger for larger magnitudes.
const shade = (v, max, col) => {
  const p = max > 0 ? Math.min(100, Math.abs(v) / max * 100) : 0;
  return `fill:color-mix(in srgb, ${v >= 0 ? col : 'var(--muted)'} ${p.toFixed(0)}%, var(--bg))`;
};

export default (fig) => {
  const svg = $(fig, 'svg'), tab = $(fig, '.sx-stat'), note = $(fig, '.sx-readout');
  let W = [], X = [], pinned = null, hover = null;
  const seed = reseedable(fig, 8, () => { make(); draw(); });
  const mode = choice(fig, 'sc', () => draw());
  const make = () => {
    const r = rng(seed());
    W = SIZE.map((s) => Array.from({ length: C }, () => Array.from({ length: K * K }, () => gauss(r) * s)));
    X = Array.from({ length: C }, () => {                // a smooth picture: a few soft blobs per channel, values 0 to 1
      const blobs = Array.from({ length: 3 }, () => [r() * N, r() * N, .7 + r() * 1.5, .4 + r() * .6]);
      const img = Array.from({ length: N * N }, (_, k) => blobs.reduce((a, [bx, by, w, h]) => a + h * Math.exp(-(((k % N) - bx) ** 2 + (Math.floor(k / N) - by) ** 2) / (2 * w * w)), 0));
      const hi = Math.max(...img); return img.map((v) => v / hi);
    });
  };
  const stepOf = (f) => (mode.value === 'layer' ? Math.max(...W.flat(2).map(Math.abs)) : Math.max(...W[f].flat().map(Math.abs))) / LV;
  const roundF = (f) => { const st = stepOf(f); return W[f].map((s) => s.map((x) => Math.max(-LV, Math.min(LV, Math.round(x / st))) * st)); };
  const conv = (w) => Array.from({ length: M * M }, (_, k) => {          // one output channel: slide the filter over the picture
    const ox = k % M, oy = Math.floor(k / M); let a = 0;
    for (let c = 0; c < C; c++) for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) a += w[c][i * K + j] * X[c][(oy + i) * N + ox + j];
    return a;
  });
  const grid = (x, y, n, cell, vals, max, col, frame) => {               // an n x n heatmap with a coloured frame
    const g = vals.map((v, k) => sv('rect', { x: x + (k % n) * cell, y: y + Math.floor(k / n) * cell, width: cell, height: cell }, `${shade(v, max, col)};stroke:var(--bg);stroke-width:.6`));
    g.push(sv('rect', { x, y, width: n * cell, height: n * cell, fill: 'none' }, `stroke:${frame};stroke-width:1.4`));
    return g;
  };
  const group = (f, kids) => { const g = sv('g', { 'data-f': f, class: 'sx-conv-f' }, 'cursor:pointer;transition:opacity .15s'); g.append(...kids); return g; };
  const highlight = () => {
    const on = hover ?? pinned;
    svg.querySelectorAll('[data-f]').forEach((e) => { e.style.opacity = on == null || +e.dataset.f === on ? '1' : '.2'; });
    [...tab.querySelectorAll('tr')].slice(1).forEach((tr, f) => {
      tr.style.opacity = on == null || f === on ? '1' : '.35';
      tr.style.outline = on === f ? `2px solid ${FCOL[f]}` : '';
    });
  };
  const draw = () => {
    const Q = W.map((_, f) => roundF(f)), out = Q.map(conv), full = W.map(conv);
    const kids = [svgText(10, 16, 'A convolution layer: 3 input channels in, one output channel per filter', 'start', 'lbl rowname')];
    // input: three 6 x 6 pictures, one per channel
    const ROW = [52, 110, 168], IX = 30, IC = 8;
    kids.push(svgText(IX + 24, 44, 'input', 'middle'));
    ROW.forEach((y, c) => {
      kids.push(...grid(IX, y, N, IC, X[c], 1, INCOL[c], INCOL[c]));
      kids.push(svgText(IX - 6, y + 28, INNAME[c], 'end', 'lbl', `fill:${INCOL[c]};font-weight:bold`));
    });
    // filters: column f, slice c in the row of input channel c
    const FX = (f) => 112 + f * 62, FC = 11, FS = K * FC;
    kids.push(svgText(FX(0) + 108, 30, '4 filters, each 3 × 3 × 3: one 3 × 3 slice per input channel', 'middle'));
    W.forEach((_, f) => {
      const mx = Math.max(...W[f].flat().map(Math.abs));
      const g = [sv('rect', { x: FX(f) - 8, y: 38, width: FS + 16, height: 186, rx: 4, fill: 'transparent' }, `stroke:${FCOL[f]};stroke-width:1.2;stroke-dasharray:3 2`)];
      g.push(svgText(FX(f) + FS / 2, 52, `filter ${f + 1}`, 'middle', 'lbl', `fill:${FCOL[f]};font-weight:bold`));
      ROW.forEach((y, c) => g.push(...grid(FX(f), y + 24 - FS / 2 + 4, K, FC, Q[f][c], mx, FCOL[f], INCOL[c])));
      kids.push(group(f, g));
    });
    // outputs: one 4 x 4 channel per filter, in that filter's colour
    const OX = 412, OC = 9, OY = (f) => 46 + f * 46;
    kids.push(svgLine(FX(3) + FS + 14, 134, OX - 12, 134, '', 'stroke:var(--muted);stroke-width:1.5'), sv('path', { d: `M${OX - 12},130l6,4l-6,4z` }, 'fill:var(--muted)'));
    kids.push(svgText(OX + 18, 38, 'output', 'middle'));
    out.forEach((o, f) => {
      const mx = Math.max(...full[f].map(Math.abs));
      kids.push(group(f, [sv('rect', { x: OX - 4, y: OY(f) - 4, width: 190, height: M * OC + 8, fill: 'transparent' }), ...grid(OX, OY(f), M, OC, o, mx, FCOL[f], FCOL[f]),
        svgText(OX + M * OC + 10, OY(f) + 14, `channel ${f + 1}`, 'start', 'lbl', `fill:${FCOL[f]};font-weight:bold`),
        svgText(OX + M * OC + 10, OY(f) + 28, `made by filter ${f + 1}`, 'start')]));
    });
    // the number lines
    const y0 = 262, XL = (v, f) => 330 + v / (mode.value === 'layer' ? SIZE[0] : SIZE[f]) / 3.2 * 280, errs = [];
    kids.push(svgText(10, y0 - 12, mode.value === 'layer' ? 'Each filter\'s 27 weights, one step for the whole layer (ticks: the levels)' : 'Each filter\'s 27 weights, one step per filter (each row zoomed to its own size)', 'start', 'lbl rowname'));
    W.forEach((w3, f) => {
      const w = w3.flat(), q = Q[f].flat(), y = y0 + f * 40, st = stepOf(f), zero = q.filter((v) => v === 0).length;
      const g = [sv('rect', { x: 4, y: y - 6, width: 630, height: 36, fill: 'transparent' }), svgText(10, y + 14, `filter ${f + 1}`, 'start', 'lbl', `fill:${FCOL[f]};font-weight:bold`)];
      for (let k = -LV; k <= LV; k++) { const xx = XL(k * st, f); if (xx > 70 && xx < 620) g.push(svgLine(xx, y, xx, y + 24, '', `stroke:${FCOL[f]};opacity:.45`)); }
      w.forEach((x, i) => {
        const xx = Math.max(70, Math.min(620, XL(x, f))), lost = q[i] === 0 && x !== 0;      // hollow: rounded to zero
        g.push(sv('circle', { cx: xx, cy: y + 6 + (i % 3) * 6, r: 2.6 }, lost ? `fill:var(--bg);stroke:${FCOL[f]};stroke-width:1.2` : `fill:${FCOL[f]};opacity:.85`));
      });
      kids.push(group(f, g));
      const e = Math.sqrt(w.reduce((a, x, i) => a + (x - q[i]) ** 2, 0) / w.reduce((a, x) => a + x * x, 0));
      errs.push({ e, zero });
    });
    svg.replaceChildren(...kids);
    focusable(svg, '.sx-conv-f', (e) => `filter ${+e.dataset.f + 1}`);
    fillTable(tab, [['Filter', 'Typical weight', 'Weights rounded to zero', 'Rounding error'], ...W.map((w, f) => [`filter ${f + 1}`, SIZE[f].toString(), `${errs[f].zero} of 27`, `${(errs[f].e * 100).toFixed(0)}%`])], { heat: true });
    [...tab.querySelectorAll('tr')].slice(1).forEach((tr, f) => {
      tr.style.cursor = 'pointer';
      tr.firstChild.style.color = FCOL[f];
      tr.addEventListener('pointerenter', () => { hover = f; highlight(); });
      tr.addEventListener('pointerleave', () => { hover = null; highlight(); });
      tr.addEventListener('click', () => { pinned = pinned === f ? null : f; highlight(); });
    });
    const lost = errs.filter((x) => x.zero > 20).length;
    note.textContent = mode.value === 'layer'
      ? `One step for the layer is set by filter 1, the largest. ${lost ? `${lost} of the 4 filters lose most of their weights to zero (hollow dots), so their output channels are nearly blank.` : 'The small filters lose many weights to zero.'}`
      : 'One step per filter: each filter\'s levels fit its own size, so even the smallest filter keeps its shape, and so does its output channel. Storing 4 steps instead of 1 costs almost nothing.';
    highlight();
  };
  const fOf = (ev) => { const g = ev.target.closest?.('[data-f]'); return g ? +g.dataset.f : null; };
  svg.addEventListener('pointerover', (ev) => { const f = fOf(ev); if (f !== hover) { hover = f; highlight(); } });
  svg.addEventListener('pointerleave', () => { hover = null; highlight(); });
  svg.addEventListener('click', (ev) => { const f = fOf(ev); pinned = f === pinned ? null : f; highlight(); });
  make(); draw();
};
