import { ranges, reseedable } from '../core/controls.js';
import { $, sv, svgLine, svgText } from '../core/dom.js';
import { gauss, rng } from '../core/random.js';
import { SERIES, barRow } from '../core/bars.js';

// A bitshift trellis at 2 bits per weight, in the style of QTIP. The stored bits are one long stream; the state for weight t
// is the last L bits read, so each weight brings 2 new bits and keeps L - 2 from before. A weight's value is computed from its
// state, never looked up: multiply-add the state into a 32-bit number and add its four bytes (QTIP's "1MAD" code), which comes
// out close to a bell curve. Viterbi finds the stream whose values are closest to the weights. Compared with the best 2-bit
// grid for a bell curve (Lloyd's levels) and with the lowest error any 2-bit code can reach on such weights (1/16).
const T = 1024, K = 2, LS = [4, 6, 8, 10, 12], LLOYD = [-1.510, -.4528, .4528, 1.510];
const codes = {};
const code = (L) => (codes[L] ??= (() => { const n = 2 ** L, c = new Float64Array(n);
  for (let s = 0; s < n; s++) { const x = Number((34038481n * BigInt(s) + 76625530n) & 0xffffffffn); c[s] = ((x & 255) + ((x >>> 8) & 255) + ((x >>> 16) & 255) + ((x >>> 24) & 255) - 510) / 147.8; }
  return c; })());
const viterbi = (w, L) => {
  const n = 2 ** L, c = code(L), back = [];
  let cost = new Float64Array(n), next = new Float64Array(n);
  for (let s = 0; s < n; s++) cost[s] = (w[0] - c[s]) ** 2;
  for (let t = 1; t < w.length; t++) {
    const bp = new Int32Array(n);
    for (let s = 0; s < n; s++) {                    // a state's possible previous states differ only in the 2 bits that just fell off
      const base = s >> K; let best = Infinity, bi = 0;
      for (let hi = 0; hi < 2 ** K; hi++) { const p = (hi << (L - K)) | base; if (cost[p] < best) { best = cost[p]; bi = p; } }
      next[s] = best + (w[t] - c[s]) ** 2; bp[s] = bi;
    }
    back.push(bp); [cost, next] = [next, cost];
  }
  let s = 0; for (let i = 1; i < n; i++) if (cost[i] < cost[s]) s = i;
  const path = [s]; for (let t = w.length - 2; t >= 0; t--) path.push(back[t][path[path.length - 1]]);
  return { mse: cost[s] / w.length, rec: path.reverse().map((st) => c[st]) };
};

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout');
  let w = [], res = {}, job = 0;
  const seed = reseedable(fig, 2, () => { make(); run(); });
  const ctl = ranges(fig, () => draw(), { L: (L) => `${L} (${(2 ** L).toLocaleString('en-US')} states)` });
  const make = () => { const r = rng(seed()); w = Array.from({ length: T }, () => gauss(r)); res = {}; };
  const lloyd = () => w.map((x) => LLOYD.reduce((a, l) => (Math.abs(l - x) < Math.abs(a - x) ? l : a)));
  const draw = () => {
    const L = ctl.L, kids = [], lq = lloyd(), lmse = w.reduce((a, x, i) => a + (x - lq[i]) ** 2, 0) / T, tr = res[L];
    // The first 48 weights, with what each method stores for them.
    const n = 48, x0 = 40, dx = 590 / n, Y = (v) => 100 - v * 26;
    kids.push(svgText(10, 16, `The first ${n} of ${T.toLocaleString('en-US')} weights (dots), the 2-bit grid's values (gold) and the trellis's (blue)`, 'start', 'lbl rowname'));
    kids.push(svgLine(x0, Y(0), x0 + n * dx, Y(0), 'ax'));
    LLOYD.forEach((l) => kids.push(svgLine(x0, Y(l), x0 + n * dx, Y(l), '', 'stroke:var(--sx-gold);stroke-width:1;opacity:.35')));
    for (let i = 0; i < n; i++) {
      const x = x0 + (i + .5) * dx;
      kids.push(sv('rect', { x: x - dx * .35, y: Y(lq[i]) - 1.5, width: dx * .7, height: 3 }, 'fill:var(--sx-gold)'));
      if (tr) kids.push(sv('rect', { x: x - dx * .35, y: Y(tr.rec[i]) - 1.5, width: dx * .7, height: 3 }, 'fill:var(--sx-blue)'));
      kids.push(sv('circle', { cx: x, cy: Y(Math.max(-3.4, Math.min(3.4, w[i]))), r: 2.6 }, 'fill:var(--text)'));
    }
    // The error of each method, for every trellis size.
    const top = lmse * 1.15, scale = 330 / top, y0 = 210;
    kids.push(svgText(10, y0 - 12, 'Mean squared rounding error at 2 bits per weight (weights of size 1)', 'start', 'lbl rowname'));
    kids.push(...barRow({ label: 'best 2-bit grid', y: y0, height: 16, scale, parts: [[lmse, SERIES.gold]], value: lmse.toFixed(3) }));
    LS.forEach((l, i) => { const m = res[l]?.mse; kids.push(...barRow({ label: `trellis, L = ${l}`, y: y0 + 22 * (i + 1), height: 16, scale, parts: [[m ?? 0, l === L ? 'var(--sx-blue)' : 'color-mix(in srgb, var(--sx-blue) 45%, var(--bg))']], value: m == null ? 'working…' : m.toFixed(3) })); });
    const yl = y0 + 22 * (LS.length + 1);
    kids.push(...barRow({ label: 'lowest possible', y: yl, height: 16, scale, parts: [[1 / 16, SERIES.muted]], value: '0.063' }));
    svg.replaceChildren(...kids);
    note.textContent = tr
      ? `L = ${L}: ${(2 ** L).toLocaleString('en-US')} states, 2 new bits per weight. The trellis's error is ${tr.mse.toFixed(3)}, against ${lmse.toFixed(3)} for the best 2-bit grid and 0.063 for any 2-bit code. Finding the bits took ${(2 ** L * 4 * T).toLocaleString('en-US')} comparisons; reading a weight back takes one multiply-add and a sum of four bytes. The stream also has to say where it starts: ${L} more bits for all ${T.toLocaleString('en-US')} weights.`
      : `Running the trellis with L = ${L}…`;
  };
  const run = () => {
    const me = ++job; draw();
    const order = [ctl.L, ...LS.filter((l) => l !== ctl.L)];
    const step = (i) => { if (me !== job || i >= order.length) return; res[order[i]] = viterbi(w, order[i]); draw(); setTimeout(() => step(i + 1), 0); };
    setTimeout(() => step(0), 0);
  };
  make(); run();
};
