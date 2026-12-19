import { ranges, reseedable, switches } from '../core/controls.js';
import { $, sv, svgLine, svgText } from '../core/dom.js';
import { gauss, rng } from '../core/random.js';
import { hAxis } from '../core/axis.js';
import { fillTable } from '../core/table.js';

// HQQ on one group of 64 weights: the step comes from the group's smallest and largest weight and stays fixed; only the
// zero-point (where the grid of levels sits) moves. Each round rounds the weights, shrinks the rounding errors toward zero
// with an l_p penalty (p = 0.7), and sets the zero-point to the average that fits the rest; it stops when the mean absolute
// error stops falling. The weights are drawn with spread 0.02, like a real model's, and shown in units of that spread.
const G = 64, SD = .02, P = .7, BETA = 10, KAPPA = 1.01, ITERS = 20, N = 2000;
const fit = (W, b) => {
  const mx = Math.max(...W), mn = Math.min(...W), L = 2 ** b - 1, s = (mx - mn) / L, z0 = -mn / s;
  const deq = (z) => W.map((w) => (Math.min(L, Math.max(0, Math.round(w / s + z))) - z) * s);
  const shrink = (x, beta) => Math.sign(x) * Math.max(0, Math.abs(x) - Math.abs(x + 1e-12) ** (P - 1) / beta);
  let z = z0, beta = BETA, best = z0, bestErr = Infinity, rounds = 0, zeroed = 0;
  for (; rounds < ITERS; rounds++) {
    const r = deq(z), e = W.reduce((a, w, i) => a + Math.abs(w - r[i]), 0) / G;
    if (e >= bestErr) break;
    bestErr = e; best = z;
    const We = W.map((w, i) => shrink(w - r[i], beta)); zeroed += We.filter((x) => x === 0).length / G;
    z = W.reduce((a, w, i) => a + (Math.min(L, Math.max(0, Math.round(w / s + z))) - (w - We[i]) / s), 0) / G;
    beta *= KAPPA;
  }
  const rms = (z) => Math.sqrt(deq(z).reduce((a, r, i) => a + (W[i] - r) ** 2, 0) / G);
  let slide = z0, sErr = rms(z0);                    // the best slide, found by trying 401 positions within one step
  for (let i = -200; i <= 200; i++) { const zz = z0 + i / 400, e = rms(zz); if (e < sErr) { sErr = e; slide = zz; } }
  return { s, z0, z: best, slide, rounds, zeroed: zeroed / Math.max(1, rounds), rms, deq, L };
};

export default (fig) => {
  const svg = $(fig, 'svg'), tab = $(fig, '.sx-stat'), note = $(fig, '.sx-readout');
  let W = [];
  const seed = reseedable(fig, 8, () => { make(); draw(); });
  const sw = switches(fig, () => { make(); draw(); });
  const ctl = ranges(fig, () => draw(), { b: (b) => `${b} (${2 ** b} levels)` });
  const avg = {};
  const table = () => fillTable(tab, [['Bits', 'Smallest-to-largest grid', 'HQQ', 'Best slide'], ...[2, 3, 4].map((b) => {
    const key = b + String(sw.outlier), a = (avg[key] ??= (() => { const r = rng(77), t = [0, 0, 0];
      for (let i = 0; i < N; i++) { const g = Array.from({ length: G }, () => gauss(r) * SD); if (sw.outlier) g[0] = 6 * SD * (r() < .5 ? -1 : 1); const f = fit(g, b); t[0] += f.rms(f.z0) ** 2; t[1] += f.rms(f.z) ** 2; t[2] += f.rms(f.slide) ** 2; }
      return t.map((v) => Math.sqrt(v / N) / SD); })());
    return [`${b}`, ...a.map((v, i) => `${(v * 100).toFixed(1)}%${i ? ` (${((1 - v / a[0]) * 100).toFixed(1)}% less)` : ''}`)];
  })], { rowHeaders: true, heat: 'rows', red: true });
  // each method's column header takes the color of its grid lines, and the row for the chosen bits is marked
  const mark = (b) => {
    const trs = [...tab.querySelectorAll('tr')];
    ['var(--sx-gold)', 'var(--sx-blue)', 'var(--sx-green)'].forEach((c, j) => { const th = trs[0]?.children[j + 1]; if (th) { th.style.color = c; th.style.boxShadow = `inset 0 -3px ${c}`; } });
    trs.slice(1).forEach((tr) => tr.classList.toggle('cur', tr.firstChild?.textContent === String(b)));
  };
  const make = () => { const r = rng(seed()); W = Array.from({ length: G }, () => gauss(r) * SD); if (sw.outlier) W[0] = 6 * SD; };
  const draw = () => {
    const b = ctl.b, f = fit(W, b), kids = [], R = Math.max(...W.map(Math.abs)) / SD * 1.1, X = (v) => 330 + v / SD / R * 280;
    const rows = [['Smallest-to-largest grid', f.z0, 'var(--sx-gold)'], [`HQQ, after ${f.rounds} round${f.rounds === 1 ? '' : 's'}`, f.z, 'var(--sx-blue)'], ['Best slide', f.slide, 'var(--sx-green)']];
    kids.push(svgText(10, 18, `One group of 64 weights (in units of their spread), ${b} bits`, 'start', 'lbl rowname'));
    W.forEach((w, i) => kids.push(sv('circle', { cx: X(w), cy: 34 + (i % 4) * 6, r: 2.4 }, 'fill:var(--text);opacity:.55')));
    rows.forEach(([name, z, color], k) => {
      const y = 78 + k * 34;
      kids.push(svgText(10, y + 4, name, 'start', 'lbl rowname'), svgLine(X(-R * SD), y, X(R * SD), y, 'ax'));
      for (let q = 0; q <= f.L; q++) kids.push(svgLine(X((q - z) * f.s), y - 9, X((q - z) * f.s), y + 9, '', `stroke:${color};stroke-width:2.5`));
      kids.push(svgText(630, y + 4, `${(f.rms(z) / SD * 100).toFixed(1)}%`, 'end', 'lbl val'));
    });
    // The rounding error against where the grid sits, within one step either way.
    const x0 = 70, x1 = 610, yb = 330, zs = Array.from({ length: 101 }, (_, i) => f.z0 - .5 + i / 100), es = zs.map((z) => f.rms(z) / SD), top = Math.max(...es) * 1.05;
    const XS = (z) => x0 + (z - f.z0 + .5) * (x1 - x0), YS = (v) => yb - v / top * 110;
    kids.push(svgText(10, 196, 'Rounding error as the grid slides, at a fixed step', 'start', 'lbl rowname'));
    kids.push(...hAxis({ x0, x1, y: yb, ticks: [[XS(f.z0 - .5), '½ step left'], [XS(f.z0), 'start'], [XS(f.z0 + .5), '½ step right']] }));
    kids.push(sv('path', { d: es.map((v, i) => `${i ? 'L' : 'M'}${XS(zs[i]).toFixed(1)},${YS(v).toFixed(1)}`).join('') }, 'fill:none;stroke:var(--text);stroke-width:1.5'));
    rows.forEach(([, z, color]) => kids.push(sv('circle', { cx: XS(z), cy: YS(f.rms(z) / SD), r: 5 }, `fill:${color}`)));
    kids.push(svgLine(x0, yb, x0, YS(top), 'ax'), svgText(x0 - 6, YS(top) + 10, `${(top * 100).toFixed(0)}%`, 'end'), svgText(x0 - 6, yb, '0', 'end'));
    svg.replaceChildren(...kids);
    table();
    mark(b);
    const a = f.rms(f.z0) / SD, h = f.rms(f.z) / SD;
    note.textContent = `This group: the grid set by the smallest and largest weight rounds with ${(a * 100).toFixed(1)}% error (as a share of the weights' spread); HQQ moves it by ${Math.abs(f.z - f.z0).toFixed(2)} of a step in ${f.rounds} round${f.rounds === 1 ? '' : 's'} and gets ${(h * 100).toFixed(1)}%. Its shrink step set ${(f.zeroed * 100).toFixed(0)}% of the errors to zero, so each update was ${f.zeroed > .99 ? 'the plain average' : 'close to the plain average'}.`;
  };
  make(); draw();
};
