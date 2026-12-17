import { $, sv, svgLine, svgText } from '../core/dom.js';
import { reseedable } from '../core/controls.js';
import { gauss, rng } from '../core/random.js';

// A tiny trellis: 4 states, each with its own value. Each new weight costs 1 bit, which picks one of the two edges out of the
// current state, so a state is the last 2 bits read. Viterbi finds the cheapest path through all of them: the sequence of
// values closest to the weights that the edges allow.
const S = 4, T = 9, VAL = [-1.3, -.45, .45, 1.3];
const nextState = (s, bit) => ((s << 1) | bit) & 3;

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout');
  const seed = reseedable(fig, 8, () => draw());
  const draw = () => {
    const r = rng(seed()), w = Array.from({ length: T }, () => gauss(r) * .9);
    // Viterbi: cost[t][s] = best squared error of the first t+1 weights ending in state s
    const cost = [VAL.map((v) => (w[0] - v) ** 2)], from = [VAL.map(() => -1)];
    for (let t = 1; t < T; t++) {
      cost.push(Array(S).fill(Infinity)); from.push(Array(S).fill(-1));
      for (let s = 0; s < S; s++) for (const b of [0, 1]) { const n = nextState(s, b), c = cost[t - 1][s] + (w[t] - VAL[n]) ** 2; if (c < cost[t][n]) { cost[t][n] = c; from[t][n] = s; } }
    }
    const path = [cost[T - 1].indexOf(Math.min(...cost[T - 1]))];
    for (let t = T - 1; t > 0; t--) path.unshift(from[t][path[0]]);
    const x = (t) => 70 + t * 66, y = (s) => 40 + (S - 1 - s) * 40, k = [];
    VAL.forEach((v, s) => k.push(svgText(8, y(s) + 4, `state ${s}: ${v > 0 ? '+' : ''}${v}`, 'start', 'lbl')));
    for (let t = 0; t < T - 1; t++) for (let s = 0; s < S; s++) for (const b of [0, 1]) k.push(svgLine(x(t), y(s), x(t + 1), y(nextState(s, b)), '', 'stroke:var(--muted);opacity:.35'));
    for (let t = 0; t < T - 1; t++) k.push(svgLine(x(t), y(path[t]), x(t + 1), y(path[t + 1]), '', 'stroke:var(--sx-gold);stroke-width:3.5'));
    for (let t = 0; t < T; t++) for (let s = 0; s < S; s++) k.push(sv('circle', { cx: x(t), cy: y(s), r: path[t] === s ? 6 : 3.5 }, `fill:${path[t] === s ? 'var(--sx-gold)' : 'var(--muted)'}`));
    // below: each weight against the value the path gives it
    const yb = 230, sc = 26;
    k.push(svgLine(x(0) - 20, yb, x(T - 1) + 20, yb, 'ax'));
    for (let t = 0; t < T; t++) {
      k.push(svgLine(x(t), yb - w[t] * sc, x(t), yb - VAL[path[t]] * sc, '', 'stroke:var(--sx-red);stroke-width:2'));
      k.push(sv('circle', { cx: x(t), cy: yb - w[t] * sc, r: 3.5 }, 'fill:var(--sx-blue)'), sv('rect', { x: x(t) - 5, y: yb - VAL[path[t]] * sc - 2, width: 10, height: 4 }, 'fill:var(--sx-gold)'));
      if (t) k.push(svgText(x(t), 18, `bit ${(path[t] & 1)}`, 'middle'));
    }
    k.push(svgText(x(0), 18, 'start', 'middle'));
    svg.replaceChildren(...k);
    const err = Math.sqrt(cost[T - 1][path.at(-1)] / T), free1 = Math.sqrt(w.reduce((a, v) => a + Math.min((v - VAL[1]) ** 2, (v - VAL[2]) ** 2), 0) / T);
    note.textContent = `Blue: the weights. Gold: the values the best path gives them; red: the error. The path costs 2 bits to start, then 1 bit per weight, ${2 + T - 1} bits for ${T} weights, yet it can reach all 4 values (error ${err.toFixed(2)}). Plain 1-bit rounding to two values gives error ${free1.toFixed(2)}.`;
  };
  draw();
};
