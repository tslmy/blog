import { $, sv, svgLine, svgText } from '../core/dom.js';

// AWQ's idea in five steps, with one weight of 0.4 whose input is 10, a ruler with marks every 1 (the rounding levels) and a
// scale of 2. Step through with the buttons.
const W = 0.4, IN = 10, S = 2, X = (v) => 80 + v * 200, RY = 92;
const STEPS = [
  { t: 'A weight of 0.4, and a ruler with marks every 1. Rounding means reading the nearest mark.', show: W },
  { t: 'The nearest mark is 0, so the weight is stored as 0: an error of 0.4. Its input is 10, so the layer\'s output is off by 0.4 × 10 = 4.', show: W, to: 0, err: 'error 0.4, output off by 4' },
  { t: 'AWQ doubles the weight before reading it, like zooming in on a photo before measuring: 0.4 becomes 0.8.', show: W * S, from: W },
  { t: 'The nearest mark to 0.8 is 1. That is what gets stored.', show: W * S, to: 1 },
  { t: 'Shrink back: 1 ÷ 2 = 0.5, an error of only 0.1. The output is off by 0.1 × 10 = 1, a quarter of before. To keep the output the same before rounding, the input is divided by 2, and that division is folded into the layer before.', show: 1 / S, to: 1 / S, from: 1, err: 'error 0.1, output off by 1', done: true },
];

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), prev = $(fig, '[data-act=prev]'), next = $(fig, '[data-act=next]');
  let step = 0;
  const draw = () => {
    const s = STEPS[step], kids = [];
    kids.push(svgLine(X(-.2), RY, X(2.6), RY, '', 'stroke:var(--text);stroke-width:1.5'));
    for (let m = 0; m <= 2; m++) kids.push(svgLine(X(m), RY - 16, X(m), RY + 16, '', 'stroke:var(--sx-gold);stroke-width:3'), svgText(X(m), RY + 34, String(m), 'middle', 'lbl val'));
    for (let m = 1; m < 26; m++) if (m % 10) kids.push(svgLine(X(m / 10), RY - 4, X(m / 10), RY + 4, '', 'stroke:var(--muted);opacity:.5'));
    if (s.from != null) kids.push(sv('circle', { cx: X(s.from), cy: RY - 34, r: 6 }, 'fill:none;stroke:var(--sx-red);stroke-dasharray:3 2'),
      sv('path', { d: `M${X(s.from)},${RY - 44} Q${(X(s.from) + X(s.show)) / 2},${RY - 74} ${X(s.show)},${RY - 44}` }, 'fill:none;stroke:var(--sx-red);stroke-width:1.5'),
      svgText((X(s.from) + X(s.show)) / 2, RY - 70, s.show > s.from ? `× ${S}` : `÷ ${S}`, 'middle', 'lbl', 'fill:var(--sx-red);font-weight:bold'));
    kids.push(sv('circle', { cx: X(s.show), cy: RY - 34, r: 7 }, 'fill:var(--sx-red)'));
    kids.push(svgText(X(s.show) + 12, RY - 30, s.show.toFixed(1), 'start', 'lbl val'));
    if (s.to != null && !s.done) kids.push(svgLine(X(s.show), RY - 26, X(s.to), RY - 4, '', 'stroke:var(--sx-red);stroke-width:2;stroke-dasharray:4 3'));
    if (s.err) {
      const a = s.done ? .5 : 0;
      kids.push(sv('rect', { x: Math.min(X(a), X(W)), y: RY + 46, width: Math.abs(X(W) - X(a)), height: 10 }, 'fill:var(--sx-red);opacity:.7'),
        svgText(Math.max(X(a), X(W)) + 8, RY + 55, s.err, 'start', 'lbl', 'fill:var(--sx-red)'));
    }
    kids.push(svgText(320, 16, `Step ${step + 1} of ${STEPS.length}`, 'middle', 'lbl rowname'));
    svg.replaceChildren(...kids);
    note.textContent = s.t;
    prev.disabled = step === 0; next.disabled = step === STEPS.length - 1;
  };
  prev.addEventListener('click', () => { step = Math.max(0, step - 1); draw(); });
  next.addEventListener('click', () => { step = Math.min(STEPS.length - 1, step + 1); draw(); });
  draw();
};
