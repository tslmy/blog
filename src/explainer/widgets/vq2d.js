import { ranges, reseedable } from '../core/controls.js';
import { $, sv, svgLine, svgText } from '../core/dom.js';
import { gauss, rng } from '../core/random.js';
import { fitLevels } from '../core/quantizer.js';
import { fillTable } from '../core/table.js';
import { axisLevels, gridPoints, had2, kmeans, nearestPoint, usage, usageFresh } from '../core/vq.js';

// Pairs of weights as points, and three or four ways to give each pair a stored position with the same number of bits, drawn
// side by side: a grid of levels for each weight on its own (evenly spaced or fitted), the grid turned 45 degrees with the bits
// moved to the long direction (data-scene="tilted" only), and a codebook of points fitted to the pairs (k-means). Each zone
// (the pairs that round to one point) is shaded by how many pairs it gets: the darker, the more. For the two grids that follow
// the axes, the strips below and beside the plot count the pairs that each level of w1 (columns) and of w2 (rows) gets.
// data-scene="round" draws independent weights, "tilted" correlated ones.
const N = 1500, R = 3.6, GAP = 12, TOP = 30, STRIP = 14;
const NAMES = { even: 'Even grid', fitted: 'Fitted grid', turned: 'Turned grid', moved: 'Turned, bits moved', book: 'Codebook' };
const shade = (v) => Math.max(0, Math.min(1, v));                    // 0..1, share of the darkest shade (twice a fair share)

export default (fig) => {
  const svg = $(fig, 'svg'), tab = $(fig, '.sx-stat'), note = $(fig, '.sx-readout'), tilted = fig.dataset.scene === 'tilted';
  const modes = tilted ? ['fitted', 'turned', 'moved', 'book'] : ['even', 'fitted', 'book'];
  const n = modes.length, PW = (640 - 10 - GAP * (n - 1)) / n, P = PW - STRIP - 4, H = TOP + P + STRIP + 4 + 60;
  svg.setAttribute('viewBox', `0 0 640 ${H.toFixed(0)}`);
  let pts = [], test = [], cache = {};
  const seed = reseedable(fig, tilted ? 23 : 7, () => rebuild());
  const ctl = ranges(fig, (k) => (k === 'rho' ? rebuild() : draw()), { b: (b) => `${b} (${2 ** b} levels per weight, ${4 ** b} points)`, rho: (v) => (v / 100).toFixed(2) });

  // The stored positions for one way of rounding; for the grids that follow the axes, also the levels of each weight.
  const quantizer = (mode, b) => cache[mode + b] ??= (() => {
    const L = 2 ** b;
    if (mode === 'book') return { book: kmeans(pts, L * L) };
    if (mode === 'even' || mode === 'fitted') { const lv = axisLevels(pts, L, mode === 'fitted'); return { book: gridPoints(lv), lv }; }
    const rp = pts.map(had2), fit = (i, count) => fitLevels(rp.map((p) => p[i]), count);
    let best = null;                                   // 'turned' keeps b bits on each axis; 'moved' tries every split of the 2b bits
    for (let b1 = mode === 'turned' ? b : 0; b1 <= (mode === 'turned' ? b : 2 * b); b1++) {
      const book = gridPoints([fit(0, 2 ** b1), fit(1, 2 ** (2 * b - b1))]).map(had2), u = usage(book, pts);
      if (!best || u.err < best.u.err) best = { book, u, split: [b1, 2 * b - b1] };
    }
    best.u = usageFresh(best.book, pts, test);          // picked on the pairs drawn, scored on fresh ones like the others
    return best;
  })();
  const stats = (mode, b) => { const o = quantizer(mode, b); return (o.u ??= usageFresh(o.book, pts, test)); };

  // The zones of one way of rounding as a picture: each pixel takes the shade of the point it rounds to, edges a thin line.
  const zones = (book, counts, fair, x, y) => {
    const W = 150, c = document.createElement('canvas'); c.width = c.height = W;
    const g = c.getContext('2d'), img = g.createImageData(W, W), idx = new Int16Array(W * W), st = getComputedStyle(svg);
    const blue = (st.getPropertyValue('--sx-blue') || '#2f6db3').trim(), hex = blue.match(/^#([0-9a-f]{6})$/i), rgb = hex ? [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) : [47, 109, 179];
    const ink = st.color.match(/\d+/g)?.map(Number) ?? [40, 40, 40];
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) idx[j * W + i] = nearestPoint(book, [(i + .5 - W / 2) / W * 2 * R, -(j + .5 - W / 2) / W * 2 * R]);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const k = idx[j * W + i], edge = (i + 1 < W && idx[j * W + i + 1] !== k) || (j + 1 < W && idx[(j + 1) * W + i] !== k);
      img.data.set(edge ? [...ink, 90] : [...rgb, Math.round(255 * (.04 + .86 * shade(counts[k] / (2 * fair))))], (j * W + i) * 4);
    }
    g.putImageData(img, 0, 0);
    return sv('image', { href: c.toDataURL(), x, y, width: P, height: P, preserveAspectRatio: 'none' }, 'pointer-events:none;image-rendering:pixelated');
  };

  const draw = () => {
    const b = ctl.b, kids = [];
    modes.forEach((mode, m) => {
      const o = quantizer(mode, b), u = stats(mode, b), x0 = 5 + m * (PW + GAP), px = x0 + STRIP + 4, py = TOP, K = o.book.length;
      const X = (v) => px + (v + R) / (2 * R) * P, Y = (v) => py + (R - v) / (2 * R) * P;
      kids.push(svgText(px + P / 2, 14, NAMES[mode] + (mode === 'moved' ? ` (${o.split.join(' + ')} bits)` : ''), 'middle', 'lbl rowname'));
      kids.push(svgText(px + P / 2, 26, `${(u.err * 100).toFixed(1)}% error, ${u.barely} barely used`, 'middle', 'lbl', n > 3 ? 'font-size:10px' : ''));
      kids.push(zones(o.book, u.counts, u.fair, px, py), sv('rect', { x: px, y: py, width: P, height: P }, 'fill:none;stroke:var(--sx-rule)'));
      o.book.forEach(([x, y], k) => {
        if (Math.abs(x) > R || Math.abs(y) > R) return;
        const low = u.counts[k] < u.fair / 4;
        kids.push(sv('circle', { cx: X(x), cy: Y(y), r: K > 16 ? 1.8 : 2.6 }, low ? 'fill:var(--bg);stroke:var(--sx-gold);stroke-width:1.2' : 'fill:var(--sx-gold);stroke:var(--bg);stroke-width:.6'));
      });
      if (o.lv) {                                      // pairs per level of each weight: columns below, rows to the left
        const fairL = N / o.lv[0].length;
        o.lv.forEach((ls, axis) => {
          const cnt = ls.map(() => 0);
          pts.forEach((p) => { let best = 0; ls.forEach((l, i) => { if (Math.abs(p[axis] - l) < Math.abs(p[axis] - ls[best])) best = i; }); cnt[best]++; });
          ls.forEach((l, i) => {
            const lo = Math.max(-R, i ? (ls[i - 1] + l) / 2 : -R), hi = Math.min(R, i < ls.length - 1 ? (l + ls[i + 1]) / 2 : R);
            if (hi <= lo) return;
            const style = `fill:color-mix(in srgb, var(--sx-blue) ${(4 + 86 * shade(cnt[i] / (2 * fairL))).toFixed(0)}%, var(--bg));stroke:var(--bg);stroke-width:.8`;
            const r = axis === 0 ? { x: X(lo), y: py + P + 4, width: X(hi) - X(lo), height: STRIP } : { x: x0, y: Y(hi), width: STRIP, height: Y(lo) - Y(hi) };
            kids.push(sv('rect', r, style));
            const big = axis === 0 ? r.width > 22 : r.height > 13, dark = cnt[i] / (2 * fairL) > .55;
            if (big) kids.push(svgText(r.x + r.width / 2, r.y + r.height / 2 + 3.5, String(cnt[i]), 'middle', 'lbl', `font-size:9px;${dark ? 'fill:var(--bg)' : ''}`));
          });
        });
        kids.push(svgText(px + P / 2, py + P + STRIP + 15, 'strips: pairs per level', 'middle', 'lbl', 'font-size:9px'));
      } else kids.push(svgText(px + P / 2, py + P + STRIP + 15, mode === 'book' ? 'no rows or columns' : 'grid along the turned axes', 'middle', 'lbl', 'font-size:9px'));
    });
    // the shade's key
    const ky = H - 30, kx = 200, kw = 240, steps = 12;
    for (let i = 0; i < steps; i++) kids.push(sv('rect', { x: kx + i * kw / steps, y: ky, width: kw / steps + .5, height: 9 }, `fill:color-mix(in srgb, var(--sx-blue) ${(4 + 86 * i / (steps - 1)).toFixed(0)}%, var(--bg))`));
    kids.push(svgText(kx - 6, ky + 8, 'pairs a zone gets: none', 'end'), svgText(kx + kw + 6, ky + 8, 'twice a fair share or more', 'start'),
      svgText(kx + kw / 2, ky + 21, 'gold dots: where a pair is stored; hollow: under a quarter of a fair share', 'middle', 'lbl', 'font-size:9px'));
    svg.replaceChildren(...kids);
    fillTable(tab, [['Rounding', 'Points barely used', 'Rounding error'], ...modes.map((m) => { const s = stats(m, b), K = quantizer(m, b).book.length, name = NAMES[m] + (m === 'moved' ? ` (${quantizer(m, b).split.join(' + ')} bits)` : ''); return [name, `${s.barely} of ${K}`, (s.err * 100).toFixed(1) + '%']; })], { heat: true });
    const best = modes.reduce((a, m) => (stats(m, b).err < stats(a, b).err ? m : a));
    note.textContent = `${4 ** b} points for ${N.toLocaleString('en-US')} pairs in every panel: ${2 * b} bits per pair, ${b} per weight. ${modes.map((m) => `${NAMES[m]}: ${stats(m, b).barely} points barely used, ${(stats(m, b).err * 100).toFixed(1)}% error`).join('. ')}. ${NAMES[best]} rounds best.`;
  };

  const rebuild = () => {
    const r = rng(seed()), rho = tilted ? ctl.rho / 100 : 0, c = Math.sqrt(1 - rho * rho);
    const draw1 = () => { const a = gauss(r), e = gauss(r); return [a, rho * a + c * e]; };
    pts = Array.from({ length: N }, draw1); test = Array.from({ length: N }, draw1);   // fitted on pts, error measured on test
    cache = {}; draw();
  };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => draw());
  rebuild();
};
