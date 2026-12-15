import { $, sv, svgLine, svgText } from '../core/dom.js';

// How a model is rounded one layer at a time, as GPTQ and AWQ do it: a few hundred sample inputs (the calibration data) run
// through the model; the layer being rounded sees what reaches it, and its weights are rounded so that its outputs on those
// inputs change as little as possible. Step through the layers with the buttons. Each
// layer's inputs come out of the layers already rounded, so it is fitted to their errors too.
const L = 4, BX = 120, BW = 92, GAP = 34, BY = 92, BH = 70;
const STEPS = [
  'Start: a trained model in 16-bit numbers, and a few hundred sample inputs, the calibration data.',
  'Layer 1: run the samples up to layer 1 and keep what reaches it. Round its weights so that its outputs on those inputs change as little as possible.',
  'Layer 2: its inputs now come out of the rounded layer 1, errors and all. Rounding layer 2 against them lets it make up for some of layer 1\'s error.',
  'Layer 3: the same again, on inputs that passed through two rounded layers.',
  'Layer 4: the last layer. Every layer was rounded once, in order, and no layer was trained.',
];

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), prev = $(fig, '[data-act=prev]'), next = $(fig, '[data-act=next]'), play = $(fig, '[data-act=play]');
  let step = 0, timer = 0;
  const layerX = (i) => BX + i * (BW + GAP);
  const draw = () => {
    const kids = [svgText(10, 20, 'Calibration data', 'start', 'lbl rowname')];
    for (let k = 0; k < 5; k++) kids.push(sv('rect', { x: 14 + k * 5, y: BY + 8 + k * 6, width: 56, height: 36, rx: 3 }, 'fill:var(--bg);stroke:var(--sx-blue);stroke-width:1.2'));
    kids.push(svgText(42 + 10, BY + 92, 'a few hundred', 'middle'), svgText(42 + 10, BY + 105, 'sample inputs', 'middle'));
    const cur = step - 1;                              // the layer being rounded now (-1: none yet)
    for (let i = 0; i < L; i++) {
      const x = layerX(i), done = i < cur, now = i === cur;
      kids.push(svgLine(i ? layerX(i - 1) + BW : 90, BY + BH / 2, x - 4, BY + BH / 2, '', `stroke:${i <= cur && i > 0 ? 'var(--sx-gold)' : 'var(--muted)'};stroke-width:${i <= cur ? 2.5 : 1.5}`),
        sv('path', { d: `M${x - 4},${BY + BH / 2 - 4}l6,4l-6,4z` }, 'fill:var(--muted)'));
      kids.push(sv('rect', { x, y: BY, width: BW, height: BH, rx: 6 }, `fill:${done ? 'color-mix(in srgb, var(--sx-gold) 45%, var(--bg))' : now ? 'color-mix(in srgb, var(--sx-gold) 22%, var(--bg))' : 'var(--bg)'};stroke:${now ? 'var(--sx-gold)' : done ? 'var(--sx-gold)' : 'var(--sx-blue)'};stroke-width:${now ? 3 : 1.5}${now ? ';stroke-dasharray:6 3' : ''}`));
      kids.push(svgText(x + BW / 2, BY + 30, `Layer ${i + 1}`, 'middle', 'lbl rowname'), svgText(x + BW / 2, BY + 48, done ? 'rounded, 4-bit' : now ? 'rounding now…' : '16-bit', 'middle'));
      if (now) {                                       // the check: the same inputs through the original and the rounded layer
        kids.push(svgText(x + BW / 2, BY - 34, 'compare on the samples:', 'middle'), svgText(x + BW / 2, BY - 20, 'original vs rounded output', 'middle'),
          svgLine(x + BW / 2, BY - 14, x + BW / 2, BY - 2, '', 'stroke:var(--sx-gold);stroke-width:1.5'));
        kids.push(svgText(x + BW / 2, BY + BH + 20, i ? 'inputs come out of' : 'inputs come straight', 'middle'), svgText(x + BW / 2, BY + BH + 33, i ? 'the rounded layers' : 'from the samples', 'middle'));
      }
    }
    const ox = layerX(L - 1) + BW;
    kids.push(svgLine(ox, BY + BH / 2, ox + 26, BY + BH / 2, '', 'stroke:var(--muted);stroke-width:1.5'), svgText(ox + 4, BY + BH / 2 - 8, 'output', 'start'));
    const done = Math.max(0, cur);
    kids.push(svgText(320, 236, `${step === L ? L : done} of ${L} layers rounded`, 'middle', 'lbl val'));
    svg.replaceChildren(...kids);
    note.textContent = STEPS[step];
    prev.disabled = step === 0; next.disabled = step === L;
  };
  const go = (s) => { step = Math.max(0, Math.min(L, s)); draw(); };
  prev.addEventListener('click', () => { clearInterval(timer); timer = 0; play.setAttribute('aria-pressed', 'false'); go(step - 1); });
  next.addEventListener('click', () => { clearInterval(timer); timer = 0; play.setAttribute('aria-pressed', 'false'); go(step + 1); });
  play.addEventListener('click', () => {
    if (timer) { clearInterval(timer); timer = 0; play.setAttribute('aria-pressed', 'false'); return; }
    play.setAttribute('aria-pressed', 'true'); if (step === L) go(0);
    timer = setInterval(() => { if (step >= L) { clearInterval(timer); timer = 0; play.setAttribute('aria-pressed', 'false'); return; } go(step + 1); }, 2200);
  });
  draw();
};
