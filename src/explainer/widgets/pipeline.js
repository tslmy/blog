import { $, sv, svgLine, svgText } from '../core/dom.js';

// How a model is rounded one layer at a time, as GPTQ and AWQ do it, laid out after a whiteboard sketch: sample inputs (the
// calibration data) flow in from the left through three layers; the black arrows between layers are one layer's outputs and
// the next layer's inputs (its activations). Under each layer, a bracket marks where those inputs are intercepted, and a
// curved arrow carries them back up to round that layer. A circle on the layer being rounded zooms into a few of its weights.
// Step through the layers with the buttons; each layer's inputs come out of the layers already rounded.
const L = 3, LX = [132, 252, 372], LW = 70, TOP = 58, BOT = 222, SLANT = 14, ROWS = [104, 136, 168];
const W = [[3.12, 6.25, 9.48], [-7.0, 1.2, -0.3]];
const STEP_SIZE = 9.48 / 7;                            // 4-bit levels: 7 steps either side of zero, set by the largest weight
const roundW = (w) => Math.round(w / STEP_SIZE) * STEP_SIZE;
const STEPS = [
  'Start: a trained model in 16-bit numbers, and a few hundred sample inputs, the calibration data. The black arrows are what one layer hands the next.',
  'Layer 1: run the samples up to layer 1 and intercept what reaches it. Round its weights so that its outputs on those inputs change as little as possible.',
  'Layer 2: intercept its inputs, which now come out of the rounded layer 1, errors and all. Rounding layer 2 against them lets it make up for some of layer 1\'s error.',
  'Layer 3: the same again, on inputs that passed through two rounded layers. Every layer was rounded once, in order, and no layer was trained.',
];
const fmt = (v) => (Math.abs(v) < 0.005 ? '0' : v.toFixed(2).replace(/^-/, '−'));

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), prev = $(fig, '[data-act=prev]'), next = $(fig, '[data-act=next]'), play = $(fig, '[data-act=play]');
  let step = 0, timer = 0;
  const arrow = (x1, y, x2, color, w = 1.4) => [svgLine(x1, y, x2 - 5, y, '', `stroke:${color};stroke-width:${w}`), sv('path', { d: `M${x2 - 6},${y - 4}l6,4l-6,4z` }, `fill:${color}`)];
  // The bottom edge of a layer panel slopes up to the right; its height at x.
  const bottomAt = (i, x) => BOT - SLANT * (x - LX[i]) / LW;
  const draw = () => {
    const cur = step - 1, kids = [];
    // Sample inputs come in from the left.
    [['Sample data 1', ROWS[0]], ['Sample data 2', ROWS[2]]].forEach(([t, y]) => {
      kids.push(svgText(8, y - 7, t, 'start', 'lbl rowname'), ...arrow(8, y, LX[0] - 3, 'var(--sx-blue)', 1.8));
    });
    kids.push(svgText(50, 200, '⋮', 'middle', 'lbl val'));
    // The three layers, as panels seen at an angle.
    for (let i = 0; i < L; i++) {
      const x = LX[i], done = i < cur, now = i === cur;
      const fill = done ? 'color-mix(in srgb, var(--sx-gold) 40%, var(--bg))' : now ? 'color-mix(in srgb, var(--sx-gold) 18%, var(--bg))' : 'var(--bg)';
      const stroke = done || now ? 'var(--sx-gold)' : 'var(--sx-green)';
      kids.push(sv('path', { d: `M${x},${TOP} L${x + LW},${TOP + SLANT} L${x + LW},${BOT - SLANT} L${x},${BOT} Z` }, `fill:${fill};stroke:${stroke};stroke-width:${now ? 3 : 2};stroke-linejoin:round${now ? ';stroke-dasharray:7 3' : ''}`));
      kids.push(svgText(x + 2, TOP - 8, `Layer ${i + 1}`, 'start', 'lbl rowname'), svgText(x + LW / 2, BOT + 4 - SLANT / 2 - 18, done ? '4-bit' : now ? 'rounding' : '16-bit', 'middle'));
      // Black arrows out of the layer: its outputs, the next layer's inputs.
      const end = i < L - 1 ? LX[i + 1] - 3 : x + LW + 30;
      ROWS.forEach((y) => kids.push(...arrow(x + LW + 4, y, end, 'var(--text)')));
    }
    kids.push(svgText(8, 30, '3 layers in one model', 'start', 'lbl val'));
    // Zoom into the layer being rounded (layer 3 before the first step).
    const zi = cur < 0 ? L - 1 : cur, zx = LX[zi] + 56, zy = TOP + 27, rounded = cur >= 0;
    const TX = 476, TY = 22, CW = 46, RH = 22, LANE = 36, curve = `M${zx},${zy - 10} V${LANE + 8} Q${zx},${LANE} ${zx + 8},${LANE} H${TX}`;
    kids.push(sv('circle', { cx: zx, cy: zy, r: 10 }, 'fill:none;stroke:var(--sx-green);stroke-width:1.6'),
      sv('path', { d: curve }, 'fill:none;stroke:var(--sx-green);stroke-width:1.4'),
      sv('rect', { x: TX, y: TY, width: CW * 3 + 26, height: RH * 2 + 18, rx: 4 }, 'fill:var(--bg);stroke:var(--sx-green);stroke-width:1.6'));
    W.forEach((row, r) => row.forEach((w, c) => {
      const v = rounded ? roundW(w) : w;
      kids.push(svgText(TX + 6 + CW * c + CW / 2, TY + 17 + RH * r, fmt(v), 'middle', 'lbl val', rounded ? 'fill:var(--sx-gold)' : ''));
    }));
    kids.push(svgText(TX + CW * 3 + 16, TY + 17, '⋯', 'middle'), svgText(TX + 6 + CW * 1.5, TY + RH * 2 + 13, '⋮', 'middle'),
      svgText(TX + (CW * 3 + 26) / 2, TY + RH * 2 + 32, `layer ${zi + 1}, zoomed in:`, 'middle'),
      svgText(TX + (CW * 3 + 26) / 2, TY + RH * 2 + 45, rounded ? 'rounded to 4 bits' : '16-bit weights', 'middle', 'lbl', rounded ? 'fill:var(--sx-gold)' : ''));
    // What the black arrows are.
    kids.push(svgText(476, 196, 'Black arrows: outputs of', 'start', 'lbl val'), svgText(476, 210, 'one layer, inputs', 'start'), svgText(476, 224, '("activations") of the next.', 'start'));
    // Intercept the inputs of each layer, and use them to round that layer.
    kids.push(svgText(8, 268, 'Intercept', 'start', 'lbl rowname'));
    const spans = [[LX[0] - 34, LX[0] - 4], [LX[0] + LW + 4, LX[1] - 4], [LX[1] + LW + 4, LX[2] - 4]];
    spans.forEach(([a, b], i) => {
      const on = i === cur, col = on ? 'var(--sx-blue)' : 'color-mix(in srgb, var(--sx-blue) 35%, var(--bg))', w = on ? 2.2 : 1.4, cx = (a + b) / 2;
      kids.push(sv('path', { d: `M${a},236 v10 H${b} v-10 M${cx},246 v8` }, `fill:none;stroke:${col};stroke-width:${w}`),
        svgText(cx, 268, i === 0 ? 'here…' : i === 1 ? '…here, and…' : '…here.', 'middle', on ? 'lbl val' : 'lbl'));
      // A curved arrow from the intercepted inputs back up into the layer they round.
      const tx = LX[i] + 32, ty = bottomAt(i, tx) + 4;
      kids.push(sv('path', { d: `M${cx + 4},276 C${cx + 14},300 ${tx + 30},298 ${tx},${ty + 2}` }, `fill:none;stroke:${col};stroke-width:${w}`),
        sv('path', { d: `M${tx},${ty} l-4.5,8 l9,0 z`, transform: `rotate(-20 ${tx} ${ty})` }, `fill:${col}`),
        svgText(cx + 40, 314, 'used to quantize', 'middle', 'lbl', on ? 'fill:var(--sx-blue)' : 'opacity:.55'));
    });
    kids.push(svgText(556, 268, `${Math.max(0, cur)} of ${L} layers rounded`, 'middle', 'lbl val'));
    svg.replaceChildren(...kids);
    note.textContent = STEPS[step];
    prev.disabled = step === 0; next.disabled = step === L;
  };
  const go = (s) => { step = Math.max(0, Math.min(L, s)); draw(); };
  const stop = () => { clearInterval(timer); timer = 0; play.setAttribute('aria-pressed', 'false'); };
  prev.addEventListener('click', () => { stop(); go(step - 1); });
  next.addEventListener('click', () => { stop(); go(step + 1); });
  play.addEventListener('click', () => {
    if (timer) { stop(); return; }
    play.setAttribute('aria-pressed', 'true'); if (step === L) go(0);
    timer = setInterval(() => { if (step >= L) { stop(); return; } go(step + 1); }, 2400);
  });
  draw();
};
