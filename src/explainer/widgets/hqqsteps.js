import { $, sv, svgLine, svgText } from '../core/dom.js';
import { reseedable } from '../core/controls.js';
import { gauss, rng } from '../core/random.js';

// HQQ's loop, one phase at a time, on a toy group of 16 weights at 2 bits. The step comes from the group's smallest and
// largest weight and stays fixed. Each round has three phases: round every weight to the grid; shrink the rounding errors
// toward zero with an l_p penalty (p = 0.7), where the part of an error that survives is "forgiven"; slide the grid so it
// fits the weights minus their forgiven errors. The loop stops when the mean absolute error stops falling. The weights are
// in units of their spread, and the starting beta is chosen so the shrink has something to do at this size.
const G = 16, B = 2, L = 2 ** B - 1, P = .7, BETA = 3, KAPPA = 1.1, ITERS = 12;
const PHASES = ['round', 'shrink', 'slide'];

export const fit = (W) => {
  const mx = Math.max(...W), mn = Math.min(...W), s = (mx - mn) / L, z0 = -mn / s;
  const q = (w, z) => Math.min(L, Math.max(0, Math.round(w / s + z)));
  const deq = (z) => W.map((w) => (q(w, z) - z) * s);
  const shrink = (x, beta) => Math.sign(x) * Math.max(0, Math.abs(x) - Math.abs(x + 1e-12) ** (P - 1) / beta);
  const mae = (z) => W.reduce((a, w, i) => a + Math.abs(w - deq(z)[i]), 0) / G;
  const rounds = [];
  let z = z0, beta = BETA, bestErr = Infinity, stop = null;
  for (let r = 0; r < ITERS; r++) {
    const e = mae(z);
    if (e >= bestErr) { stop = { err: e }; break; }   // the slide raised the error: HQQ keeps the grid from before it
    bestErr = e;
    const rec = deq(z), We = W.map((w, i) => shrink(w - rec[i], beta));
    const zNew = W.reduce((a, w, i) => a + (q(w, z) - (w - We[i]) / s), 0) / G;
    rounds.push({ z, zNew, rec, We, err: e, beta });
    z = zNew; beta *= KAPPA;
  }
  return { s, z0, rounds, stop, best: rounds[rounds.length - 1], mae, deq };
};

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout');
  let W, F, step = 0, anim = null, playing = false;
  // About half of all groups stop after one round, which leaves little to watch, so "new weights" draws until HQQ takes
  // at least MIN_ROUNDS rounds (the figure's note says so).
  const MIN_ROUNDS = 3;
  const make = () => {
    for (let tries = 0; ; tries++) {
      const r = rng(seed());
      W = Array.from({ length: G }, () => gauss(r)).sort((a, b) => a - b);
      F = fit(W); step = 0;
      if (F.rounds.length >= MIN_ROUNDS || tries > 200) return;
      seed.skip();
    }
  };
  // step counts phases: 3 per round, then one final "done" state.
  const total = () => F.rounds.length * 3;
  const draw = (t = 1) => {
    const k = Math.min(step, total()), ri = Math.min(Math.floor(k / 3), F.rounds.length - 1), ph = k >= total() ? 'done' : PHASES[k % 3], R = F.rounds[ri];
    const kids = [], X0 = 50, X1 = 440, top = 34, RH = 11;
    const lo = Math.min(...W) - .6 * F.s, hi = Math.max(...W) + .6 * F.s, X = (v) => X0 + (v - lo) / (hi - lo) * (X1 - X0);
    // Where the grid sits now: before the slide it is at R.z; during the slide it moves to R.zNew.
    const zNow = ph === 'slide' ? R.z + (R.zNew - R.z) * t : R.z;   // done: HQQ keeps the last zero-point that lowered the error
    for (let qq = 0; qq <= L; qq++) {
      const x = X((qq - zNow) * F.s);
      kids.push(svgLine(x, top - 6, x, top + G * RH + 2, '', 'stroke:var(--sx-gold);stroke-width:1.4;opacity:.8'), svgText(x, top + G * RH + 14, String(qq), 'middle', 'lbl'));
    }
    kids.push(svgText(X0, 18, 'Each row is one weight; the gold lines are the grid of levels', 'start', 'lbl rowname'));
    W.forEach((w, i) => {
      const y = top + i * RH, rec = R.rec[i], We = R.We[i];
      let r = rec;
      if (ph === 'round') r = w + (rec - w) * t;
      kids.push(svgLine(X(w), y, X(r), y, '', 'stroke:var(--muted);stroke-width:2'));
      if (ph === 'shrink' || ph === 'slide') {
        // The forgiven part of the error: from the weight toward its level, as long as We.
        const f = ph === 'shrink' ? t : 1;
        if (Math.abs(We) > 1e-9) kids.push(svgLine(X(w), y, X(w - We * f), y, '', 'stroke:var(--sx-red);stroke-width:3.5;stroke-linecap:round'));
        kids.push(sv('circle', { cx: X(w - We * f), cy: y, r: 2.2 }, 'fill:none;stroke:var(--sx-red);stroke-width:1.2'));
      }
      kids.push(sv('circle', { cx: X(r), cy: y, r: 3.2 }, 'fill:var(--bg);stroke:var(--text);stroke-width:1.2'));
      kids.push(sv('circle', { cx: X(w), cy: y, r: 3.4 }, 'fill:var(--sx-blue)'));
    });
    // Right: the mean absolute error after each round.
    // The x axis always spans all ITERS rounds, so a short run reads as a short run. A hollow point marks the error after
    // the last slide, the one that failed to lower it and made HQQ stop; it shows once the animation reaches the end.
    const PX = 480, PW = 145, PY = 40, PH = 120, errs = F.rounds.map((x) => x.err), stopErr = F.stop && ph === 'done' ? F.stop.err : null;
    const all = stopErr == null ? errs : [...errs, stopErr], eMax = Math.max(...all) * 1.1, eMin = Math.min(...all) * .9;
    const ex = (i) => PX + i / (ITERS - 1) * PW, ey = (e) => PY + PH - (e - eMin) / (eMax - eMin || 1) * PH;
    kids.push(svgText(PX + PW / 2, 18, 'Mean rounding error', 'middle', 'lbl rowname'), svgLine(PX, PY + PH, PX + PW, PY + PH, 'ax'), svgLine(PX, PY, PX, PY + PH, 'ax'));
    for (let i = 0; i < ITERS; i++) kids.push(svgLine(ex(i), PY + PH, ex(i), PY + PH + 3, 'ax'));
    kids.push(sv('path', { d: errs.map((e, i) => `${i ? 'L' : 'M'}${ex(i).toFixed(1)},${ey(e).toFixed(1)}`).join('') }, 'fill:none;stroke:var(--sx-red);stroke-width:1.6'));
    if (stopErr != null) {
      const n = errs.length;
      kids.push(svgLine(ex(n - 1), ey(errs[n - 1]), ex(n), ey(stopErr), '', 'stroke:var(--sx-red);stroke-width:1.2;stroke-dasharray:3 3'));
      kids.push(sv('circle', { cx: ex(n), cy: ey(stopErr), r: 3.5 }, 'fill:var(--bg);stroke:var(--sx-red);stroke-width:1.4'));
      const right = ex(n) < PX + PW * .6;
      kids.push(svgText(ex(n) + (right ? 6 : -6), ey(stopErr) - 8, 'HQQ stops', right ? 'start' : 'end', 'lbl'));
    }
    errs.forEach((e, i) => kids.push(sv('circle', { cx: ex(i), cy: ey(e), r: i === ri ? 4.5 : 2.5 }, `fill:${i === ri ? 'var(--sx-red)' : 'var(--muted)'}`)));
    kids.push(svgText(PX, PY + PH + 16, 'round 1', 'start', 'lbl'), svgText(PX + PW, PY + PH + 16, `round ${ITERS}`, 'end', 'lbl'));
    kids.push(svgText(PX, PY + PH + 40, `${errs[0].toFixed(3)} → ${errs[errs.length - 1].toFixed(3)}`, 'start', 'lbl', 'fill:var(--text)'));
    svg.replaceChildren(...kids);
    const forgiven = R.We.filter((x) => Math.abs(x) > 1e-9).length;
    note.textContent = {
      round: `Round ${ri + 1}, step 1 of 3: each weight (blue) rounds to its nearest level (open circle). Mean error ${R.err.toFixed(3)}.`,
      shrink: `Round ${ri + 1}, step 2 of 3: the ℓ0.7 shrink. ${G - forgiven} small errors shrink to zero and count in full; ${forgiven} large ones keep a part (red), which HQQ forgives. The red circles are the weights minus what is forgiven.`,
      slide: `Round ${ri + 1}, step 3 of 3: the grid slides to the zero-point that fits the red circles on average, by ${((R.zNew - R.z) * F.s).toFixed(3)}.`,
      done: `${F.stop ? `The slide in round ${F.rounds.length} ${F.stop.err > errs[errs.length - 1] + 1e-9 ? 'raised the error to' : 'left the error at'} ${F.stop.err.toFixed(3)} (hollow circle), so HQQ stops and keeps the grid from round ${F.rounds.length}` : `HQQ stops after ${ITERS} rounds`}. Mean error ${errs[0].toFixed(3)} at the start, ${errs[errs.length - 1].toFixed(3)} at the end.`,
    }[ph];
  };
  const stop = () => { playing = false; cancelAnimationFrame(anim); const b = fig.querySelector('[data-act=play]'); if (b) { b.textContent = '▶ play'; b.setAttribute('aria-pressed', 'false'); } };
  const animate = (then) => {
    const t0 = performance.now(), dur = 750;
    const tick = (now) => { const t = Math.min(1, (now - t0) / dur); draw(t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
      if (t < 1) anim = requestAnimationFrame(tick); else { step++; draw(0); then && then(); } };
    anim = requestAnimationFrame(tick);
  };
  const play = () => { if (step >= total()) { step = 0; } playing = true; const b = fig.querySelector('[data-act=play]'); b.textContent = '⏸ pause'; b.setAttribute('aria-pressed', 'true');
    const go = () => { if (!playing) return; if (step >= total()) { stop(); draw(1); return; } animate(() => setTimeout(go, 350)); }; go(); };
  // Before a phase plays, show its start (t = 0); after the last phase, the finished state.
  const seed = reseedable(fig, 1687238027, () => { stop(); make(); draw(0); });
  make();
  fig.querySelector('[data-act=play]')?.addEventListener('click', () => (playing ? stop() : play()));
  fig.querySelector('[data-act=next]')?.addEventListener('click', () => { stop(); if (step < total()) animate(); });
  fig.querySelector('[data-act=prev]')?.addEventListener('click', () => { stop(); step = Math.max(0, step - 1); draw(0); });
  fig.querySelector('[data-act=restart]')?.addEventListener('click', () => { stop(); step = 0; draw(0); });
  draw(0);
};
