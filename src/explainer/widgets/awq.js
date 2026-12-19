import { ranges, reseedable } from '../core/controls.js';
import { $, sv, svgLine, svgText } from '../core/dom.js';
import { gauss, rng } from '../core/random.js';
import { hAxis } from '../core/axis.js';

// The trade-off every scaling trick faces, on one group of 32 weights rounded to 3 bits with one shared step (largest size / 3).
// Each weight has an importance factor (about 1, drawn as the dot's size) that its rounding error is multiplied by in the
// layer's output; the first weight's factor is 10, so its squared error counts 100 times as much. How a trick decides which
// weights matter is left out. Scaling that weight up by s before rounding and back down after divides its rounding error by s,
// but a large s also stretches the group's step for every other weight. The curve averages 2000 random groups; the strip shows one.
const G = 32, BITS = 3, LV = 2 ** (BITS - 1) - 1, BIG = 10, N = 2000, SS = Array.from({ length: 29 }, (_, i) => 1 + i * .25);
const inputs = (r) => Array.from({ length: G }, (_, j) => (j ? Math.exp(.35 * gauss(r)) : BIG));
const roundGroup = (w) => { const m = Math.max(...w.map(Math.abs)), st = m / LV; return { st, q: w.map((x) => Math.round(x / st) * st) }; };
const errors = (w, a, s) => {                          // [the salient weight's part, the rest] of the output's squared error
  const ws = w.slice(); ws[0] *= s;
  const { st, q } = roundGroup(ws); q[0] /= s;
  let rest = 0; for (let j = 1; j < G; j++) rest += ((w[j] - q[j]) * a[j]) ** 2;
  return { sal: ((w[0] - q[0]) * a[0]) ** 2, rest, st, q };
};

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout');
  let w = [], a = [];
  const curve = (() => {                               // average over many groups, as a share of the error with no scaling
    const r = rng(11), acc = SS.map(() => ({ sal: 0, rest: 0 }));
    for (let i = 0; i < N; i++) { const g = Array.from({ length: G }, () => gauss(r)), ai = inputs(r); SS.forEach((s, k) => { const e = errors(g, ai, s); acc[k].sal += e.sal; acc[k].rest += e.rest; }); }
    const base = acc[0].sal + acc[0].rest;
    return acc.map((a) => ({ sal: a.sal / base, rest: a.rest / base }));
  })();
  const seed = reseedable(fig, 3, () => { make(); draw(); });
  const ctl = ranges(fig, () => draw(), { s: (v) => (v / 100).toFixed(2) });
  const make = () => {                                 // redraw until the first weight sits inside the group, not at its edge
    const r = rng(seed());
    do w = Array.from({ length: G }, () => gauss(r)); while (Math.abs(w[0]) < .3 || Math.abs(w[0]) > .5 * Math.max(...w.map(Math.abs)));
    a = inputs(r);
  };
  const rad = (x) => 1.6 + 1.5 * Math.sqrt(x);         // a dot's radius grows with how much its error counts

  const draw = () => {
    const s = ctl.s / 100, e = errors(w, a, s), e1 = errors(w, a, 1), kids = [];
    // The strip: the group's weights on the grid of levels they round to, with the salient one scaled by s.
    const R = Math.max(...w.map(Math.abs), Math.abs(w[0]) * s) * 1.08, X = (v) => 320 + v / R * 290;
    kids.push(svgText(10, 18, `One group of ${G} at 3 bits; a dot's size is how much its error counts; red is scaled by s = ${s.toFixed(2)}`, 'start', 'lbl rowname'));
    for (let k = -LV; k <= LV; k++) kids.push(svgLine(X(k * e.st), 30, X(k * e.st), 92, '', 'stroke:var(--sx-gold);stroke-width:1.5;opacity:.6'));
    w.slice(1).forEach((x, i) => kids.push(sv('circle', { cx: X(x), cy: 40 + (i % 4) * 10, r: rad(a[i + 1]) }, 'fill:var(--sx-blue);opacity:.5')));
    const ws = w[0] * s, wq = Math.round(ws / e.st) * e.st;
    kids.push(svgLine(X(ws), 82, X(wq), 82, '', 'stroke:var(--sx-red);stroke-width:2'), sv('circle', { cx: X(ws), cy: 82, r: rad(BIG) }, 'fill:var(--sx-red);opacity:.85'),
      svgText(X(ws), 108, `s × important weight = ${ws.toFixed(2)}, rounds to ${wq.toFixed(2)}`, X(ws) > 400 ? 'end' : X(ws) < 240 ? 'start' : 'middle', 'lbl val'));
    // The curve: the output's rounding error, averaged over many groups, against s.
    const x0 = 70, x1 = 600, yb = 300, top = Math.max(...curve.map((c) => c.sal + c.rest)) * 1.05, XS = (v) => x0 + (v - 1) / 7 * (x1 - x0), YS = (v) => yb - v / top * 160;
    kids.push(svgText(10, 128, 'Error in the layer\'s output, averaged over 2,000 groups (100% = no scaling)', 'start', 'lbl rowname'));
    kids.push(...hAxis({ x0, x1, y: yb, ticks: [1, 2, 3, 4, 5, 6, 7, 8].map((v) => [XS(v), String(v)]) }), svgText(x1, yb + 30, 's', 'end', 'lbl axl'));
    [0, .5, 1].filter((v) => v <= top).forEach((v) => kids.push(svgLine(x0 - 4, YS(v), x0, YS(v), 'ax'), svgText(x0 - 8, YS(v) + 4, `${v * 100}%`, 'end')));
    kids.push(svgLine(x0, yb, x0, YS(top), 'ax'));
    const path = (f, color, dash) => sv('path', { d: curve.map((c, i) => `${i ? 'L' : 'M'}${XS(SS[i]).toFixed(1)},${YS(f(c)).toFixed(1)}`).join('') }, `fill:none;stroke:${color};stroke-width:2${dash ? ';stroke-dasharray:4 3' : ''}`);
    kids.push(path((c) => c.sal + c.rest, 'var(--text)'), path((c) => c.sal, 'var(--sx-red)', 1), path((c) => c.rest, 'var(--sx-blue)', 1));
    kids.push(svgText(XS(7.9), YS(curve[curve.length - 1].sal + curve[curve.length - 1].rest) - 6, 'total', 'end', 'lbl val'),
      svgText(XS(1.3), YS(curve[1].sal) - 6, 'from the important weight', 'start', 'lbl', 'fill:var(--sx-red)'),
      svgText(XS(7.9), YS(curve[curve.length - 1].rest) + 14, `from the other ${G - 1}`, 'end', 'lbl', 'fill:var(--sx-blue)'));
    kids.push(svgLine(XS(s), yb, XS(s), YS(top), 'cur'));
    svg.replaceChildren(...kids);
    const k = SS.findIndex((v) => v >= s - 1e-9), c = curve[k], best = curve.reduce((b, x, i) => (x.sal + x.rest < curve[b].sal + curve[b].rest ? i : b), 0);
    const pct = (v) => `${(v * 100).toFixed(0)}%`;
    note.textContent = `s = ${s.toFixed(2)}: on average the output's rounding error is ${pct(c.sal + c.rest)} of what it is with no scaling (${pct(c.sal)} from the important weight, ${pct(c.rest)} from the other ${G - 1}). The lowest is ${pct(curve[best].sal + curve[best].rest)}, at s = ${SS[best].toFixed(2)}. In this group, the important weight is ${w[0].toFixed(2)}, and its error counts ${BIG * BIG} times as much as a typical weight's. Its rounding error is ${(Math.sqrt(e.sal) / BIG).toFixed(3)}${s > 1 ? ` (${(Math.sqrt(e1.sal) / BIG).toFixed(3)} with no scaling)` : ''}, and the step for every weight is ${e.st.toFixed(2)}${e.st > e1.st + 1e-9 ? `, up from ${e1.st.toFixed(2)}` : ''}.`;
  };
  make(); draw();
};
