import { sv } from './dom.js';

// A violin for one set of values: a smoothed count of them (Gaussian kernel), scaled so the widest point is 1.
// `ys` are the heights to draw it at, from the smallest value to the largest; `at(y)` is its width there.
export const violin = (v, lo = Math.min(...v), hi = Math.max(...v)) => {
  const n = v.length, mean = v.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  const h = Math.max(1.06 * sd * n ** -.2, (hi - lo) / 40, 1e-9);
  const dens = (y) => v.reduce((t, x) => t + Math.exp(-(((y - x) / h) ** 2) / 2), 0);
  const ys = Array.from({ length: 25 }, (_, i) => lo + (hi - lo) * i / 24), top = Math.max(...ys.map(dens), 1e-12);
  return { ys, at: (y) => Math.max(.12, dens(y) / top) };
};

// SVG for one violin centred at cx, with one dot per value. `yOf` maps a value to a height on the page, `half` is the widest
// half-width, and `dotColor(x)` may colour single dots (for example the ones that clipping cuts).
export const violinShapes = (values, cx, yOf, half, color, dotColor = () => color) => {
  const v = violin(values), w = (x) => v.at(x) * half;
  const right = v.ys.map((x) => `${(cx + w(x)).toFixed(1)},${yOf(x).toFixed(1)}`), left = v.ys.slice().reverse().map((x) => `${(cx - w(x)).toFixed(1)},${yOf(x).toFixed(1)}`);
  return [
    sv('polygon', { points: right.concat(left).join(' ') }, `fill:${color};opacity:.35;stroke:${color};stroke-width:1`),
    ...values.map((x, i) => sv('circle', { cx: cx + (((i * .618034) % 1) - .5) * 1.5 * w(x), cy: yOf(x), r: 1.3 }, `fill:${dotColor(x)};opacity:.85`)),
  ];
};
