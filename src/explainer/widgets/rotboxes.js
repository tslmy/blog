import { $, sv, svgText } from '../core/dom.js';
import { choice, reseedable } from '../core/controls.js';
import { gauss, rng } from '../core/random.js';
import { fillTable } from '../core/table.js';

// Two rows of a weight matrix, 24 weights each, cut into groups of 3: each group is drawn as a box whose three sides are the
// sizes of its three weights. A rotation mixes all 24 weights of a row; every row gets the same rotation. Rounding is 3 bits
// with one step per row, set by the row's largest weight, so one long side makes every box's rounding coarse.
const N = 24, ROWS = 2, BITS = 3, L = 2 ** (BITS - 1) - 1;
const METHODS = [
  ['none', 'No rotation'],
  ['quip', 'QuIP: random rotation'],
  ['quipsharp', 'QuIP#: random signs, then Hadamard'],
  ['quarot', 'QuaRot: plain Hadamard'],
  ['spin', 'SpinQuant: learned, from a random Hadamard'],
  ['duquant', 'DuQuant: blocks, shuffle, blocks'],
];
const NOTES = {
  none: 'Weight 7 of the top row is an outlier. It sets the step for the whole row, so the other 23 weights round coarsely.',
  quip: 'QuIP multiplies every row by one random rotation (an orthogonal matrix). The outlier\'s size is spread over all 24 weights, so the boxes come out of similar size.',
  quipsharp: 'QuIP# flips random signs, then applies a Hadamard matrix (all entries ±1/√24). It spreads like a random rotation but can be applied fast, without storing a matrix.',
  quarot: 'QuaRot uses the Hadamard matrix with no random signs. Here that already does well; on real models the random signs guard against an unlucky alignment.',
  spin: 'SpinQuant starts from a random Hadamard and then learns the rotation, turning it a little at a time to cut the rounding error. Watch the error fall step by step. Here it learns on these same two rows, so it fits them unusually well; on a real model it learns on calibration data, and the gain is smaller.',
  duquant: 'DuQuant rotates small blocks of 6 first, shuffles the weights in a zigzag so each block gets a share of the large ones, then rotates blocks again. Small blocks are cheaper to apply than one big rotation.',
};

const mv = (M, v) => M.map((row) => row.reduce((a, m, j) => a + m * v[j], 0));
const eye = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j)));
const orth = (r, n) => {                  // a random rotation: Gram–Schmidt on Gaussian columns
  const Q = [];
  for (let k = 0; k < n; k++) {
    let v = Array.from({ length: n }, () => gauss(r));
    for (const q of Q) { const d = q.reduce((a, x, i) => a + x * v[i], 0); v = v.map((x, i) => x - d * q[i]); }
    const nv = Math.hypot(...v); Q.push(v.map((x) => x / nv));
  }
  return Q;
};
// The 24 x 24 Hadamard matrix from Paley's construction with q = 23, divided by √24 so it is a rotation.
const HAD = (() => {
  const q = 23, sq = new Set(); for (let x = 1; x < q; x++) sq.add((x * x) % q);
  const chi = (a) => { a = ((a % q) + q) % q; return a === 0 ? 0 : sq.has(a) ? 1 : -1; };
  const H = eye(N);
  for (let j = 1; j < N; j++) { H[0][j] += 1; H[j][0] -= 1; }
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) H[i][j] += chi(j - i);
  return H.map((r) => r.map((x) => x / Math.sqrt(N)));
})();
const quantErr = (rows) => {              // rounding error at 3 bits, one step per row, as a share of the weights' size
  let e = 0, s = 0;
  for (const w of rows) { const st = Math.max(...w.map(Math.abs)) / L; w.forEach((x) => { e += (x - Math.round(x / st) * st) ** 2; s += x * x; }); }
  return Math.sqrt(e / s);
};
const peak = (rows) => Math.max(...rows.map((w) => Math.max(...w.map(Math.abs)) / Math.sqrt(w.reduce((a, x) => a + x * x, 0) / N)));

export default (fig) => {
  const svg = $(fig, 'svg'), tab = $(fig, '.sx-stat'), note = $(fig, '.sx-readout'), play = $(fig, '[data-act=play]');
  let W, results, raf = 0;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const seed = reseedable(fig, 5, () => { make(); show(); });
  const make = () => {
    const r = rng(seed());
    W = Array.from({ length: ROWS }, (_, i) => Array.from({ length: N }, (_, j) => gauss(r) * (i === 0 && j === 7 ? 9 : 1)));
    const signs = Array.from({ length: N }, () => (r() < .5 ? -1 : 1));
    const RH = HAD.map((row) => row.map((x, j) => x * signs[j]));           // Hadamard after random signs
    const blocks = (rr) => { const B = Array.from({ length: N }, () => Array(N).fill(0)); for (let b = 0; b < N; b += 6) { const Q = orth(rr, 6); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) B[b + i][b + j] = Q[i][j]; } return B; };
    const apply = (M) => W.map((w) => mv(M, w));
    results = { none: [{ rows: W }], quip: [{ rows: apply(orth(r, N)) }], quipsharp: [{ rows: apply(RH) }], quarot: [{ rows: apply(HAD) }] };
    // DuQuant: block rotation, zigzag shuffle by size, block rotation
    const B1 = blocks(r), W1 = W.map((w) => mv(B1, w)), size = W1[0].map((_, j) => Math.max(...W1.map((w) => Math.abs(w[j]))));
    const order = size.map((s, j) => [s, j]).sort((a, b) => b[0] - a[0]).map(([, j]) => j), perm = Array(N);
    order.forEach((j, k) => { const round = Math.floor(k / 4), pos = k % 4, blk = round % 2 ? 3 - pos : pos; perm[blk * 6 + round] = j; });
    const B2 = blocks(r), W2 = W1.map((w) => perm.map((j) => w[j]));
    results.duquant = [{ rows: W1, label: 'after the first block rotation' }, { rows: W2, label: 'after the zigzag shuffle' }, { rows: W2.map((w) => mv(B2, w)), label: 'after the second block rotation' }];
    // SpinQuant: from the random Hadamard, greedy Givens turns that cut the error
    let R = RH.map((x) => x.slice()); const steps = [{ rows: apply(R), label: 'start: random Hadamard' }];
    for (let it = 1; it <= 24; it++) {
      let best = { e: quantErr(apply(R)) };
      for (let t = 0; t < 30; t++) {
        const i = Math.floor(r() * N), j = Math.floor(r() * N); if (i === j) continue;
        for (const th of [-.15, -.05, .05, .15]) {
          const G = R.map((row) => row.slice()), c = Math.cos(th), s = Math.sin(th);
          for (let k = 0; k < N; k++) { const a = R[i][k], b = R[j][k]; G[i][k] = c * a - s * b; G[j][k] = s * a + c * b; }
          const e = quantErr(W.map((w) => mv(G, w))); if (e < best.e) best = { e, G };
        }
      }
      if (best.G) R = best.G;
      if (it % 3 === 0) steps.push({ rows: apply(R), label: `learning, step ${it}` });
    }
    results.spin = steps;
  };
  const box = (x, y, a, b, c, color) => {        // an oblique box: width a, height b, depth c
    const d = c * .5;
    return [
      sv('polygon', { points: `${x},${y} ${x + a},${y} ${x + a + d},${y - d} ${x + d},${y - d}` }, `fill:${color};opacity:.35;stroke:${color}`),
      sv('polygon', { points: `${x + a},${y} ${x + a},${y + b} ${x + a + d},${y + b - d} ${x + a + d},${y - d}` }, `fill:${color};opacity:.55;stroke:${color}`),
      sv('rect', { x, y, width: a, height: b }, `fill:${color};opacity:.8;stroke:${color}`),
    ];
  };
  const draw = (rows, label) => {
    const k = [], unit = 7, cap = 48;
    rows.forEach((w, i) => {
      const y = 52 + i * 92, st = Math.max(...w.map(Math.abs)) / L;
      k.push(svgText(6, y - 30, `Row ${i + 1}: step ${st.toFixed(2)}`, 'start', 'lbl rowname'));
      for (let g = 0; g < N / 3; g++) {
        const s = [0, 1, 2].map((t) => Math.min(cap, Math.abs(w[g * 3 + t]) * unit + 1)), big = [0, 1, 2].some((t) => Math.abs(w[g * 3 + t]) * unit > cap);
        k.push(...box(10 + g * 78, y - 20, s[0], s[1], s[2], big ? 'var(--sx-red)' : 'var(--sx-blue)'));
        if (big) k.push(svgText(10 + g * 78 + cap / 2, y + cap - 14, 'cut off', 'middle', 'lbl', 'fill:var(--sx-red)'));
      }
    });
    k.push(svgText(320, 236, label || '', 'middle', 'lbl', 'fill:var(--text)'));
    svg.replaceChildren(...k);
  };
  const show = () => {
    globalThis.cancelAnimationFrame?.(raf);
    const m = mc.value, fr = results[m];
    note.textContent = NOTES[m];
    fillTable(tab, [['Method', 'Largest weight ÷ typical', `Rounding error at ${BITS} bits`],
      ...METHODS.map(([key, name]) => { const last = results[key].at(-1).rows; return [name, peak(last).toFixed(1), (100 * quantErr(last)).toFixed(1) + '%']; })], { heat: true });
    tab.querySelectorAll('tr')[METHODS.findIndex(([k]) => k === m) + 1]?.classList.add('cur');
    if (fr.length === 1 || reduce || typeof requestAnimationFrame !== 'function') { const f = fr.at(-1); draw(f.rows, f.label); return; }
    let i = 0; play?.setAttribute('aria-pressed', 'true');
    const next = () => { const f = fr[i]; draw(f.rows, `${f.label}: error ${(100 * quantErr(f.rows)).toFixed(1)}%`); if (++i < fr.length) raf = setTimeout(next, 450); else play?.setAttribute('aria-pressed', 'false'); };
    clearTimeout(raf); next();
  };
  const mc = choice(fig, 'rm', show);
  play?.addEventListener('click', show);
  make(); show();
};
