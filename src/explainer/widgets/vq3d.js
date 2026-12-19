import { choice, reseedable, switches } from '../core/controls.js';
import { $, sv } from '../core/dom.js';
import { gauss, rng } from '../core/random.js';
import { spin } from '../core/spin.js';
import { fillTable } from '../core/table.js';
import { axisLevels, gridPoints, kmeans, nearestPoint, usageFresh } from '../core/vq.js';

// Groups of three weights as points in 3D, 64 stored positions either way (2 bits per weight): the 4 x 4 x 4 grid of each weight's
// own fitted levels, or 64 points fitted to the groups together (k-means). The groups move together along the diagonal (1, 1, 1),
// with heavy (Laplace) tails along it. Drag to turn the view.
// With data-scene="round", the groups are independent bell-curve weights instead, and a third way joins: an even grid, with
// each weight's 4 levels spread evenly from its smallest value to its largest, as in the 2D figure of pairs.
const N = 700, FIT = 3000, CX = 320, CY = 190, S = 52, A = 3.2;

export default (fig) => {
  const svg = $(fig, 'svg'), tab = $(fig, '.sx-stat'), note = $(fig, '.sx-readout'), view = { yaw: -.75, pitch: .35 };
  const round = fig.dataset.scene === 'round';
  const NAMES = round ? { even: 'Even grid', grid: 'Fitted grid', book: 'Codebook' } : { grid: 'One weight at a time', book: 'All three at once' };
  let pts = [], fitSet = [], test = [], cache = {};
  const seed = reseedable(fig, 31, () => rebuild());
  const q = choice(fig, 'q', () => draw());
  const sw = switches(fig, () => draw());
  const quant = (mode) => cache[mode] ??= (() => {
    const levels = axisLevels(fitSet, 4, mode !== 'even'), book = mode === 'book' ? kmeans(fitSet, 64, { steps: 40 }) : gridPoints(levels);
    return { levels, book, u: usageFresh(book, pts, test) };
  })();
  const proj = (p) => {
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch), x1 = p[0] * cy - p[1] * sy, y1 = p[0] * sy + p[1] * cy;
    return [CX + S * x1, CY - S * (p[2] * cp + y1 * sp), y1 * cp - p[2] * sp];
  };
  const draw = () => {
    const mode = q.value, o = quant(mode), isGrid = mode !== 'book', grid = o, kids = [];
    const seg = (a, b, style) => { const [x1, y1] = proj(a), [x2, y2] = proj(b); return sv('line', { x1, y1, x2, y2 }, style); };
    const unit = (i, v) => [0, 1, 2].map((j) => (j === i ? v : 0));
    // axes, with a tick at every level that the weight on that axis has on its own
    ['w₁', 'w₂', 'w₃'].forEach((name, i) => {
      kids.push(seg(unit(i, -A), unit(i, A), 'stroke:var(--muted);stroke-width:1'));
      const [tx, ty] = proj(unit(i, A * 1.08)), t = sv('text', { x: tx, y: ty + 4, 'text-anchor': 'middle', class: 'lbl axl' }); t.textContent = name; kids.push(t);
      const off = unit((i + 2) % 3, .12);
      if (isGrid) grid.levels[i].forEach((l) => kids.push(seg(unit(i, l).map((x, j) => x - off[j]), unit(i, l).map((x, j) => x + off[j]), 'stroke:var(--sx-gold);stroke-width:2.2')));
    });
    if (isGrid) {                                      // faint lines through the grid, along each axis
      const [l0, l1, l2] = grid.levels, end = (ls) => [ls[0], ls[ls.length - 1]];
      l1.forEach((b) => l2.forEach((c) => kids.push(seg([end(l0)[0], b, c], [end(l0)[1], b, c], 'stroke:var(--sx-gold);stroke-width:.8;opacity:.3'))));
      l0.forEach((a) => l2.forEach((c) => kids.push(seg([a, end(l1)[0], c], [a, end(l1)[1], c], 'stroke:var(--sx-gold);stroke-width:.8;opacity:.3'))));
      l0.forEach((a) => l1.forEach((b) => kids.push(seg([a, b, end(l2)[0]], [a, b, end(l2)[1]], 'stroke:var(--sx-gold);stroke-width:.8;opacity:.3'))));
    }
    const marks = [];
    pts.forEach((p) => {
      const [x, y, d] = proj(p);
      if (sw.snap) { const c = o.book[nearestPoint(o.book, p)]; marks.push({ d: d + .001, node: seg(p, c, 'stroke:var(--sx-red);stroke-width:1;opacity:.35') }); }
      marks.push({ d, node: sv('circle', { cx: x, cy: y, r: 1.9 }, 'fill:var(--sx-blue);opacity:.5') });
    });
    o.book.forEach((c, k) => {
      const [x, y, d] = proj(c), low = o.u.counts[k] < o.u.fair / 4;
      marks.push({ d: d - .001, node: sv('circle', { cx: x, cy: y, r: 3.8 }, low ? 'fill:var(--bg);stroke:var(--sx-gold);stroke-width:1.6' : 'fill:var(--sx-gold);stroke:var(--bg);stroke-width:1') });
    });
    marks.sort((a, b) => b.d - a.d).forEach((m) => kids.push(m.node));
    svg.replaceChildren(...kids);
    const row = (m, name) => { const s = quant(m).u; return [name, `${s.barely} of 64`, (s.err * 100).toFixed(1) + '%']; };
    const modes = Object.keys(NAMES);
    fillTable(tab, [['Rounding', 'Points barely used', 'Rounding error'], ...modes.map((m) => row(m, NAMES[m]))], { heat: true });
    tab.querySelectorAll('tr')[modes.indexOf(mode) + 1]?.classList.add('cur');
    note.textContent = `${NAMES[mode]}: 64 points for ${N} groups of three weights, 6 bits per group, 2 per weight. ${o.u.barely} of the 64 points get under a quarter of a fair share of groups (hollow). The rounding error is ${(o.u.err * 100).toFixed(1)}% of the weights' size.`;
  };
  const rebuild = () => {
    const r = rng(seed()), d = 1 / Math.sqrt(3);
    const laplace = () => { const u = r() - .5; return -.75 * Math.sign(u) * Math.log(1 - 2 * Math.abs(u) + 1e-12); };
    const draw1 = round ? () => [0, 1, 2].map(() => gauss(r)) : () => { const t = laplace(); return [0, 1, 2].map(() => t * d * 1.7 + .3 * gauss(r)); };
    pts = Array.from({ length: N }, draw1); test = Array.from({ length: FIT }, draw1);   // error measured on fresh groups
    fitSet = [...pts, ...Array.from({ length: FIT - N }, draw1)];                         // fitted on the groups drawn and more like them, so 64 points have enough to fit
    cache = {}; draw();
  };
  let drag = null;
  svg.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch }; svg.setPointerCapture?.(e.pointerId); });
  svg.addEventListener('pointermove', (e) => { if (!drag) return; view.yaw = drag.yaw + (e.clientX - drag.x) * .01; view.pitch = Math.max(-1.4, Math.min(1.4, drag.pitch + (e.clientY - drag.y) * .01)); draw(); });
  const stop = () => { drag = null; };
  svg.addEventListener('pointerup', stop); svg.addEventListener('pointercancel', stop);
  spin(fig, view, draw, () => !!drag);
  rebuild();
};
