import { $, sv, svgText } from '../core/dom.js';
import { rng } from '../core/random.js';

// A filter's 3 x 3 x 3 block of weights laid out in one line of 27. Top: the filter as 3 slices, one per input channel. The
// cells then move, slice by slice and row by row, into one line at the bottom: one row of a linear layer with 27 inputs.
// Pressing "unfold again" replays it. Pointing at or tapping a cell picks out the same weight in the block and in the line.
const C = 3, K = 3, N9 = K * K, L = C * N9;
const INCOL = ['var(--pc7)', 'var(--pc5)', 'var(--pc0)'], INNAME = ['R', 'G', 'B'], FC = 'var(--cf0)';
const PLAY_MS = 2400;
const shade = (v, max, col) => {
  const p = max > 0 ? Math.min(100, Math.abs(v) / max * 100) : 0;
  return `fill:color-mix(in srgb, ${v >= 0 ? col : 'var(--muted)'} ${p.toFixed(0)}%, var(--bg))`;
};
const ease = (t) => (t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), playB = $(fig, '[data-act=play]');
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const r = rng(11);
  const W = Array.from({ length: L }, () => (r() * 2 - 1) * .4);
  const wMax = Math.max(...W.map(Math.abs));
  const BC = 22, BX = (c) => 187 + c * (K * BC + 34), BY = 34;       // the block: 3 slices side by side
  const RC = 20, RX = 50, RY = 150;                                    // the line of weights
  const from = (i) => { const c = Math.floor(i / N9), k = i % N9; return [BX(c) + (k % K) * BC, BY + Math.floor(k / K) * BC, BC]; };
  const to = (i) => [RX + i * RC, RY, RC];
  const auto = !reduce && typeof IntersectionObserver === 'function';
  let t = auto ? 0 : 1, raf = 0, pick = null;
  const cells = [];

  const build = () => {
    const g = [];
    for (let c = 0; c < C; c++) {
      g.push(svgText(BX(c) + K * BC / 2, BY - 9, `slice for ${INNAME[c]}`, 'middle'));
      g.push(sv('rect', { x: BX(c) - 2, y: BY - 2, width: K * BC + 4, height: K * BC + 4, fill: 'none', rx: 3 }, `stroke:${INCOL[c]};stroke-width:1.4;stroke-dasharray:3 2`));
      g.push(sv('rect', { x: RX + c * N9 * RC, y: RY - 4, width: N9 * RC, height: 3 }, `fill:${INCOL[c]}`));
      g.push(svgText(RX + (c + .5) * N9 * RC, RY - 9, `from ${INNAME[c]}`, 'middle'));
    }
    for (let i = 0; i < L; i++) {                                     // the block stays behind, faint, as the weights move out
      const [bx, by] = from(i);
      g.push(sv('rect', { x: bx, y: by, width: BC, height: BC }, `${shade(W[i], wMax, FC)};stroke:var(--bg);stroke-width:.8;opacity:.35`));
    }
    for (let i = 0; i < L; i++) {
      const cell = sv('rect', { width: RC, height: RC, 'data-i': i }, `${shade(W[i], wMax, FC)};stroke:var(--bg);stroke-width:.8;cursor:pointer`);
      cell.addEventListener('pointerenter', () => { pick = i; mark(); });
      cell.addEventListener('pointerleave', () => { pick = null; mark(); });
      cell.addEventListener('click', () => { pick = pick === i ? null : i; mark(); });
      cells.push(cell); g.push(cell);
    }
    svg.replaceChildren(...g);
  };
  const place = () => {
    cells.forEach((cell, i) => {
      const k = Math.min(1, Math.max(0, (t * 1.6 - i / L * .6)));      // later cells start a little later
      const u = ease(k), [x0, y0, s0] = from(i), [x1, y1, s1] = to(i);
      cell.setAttribute('x', x0 + (x1 - x0) * u); cell.setAttribute('y', y0 + (y1 - y0) * u);
      cell.setAttribute('width', s0 + (s1 - s0) * u); cell.setAttribute('height', s0 + (s1 - s0) * u);
    });
  };
  const mark = () => {
    cells.forEach((e, i) => { e.style.stroke = pick === i ? 'var(--text)' : 'var(--bg)'; e.style.strokeWidth = pick === i ? '2' : '.8'; });
    if (pick == null) { note.textContent = 'One row of 27 weights: the R slice first, then G, then B, each read row by row. They are the same numbers as the filter, so one step per filter is one step per row.'; return; }
    const c = Math.floor(pick / N9), k = pick % N9;
    note.textContent = `Weight ${pick + 1} of 27: row ${Math.floor(k / K) + 1}, column ${(k % K) + 1} of the ${INNAME[c]} slice. Its value is ${W[pick].toFixed(2)}.`;
  };
  const play = () => {
    globalThis.cancelAnimationFrame?.(raf);
    if (reduce || typeof requestAnimationFrame !== 'function') { t = 1; place(); return; }
    const t0 = performance.now(); playB?.setAttribute('aria-pressed', 'true');
    const tick = (now) => { t = Math.min(1, (now - t0) / PLAY_MS); place(); if (t < 1) raf = requestAnimationFrame(tick); else playB?.setAttribute('aria-pressed', 'false'); };
    raf = requestAnimationFrame(tick);
  };
  build(); place(); mark();
  playB?.addEventListener('click', play);
  if (auto) new IntersectionObserver((es, ob) => { if (es[0].isIntersecting) { ob.disconnect(); play(); } }, { threshold: .6 }).observe(svg);
};
