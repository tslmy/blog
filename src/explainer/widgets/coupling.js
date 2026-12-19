import { $, sv, svgLine, svgText } from '../core/dom.js';
import { ranges, reseedable } from '../core/controls.js';
import { rng, gauss } from '../core/random.js';
import { goldColor } from '../core/colors.js';

// Why the scales should be chosen together, in the simplest case: one step for all of X and one step for all of W.
// X is 16 tokens × 6 channels, channel 5 about ten times larger; W is 6 rows × 10 columns. Every channel keeps SmoothQuant's
// formula scale except channel 5, whose s the slider sets: column 5 of X is divided by s and row 5 of W multiplied by it.
// Both round to 4 bits. Left and middle: X and W as heat maps (each on its own scale), with the value that sets each
// matrix's step outlined. Right, against s: each matrix's step (its largest value ÷ 7, each on its own scale), and the output error.
export const T = 16, J = 6, O = 10, BIG = 4, L = 7, STEPS = 60, MID = 30;   // 4 bits: levels −7..7; slider 0..60, 30 = formula
const SIZE = [1, 1.3, 0.8, 2.2, 10, 1.1];
const q = (v, step) => Math.round(v / step) * step;
const absMax = (M) => { let b = [0, 0], m = -1; M.forEach((r, i) => r.forEach((v, j) => { if (Math.abs(v) > m) { m = Math.abs(v); b = [i, j]; } })); return { m, at: b }; };

export const model = (seed) => {
  const r = rng(seed);
  const X = Array.from({ length: T }, () => SIZE.map((s) => gauss(r) * s));
  const W = Array.from({ length: J }, () => Array.from({ length: O }, () => gauss(r) * 0.3));
  const maxX = SIZE.map((_, j) => Math.max(...X.map((x) => Math.abs(x[j])))), maxW = W.map((w) => Math.max(...w.map(Math.abs)));
  const form = maxX.map((m, j) => Math.sqrt(m / maxW[j]));
  const sOf = (k) => form[BIG] * 2 ** ((k - MID) / 12);
  const Y = X.map((x) => Array.from({ length: O }, (_, o) => x.reduce((a, v, j) => a + v * W[j][o], 0)));
  const ny = Math.sqrt(Y.flat().reduce((a, v) => a + v * v, 0));
  // Everything about the layer when channel 5's slider stands at k. Errors are shares of the output's size.
  const state = (k) => {
    const s = form.slice(); s[BIG] = sOf(k);
    const Xs = X.map((x) => x.map((v, j) => v / s[j])), Ws = W.map((w, j) => w.map((v) => v * s[j]));
    const xa = absMax(Xs), wa = absMax(Ws), sx = xa.m / L, sw = wa.m / L;
    const Xq = Xs.map((x) => x.map((v) => q(v, sx))), Wq = Ws.map((w) => w.map((v) => q(v, sw)));
    const err = (A, B) => { let e = 0; for (let t = 0; t < T; t++) for (let o = 0; o < O; o++) { let y = 0; for (let j = 0; j < J; j++) y += A[t][j] * B[j][o]; e += (y - Y[t][o]) ** 2; } return Math.sqrt(e) / ny; };
    return { s, Xs, Ws, xa, wa, ex: err(Xq, Ws), ew: err(Xs, Wq), e: err(Xq, Wq) };
  };
  const curves = Array.from({ length: STEPS + 1 }, (_, k) => state(k));
  return { sOf, state, curves };
};

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), slider = $(fig, 'input[data-k=s]');
  let M;
  const set = (k) => { slider.value = k; slider.dispatchEvent(new Event('input')); };
  const best = () => { const e = M.curves.map((c) => c.e); return e.indexOf(Math.min(...e)); };
  const heat = (A, x0, y0, cw, ch, title, mark, markRow, setter) => {
    const max = Math.max(...A.flat().map(Math.abs)), kids = [svgText(x0 + A[0].length * cw / 2, 18, title, 'middle', 'lbl rowname')];
    A.forEach((r, i) => r.forEach((v, j) => kids.push(sv('rect', { x: x0 + j * cw, y: y0 + i * ch, width: cw - 1, height: ch - 1 }, `fill:${goldColor(Math.abs(v), max)}`))));
    // Channel 5: a column of X, or a row of W.
    kids.push(markRow
      ? sv('rect', { x: x0 - 2, y: y0 + mark * ch - 2, width: A[0].length * cw + 3, height: ch + 3, rx: 2 }, 'fill:none;stroke:var(--sx-blue);stroke-width:2')
      : sv('rect', { x: x0 + mark * cw - 2, y: y0 - 2, width: cw + 3, height: A.length * ch + 3, rx: 2 }, 'fill:none;stroke:var(--sx-blue);stroke-width:2'));
    const [i, j] = setter;
    kids.push(sv('rect', { x: x0 + j * cw - 1, y: y0 + i * ch - 1, width: cw + 1, height: ch + 1 }, 'fill:none;stroke:var(--sx-red);stroke-width:2.5'));
    return kids;
  };
  const draw = () => {
    const k = values.s, st = M.curves[k], kb = best(), kids = [];
    // Left: X, 16 tokens (rows) × 6 channels (columns). Middle: W, 6 rows × 10 columns.
    const xx = 58, xy = 52, xcw = 15, xch = 9;
    kids.push(...heat(st.Xs, xx, xy, xcw, xch, 'Inputs X', BIG, false, st.xa.at));
    kids.push(svgText(xx + BIG * xcw + xcw / 2, xy - 8, 'channel 5', 'middle', 'lbl', 'fill:var(--sx-blue)'));
    kids.push(svgText(xx - 6, xy + T * xch / 2 + 4, 'tokens', 'end', 'lbl'));
    const wx = 205, wy = 70, wcw = 13, wch = 13;
    kids.push(...heat(st.Ws, wx, wy, wcw, wch, 'Weights W', BIG, true, st.wa.at));
    kids.push(svgText(wx - 6, wy + BIG * wch + wch - 3, 'row 5', 'end', 'lbl', 'fill:var(--sx-blue)'));
    kids.push(svgText(10, 222, 'red outline: the largest value,', 'start', 'lbl', 'fill:var(--sx-red)'));
    kids.push(svgText(10, 236, 'which sets the step of its whole matrix', 'start', 'lbl', 'fill:var(--sx-red)'));
    // Right, against s: the two steps (each on its own scale), then the output error.
    const px = 390, pw = 235, X_ = (kk) => px + (kk / STEPS) * pw;
    const panel = (py, ph, title, series) => {
      const out = [svgText(px + pw / 2, py - 10, title, 'middle', 'lbl rowname'), svgLine(px, py + ph, px + pw, py + ph, 'ax'), svgLine(px, py, px, py + ph, 'ax')];
      series.forEach(({ f, style, label, dy = 0 }) => {
        const v = M.curves.map(f), max = Math.max(...v) * 1.05, min = Math.min(...v) * .9, Y_ = (e) => py + ph - ((e - min) / (max - min)) * ph;
        out.push(sv('path', { d: v.map((e, kk) => `${kk ? 'L' : 'M'}${X_(kk).toFixed(1)},${Y_(e).toFixed(1)}`).join('') }, `fill:none;${style}`));
        if (label) out.push(svgText(px + pw + 4, Y_(v[STEPS]) + 4 + dy, label, 'start', 'lbl'));
        out.push(sv('circle', { cx: X_(k), cy: Y_(v[k]), r: 3.5 }, `fill:${style.match(/stroke:([^;]+)/)[1]};stroke:var(--bg);stroke-width:1`));
      });
      out.push(svgLine(X_(MID), py, X_(MID), py + ph, '', 'stroke:var(--text);stroke-width:1;stroke-dasharray:2 3'), svgLine(X_(kb), py, X_(kb), py + ph, '', 'stroke:var(--sx-green);stroke-width:1.5'));
      return out;
    };
    kids.push(...panel(40, 70, 'Step of each matrix', [
      { f: (c) => c.xa.m, style: 'stroke:var(--sx-blue);stroke-width:2', label: 'X' },
      { f: (c) => c.wa.m, style: 'stroke:var(--sx-gold);stroke-width:2', label: 'W' }]));
    kids.push(...panel(148, 70, 'Error in the output', [{ f: (c) => c.e, style: 'stroke:var(--sx-red);stroke-width:2' }]));
    kids.push(svgText(X_(MID), 232, 'formula', 'middle', 'lbl'), svgText(X_(kb), 246, 'lowest', 'middle', 'lbl', 'fill:var(--sx-green)'));
    kids.push(svgText(px, 262, '\u2190 smaller s', 'start', 'lbl'), svgText(px + pw, 262, 'larger s \u2192', 'end', 'lbl'));
    svg.replaceChildren(...kids);
    const xs = st.xa.at[1] + 1, wr = st.wa.at[0] + 1, pct = (v) => `${(v * 100).toFixed(1)}%`;
    note.textContent = `Channel 5 is divided by s = ${st.s[BIG].toFixed(1)}. X's largest value is in channel ${xs}${xs === BIG + 1 ? '' : ', not channel 5'}; W's largest weight is in row ${wr}${wr === BIG + 1 ? '' : ', not row 5'}. Output error ${pct(st.e)}. With the formula's s it is ${pct(M.curves[MID].e)}, and the lowest is ${pct(M.curves[kb].e)}, at s = ${M.sOf(kb).toFixed(1)}.`;
  };
  const seed = reseedable(fig, 11, () => { M = model(seed()); set(MID); });
  M = model(seed());
  const values = ranges(fig, draw, { s: (v) => `s = ${M.sOf(v).toFixed(1)}` });
  fig.querySelector('[data-act=formula]')?.addEventListener('click', () => set(MID));
  fig.querySelector('[data-act=best]')?.addEventListener('click', () => set(best()));
  draw();
};
