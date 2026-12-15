import { choice, reseedable } from '../core/controls.js';
import { $, sv, svgLine, svgText } from '../core/dom.js';
import { gauss, rng } from '../core/random.js';
import { fillTable } from '../core/table.js';

// What "channels" and "filters" are in a convolution layer, and why each filter gets its own scale. The top shows a picture
// with 3 input channels (red, green, blue) and 4 filters; each filter is a 3 x 3 x 3 block of weights that slides over the
// picture and makes one output channel. The bottom puts each filter's 27 weights on a number line, rounded to 4 bits with
// one step for the whole layer or one step per filter. The filters' sizes differ a lot, as they do in real models.
const F = 4, SIZE = [1, .3, .06, .015], COLORS = ['var(--sx-red)', 'var(--sx-green)', 'var(--sx-blue)'], FCOL = ['var(--sx-gold)', 'var(--sx-purple)', 'var(--sx-blue)', 'var(--sx-red)'];
const LV = 7;                                           // 4 bits, symmetric: levels -7..7

export default (fig) => {
  const svg = $(fig, 'svg'), tab = $(fig, '.sx-stat'), note = $(fig, '.sx-readout');
  let W = [];
  const seed = reseedable(fig, 8, () => { make(); draw(); });
  const mode = choice(fig, 'sc', () => draw());
  const make = () => { const r = rng(seed()); W = SIZE.map((s) => Array.from({ length: 27 }, () => gauss(r) * s)); };
  const round = (w, st) => w.map((x) => Math.max(-LV, Math.min(LV, Math.round(x / st))) * st);
  const stepOf = (f) => (mode.value === 'layer' ? Math.max(...W.flat().map(Math.abs)) : Math.max(...W[f].map(Math.abs))) / LV;
  const stack = (x, y, n, w, cols, label) => {           // n squares stacked with an offset, like channels of a picture
    const k = []; for (let i = n - 1; i >= 0; i--) {
      k.push(sv('rect', { x: x + i * 7, y: y - i * 7, width: w, height: w }, `fill:color-mix(in srgb, ${cols[i]} 30%, var(--bg));stroke:${cols[i]};stroke-width:1.2`));
      if (i === 0) for (let g = 1; g < 3; g++) k.push(svgLine(x + g * w / 3, y, x + g * w / 3, y + w, '', `stroke:${cols[0]};opacity:.4`), svgLine(x, y + g * w / 3, x + w, y + g * w / 3, '', `stroke:${cols[0]};opacity:.4`));
    }
    if (label) k.push(svgText(x + w / 2 + (n - 1) * 3.5, y + w + 16, label, 'middle'));
    return k;
  };
  const draw = () => {
    const kids = [svgText(10, 16, 'A convolution layer: 3 input channels in, one output channel per filter', 'start', 'lbl rowname')];
    kids.push(...stack(24, 48, 3, 54, COLORS, 'input: 3 channels'), svgText(24 + 27 + 7, 132, '(red, green, blue)', 'middle'));
    kids.push(svgText(225, 34, '4 filters, each 3 × 3 × 3 weights', 'middle'));
    for (let f = 0; f < F; f++) kids.push(...stack(150 + f * 42, 58, 3, 22, [FCOL[f], FCOL[f], FCOL[f]], String(f + 1)));
    kids.push(svgLine(100, 76, 142, 76, '', 'stroke:var(--muted);stroke-width:1.5'), svgLine(330, 76, 376, 76, '', 'stroke:var(--muted);stroke-width:1.5'), sv('path', { d: 'M376,72l6,4l-6,4z' }, 'fill:var(--muted)'));
    kids.push(...stack(398, 50, 4, 50, FCOL, 'output: 4 channels'), svgText(482, 60, 'each output channel', 'start'), svgText(482, 74, 'comes from one filter', 'start'));
    // the number lines
    const y0 = 168, X = (v, f) => 330 + v / (mode.value === 'layer' ? SIZE[0] : SIZE[f]) / 3.2 * 280, errs = [];
    kids.push(svgText(10, y0 - 12, mode.value === 'layer' ? 'Each filter\'s 27 weights, one step for the whole layer (ticks: the levels)' : 'Each filter\'s 27 weights, one step per filter (each row zoomed to its own size)', 'start', 'lbl rowname'));
    W.forEach((w, f) => {
      const y = y0 + f * 40, st = stepOf(f), q = round(w, st), zero = q.filter((v) => v === 0).length;
      kids.push(svgText(10, y + 14, `filter ${f + 1}`, 'start', 'lbl', `fill:${FCOL[f]};font-weight:bold`));
      for (let k = -LV; k <= LV; k++) { const xx = X(k * st, f); if (xx > 70 && xx < 620) kids.push(svgLine(xx, y, xx, y + 24, '', 'stroke:var(--sx-gold);opacity:.5')); }
      w.forEach((x, i) => { const xx = Math.max(70, Math.min(620, X(x, f))); kids.push(sv('circle', { cx: xx, cy: y + 6 + (i % 3) * 6, r: 2.4 }, `fill:${q[i] === 0 && Math.abs(x) > 0 ? 'var(--sx-red)' : FCOL[f]};opacity:.75`)); });
      const e = Math.sqrt(w.reduce((a, x, i) => a + (x - q[i]) ** 2, 0) / w.reduce((a, x) => a + x * x, 0));
      errs.push({ e, zero });
    });
    svg.replaceChildren(...kids);
    fillTable(tab, [['Filter', 'Typical weight', 'Weights rounded to zero', 'Rounding error'], ...W.map((w, f) => [`filter ${f + 1}`, SIZE[f].toString(), `${errs[f].zero} of 27`, `${(errs[f].e * 100).toFixed(0)}%`])], { heat: true });
    const lost = errs.filter((x) => x.zero > 20).length;
    note.textContent = mode.value === 'layer'
      ? `One step for the layer is set by filter 1, the largest. ${lost ? `${lost} of the 4 filters lose most of their weights to zero (red dots), so their output channels are nearly wiped out.` : 'The small filters lose many weights to zero.'}`
      : 'One step per filter: each filter\'s levels fit its own size, so even the smallest filter keeps its shape. Storing 4 steps instead of 1 costs almost nothing.';
  };
  make(); draw();
};
