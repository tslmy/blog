import { $, sv, svgLine, svgText } from '../core/dom.js';
import { choice } from '../core/controls.js';
import { divColor } from '../core/colors.js';
import { gauss, rng } from '../core/random.js';

// Two ways to protect the weights that meet large inputs, next to plain rounding, played step by step. W has 6 input
// channels (rows) and 6 outputs (columns); each column is one group, rounded to 3 bits with one step set by its largest
// weight. Channel 3's inputs are 6 times the others' on average, so its row's rounding errors count 6 times as much in the
// layer's output. "Keep" leaves that row in 16 bits, which breaks the one-format-per-block layout; "Scale" (AWQ) doubles the
// row before rounding, halves the input to match, and halves the row again after.
const R = 6, C = 6, K = 2, S = 2, LV = 3, X = [1, .8, 6, 1.2, .9, 1.1], MS = 550, HOLD = 1700;
const W = (() => { const r = rng(6); return Array.from({ length: R }, () => Array.from({ length: C }, () => +(gauss(r) * .5).toFixed(2))); })();
const round = (M) => {                                 // [rounded matrix, step of each column]
  const out = M.map((r) => r.slice()), st = [];
  for (let j = 0; j < C; j++) { const m = Math.max(...M.map((r) => Math.abs(r[j]))); st[j] = m / LV; M.forEach((r, i) => { out[i][j] = Math.round(r[j] / st[j]) * st[j]; }); }
  return [out, st];
};
const rowErr = (Q) => W.map((r, i) => Math.sqrt(r.reduce((t, w, j) => t + (X[i] * (w - Q[i][j])) ** 2, 0)));   // what each row adds to the output's error
const total = (e) => Math.sqrt(e.reduce((t, v) => t + v * v, 0));
const scaleRow = (M, f) => M.map((r, i) => (i === K ? r.map((w) => w * f) : r.slice()));

const [Qp] = round(W), errPlain = rowErr(Qp);
const Qk = Qp.map((r, i) => (i === K ? W[K].slice() : r)), errKeep = rowErr(Qk);
const Ws = scaleRow(W, S), [Qs] = round(Ws), Qa = scaleRow(Qs, 1 / S), errAwq = rowErr(Qa);
const f2 = (v) => v.toFixed(2);

// Each mode is a list of states: what the matrix shows, the input bars, which cells are rounded, and the output error.
const STATES = {
  plain: [
    { M: W, x: X, note: `Before rounding. Channel 3's inputs are ${X[K]} times as large as a typical channel's, so an error in its row of weights costs ${X[K]} times as much in the layer's output.` },
    { M: Qp, x: X, err: errPlain, from: W, store: 'same', note: `Round every column to 3 bits. Channel 3's row adds most of the error in the output: ${f2(errPlain[K])} of the total ${f2(total(errPlain))}.` },
  ],
  keep: [
    { M: W, x: X, note: 'Before rounding. Channel 3\'s row is the one that matters, because its inputs are the largest.' },
    { M: Qk, x: X, err: errKeep, from: W, kept: true, note: `Keep channel 3's row in 16 bits and round the rest. Its error is gone, and the total falls from ${f2(total(errPlain))} to ${f2(total(errKeep))}.` },
    { M: Qk, x: X, err: errKeep, from: W, kept: true, store: 'mixed', note: 'But each column is stored as one block, and now every block mixes five 3-bit numbers with one 16-bit number. The chip reads a block fast only when all its numbers have the same format, so this layer needs special, slower code.' },
  ],
  awq: [
    { M: W, x: X, note: 'Before rounding. Channel 3\'s row is the one that matters, because its inputs are the largest.' },
    { M: Ws, x: X.map((v, i) => (i === K ? v / S : v)), scaled: true, note: `Multiply channel 3's row by s = ${S}, and divide its input by ${S}. The layer's output is the same as before, because (s·w)·(x/s) = w·x.` },
    { M: Qs, x: X.map((v, i) => (i === K ? v / S : v)), scaled: true, err: errAwq, from: Ws, note: `Round every column to 3 bits. The row is ${S} times larger, but its input is ${S} times smaller, so its rounding errors count only half as much in the output.` },
    { M: Qa, x: X, err: errAwq, from: W, store: 'same', note: `Divide the row by ${S} again (in practice, the division is folded into the layer before). The total error falls from ${f2(total(errPlain))} to ${f2(total(errAwq))}, and every block still holds only 3-bit numbers. The other rows' error rose a little, from ${f2(total(errPlain.filter((_, i) => i !== K)))} to ${f2(total(errAwq.filter((_, i) => i !== K)))}, because a larger row can stretch a column's step.` },
  ],
};

const MX = 176, MY = 44, CW = 48, RH = 28, BX = 34, BL = 96, EX = 490, EL = 120;
export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), prev = $(fig, '[data-act=prev]'), next = $(fig, '[data-act=next]'), play = $(fig, '[data-act=play]');
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let t = 0, shown = null, raf = 0, timer = 0;
  const mode = choice(fig, 'aw', () => { stop(); t = 0; shown = null; go(0); });
  const list = () => STATES[mode.value];
  const lerp = (a, b, u) => a + (b - a) * u;
  const mix = (A, B, u) => A.map((r, i) => r.map((v, j) => lerp(v, B[i][j], u)));
  const errTop = Math.max(...errPlain);
  const render = (st, prevSt, u) => {
    const M = prevSt ? mix(prevSt.M, st.M, u) : st.M, x = prevSt ? prevSt.x.map((v, i) => lerp(v, st.x[i], u)) : st.x, k = [];
    const fade = prevSt && !prevSt.err && st.err ? u : st.err ? 1 : 0;
    k.push(svgText(10, 20, 'Average input', 'start', 'lbl rowname'), svgText(MX, 20, 'Weights W, one group per column', 'start', 'lbl rowname'),
      svgText(EX, 20, 'Output error', 'start', 'lbl rowname'));
    for (let i = 0; i < R; i++) {
      const y = MY + i * RH, big = i === K;
      k.push(svgText(10, y + RH / 2 + 4, String(i + 1), 'start', 'lbl val'));
      k.push(sv('rect', { x: BX, y: y + 7, width: Math.max(1, x[i] / X[K] * BL), height: RH - 14, rx: 2 }, `fill:${big ? 'var(--sx-red)' : 'var(--sx-blue)'};opacity:.8`));
      if (big && Math.abs(x[i] - X[K]) > .01) k.push(svgText(BX + x[i] / X[K] * BL + 4, y + RH / 2 + 4, `÷ ${S}`, 'start', 'lbl val', 'fill:var(--sx-red)'));
      for (let j = 0; j < C; j++) {
        const cx = MX + j * CW, v = M[i][j];
        k.push(sv('rect', { x: cx, y, width: CW - 2, height: RH - 2 }, `fill:${divColor(v, 1.6)}`), svgText(cx + CW / 2 - 1, y + RH / 2 + 3, f2(v), 'middle', 'lbl val'));
        if (st.err && st.from) {                       // a red bar under the number: how far rounding moved it
          const e = Math.abs(st.from[i][j] - st.M[i][j]) * fade;
          k.push(sv('rect', { x: cx + 3, y: y + RH - 6, width: Math.min(CW - 8, e / .4 * (CW - 8)), height: 3 }, 'fill:var(--sx-red)'));
        }
      }
      if (big && (st.kept || st.scaled)) k.push(sv('rect', { x: MX - 2, y: y - 2, width: C * CW + 2, height: RH + 2, rx: 3 }, 'fill:none;stroke:var(--sx-gold);stroke-width:2.5'));
      if (big && st.kept) k.push(svgText(MX - 6, y + RH / 2 + 4, '16-bit', 'end', 'lbl val', 'fill:var(--sx-gold)'));
      if (big && st.scaled) k.push(svgText(MX - 6, y + RH / 2 + 4, `× ${S}`, 'end', 'lbl val', 'fill:var(--sx-gold)'));
      if (st.err) {
        const e = st.err[i] * fade;
        k.push(sv('rect', { x: EX, y: y + 7, width: Math.max(1, e / errTop * EL), height: RH - 14, rx: 2 }, 'fill:var(--sx-red);opacity:.85'));
        if (mode.value !== 'plain') k.push(sv('rect', { x: EX, y: y + 7, width: errPlain[i] / errTop * EL, height: RH - 14, rx: 2 }, 'fill:none;stroke:var(--text);stroke-dasharray:3 2;opacity:.5'));
      }
    }
    if (st.err) {
      k.push(svgText(EX, MY + R * RH + 14, `total ${f2(total(st.err))}`, 'start', 'lbl val'));
      if (mode.value !== 'plain') k.push(svgText(EX, MY + R * RH + 30, `dashed: round all, ${f2(total(errPlain))}`, 'start', 'lbl'));
    }
    if (st.store) {                                     // how each column is laid out in memory
      const y = MY + R * RH + 30, mixed = st.store === 'mixed';
      k.push(svgText(10, y + 12, 'Stored as', 'start', 'lbl rowname'));
      for (let j = 0; j < C; j++) {
        let cx = MX + j * CW + 2;
        for (let i = 0; i < R; i++) {
          const wide = mixed && i === K, w = wide ? 16 : 5;
          k.push(sv('rect', { x: cx, y, width: w, height: 16 }, `fill:${wide ? 'var(--sx-gold)' : 'var(--sx-blue)'};opacity:.75`)); cx += w + 1;
        }
      }
      k.push(svgText(MX, y + 32, mixed ? 'each block: five 3-bit numbers and one 16-bit number' : 'each block: six 3-bit numbers and one step', 'start', 'lbl val', mixed ? 'fill:var(--sx-gold)' : ''));
    }
    svg.replaceChildren(...k);
  };
  const go = (n) => {
    const L = list(), from = shown;
    t = Math.max(0, Math.min(L.length - 1, n)); const st = L[t];
    cancelAnimationFrame(raf);
    note.textContent = `Step ${t + 1} of ${L.length}. ${st.note}`;
    prev.disabled = t === 0; next.disabled = t === L.length - 1;
    shown = st;
    if (reduce || !from || from === st) { render(st); return; }
    const t0 = performance.now();
    const tick = (now) => { const u = Math.min(1, (now - t0) / MS), e = u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2; render(st, from, e); if (u < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
  };
  const stop = () => { clearInterval(timer); timer = 0; play.textContent = '▶ play'; };
  const start = () => {
    if (t === list().length - 1) go(0);
    play.textContent = '❚❚ pause';
    timer = setInterval(() => { if (t >= list().length - 1) { stop(); return; } go(t + 1); }, HOLD);
  };
  prev.addEventListener('click', () => { stop(); go(t - 1); });
  next.addEventListener('click', () => { stop(); go(t + 1); });
  play.addEventListener('click', () => (timer ? stop() : start()));
  go(0);
  if (!reduce && typeof IntersectionObserver === 'function') new IntersectionObserver((es, ob) => { if (es[0].isIntersecting) { ob.disconnect(); start(); } }, { threshold: .6 }).observe(svg);
};
