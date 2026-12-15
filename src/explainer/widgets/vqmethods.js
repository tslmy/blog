import { $, sv, svgLine, svgText } from '../core/dom.js';
import { choice, reseedable } from '../core/controls.js';
import { gauss, rng } from '../core/random.js';
import { kmeans, nearestPoint } from '../core/vq.js';
import { evenLevels } from '../core/quantizer.js';

// The real methods of this section, one small picture each. Pick a tab; "New example" draws new weights.
const NF4 = [-1, -0.6962, -0.5251, -0.3949, -0.2844, -0.1848, -0.0911, 0, 0.0796, 0.1609, 0.2461, 0.3379, 0.4407, 0.5626, 0.7230, 1];
const NOTES = {
  nf4: 'NF4 (used by QLoRA): 16 fixed levels, spaced so that each holds about the same share of a bell curve. Each block of 64 weights is divided by its largest weight first, so the levels fit any block. Nothing is fitted per layer.',
  squeeze: 'SqueezeLLM: a 1D codebook fitted to each row by k-means, where each weight counts as much as its sensitivity (dot size: how much the output changes when that weight moves). A few extreme weights (red) are kept aside in full precision.',
  gptvq: 'GPTVQ: rounds two columns at a time to a 2D codebook, like GPTQ does one at a time. The error each step makes is pushed into the columns still waiting, which shift to make up for it. Press Next step.',
  quipsharp: 'QuIP#: points on a lattice instead of a fitted codebook. This is the 2D cousin, a hexagonal lattice; QuIP# uses the E8 lattice in 8 dimensions. Its codebook stores points without their signs and keeps the signs in a few extra bits, so the stored book stays small. Lattice points are spread as evenly as points can be, so no fitting is needed.',
  aqlm: 'AQLM: a group is stored as the sum of one point from each of two small codebooks. Two books of 4 points make 4 × 4 = 16 sums (gold) from only 8 stored points. AQLM uses books of thousands of points in 8 dimensions.',
};

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), stepBtn = $(fig, '[data-act=step]');
  let r, gstep = 0;
  const seed = reseedable(fig, 3, () => { gstep = 0; draw(); });
  const X = (v) => 320 + v * 260;
  const nf4 = () => {
    const w = Array.from({ length: 64 }, () => gauss(r)), m = Math.max(...w.map(Math.abs)), u = w.map((x) => x / m), k = [];
    const even = evenLevels(-1, 1, 16);
    const err = (lv) => Math.sqrt(u.reduce((a, x) => a + Math.min(...lv.map((l) => (x - l) ** 2)), 0) / u.length);
    k.push(svgText(20, 30, 'One block of 64 weights, divided by its largest', 'start', 'lbl rowname'));
    u.forEach((x, i) => k.push(sv('circle', { cx: X(x), cy: 70 + (i % 6) * 5, r: 2.5 }, 'fill:var(--sx-blue);opacity:.7')));
    k.push(svgLine(X(-1), 120, X(1), 120, 'ax'), svgText(40, 124, 'NF4', 'start', 'lbl rowname'));
    NF4.forEach((l) => k.push(svgLine(X(l), 110, X(l), 130, '', 'stroke:var(--sx-gold);stroke-width:2.5')));
    k.push(svgLine(X(-1), 170, X(1), 170, 'ax'), svgText(40, 174, 'even', 'start', 'lbl rowname'));
    even.forEach((l) => k.push(svgLine(X(l), 160, X(l), 180, '', 'stroke:var(--muted);stroke-width:2.5')));
    k.push(svgText(320, 215, `rounding error: NF4 ${err(NF4).toFixed(3)}, even levels ${err(even).toFixed(3)}`, 'middle', 'lbl', 'fill:var(--text)'));
    return k;
  };
  const squeeze = () => {
    const n = 48, w = Array.from({ length: n }, () => gauss(r) * .5), s = w.map(() => Math.exp(gauss(r) * .8));
    [5, 30].forEach((i) => { w[i] = (r() < .5 ? -1 : 1) * (2.2 + r()); });
    const keep = w.map((x, i) => [Math.abs(x), i]).sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, i]) => i);
    const rest = w.map((x, i) => [x, s[i], i]).filter(([, , i]) => !keep.includes(i));
    let lv = evenLevels(-1.2, 1.2, 8);
    for (let it = 0; it < 30; it++) {     // weighted k-means in 1D
      const sum = lv.map(() => 0), wt = lv.map(() => 0);
      rest.forEach(([x, si]) => { const k = lv.reduce((b, l, j) => (Math.abs(x - l) < Math.abs(x - lv[b]) ? j : b), 0); sum[k] += x * si; wt[k] += si; });
      lv = lv.map((l, j) => (wt[j] ? sum[j] / wt[j] : l));
    }
    const Y = (v) => 320 + v * 90, k = [svgText(20, 30, 'One row of 48 weights; dot size is sensitivity', 'start', 'lbl rowname')];
    k.push(svgLine(Y(-3.3), 110, Y(3.3), 110, 'ax'));
    rest.forEach(([x, si], i) => k.push(sv('circle', { cx: Y(x), cy: 80 + (i % 4) * 8, r: 1.5 + 2.2 * Math.sqrt(si) }, 'fill:var(--sx-blue);opacity:.55')));
    keep.forEach((i) => k.push(sv('circle', { cx: Y(w[i]), cy: 84, r: 5 }, 'fill:var(--sx-red)'), svgText(Y(w[i]), 70, 'kept aside', 'middle', 'lbl', 'fill:var(--sx-red)')));
    lv.forEach((l) => k.push(svgLine(Y(l), 100, Y(l), 120, '', 'stroke:var(--sx-gold);stroke-width:2.5')));
    k.push(svgText(320, 150, '8 levels (3 bits), pulled toward the sensitive weights', 'middle', 'lbl', 'fill:var(--sx-gold)'));
    k.push(svgText(320, 175, 'The kept-aside weights are stored as a short list: their place in the row and their full value.', 'middle', 'lbl'));
    return k;
  };
  const gptvq = () => {
    const R = 8, Cn = 12, cell = 22, x0 = 40, y0 = 50, k = [svgText(x0, 30, 'A weight matrix, rounded two columns at a time', 'start', 'lbl rowname')];
    for (let i = 0; i < R; i++) for (let j = 0; j < Cn; j++) {
      const done = j < gstep * 2, cur = j >= gstep * 2 && j < gstep * 2 + 2 && gstep < Cn / 2, moved = gstep > 0 && j >= gstep * 2 && !cur;
      k.push(sv('rect', { x: x0 + j * cell, y: y0 + i * cell, width: cell - 2, height: cell - 2, rx: 2 },
        `fill:${done ? 'var(--sx-gold)' : cur ? 'var(--sx-red)' : 'var(--sx-blue)'};opacity:${done ? .8 : cur ? .8 : moved ? .55 : .25}`));
    }
    k.push(svgText(x0, y0 + R * cell + 18, 'gold: rounded; red: being rounded now', 'start', 'lbl'), svgText(x0, y0 + R * cell + 32, 'blue: waiting (darker once it has taken on error)', 'start', 'lbl'));
    // the 2D picture of the current pair: its 8 rows as points, and a 2D codebook
    const px = 420, py = 140, s = 40, pts = Array.from({ length: 60 }, () => [gauss(r), gauss(r)]), book = kmeans(pts, 8, { seed: 7 });
    k.push(svgText(px, 30, 'each row\'s pair of weights is one point', 'middle', 'lbl rowname'));
    pts.slice(0, R).forEach((p) => { const q = book[nearestPoint(book, p)]; k.push(svgLine(px + p[0] * s, py - p[1] * s, px + q[0] * s, py - q[1] * s, '', 'stroke:var(--sx-red);opacity:.6'), sv('circle', { cx: px + p[0] * s, cy: py - p[1] * s, r: 3 }, 'fill:var(--sx-blue)')); });
    book.forEach((q) => k.push(sv('circle', { cx: px + q[0] * s, cy: py - q[1] * s, r: 4.5 }, 'fill:var(--sx-gold)')));
    k.push(svgText(px + 60, 272, gstep >= Cn / 2 ? 'all columns rounded' : `step ${gstep + 1} of ${Cn / 2}: red lines are the error pushed on`, 'middle', 'lbl', 'fill:var(--text)'));
    return k;
  };
  const quipsharp = () => {
    const px = 320, py = 130, s = 38, k = [svgText(20, 30, 'Pairs of weights and a hexagonal lattice', 'start', 'lbl rowname')], lat = [];
    for (let a = -5; a <= 5; a++) for (let b = -4; b <= 4; b++) { const p = [a + (b % 2 ? .5 : 0), b * Math.sqrt(3) / 2].map((v) => v * .8); if (Math.abs(p[0]) < 2.9 && Math.abs(p[1]) < 2.6) lat.push(p); }
    lat.forEach((p) => k.push(sv('circle', { cx: px + p[0] * s, cy: py - p[1] * s, r: 3.5 }, 'fill:var(--sx-gold)')));
    for (let i = 0; i < 30; i++) { const p = [gauss(r) * .9, gauss(r) * .9], q = lat[nearestPoint(lat, p)];
      k.push(svgLine(px + p[0] * s, py - p[1] * s, px + q[0] * s, py - q[1] * s, '', 'stroke:var(--sx-red);opacity:.5'), sv('circle', { cx: px + p[0] * s, cy: py - p[1] * s, r: 2.5 }, 'fill:var(--sx-blue)')); }
    k.push(svgLine(px, 20, px, 240, 'ax'), svgLine(px - 120, py, px + 120, py, 'ax'));
    k.push(svgText(px + 130, 60, 'Every lattice point is', 'start'), svgText(px + 130, 76, 'the same distance from', 'start'), svgText(px + 130, 92, 'its six neighbours:', 'start'), svgText(px + 130, 108, 'the tightest packing in 2D.', 'start'));
    return k;
  };
  const aqlm = () => {
    const A = Array.from({ length: 4 }, () => [gauss(r) * .9, gauss(r) * .9]), B = Array.from({ length: 4 }, () => [gauss(r) * .45, gauss(r) * .45]);
    const k = [], s = 45;
    const panel = (x0, pts, color, title) => { k.push(svgText(x0, 30, title, 'middle', 'lbl rowname'), svgLine(x0 - 80, 130, x0 + 80, 130, 'ax'), svgLine(x0, 50, x0, 210, 'ax')); pts.forEach((p) => k.push(sv('circle', { cx: x0 + p[0] * s, cy: 130 - p[1] * s, r: 5 }, `fill:${color}`))); };
    panel(100, A, 'var(--sx-blue)', 'Codebook 1');
    k.push(svgText(200, 135, '+', 'middle', 'lbl', 'font-size:22px'));
    panel(300, B, 'var(--sx-purple)', 'Codebook 2');
    k.push(svgText(400, 135, '=', 'middle', 'lbl', 'font-size:22px'));
    k.push(svgText(520, 30, 'All 16 sums', 'middle', 'lbl rowname'), svgLine(440, 130, 600, 130, 'ax'), svgLine(520, 50, 520, 210, 'ax'));
    A.forEach((a) => B.forEach((b) => k.push(svgLine(520 + a[0] * s, 130 - a[1] * s, 520 + (a[0] + b[0]) * s, 130 - (a[1] + b[1]) * s, '', 'stroke:var(--sx-purple);opacity:.4'), sv('circle', { cx: 520 + (a[0] + b[0]) * s, cy: 130 - (a[1] + b[1]) * s, r: 4 }, 'fill:var(--sx-gold)'))));
    A.forEach((a) => k.push(sv('circle', { cx: 520 + a[0] * s, cy: 130 - a[1] * s, r: 3 }, 'fill:none;stroke:var(--sx-blue)')));
    k.push(svgText(320, 245, 'A group is stored as two small indices: 2 bits for book 1 and 2 bits for book 2.', 'middle', 'lbl'));
    return k;
  };
  const DRAW = { nf4, squeeze, gptvq, quipsharp, aqlm };
  const draw = () => {
    r = rng(seed());
    const t = tab.value;
    if (stepBtn) stepBtn.hidden = t !== 'gptvq';
    svg.replaceChildren(...DRAW[t]());
    note.textContent = NOTES[t];
  };
  const tab = choice(fig, 'vm', () => { gstep = 0; draw(); });
  stepBtn?.addEventListener('click', () => { gstep = (gstep + 1) % 7; draw(); });
  draw();
};
