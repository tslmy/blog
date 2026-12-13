import { choice, ranges, reseedable, switches } from '../core/controls.js';
import { $, sv, svgLine, svgText } from '../core/dom.js';
import { gauss, rng } from '../core/random.js';
import { fitLevels } from '../core/quantizer.js';
import { fillTable } from '../core/table.js';
import { axisLevels, gridPoints, had2, kmeans, nearestPoint, usage } from '../core/vq.js';

// Pairs of weights as points, and three or four ways to give each pair a stored position with the same number of bits:
// a grid of levels for each weight on its own (evenly spaced or fitted), the grid turned 45 degrees with the bits moved to the
// long direction (data-scene="tilted" only), and a codebook of points fitted to the pairs (k-means). Points that get under a
// quarter of a fair share of pairs are drawn hollow. data-scene="round" draws independent weights, "tilted" correlated ones.
const N = 1500, R = 3.6, CX = 180, CY = 180, S = 165 / R, BX = 395, BW = 235, BY = 40, BH = 260;
const NAMES = { even: 'Even grid', fitted: 'Fitted grid', turned: 'Turned grid', moved: 'Turned grid, bits moved', book: 'Codebook' };

export default (fig) => {
  const svg = $(fig, 'svg'), tab = $(fig, '.sx-stat'), note = $(fig, '.sx-readout'), tilted = fig.dataset.scene === 'tilted';
  const modes = tilted ? ['fitted', 'turned', 'moved', 'book'] : ['even', 'fitted', 'book'];
  const X = (v) => CX + v * S, Y = (v) => CY - v * S;
  let pts = [], cache = {};
  const seed = reseedable(fig, tilted ? 23 : 7, () => rebuild());
  const q = choice(fig, 'q', () => draw());
  const ctl = ranges(fig, (k) => (k === 'rho' ? rebuild() : draw()), { b: (b) => `${b} (${2 ** b} levels per weight, ${4 ** b} points)`, rho: (v) => (v / 100).toFixed(2) });
  const sw = switches(fig, () => draw());

  // The stored positions for one way of rounding, and the grid lines to draw: [[x1, y1], [x2, y2]] in weight units.
  const quantizer = (mode, b) => cache[mode + b] ??= (() => {
    const L = 2 ** b, span = (ls) => [ls[0], ls[ls.length - 1]];
    const lines = (lx, ly, back = (p) => p) => [...lx.map((u) => [[u, span(ly)[0]], [u, span(ly)[1]]]), ...ly.map((v) => [[span(lx)[0], v], [span(lx)[1], v]])].map((s) => s.map(back));
    if (mode === 'book') return { book: kmeans(pts, L * L), lines: [] };
    if (mode === 'even' || mode === 'fitted') { const [lx, ly] = axisLevels(pts, L, mode === 'fitted'); return { book: gridPoints([lx, ly]), lines: lines(lx, ly) }; }
    const rp = pts.map(had2), fit = (i, count) => fitLevels(rp.map((p) => p[i]), count);
    let best = null;                                   // 'turned' keeps b bits on each axis; 'moved' tries every split of the 2b bits
    for (let b1 = mode === 'turned' ? b : 0; b1 <= (mode === 'turned' ? b : 2 * b); b1++) {
      const lx = fit(0, 2 ** b1), ly = fit(1, 2 ** (2 * b - b1)), book = gridPoints([lx, ly]).map(had2), u = usage(book, pts);
      if (!best || u.err < best.u.err) best = { book, lines: lines(lx, ly, had2), u, split: [b1, 2 * b - b1] };
    }
    return best;
  })();
  const stats = (mode, b) => { const o = quantizer(mode, b); return (o.u ??= usage(o.book, pts)); };

  const zones = (book) => {                            // the edges between the zones that round to each point, drawn into a picture
    const W = 340, c = document.createElement('canvas'); c.width = c.height = W;
    const g = c.getContext('2d'), img = g.createImageData(W, W), idx = new Int16Array(W * W);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) idx[j * W + i] = nearestPoint(book, [(i + .5 - W / 2) / W * 2 * R, -(j + .5 - W / 2) / W * 2 * R]);
    const rgb = getComputedStyle(svg).color.match(/\d+/g).map(Number);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const k = idx[j * W + i], edge = (i + 1 < W && idx[j * W + i + 1] !== k) || (j + 1 < W && idx[(j + 1) * W + i] !== k);
      if (edge) img.data.set([...rgb, 150], (j * W + i) * 4);
    }
    g.putImageData(img, 0, 0);
    return sv('image', { href: c.toDataURL(), x: X(-R), y: Y(R), width: 2 * R * S, height: 2 * R * S, preserveAspectRatio: 'none' }, 'pointer-events:none');
  };

  const draw = () => {
    const b = ctl.b, mode = q.value, o = quantizer(mode, b), u = stats(mode, b), K = o.book.length, kids = [];
    kids.push(svgLine(X(-R), CY, X(R), CY, 'ax'), svgLine(CX, Y(-R), CX, Y(R), 'ax'), svgText(X(R) - 2, CY - 6, 'w₁', 'end', 'lbl axl'), svgText(CX + 6, Y(R) + 10, 'w₂', 'start', 'lbl axl'));
    if (sw.zones) kids.push(zones(o.book));
    o.lines.forEach(([[x1, y1], [x2, y2]]) => kids.push(svgLine(X(x1), Y(y1), X(x2), Y(y2), '', 'stroke:var(--sx-gold);stroke-width:1;opacity:.45')));
    const dots = sv('g', {}, 'fill:var(--sx-blue);opacity:.4');
    pts.forEach(([x, y]) => { if (Math.abs(x) < R && Math.abs(y) < R) dots.append(sv('circle', { cx: X(x), cy: Y(y), r: 1.5 })); });
    kids.push(dots);
    o.book.forEach(([x, y], k) => {
      if (Math.abs(x) > R || Math.abs(y) > R) return;
      const low = u.counts[k] < u.fair / 4;
      kids.push(sv('circle', { cx: X(x), cy: Y(y), r: K > 16 ? 3.6 : 4.8 }, low ? 'fill:var(--bg);stroke:var(--sx-gold);stroke-width:1.6' : 'fill:var(--sx-gold);stroke:var(--bg);stroke-width:1'));
    });
    // how many pairs each point gets, most to fewest
    const sorted = [...u.counts].sort((a, c) => c - a), top = Math.max(sorted[0], u.fair * 1.6), bw = BW / K, H = (c) => (c / top) * BH;
    kids.push(svgText(BX, BY - 18, 'Pairs each point gets, most to fewest', 'start', 'lbl rowname'), svgLine(BX, BY + BH, BX + BW, BY + BH, 'ax'));
    sorted.forEach((c, i) => {
      const low = c < u.fair / 4, h = Math.max(1, H(c));
      kids.push(sv('rect', { x: BX + i * bw + bw * .12, y: BY + BH - h, width: bw * .76, height: h }, low ? 'fill:none;stroke:var(--sx-gold);stroke-width:1' : 'fill:var(--sx-gold)'));
    });
    const fy = BY + BH - H(u.fair), qy = BY + BH - H(u.fair / 4);
    kids.push(svgLine(BX, fy, BX + BW, fy, '', 'stroke:var(--text);stroke-dasharray:4 3'), svgText(BX + BW, fy - 5, `fair share: ${Math.round(u.fair)}`, 'end'),
      svgLine(BX, qy, BX + BW, qy, '', 'stroke:var(--muted);stroke-dasharray:2 3'), svgText(BX + BW, qy - 4, 'a quarter of it', 'end'));
    svg.replaceChildren(...kids);
    fillTable(tab, [['Rounding', 'Points barely used', 'Rounding error'], ...modes.map((m) => { const s = stats(m, b), name = NAMES[m] + (m === 'moved' ? ` (${quantizer(m, b).split.join(' + ')} bits)` : ''); return [m === mode ? `▸ ${name}` : name, `${s.barely} of ${K}`, (s.err * 100).toFixed(1) + '%']; })]);
    note.textContent = `${NAMES[mode]}: ${K} points for ${N.toLocaleString('en-US')} pairs, so ${2 * b} bits per pair, ${b} per weight. ${u.barely} of the ${K} points get under a quarter of a fair share of pairs. The rounding error is ${(u.err * 100).toFixed(1)}% of the weights' size.`;
  };

  const rebuild = () => {
    const r = rng(seed()), rho = tilted ? ctl.rho / 100 : 0, c = Math.sqrt(1 - rho * rho);
    pts = Array.from({ length: N }, () => { const a = gauss(r), e = gauss(r); return [a, rho * a + c * e]; });
    cache = {}; draw();
  };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (sw.zones) draw(); });
  rebuild();
};
