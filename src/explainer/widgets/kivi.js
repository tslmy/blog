import { ranges, reseedable } from '../core/controls.js';
import { $, sv, svgText } from '../core/dom.js';
import { gauss, rng } from '../core/random.js';
import { divColor } from '../core/colors.js';
import { SERIES, barRow } from '../core/bars.js';

// Keys and values of one head (128 tokens x 64 channels), rounded with a scale and zero-point per group of 32 numbers, the group
// running along a token (per token) or along a channel (per channel). The keys are drawn the way KIVI describes them: a few
// fixed channels much larger than the rest, in every token, and each channel with its own offset. The values have no such
// channels; instead some tokens are larger than others.
const T = 128, C = 64, G = 32, BIG = [3, 17, 50];
const q = (v, b) => { const mn = Math.min(...v), mx = Math.max(...v), s = (mx - mn) / (2 ** b - 1) || 1; return v.map((x) => Math.round((x - mn) / s) * s + mn); };
const perToken = (M, b) => M.map((row) => { const o = []; for (let g = 0; g < C; g += G) o.push(...q(row.slice(g, g + G), b)); return o; });
const perChannel = (M, b) => { const o = M.map((r) => r.slice()); for (let t = 0; t < T; t += G) for (let j = 0; j < C; j++) q(M.slice(t, t + G).map((r) => r[j]), b).forEach((x, i) => { o[t + i][j] = x; }); return o; };
const rel = (A, B) => { let e = 0, p = 0; A.forEach((r, i) => r.forEach((x, j) => { e += (x - B[i][j]) ** 2; p += x * x; })); return Math.sqrt(e / p); };

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout');
  let Kc, V;
  const seed = reseedable(fig, 6, () => { make(); draw(); });
  const ctl = ranges(fig, () => draw(), { b: String });
  const make = () => {
    const r = rng(seed()), off = Array.from({ length: C }, () => gauss(r) * .5), tok = Array.from({ length: T }, () => Math.exp(gauss(r) * .6));
    Kc = Array.from({ length: T }, () => Array.from({ length: C }, (_, j) => (BIG.includes(j) ? 8 : 1) * (gauss(r) * .6 + (BIG.includes(j) ? 1.5 : 0)) + off[j]));
    V = Array.from({ length: T }, (_, t) => Array.from({ length: C }, () => gauss(r) * tok[t]));
  };
  const heat = (M, x0, title) => {
    const clip = Math.max(...M.flat().map(Math.abs)) * .8, cw = 4.4, ch = 2.6, kids = [svgText(x0, 16, title, 'start', 'lbl rowname')];
    for (let t = 0; t < 64; t++) for (let j = 0; j < C; j++) kids.push(sv('rect', { x: x0 + j * cw, y: 26 + t * ch, width: cw, height: ch }, `fill:${divColor(M[t][j], clip)}`));
    kids.push(svgText(x0, 26 + 64 * ch + 14, 'channels →  (first 64 tokens ↓)', 'start'));
    return kids;
  };
  const draw = () => {
    const b = ctl.b, e = { kt: rel(Kc, perToken(Kc, b)), kc: rel(Kc, perChannel(Kc, b)), vt: rel(V, perToken(V, b)), vc: rel(V, perChannel(V, b)) };
    const top = Math.max(...Object.values(e)) * 1.1, scale = 330 / top, y0 = 240, pct = (v) => `${(v * 100).toFixed(1)}%`;
    const rows = [['keys, per token', e.kt, SERIES.muted], ['keys, per channel', e.kc, SERIES.blue], ['values, per token', e.vt, SERIES.blue], ['values, per channel', e.vc, SERIES.muted]];
    svg.replaceChildren(...heat(Kc, 20, 'Keys'), ...heat(V, 335, 'Values'), svgText(10, y0 - 10, `Rounding error at ${b} bits, groups of ${G}`, 'start', 'lbl rowname'),
      ...rows.flatMap(([label, v, color], i) => barRow({ label, labelX: 170, x: 180, y: y0 + i * 26, height: 18, scale, parts: [[v, color]], value: pct(v) })));
    note.textContent = `At ${b} bits: keys round with ${pct(e.kc)} error per channel against ${pct(e.kt)} per token; values with ${pct(e.vt)} per token against ${pct(e.vc)} per channel. KIVI's pairing (keys per channel, values per token) is the blue bars.`;
  };
  make(); draw();
};
