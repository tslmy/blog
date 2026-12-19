import { choice, ranges, reseedable, switches } from '../core/controls.js';
import { $, sv, svgLine, svgText } from '../core/dom.js';
import { gauss, rng } from '../core/random.js';
import { goldColor } from '../core/colors.js';
import { hAxis } from '../core/axis.js';
import { fillTable } from '../core/table.js';

// SmoothQuant on one small layer: 64 tokens' inputs (64 channels, two of them about 30 times larger in every token) times a
// 64 x 64 weight matrix. Inputs are rounded per tensor (one step for all) or per token (one step per row), weights per output
// column at 8 bits. Smoothing divides input channel j by s_j = max|X_j|^a / max|W_j|^(1-a) and multiplies weight row j by it,
// so the product is unchanged before rounding. The error is the product's, as a share of its size.
const T = 64, C = 64, D = 64, OUT = [5, 12], AL = Array.from({ length: 21 }, (_, i) => i / 20);
const mm = (A, B) => A.map((row) => B[0].map((_, k) => row.reduce((a, x, j) => a + x * B[j][k], 0)));
const qrow = (v, bits, m) => { const L = 2 ** (bits - 1) - 1, st = m / L || 1; return v.map((x) => Math.round(x / st) * st); };
const quantX = (X, bits, mode) => { const m = Math.max(...X.flat().map(Math.abs)); return X.map((r) => qrow(r, bits, mode === 'tensor' ? m : Math.max(...r.map(Math.abs)))); };
const quantW = (W, bits) => { const out = W.map((r) => r.slice()), L = 2 ** (bits - 1) - 1;
  for (let k = 0; k < D; k++) { const st = Math.max(...W.map((r) => Math.abs(r[k]))) / L; for (let j = 0; j < C; j++) out[j][k] = Math.round(W[j][k] / st) * st; }
  return out; };

export default (fig) => {
  const svg = $(fig, 'svg.sx-smooth'), svg2 = $(fig, 'svg.sx-smooth2'), tab = $(fig, '.sx-stat'), note = $(fig, '.sx-readout');
  let X, W, Y, ny, curves = {};
  const seed = reseedable(fig, 4, () => { make(); draw(); });
  const mode = choice(fig, 'x', () => draw());
  const ctl = ranges(fig, () => draw(), { a: (v) => (v / 100).toFixed(2), bits: String });
  const sw = switches(fig, () => draw());
  const make = () => {
    const r = rng(seed());
    X = Array.from({ length: T }, () => { const tok = .5 + r(); return Array.from({ length: C }, (_, j) => gauss(r) * tok * (OUT.includes(j) ? 30 : 1)); });
    W = Array.from({ length: C }, () => Array.from({ length: D }, () => gauss(r) * .1));
    Y = mm(X, W); ny = Math.sqrt(Y.flat().reduce((a, x) => a + x * x, 0)); curves = {};
  };
  const scales = (a) => { const ax = Array.from({ length: C }, (_, j) => Math.max(...X.map((r) => Math.abs(r[j])))), aw = W.map((r) => Math.max(...r.map(Math.abs)));
    return ax.map((x, j) => x ** a / aw[j] ** (1 - a)); };
  const err = (a, bits, md) => {                       // a = null: no smoothing
    const s = a == null ? Array(C).fill(1) : scales(a), Xs = X.map((r) => r.map((x, j) => x / s[j])), Ws = W.map((r, j) => r.map((w) => w * s[j]));
    const Yq = mm(quantX(Xs, bits, md), quantW(Ws, 8)), f = Yq.flat(), y = Y.flat();
    return Math.sqrt(f.reduce((acc, x, i) => acc + (x - y[i]) ** 2, 0)) / ny;
  };
  const curve = (bits, md) => (curves[bits + md] ??= { none: err(null, bits, md), by: AL.map((a) => err(a, bits, md)) });
  const heat = (M, x0, y0, title, sub, cols) => {     // the first 16 rows x 16 columns, sizes as gold, on the matrix's own scale
    const max = Math.max(...M.slice(0, 16).flatMap((r) => r.slice(0, 16).map(Math.abs))), cell = 8.5, kids = [svgText(x0, y0 - 20, title, 'start', 'lbl rowname'), svgText(x0, y0 - 7, sub, 'start')];
    for (let t = 0; t < 16; t++) for (let j = 0; j < 16; j++) kids.push(sv('rect', { x: x0 + j * cell, y: y0 + t * cell, width: cell - 1, height: cell - 1 }, `fill:${goldColor(Math.abs(M[t][j]), max)}`));
    kids.push(svgText(x0, y0 + 16 * cell + 12, cols, 'start'));
    return kids;
  };
  const draw = () => {
    const a = ctl.a / 100, bits = ctl.bits, md = mode.value, on = sw.smooth, s = on ? scales(a) : Array(C).fill(1), kids = [];
    const Xs = X.map((r) => r.map((x, j) => x / s[j])), Ws = W.map((r, j) => r.map((w) => w * s[j]));
    const big = Math.max(...OUT.map((j) => Math.max(...X.map((r) => Math.abs(r[j]))))), med = Math.max(...X.map((r) => Math.abs(r[0])));
    const bigS = Math.max(...OUT.map((j) => Math.max(...Xs.map((r) => Math.abs(r[j]))))), medS = Math.max(...Xs.map((r) => Math.abs(r[0])));
    const wBig = Math.max(...OUT.map((j) => Math.max(...Ws[j].map(Math.abs)))), wMed = Math.max(...Ws[0].map(Math.abs));
    const hk = [];
    hk.push(...heat(X, 8, 40, 'Inputs X', 'rows: tokens', 'columns: input channels'), ...heat(Xs, 168, 40, on ? 'X after smoothing' : 'X (not smoothed)', on ? 'column j divided by sⱼ' : 'unchanged', 'columns: input channels'),
      ...heat(W, 328, 40, 'Weights W', 'rows: input channels', 'columns: outputs'), ...heat(Ws, 488, 40, on ? 'W after smoothing' : 'W (not smoothed)', on ? 'row j multiplied by sⱼ' : 'unchanged', 'columns: outputs'));
    hk.push(svgText(8, 206, `5 and 12: ${(big / med).toFixed(0)}× the rest`, 'start', 'lbl', 'fill:var(--text)'),
      svgText(168, 206, on ? `5 and 12: now ${(bigS / medS).toFixed(1)}×` : '', 'start', 'lbl', 'fill:var(--text)'),
      svgText(328, 206, 'rows 5 and 12: ordinary', 'start', 'lbl', 'fill:var(--text)'),
      svgText(488, 206, on ? `rows 5 and 12: now ${(wBig / wMed).toFixed(1)}×` : '', 'start', 'lbl', 'fill:var(--text)'));
    hk.push(svgText(320, 228, on ? 'X × W is the same before rounding: each column of X shrinks as much as the matching row of W grows.' : 'Each matrix is shaded on its own scale: the darker, the larger.', 'middle', 'lbl'));
    svg.replaceChildren(...hk);
    const c = curve(bits, md), x0 = 70, x1 = 610, yb = 130, top = Math.max(c.none, ...c.by) * 1.08, XS = (v) => x0 + v * (x1 - x0), YS = (v) => yb - v / top * 90;
    kids.push(svgText(10, 18, `Error in the layer's output, ${bits}-bit inputs rounded per ${md}, 8-bit weights`, 'start', 'lbl rowname'));
    kids.push(...hAxis({ x0, x1, y: yb, ticks: [0, .25, .5, .75, 1].map((v) => [XS(v), v.toFixed(2)]) }), svgText(x1, yb + 30, 'a (how much of the size moves to the weights)', 'end'));
    kids.push(svgLine(x0, YS(c.none), x1, YS(c.none), '', 'stroke:var(--sx-red);stroke-width:1.5;stroke-dasharray:4 3'), svgText(x1, YS(c.none) - 5, `not smoothed: ${(c.none * 100).toFixed(1)}%`, 'end', 'lbl', 'fill:var(--sx-red)'));
    kids.push(sv('path', { d: c.by.map((v, i) => `${i ? 'L' : 'M'}${XS(AL[i]).toFixed(1)},${YS(v).toFixed(1)}`).join('') }, 'fill:none;stroke:var(--sx-blue);stroke-width:2'));
    if (on) kids.push(svgLine(XS(a), yb, XS(a), YS(top), 'cur'));
    kids.push(svgLine(x0, yb, x0, YS(top), 'ax'), svgText(x0 - 6, YS(top) + 10, `${(top * 100).toFixed(0)}%`, 'end'), svgText(x0 - 6, yb, '0', 'end'));
    svg2.replaceChildren(...kids);
    const k = Math.round(a * 20), pct = (v) => `${(v * 100).toFixed(1)}%`;
    fillTable(tab, [['Inputs rounded', 'Not smoothed', `Smoothed, a = ${a.toFixed(2)}`],
      ...['tensor', 'token'].map((m) => { const cc = curve(bits, m); return [m === 'tensor' ? 'per tensor (one step)' : 'per token (one step per row)', pct(cc.none), pct(cc.by[k])]; })], { rowHeaders: true, heat: 'rows', red: true });
    tab.querySelectorAll('tr')[md === 'tensor' ? 1 : 2]?.classList.add('cur');
    note.textContent = on
      ? `Smoothing with a = ${a.toFixed(2)} brings the two loud channels from ${(big / med).toFixed(0)} times the size of a quiet one down to ${(bigS / medS).toFixed(1)} times, and makes their rows of the weights ${(wBig / wMed).toFixed(1)} times an ordinary row. With ${bits}-bit inputs rounded per ${md}, the output's error is ${pct(c.by[k])}, against ${pct(c.none)} not smoothed.`
      : `Two channels are about ${(big / med).toFixed(0)} times louder than the rest, in every token. With ${bits}-bit inputs rounded per ${md} and no smoothing, the output's error is ${pct(c.none)}.`;
  };
  make(); draw();
};
