import { $, sv, svgLine, svgText } from '../core/dom.js';
import { choice, reseedable } from '../core/controls.js';
import { gauss, rng } from '../core/random.js';

// Four ways to move outliers out of a layer's inputs before rounding, played as a short animation. Left: the range of each of
// 8 input channels over 48 tokens (a bar from the smallest to the largest value). Right: the largest weight in each matching
// row of W. A per-tensor step is set by the tallest bar, so the more even the bars, the finer the step everyone gets.
const C = 8, T = 48, BIG = 5, SHIFTED = 2;
const PLAY_MS = 1600;
const NOTES = {
  smooth: 'SmoothQuant: one fixed formula, sⱼ = √(max|Xⱼ| / max|Wⱼ|). Each input channel is divided by sⱼ and the matching weight row multiplied by it. No training.',
  osplus: 'OS+: first shifts each channel so its range is centred on zero (channel 3 sits off to one side), then scales like SmoothQuant. The shift is paid back by a bias added after the layer.',
  omni: 'OmniQuant: the scales (and shifts and clipping) are learned by gradient descent, one block at a time, to make the block\'s rounded output match the original. Watch the steps: the error falls as the bars even out.',
  affine: 'AffineQuant: instead of one number per channel, a whole invertible matrix A. Xᴬ = X·A⁻¹ and Wᴬ = A·W. A diagonal A is SmoothQuant; the extra entries let channels mix, which evens the bars further. Shown: the learned A as a grid.',
};

const maxAbs = (v) => Math.max(...v.map(Math.abs));
const cols = (X) => Array.from({ length: C }, (_, j) => X.map((r) => r[j]));
// Proxy for the rounding error of a per-tensor step on X and on W: both steps grow with the largest value.
const proxy = (X, Wmax) => { const mx = Math.max(...cols(X).map(maxAbs)), mw = Math.max(...Wmax); return mx * mw; };

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), play = $(fig, '[data-act=play]');
  let X, Wmax, frames = {}, raf = 0;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const seed = reseedable(fig, 11, () => { make(); start(); });
  const make = () => {
    const r = rng(seed());
    X = Array.from({ length: T }, () => Array.from({ length: C }, (_, j) => gauss(r) * (j === BIG ? 9 : .6 + .5 * r()) + (j === SHIFTED ? 4 : 0)));
    Wmax = Array.from({ length: C }, () => .6 + .5 * r());
    frames = {};
  };
  const smoothS = (Xc) => cols(Xc).map((c, j) => Math.sqrt(maxAbs(c) / Wmax[j]));
  // Each technique as a list of states {X, W, A?}; the animation walks through them.
  const build = (tech) => {
    const s0 = { X, W: Wmax, step: 'before' };
    if (tech === 'smooth') { const s = smoothS(X); return [s0, { X: X.map((r) => r.map((x, j) => x / s[j])), W: Wmax.map((w, j) => w * s[j]), step: 'scaled' }]; }
    if (tech === 'osplus') {
      const z = cols(X).map((c) => (Math.max(...c) + Math.min(...c)) / 2), Xz = X.map((r) => r.map((x, j) => x - z[j])), s = smoothS(Xz);
      return [s0, { X: Xz, W: Wmax, step: 'shifted' }, { X: Xz.map((r) => r.map((x, j) => x / s[j])), W: Wmax.map((w, j) => w * s[j]), step: 'shifted, then scaled' }];
    }
    if (tech === 'omni') {          // gradient descent on log s, from s = 1, on the proxy error
      let ls = Array(C).fill(0); const out = [s0];
      const at = (l) => ({ X: X.map((r) => r.map((x, j) => x / Math.exp(l[j]))), W: Wmax.map((w, j) => w * Math.exp(l[j])) });
      const f = (l) => { const st = at(l); return Math.log(proxy(st.X, st.W)) + 1e-3 * l.reduce((a, b) => a + b * b, 0); };
      // the max makes the loss flat for every channel but the largest, so use a soft max: log-sum-exp of the ranges
      const soft = (l) => { const st = at(l), a = cols(st.X).map(maxAbs), b = st.W; const lse = (v) => Math.log(v.reduce((t, x) => t + Math.exp(4 * Math.log(x)), 0)) / 4; return lse(a) + lse(b); };
      for (let it = 1; it <= 30; it++) {
        const g = ls.map((_, j) => { const h = 1e-3, p = ls.slice(); p[j] += h; return (soft(p) - soft(ls)) / h; });
        ls = ls.map((v, j) => v - .9 * g[j]);
        if (it % 3 === 0) out.push({ ...at(ls), step: `step ${it}` });
      }
      out.loss = f; return out;
    }
    // affine: the smoothing diagonal, then a mix of the big channel into the others (a learned full matrix, shown as a grid)
    const s = smoothS(X), D = X.map((r) => r.map((x, j) => x / s[j]));
    const A = Array.from({ length: C }, (_, i) => Array.from({ length: C }, (_, j) => (i === j ? 1 : 0)));
    const th = .32; for (const k of [1, 3, 6]) { A[BIG][k] = Math.sin(th) / Math.sqrt(3); A[k][BIG] = -Math.sin(th) / Math.sqrt(3); }
    A[BIG][BIG] = Math.cos(th);
    const XA = D.map((r) => Array.from({ length: C }, (_, j) => r.reduce((t, x, i) => t + x * A[i][j], 0)));
    const WA = Array.from({ length: C }, (_, i) => Math.sqrt(A[i].reduce((t, a, k) => t + (a * Wmax[k] * s[k]) ** 2, 0)));
    return [s0, { X: D, W: Wmax.map((w, j) => w * s[j]), step: 'diagonal part' }, { X: XA, W: WA, A, step: 'full matrix' }];
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const drawState = (st, label, tech) => {
    const k = [], ranges = cols(st.X).map((c) => [Math.min(...c), Math.max(...c)]), top = Math.max(...ranges.map(([a, b]) => Math.max(-a, b)));
    const base = Math.max(...cols(X).map(maxAbs)), sc = 80 / base, y0 = 120, bw = 18;
    k.push(svgText(20, 22, 'Inputs X: range of each channel', 'start', 'lbl rowname'), svgText(360, 22, 'Weights W: largest in each row', 'start', 'lbl rowname'));
    k.push(svgLine(14, y0, 14 + C * 34, y0, 'ax'));
    ranges.forEach(([a, b], j) => {
      k.push(sv('rect', { x: 20 + j * 34, y: y0 - b * sc, width: bw, height: Math.max(1, (b - a) * sc), rx: 2 }, `fill:${j === BIG || j === SHIFTED ? 'var(--sx-red)' : 'var(--sx-blue)'};opacity:.8`));
      k.push(svgText(29 + j * 34, 222, String(j), 'middle'));
    });
    k.push(svgLine(10, y0 - top * sc, 290, y0 - top * sc, '', 'stroke:var(--sx-gold);stroke-dasharray:4 3'), svgLine(10, y0 + top * sc, 290, y0 + top * sc, '', 'stroke:var(--sx-gold);stroke-dasharray:4 3'));
    k.push(svgText(290, y0 - top * sc - 4, 'sets the step', 'end', 'lbl', 'fill:var(--sx-gold)'));
    const wsc = 60 / Math.max(...Wmax) / 3;
    st.W.forEach((w, j) => { k.push(sv('rect', { x: 360 + j * 22, y: 200 - w * wsc, width: 14, height: w * wsc, rx: 2 }, 'fill:var(--sx-purple);opacity:.8'), svgText(367 + j * 22, 214, String(j), 'middle')); });
    if (st.A) {
      const cell = 9, x0 = 560, y0a = 40, mx = 1;
      k.push(svgText(x0, y0a - 8, 'matrix A', 'start', 'lbl rowname'));
      st.A.forEach((row, i) => row.forEach((a, j) => k.push(sv('rect', { x: x0 + j * cell, y: y0a + i * cell, width: cell - 1, height: cell - 1 }, `fill:${a >= 0 ? 'var(--sx-blue)' : 'var(--sx-red)'};opacity:${Math.min(1, .08 + Math.abs(a) / mx)}`))));
    }
    const ratio = base / top;
    k.push(svgText(20, 244, `${label}: the step for X is ${ratio.toFixed(1)}× finer than before`, 'start', 'lbl', 'fill:var(--text)'));
    svg.replaceChildren(...k);
  };
  const start = () => {
    globalThis.cancelAnimationFrame?.(raf);
    const tech = tc.value, fr = (frames[tech] ??= build(tech));
    note.textContent = NOTES[tech];
    const show = (t) => {                       // t in [0, 1] across all frames
      const n = fr.length - 1, f = Math.min(n - 1, Math.floor(t * n)), u = t * n - f, a = fr[f], b = fr[f + 1];
      const st = { X: a.X.map((r, i) => r.map((x, j) => lerp(x, b.X[i][j], u))), W: a.W.map((w, j) => lerp(w, b.W[j], u)), A: u > .5 ? b.A : a.A };
      drawState(st, t >= 1 ? b.step : (u < .5 ? a.step : b.step), tech);
    };
    if (reduce || typeof requestAnimationFrame !== 'function') { show(1); return; }
    const t0 = performance.now(); play?.setAttribute('aria-pressed', 'true');
    const tick = (now) => { const t = Math.min(1, (now - t0) / PLAY_MS); show(t); if (t < 1) raf = requestAnimationFrame(tick); else play?.setAttribute('aria-pressed', 'false'); };
    raf = requestAnimationFrame(tick);
  };
  const tc = choice(fig, 'sc', start);
  play?.addEventListener('click', start);
  make(); start();
};
