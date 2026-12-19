import { $, sv, svgLine, svgText } from '../core/dom.js';
import { choice, reseedable, switches } from '../core/controls.js';
import { gauss, rng } from '../core/random.js';
import { kmeans, nearestPoint } from '../core/vq.js';
import { evenLevels } from '../core/quantizer.js';

// The real methods of this section, one small picture each. A figure with data-method shows that one method (its text is
// in the post, so the readout stays empty); a figure without it picks the method with data-vm buttons.
const NF4 = [-1, -0.6962, -0.5251, -0.3949, -0.2844, -0.1848, -0.0911, 0, 0.0796, 0.1609, 0.2461, 0.3379, 0.4407, 0.5626, 0.7230, 1];
const NOTES = {
  nf4: 'NF4 (used by QLoRA): 16 fixed levels, spaced so that each holds about the same share of a bell curve. Each block of 64 weights is divided by its largest weight first, so the levels fit any block. Nothing is fitted per layer.',
  squeeze: 'SqueezeLLM: a 1D codebook fitted to each row by k-means, where each weight counts as much as its sensitivity (dot size: how much the output changes when that weight moves). A few extreme weights (red) are kept aside in full precision.',
  gptvq: 'GPTVQ: rounds two columns at a time to a 2D codebook, like GPTQ does one at a time. The error each step makes is pushed into the columns still waiting, which shift to make up for it. Press Next step.',
  quipsharp: 'QuIP#: points on a lattice instead of a fitted codebook. This is the 2D cousin, a hexagonal lattice; QuIP# uses the E8 lattice in 8 dimensions. Its codebook stores points without their signs and keeps the signs in a few extra bits, so the stored book stays small. Lattice points are spread as evenly as points can be, so no fitting is needed.',
  aqlm: 'AQLM: a group is stored as the sum of one point from each of two small codebooks. Two books of 4 points make 4 × 4 = 16 sums (gold) from only 8 stored points. AQLM uses books of up to 65,536 points in 8 dimensions.',
};

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), stepBtn = $(fig, '[data-act=step]');
  let r, gstep = 0;
  const seed = reseedable(fig, 3, () => { gstep = 0; if (!aqPlaying) aqT = Infinity; draw(); });   // new weights while paused show them finished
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
  // GPTVQ, run for real on a small made-up layer: 64 rows, 12 columns, and inputs whose neighbouring features move together.
  // Each step fits a 16-point 2D codebook to the current pair of columns, rounds each row's pair to it, and pushes the error
  // into the columns still waiting, weighted by the inverse Hessian, as GPTQ does. Everything is recomputed from the seed,
  // up to the current step, so "next step" moves the real numbers.
  const gptvqRun = (upto) => {
    const R = 64, C = 12, N = 96, K = 16, RHO = .8;   // 16 points for a pair: 2 bits per weight
    const X = Array.from({ length: N }, () => { const z = Array.from({ length: C + 1 }, () => gauss(r)); return Array.from({ length: C }, (_, j) => z[j + 1] + RHO * z[j]); });
    const W0 = Array.from({ length: R }, () => Array.from({ length: C }, () => gauss(r)));
    const H = Array.from({ length: C }, (_, a) => Array.from({ length: C }, (_, b) => X.reduce((t, x) => t + x[a] * x[b], 0) / N + (a === b ? .01 : 0)));
    const inv = (M) => { const n = M.length, A = M.map((row, i) => [...row, ...row.map((_, j) => +(i === j))]);
      for (let i = 0; i < n; i++) { const p = A[i][i]; for (let j = 0; j < 2 * n; j++) A[i][j] /= p; for (let k = 0; k < n; k++) if (k !== i) { const f = A[k][i]; for (let j = 0; j < 2 * n; j++) A[k][j] -= f * A[i][j]; } }
      return A.map((row) => row.slice(n)); };
    const Hi = inv(H), L = Hi.map(() => Array(C).fill(0));                   // Hi = L Lᵀ; GPTQ uses U = Lᵀ, the upper factor
    for (let i = 0; i < C; i++) for (let j = 0; j <= i; j++) { let t = Hi[i][j]; for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(t) : t / L[j][j]; }
    const U = (a, b) => L[b][a];
    const W = W0.map((row) => [...row]), Q = W0.map((row) => [...row]);
    const roundPair = (M, c) => { const pts = M.map((row) => [row[c], row[c + 1]]), book = kmeans(pts, K, { seed: 7 }); return { pts, book, q: pts.map((p) => book[nearestPoint(book, p)]) }; };
    let cur = null;
    for (let st = 0; st < C / 2; st++) {
      const c = 2 * st, rp = roundPair(W, c);
      if (st === upto) { cur = { c, ...rp, before: W0.map((row) => [row[c], row[c + 1]]) }; break; }
      // push the pair's error on: W[:, c+2:] -= E · inv(U_cc) · U_c,rest, with U_cc the 2×2 upper-triangular block
      const a = U(c, c), b = U(c, c + 1), d = U(c + 1, c + 1);
      W.forEach((row, i) => { const e0 = row[c] - rp.q[i][0], e1 = row[c + 1] - rp.q[i][1], g0 = e0 / a, g1 = (e1 - g0 * b) / d;
        for (let j = c + 2; j < C; j++) row[j] -= g0 * U(c, j) + g1 * U(c + 1, j);
        row[c] = Q[i][c] = rp.q[i][0]; row[c + 1] = Q[i][c + 1] = rp.q[i][1]; });
    }
    // what the layer's outputs lose: GPTVQ against rounding each pair of the original weights alone, with no pushing
    const plain = W0.map((row) => [...row]);
    for (let c = 0; c < C; c += 2) { const rp = roundPair(W0, c); plain.forEach((row, i) => { row[c] = rp.q[i][0]; row[c + 1] = rp.q[i][1]; }); }
    const outErr = (M) => { let e = 0, t = 0; X.forEach((x) => W0.forEach((row, i) => { const y = row.reduce((s2, v, j) => s2 + v * x[j], 0), yq = M[i].reduce((s2, v, j) => s2 + v * x[j], 0); e += (y - yq) ** 2; t += y * y; })); return Math.sqrt(e / t); };
    return { R, C, W, W0, cur, done: cur === null, err: cur === null ? { gptvq: outErr(Q), plain: outErr(plain) } : null };
  };
  const gptvq = () => {
    const g = gptvqRun(gstep), { R, C, W, cur } = g, cell = 13, rh = 3.25, x0 = 40, y0 = 44, k = [svgText(x0, 26, 'The weight matrix, two columns at a time', 'start', 'lbl rowname')];
    const big = 2.5;
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
      const v = W[i][j], col = v >= 0 ? 'var(--sx-blue)' : 'var(--sx-purple)';
      k.push(sv('rect', { x: x0 + j * cell, y: y0 + i * rh, width: cell - 1, height: rh }, `fill:color-mix(in srgb, ${col} ${Math.min(90, 8 + 82 * Math.abs(v) / big).toFixed(0)}%, transparent)`));
    }
    const doneCols = cur ? cur.c : C;
    if (doneCols) k.push(sv('rect', { x: x0, y: y0 - 7, width: doneCols * cell - 1, height: 4 }, 'fill:var(--sx-gold)'));
    if (cur) k.push(sv('rect', { x: x0 + cur.c * cell - 1.5, y: y0 - 1.5, width: 2 * cell + 2, height: R * rh + 3 }, 'fill:none;stroke:var(--sx-red);stroke-width:2'));
    for (let j = 0; j < C; j++) k.push(svgText(x0 + j * cell + (cell - 1) / 2, y0 + R * rh + 12, String(j + 1), 'middle', 'lbl', 'font-size:9px'));
    k.push(svgText(x0 + C * cell + 4, y0 + R * rh + 12, 'column', 'start', 'lbl', 'font-size:9px'));
    const ly = y0 + R * rh + 30;
    k.push(svgText(x0, ly, 'color: weight (blue +, purple −)', 'start', 'lbl'), svgText(x0, ly + 14, 'red frame: the pair rounded now', 'start', 'lbl'), svgText(x0, ly + 28, 'gold bar: columns already rounded', 'start', 'lbl'));
    const px = 450, py = 145, s = 34;
    if (cur) {
      k.push(svgLine(px - 110, py, px + 110, py, 'ax'), svgLine(px, py - 105, px, py + 105, 'ax'),
        svgText(px + 110, py + 14, `column ${cur.c + 1}`, 'end', 'lbl'), svgText(px - 6, py - 96, `column ${cur.c + 2}`, 'end', 'lbl'));
      k.push(svgText(px, 26, `columns ${cur.c + 1} and ${cur.c + 2}: each row's pair is one point`, 'middle', 'lbl rowname'));
      const P = (p) => [px + p[0] * s, py - p[1] * s];
      cur.pts.forEach((p, i) => { const b = cur.before[i], moved = Math.hypot(p[0] - b[0], p[1] - b[1]) > 1e-9;
        if (moved) { const [bx, by] = P(b), [cx, cy] = P(p); k.push(svgLine(bx, by, cx, cy, '', 'stroke:var(--muted);stroke-dasharray:2 2'), sv('circle', { cx: bx, cy: by, r: 2.5 }, 'fill:none;stroke:var(--muted)')); } });
      cur.pts.forEach((p, i) => { const [cx, cy] = P(p), [qx, qy] = P(cur.q[i]); k.push(svgLine(cx, cy, qx, qy, '', 'stroke:var(--sx-red);opacity:.7'), sv('circle', { cx, cy, r: 3 }, 'fill:var(--sx-blue)')); });
      cur.book.forEach((q) => { const [cx, cy] = P(q); k.push(sv('circle', { cx, cy, r: 5 }, 'fill:var(--sx-gold)')); });
      k.push(svgText(px, 286, `step ${cur.c / 2 + 1} of ${C / 2}. Red: rounding error. Hollow: where earlier steps moved a point from.`, 'middle', 'lbl', 'fill:var(--text)'));
      k.push(svgText(px, 302, cur.c ? 'The earlier steps pushed their error into these columns.' : 'Nothing has been pushed here yet.', 'middle', 'lbl'));
    } else {
      k.push(svgText(px, 26, 'All columns rounded', 'middle', 'lbl rowname'));
      k.push(svgText(px - 100, 110, 'Error in the layer\'s outputs:', 'start', 'lbl'),
        svgText(px - 100, 134, `with the error pushed on: ${(g.err.gptvq * 100).toFixed(1)}%`, 'start', 'lbl', 'fill:var(--text)'),
        svgText(px - 100, 154, `each pair rounded alone: ${(g.err.plain * 100).toFixed(1)}%`, 'start', 'lbl', 'fill:var(--text)'),
        svgText(px - 100, 186, 'Press next step to start again.', 'start', 'lbl'));
    }
    return k;
  };
  // QuIP#: the 2D cousin of E8 (the hexagonal lattice) or its 3D cousin (the face-centred cubic lattice), with made-up groups
  // rounded to the nearest lattice point. "circles and spheres" draws a ball of half the neighbour distance around each lattice
  // point: the balls touch and never overlap, which is the packing these lattices are known for. The 3D view turns by dragging.
  const A = .8;                                                     // distance between neighbouring lattice points
  const hex = (() => { const lat = []; for (let a = -5; a <= 5; a++) for (let b = -4; b <= 4; b++) { const p = [a + (b % 2 ? .5 : 0), b * Math.sqrt(3) / 2].map((v) => v * A); if (Math.abs(p[0]) < 2.9 && Math.abs(p[1]) < 2.6) lat.push(p); } return lat; })();
  const fcc = (() => { const lat = [], h = A / Math.SQRT2; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) if (!((i + j + k) & 1)) { const p = [i * h, j * h, k * h]; if (Math.hypot(...p) < 1.45) lat.push(p); } return lat; })();
  const quipsharp = () => {
    const k = [], balls = sw.balls ?? true;
    svg.classList.toggle('sx-vq3', dim.value === '3');   // in 3D the figure takes drags, so the page must not scroll under them
    if (dim.value !== '3') {
      const px = 320, py = 130, s = 38;
      k.push(svgText(20, 30, 'Pairs of weights and a hexagonal lattice', 'start', 'lbl rowname'));
      if (balls) hex.forEach((p) => k.push(sv('circle', { cx: px + p[0] * s, cy: py - p[1] * s, r: A / 2 * s }, 'fill:var(--muted);fill-opacity:.06;stroke:var(--muted);stroke-opacity:.3')));
      hex.forEach((p) => k.push(sv('circle', { cx: px + p[0] * s, cy: py - p[1] * s, r: 3.5 }, 'fill:var(--sx-gold)')));
      for (let i = 0; i < 30; i++) { const p = [gauss(r) * .9, gauss(r) * .9], q = hex[nearestPoint(hex, p)];
        k.push(svgLine(px + p[0] * s, py - p[1] * s, px + q[0] * s, py - q[1] * s, '', 'stroke:var(--sx-red);opacity:.5'), sv('circle', { cx: px + p[0] * s, cy: py - p[1] * s, r: 2.5 }, 'fill:var(--sx-blue)')); }
      k.push(svgLine(px, 20, px, 240, 'ax'), svgLine(px - 120, py, px + 120, py, 'ax'));
      k.push(svgText(px + 130, 60, 'Every lattice point is', 'start'), svgText(px + 130, 76, 'the same distance from', 'start'), svgText(px + 130, 92, 'its six neighbors:', 'start'), svgText(px + 130, 108, 'the tightest packing in 2D.', 'start'));
      return k;
    }
    const cx = 300, cy = 150, s = 62, cyw = Math.cos(view.yaw), syw = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    const proj = ([x, y, z]) => { const x1 = x * cyw - y * syw, y1 = x * syw + y * cyw; return [cx + s * x1, cy - s * (z * cp + y1 * sp), y1 * cp - z * sp]; };
    const items = [];                                              // everything in the cloud, drawn back to front
    fcc.forEach((p) => { const [x, y, d] = proj(p);
      if (balls) items.push({ d: d + .001, node: sv('circle', { cx: x, cy: y, r: A / 2 * s }, 'fill:var(--muted);fill-opacity:.05;stroke:var(--muted);stroke-opacity:.25') });
      items.push({ d, node: sv('circle', { cx: x, cy: y, r: 3.2 }, 'fill:var(--sx-gold)') }); });
    for (let i = 0; i < 24; i++) { const p = [gauss(r) * .5, gauss(r) * .5, gauss(r) * .5], q = fcc[nearestPoint(fcc, p)], [x, y, d] = proj(p), [qx, qy] = proj(q);
      items.push({ d: d - .002, node: svgLine(x, y, qx, qy, '', 'stroke:var(--sx-red);opacity:.6') }, { d: d - .003, node: sv('circle', { cx: x, cy: y, r: 2.5 }, 'fill:var(--sx-blue)') }); }
    k.push(svgText(20, 30, 'Groups of three weights and a face-centered cubic lattice', 'start', 'lbl rowname'));
    [[1.6, 0, 0], [0, 1.6, 0], [0, 0, 1.6]].forEach((e) => { const [x1, y1] = proj(e.map((v) => -v)), [x2, y2] = proj(e); k.push(svgLine(x1, y1, x2, y2, 'ax')); });   // the three axes, behind the cloud as in the 2D view
    items.sort((a, b) => b.d - a.d).forEach((it) => k.push(it.node));
    k.push(svgText(470, 76, 'Every lattice point is', 'start'), svgText(470, 92, 'the same distance from', 'start'), svgText(470, 108, 'its twelve neighbors:', 'start'), svgText(470, 124, 'the tightest packing in 3D.', 'start'), svgText(470, 156, 'Drag to turn the view.', 'start', 'lbl'));
    return k;
  };
  // AQLM: two small codebooks and their 16 sums. With "play", copies of codebook 1's points fly to the third panel first,
  // then copies of codebook 2's points fly onto each of them, one blue point at a time, and each lands as a gold sum.
  let aqT = Infinity, aqPlaying = false;                                               // timeline position: 0..1 blue copies move, 1..2.6 purple copies move
  const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2; };
  const aqlm = () => {
    const A = Array.from({ length: 4 }, () => [gauss(r) * .9, gauss(r) * .9]), B = Array.from({ length: 4 }, () => [gauss(r) * .45, gauss(r) * .45]);
    const sums = A.flatMap((a) => B.map((b) => [a[0] + b[0], a[1] + b[1]])), far = Math.max(...[...A, ...B, ...sums].flat().map(Math.abs));
    const k = [], s = Math.min(45, 72 / far), T = aqT,   // one scale for all three panels, small enough that every sum stays inside its own panel
 at = (x0, p) => [x0 + p[0] * s, 130 - p[1] * s], mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    const panel = (x0, pts, color, title) => { k.push(svgText(x0, 30, title, 'middle', 'lbl rowname'), svgLine(x0 - 80, 130, x0 + 80, 130, 'ax'), svgLine(x0, 50, x0, 210, 'ax')); pts.forEach((p) => { const [x, y] = at(x0, p); k.push(sv('circle', { cx: x, cy: y, r: 5 }, `fill:${color}`)); }); };
    panel(100, A, 'var(--sx-blue)', 'Codebook 1');
    k.push(svgText(200, 135, '+', 'middle', 'lbl', 'font-size:22px'));
    panel(300, B, 'var(--sx-purple)', 'Codebook 2');
    k.push(svgText(400, 135, '=', 'middle', 'lbl', 'font-size:22px'));
    k.push(svgText(520, 30, 'All 16 sums', 'middle', 'lbl rowname'), svgLine(440, 130, 600, 130, 'ax'), svgLine(520, 50, 520, 210, 'ax'));
    const landed = [], moving = [];
    A.forEach((a, i) => {
      const t1 = ease(T);                                           // the blue copy: from codebook 1 to the sums panel
      const [x, y] = mix(at(100, a), at(520, a), t1);
      if (T >= 1) landed.push(sv('circle', { cx: x, cy: y, r: 3 }, 'fill:none;stroke:var(--sx-blue)'));
      else moving.push(sv('circle', { cx: x, cy: y, r: 5 }, 'fill:var(--sx-blue);opacity:.85'));
      B.forEach((b) => {
        const t2 = ease((T - 1 - i * .4) / .5), dest = at(520, [a[0] + b[0], a[1] + b[1]]), [ax, ay] = at(520, a);
        if (t2 >= 1) landed.unshift(svgLine(ax, ay, dest[0], dest[1], '', 'stroke:var(--sx-purple);opacity:.4')), landed.push(sv('circle', { cx: dest[0], cy: dest[1], r: 4 }, 'fill:var(--sx-gold)'));
        else if (t2 > 0) { const [px, py] = mix(at(300, b), dest, t2); moving.push(sv('circle', { cx: px, cy: py, r: 4.5 }, 'fill:var(--sx-purple);opacity:.85')); }
      });
    });
    k.push(...landed, ...moving);
    k.push(svgText(320, 245, 'A group is stored as two small indices: 2 bits for book 1 and 2 bits for book 2.', 'middle', 'lbl'));
    return k;
  };
  const DRAW = { nf4, squeeze, gptvq, quipsharp, aqlm };
  const view = { yaw: -.5, pitch: .35 }, sw = switches(fig, () => draw()), dim = choice(fig, 'dim', () => draw());
  if (fig.querySelector('[data-dim]')) {
    let drag = null;
    svg.addEventListener('pointerdown', (e) => { if (dim.value !== '3') return; drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch }; svg.setPointerCapture?.(e.pointerId); });
    svg.addEventListener('pointermove', (e) => { if (!drag) return; view.yaw = drag.yaw + (e.clientX - drag.x) * .01; view.pitch = Math.max(-1.4, Math.min(1.4, drag.pitch + (e.clientY - drag.y) * .01)); draw(); });
    const stop = () => { drag = null; };
    svg.addEventListener('pointerup', stop); svg.addEventListener('pointercancel', stop);
  }
  const draw = () => {
    r = rng(seed());
    const t = tab.value;
    if (stepBtn) stepBtn.hidden = t !== 'gptvq';
    svg.replaceChildren(...DRAW[t]());
    if (!fixed && note) note.textContent = NOTES[t];
  };
  const fixed = fig.dataset.method;
  const tab = fixed ? { value: fixed } : choice(fig, 'vm', () => { gstep = 0; draw(); });
  stepBtn?.addEventListener('click', () => { gstep = (gstep + 1) % 7; draw(); });
  const playB = $(fig, '[data-act=play]');
  if (playB) {
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, END = 2.7;
    let raf = 0, t0 = 0;
    const setB = (on) => { aqPlaying = on; playB.textContent = on ? '⏸ pause' : '▶ play'; playB.setAttribute('aria-pressed', String(on)); };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; setB(false); };
    const tick = (now) => { aqT = Math.min(END, (now - t0) / 900); draw(); if (aqT < END) raf = requestAnimationFrame(tick); else { aqT = Infinity; stop(); } };
    playB.addEventListener('click', () => {
      if (raf) { stop(); return; }                                 // pause: keep the frame as it is
      if (reduce) { aqT = Infinity; draw(); return; }
      const from = Number.isFinite(aqT) ? aqT : 0;                 // resume where it paused, or start over
      t0 = performance.now() - from * 900; setB(true); raf = requestAnimationFrame(tick);
    });
  }
  draw();
};
