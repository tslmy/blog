import { legend } from '../core/bars.js';
import { reseedable } from '../core/controls.js';
import { $, sv } from '../core/dom.js';
import { gauss, rng } from '../core/random.js';
import { spin } from '../core/spin.js';
import { fillTable } from '../core/table.js';
import { axisLevels, gridPoints, kmeans, usage } from '../core/vq.js';

// The cost figure's question with correlation as a second axis: the rounding error at 2 bits per weight, on fresh groups, for
// groups of 1 to 4 weights and correlations from 0 to 0.9 between the weights of a group. Two surfaces: one weight at a time
// (each weight's own Lloyd levels, gold) and the group at once (a k-means codebook, blue). The cells are fitted one at a time,
// so the surface fills in while the page stays responsive. Drag to turn the view. The table below shows how the codebook
// grows with the group, and how long fitting it took here (at correlation 0); groups of 8 are estimated from groups of 4.
const SIZES = [1, 2, 3, 4], RHOS = [0, .2, .4, .6, .8, .9], N = 2000, BITS = 2, ZMAX = .4;
const CX = 320, CY = 240, S = 95;
const fmt = (v) => v.toLocaleString('en-US'), bytes = (b) => (b >= 2 ** 20 ? `${(b / 2 ** 20).toFixed(b >= 10 * 2 ** 20 ? 0 : 1)} MiB` : b >= 1024 ? `${(b / 1024).toFixed(b >= 10240 ? 0 : 1)} KiB` : `${b} bytes`);
const ms = (v) => (v == null ? '…' : v >= 60000 ? `${(v / 60000).toFixed(0)} min` : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.max(1, Math.round(v))} ms`);

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), tab = $(fig, '.sx-stat'), view = { yaw: -.6, pitch: .45 };
  let res = {}, job = 0;
  const seed = reseedable(fig, 5, () => run());
  const groups = (r, d, rho) => Array.from({ length: N }, () => { const a = gauss(r); return Array.from({ length: d }, () => Math.sqrt(rho) * a + Math.sqrt(1 - rho) * gauss(r)); });
  // data -> box: group size along x, correlation along y, error up (z), each scaled to about -1.2..1.2 (z: 0..1.6)
  const X = (i) => -1.2 + i * 2.4 / (SIZES.length - 1), Y = (j) => -1.2 + j * 2.4 / (RHOS.length - 1), Z = (e) => e / ZMAX * 1.6;
  const proj = ([x, y, z]) => {
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch), x1 = x * cy - y * sy, y1 = x * sy + y * cy;
    return [CX + S * x1, CY - S * (z * cp + y1 * sp), y1 * cp - z * sp];
  };
  const text = (p, str, anchor = 'middle', cls = 'lbl') => { const [x, y] = proj(p), t = sv('text', { x, y, 'text-anchor': anchor, class: cls }); t.textContent = str; return t; };
  const line = (a, b, style) => { const [x1, y1] = proj(a), [x2, y2] = proj(b); return sv('line', { x1, y1, x2, y2 }, style); };
  const draw = () => {
    const kids = [], faces = [];
    // floor grid and axes
    SIZES.forEach((_, i) => kids.push(line([X(i), Y(0), 0], [X(i), Y(RHOS.length - 1), 0], 'stroke:var(--sx-rule);stroke-width:.8')));
    RHOS.forEach((_, j) => kids.push(line([X(0), Y(j), 0], [X(SIZES.length - 1), Y(j), 0], 'stroke:var(--sx-rule);stroke-width:.8')));
    [.1, .2, .3, .4].forEach((e) => { kids.push(line([X(0), Y(RHOS.length - 1), Z(e)], [X(0) - .06, Y(RHOS.length - 1), Z(e)], 'stroke:var(--muted)'), text([X(0) - .1, Y(RHOS.length - 1), Z(e) - .03], `${e * 100}%`, 'end')); });
    kids.push(line([X(0), Y(RHOS.length - 1), 0], [X(0), Y(RHOS.length - 1), Z(ZMAX)], 'stroke:var(--muted)'));
    SIZES.forEach((d, i) => kids.push(text([X(i), Y(0) - .22, 0], String(d))));
    RHOS.forEach((r, j) => kids.push(text([X(SIZES.length - 1) + .22, Y(j), 0], r.toFixed(1))));
    kids.push(text([0, Y(0) - .5, 0], 'weights per group', 'middle', 'lbl axl'), text([X(SIZES.length - 1) + .55, 0, 0], 'correlation', 'middle', 'lbl axl'),
      text([X(0), Y(RHOS.length - 1), Z(ZMAX) + .15], 'rounding error', 'middle', 'lbl axl'));
    // the two surfaces, as quads sorted back to front
    [['grid', 'var(--sx-gold)', .35], ['book', 'var(--sx-blue)', .6]].forEach(([k, color, op]) => {
      for (let i = 0; i + 1 < SIZES.length; i++) for (let j = 0; j + 1 < RHOS.length; j++) {
        const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        if (c.some(([a, b]) => !res[`${a},${b}`])) continue;
        const pts = c.map(([a, b]) => proj([X(a), Y(b), Z(res[`${a},${b}`][k])]));
        faces.push({ d: pts.reduce((s, p) => s + p[2], 0) / 4, node: sv('polygon', { points: pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ') }, `fill:${color};fill-opacity:${op};stroke:${color};stroke-width:.8`) });
      }
    });
    faces.sort((a, b) => b.d - a.d).forEach((f) => kids.push(f.node));
    kids.push(...legend({ y: 392, items: [['var(--sx-gold)', 'one weight at a time (Lloyd levels)'], ['var(--sx-blue)', 'the group at once (k-means codebook)']] }).nodes);   // fixed below the plot; it does not turn with the view
    svg.replaceChildren(...kids);
    if (tab) {
      const t = (i) => res[`${i},0`]?.ms, t4 = t(SIZES.length - 1);
      fillTable(tab, [['Group size', 'Codebook points', 'Codebook in 16-bit numbers', 'Distances to check per group', 'Time to fit the codebook here'],
        ...[1, 2, 3, 4, 8].map((d, i) => { const K = 2 ** (BITS * d); return [`${d} weight${d > 1 ? 's' : ''}`, { text: fmt(K), v: Math.log2(K) }, { text: bytes(K * d * 2), v: Math.log2(K * d * 2) }, { text: fmt(K), v: Math.log2(K) },
          d === 8 ? (t4 != null ? { text: `about ${ms(t4 * 512)} (estimated, not run)`, v: Math.log10(Math.max(1, t4 * 512)) } : { text: '…' }) : { text: ms(t(i)), v: t(i) != null ? Math.log10(Math.max(1, t(i))) : null }]; })], { heat: true, red: [2, 3, 4] });   // size, distances and time get worse as they grow; the point count stays gold
    }
    const done = Object.keys(res).length, all = SIZES.length * RHOS.length, far = res[`${SIZES.length - 1},${RHOS.length - 1}`], near = res[`${SIZES.length - 1},0`];
    note.textContent = done < all ? `Fitting codebooks… ${done} of ${all} done.`
      : `One weight at a time stays near ${(far.grid * 100).toFixed(0)}% everywhere. The codebook drops as groups grow and weights move together: for groups of 4 it is ${(near.book * 100).toFixed(1)}% at correlation 0 and ${(far.book * 100).toFixed(1)}% at 0.9.`;
  };
  const run = () => {
    const me = ++job, cells = [];
    res = {};
    SIZES.forEach((_, i) => RHOS.forEach((__, j) => cells.push([i, j])));
    draw();
    const step = (k) => {
      if (me !== job || k >= cells.length) return;
      const [i, j] = cells[k], d = SIZES[i], r = rng(seed() + 1000 * d + 17 * j), fit = groups(r, d, RHOS[j]), test = groups(r, d, RHOS[j]);
      const t0 = performance.now(), book = kmeans(fit, 2 ** (BITS * d), { steps: 20 }), t1 = performance.now();
      res[`${i},${j}`] = { grid: usage(gridPoints(axisLevels(fit, 2 ** BITS)), test).err, book: usage(book, test).err, ms: t1 - t0 };
      draw();
      setTimeout(() => step(k + 1), 0);
    };
    setTimeout(() => step(0), 0);
  };
  let drag = null;
  svg.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch }; svg.setPointerCapture?.(e.pointerId); });
  svg.addEventListener('pointermove', (e) => { if (!drag) return; view.yaw = drag.yaw + (e.clientX - drag.x) * .01; view.pitch = Math.max(.1, Math.min(.8, drag.pitch + (e.clientY - drag.y) * .01)); draw(); });
  const stop = () => { drag = null; };
  svg.addEventListener('pointerup', stop); svg.addEventListener('pointercancel', stop);
  spin(fig, view, draw, () => !!drag);
  run();
};
