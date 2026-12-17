import { $, sv, svgLine, svgText } from '../core/dom.js';
import { rng } from '../core/random.js';

// How a convolution makes one output channel, played as an animation. Left: a small made-up picture split into its 3 input
// channels (red, green, blue), each with a 3 x 3 window on it, and under each channel the slice of the filter that is applied
// to it. Right: the output channel. At each step the window moves one pixel, the 27 weight x pixel products are added up, and
// the sum fills one output cell. Pressing "play" runs the 16 steps; "step" moves one at a time; tapping an output cell jumps there.
const C = 3, N = 6, K = 3, M = N - K + 1;
const INCOL = ['var(--pc7)', 'var(--pc5)', 'var(--pc0)'], INNAME = ['R', 'G', 'B'], FC = 'var(--cf0)';
const STEP_MS = 650;
const shade = (v, max, col) => {
  const p = max > 0 ? Math.min(100, Math.abs(v) / max * 100) : 0;
  return `fill:color-mix(in srgb, ${v >= 0 ? col : 'var(--muted)'} ${p.toFixed(0)}%, var(--bg))`;
};

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), playB = $(fig, '[data-act=play]'), stepB = $(fig, '[data-act=step]');
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const r = rng(11);
  const X = Array.from({ length: C }, () => {
    const blobs = Array.from({ length: 3 }, () => [r() * N, r() * N, .7 + r() * 1.5, .4 + r() * .6]);
    const img = Array.from({ length: N * N }, (_, k) => blobs.reduce((a, [bx, by, w, h]) => a + h * Math.exp(-(((k % N) - bx) ** 2 + (Math.floor(k / N) - by) ** 2) / (2 * w * w)), 0));
    const hi = Math.max(...img); return img.map((v) => v / hi);
  });
  const W = Array.from({ length: C }, () => Array.from({ length: K * K }, () => (r() * 2 - 1) * .4));
  const OUT = Array.from({ length: M * M }, (_, k) => {
    const ox = k % M, oy = Math.floor(k / M); let a = 0;
    for (let c = 0; c < C; c++) for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) a += W[c][i * K + j] * X[c][(oy + i) * N + ox + j];
    return a;
  });
  const wMax = Math.max(...W.flat().map(Math.abs)), oMax = Math.max(...OUT.map(Math.abs));
  const IC = 14, IX = (c) => 16 + c * 104, IY = 34;              // input channel grids
  const FCELL = 14, FY = IY + N * IC + 30;                         // filter slices under them
  const SX = 420, SY = IY + N * IC / 2, OC = 22, OX = 480, OY = SY - M * OC / 2;  // the sum sign and the output grid
  let pos = 0, timer = null;

  const draw = () => {
    const ox = pos % M, oy = Math.floor(pos / M), g = [];
    for (let c = 0; c < C; c++) {
      const x0 = IX(c);
      g.push(svgText(x0 + N * IC / 2, IY - 8, `input channel ${INNAME[c]}`, 'middle'));
      X[c].forEach((v, k) => g.push(sv('rect', { x: x0 + (k % N) * IC, y: IY + Math.floor(k / N) * IC, width: IC, height: IC }, `${shade(v, 1, INCOL[c])};stroke:var(--bg);stroke-width:.6`)));
      g.push(sv('rect', { x: x0, y: IY, width: N * IC, height: N * IC, fill: 'none' }, `stroke:${INCOL[c]};stroke-width:1.4`));
      g.push(sv('rect', { x: x0 + ox * IC, y: IY + oy * IC, width: K * IC, height: K * IC, fill: 'none', rx: 2 }, `stroke:${FC};stroke-width:2.6`));
      const fx = x0 + (N - K) * IC / 2;
      g.push(svgText(fx + K * FCELL / 2, FY - 7, `filter slice ${INNAME[c]}`, 'middle'));
      W[c].forEach((v, k) => g.push(sv('rect', { x: fx + (k % K) * FCELL, y: FY + Math.floor(k / K) * FCELL, width: FCELL, height: FCELL }, `${shade(v, wMax, FC)};stroke:var(--bg);stroke-width:.6`)));
      g.push(sv('rect', { x: fx, y: FY, width: K * FCELL, height: K * FCELL, fill: 'none' }, `stroke:${FC};stroke-width:1.4`));
      if (c < C - 1) g.push(svgText(x0 + N * IC + 10, IY + N * IC / 2 + 5, '+', 'middle', 'lbl', 'font-size:15px'));
    }
    g.push(svgLine(IX(C - 1) + N * IC + 6, SY, SX - 14, SY, '', `stroke:${FC};stroke-width:1.4`));
    g.push(sv('circle', { cx: SX, cy: SY, r: 12 }, `fill:var(--bg);stroke:${FC};stroke-width:1.4`), svgText(SX, SY + 5, 'Σ', 'middle', 'lbl', 'font-size:15px'));
    g.push(svgLine(SX + 12, SY, OX + (ox + .5) * OC, OY + (oy + .5) * OC, '', `stroke:${FC};stroke-width:1.4;opacity:.8`));
    g.push(svgText(OX + M * OC / 2, OY - 8, 'output channel', 'middle'));
    OUT.forEach((v, k) => {
      const done = k <= pos, cell = sv('rect', { x: OX + (k % M) * OC, y: OY + Math.floor(k / M) * OC, width: OC, height: OC, 'data-k': k }, `${done ? shade(v, oMax, FC) : 'fill:var(--bg)'};stroke:var(--muted);stroke-width:.6;cursor:pointer`);
      cell.addEventListener('click', () => { stop(); pos = k; draw(); });
      g.push(cell);
    });
    g.push(sv('rect', { x: OX, y: OY, width: M * OC, height: M * OC, fill: 'none' }, `stroke:${FC};stroke-width:1.4`));
    g.push(sv('rect', { x: OX + ox * OC, y: OY + oy * OC, width: OC, height: OC, fill: 'none' }, `stroke:var(--text);stroke-width:2`));
    g.push(svgText(OX + M * OC / 2, OY + M * OC + 18, 'one cell per window', 'middle'));
    svg.replaceChildren(...g);
    note.textContent = `Window at row ${oy + 1}, column ${ox + 1}: 27 weights × 27 pixels (9 in each channel), added up, give ${OUT[pos].toFixed(2)}. That is output cell ${pos + 1} of ${M * M}.`;
  };
  const stop = () => { clearInterval(timer); timer = null; playB?.setAttribute('aria-pressed', 'false'); };
  const play = () => {
    stop(); pos = 0; draw();
    if (reduce) { pos = M * M - 1; draw(); return; }
    playB?.setAttribute('aria-pressed', 'true');
    timer = setInterval(() => { if (pos >= M * M - 1) { stop(); return; } pos++; draw(); }, STEP_MS);
  };
  playB?.addEventListener('click', play);
  stepB?.addEventListener('click', () => { stop(); pos = (pos + 1) % (M * M); draw(); });
  draw();
  if (!reduce && typeof IntersectionObserver === 'function') new IntersectionObserver((es, ob) => { if (es[0].isIntersecting) { ob.disconnect(); play(); } }, { threshold: .6 }).observe(svg);
};
