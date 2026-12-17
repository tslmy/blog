import { $, sv, svgText } from '../core/dom.js';
import { choice } from '../core/controls.js';

// Where can a scale go in Y = X·W and still come out of the sum? X is tokens × input channels, W is input channels ×
// outputs. Each output number is a sum over input channels j of x[t][j]·w[j][o]. Pick where the scales sit.
const N = 4, C = 26, CHAN = 1;
const MODES = {
  token: { x: 'row', w: null, sum: (t, o) => `s${sub(t)} · (x${sub(t)}${sub(0)}w${sub(0)}${sub(o)} + x${sub(t)}${sub(1)}w${sub(1)}${sub(o)} + x${sub(t)}${sub(2)}w${sub(2)}${sub(o)} + x${sub(t)}${sub(3)}w${sub(3)}${sub(o)})`,
    note: 'One scale per token (a row of X). Every term in the sum shares it, so it comes out of the sum: the chip multiplies small integers, then one number at the end. This works.' },
  output: { x: null, w: 'col', sum: (t, o) => `(x${sub(t)}${sub(0)}w${sub(0)}${sub(o)} + x${sub(t)}${sub(1)}w${sub(1)}${sub(o)} + x${sub(t)}${sub(2)}w${sub(2)}${sub(o)} + x${sub(t)}${sub(3)}w${sub(3)}${sub(o)}) · s${sub(o)}`,
    note: 'One scale per output (a column of W). Again every term shares it, so it comes out of the sum. This works too, and is how weights are usually scaled.' },
  channel: { x: 'col', w: null, sum: (t, o) => [0, 1, 2, 3].map((j) => `s${sub(j)}x${sub(t)}${sub(j)}w${sub(j)}${sub(o)}`).join(' + '),
    note: 'One scale per input channel (a column of X), which is what outliers need. Now each term has its own scale, so none comes out of the sum: the chip must multiply by a scale inside every step, and the fast integer path is lost. This is why it "cannot happen".' },
  fold: { x: null, w: 'row', sum: (t, o) => [0, 1, 2, 3].map((j) => `x${sub(t)}${sub(j)}(s${sub(j)}w${sub(j)}${sub(o)})`).join(' + '),
    note: 'SmoothQuant\'s way out: the per-channel scale is folded into the matching row of W, ahead of time. X no longer carries it, the sum needs no scale inside, and W just holds slightly different numbers.' },
};
function sub(n) { return '₀₁₂₃'[n]; }

const grid = (x0, y0, name, hl, idx, color) => {
  const kids = [svgText(x0 + N * C / 2, y0 - 10, name, 'middle', 'lbl rowname')];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const on = (hl === 'row' && r === idx) || (hl === 'col' && c === idx);
    kids.push(sv('rect', { x: x0 + c * C, y: y0 + r * C, width: C - 2, height: C - 2, rx: 2 },
      `fill:${on ? color : 'var(--muted)'};opacity:${on ? .85 : .18}`));
  }
  return kids;
};

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout');
  const draw = (mode) => {
    const m = MODES[mode], k = [];
    k.push(...grid(20, 40, 'X: tokens × channels', m.x, CHAN, 'var(--sx-red)'));
    k.push(svgText(146, 96, '×', 'middle', 'lbl', 'font-size:22px'));
    k.push(...grid(170, 40, 'W: channels × outputs', m.w, CHAN, 'var(--sx-blue)'));
    k.push(svgText(296, 96, '=', 'middle', 'lbl', 'font-size:22px'));
    k.push(...grid(320, 40, 'Y: tokens × outputs', null, 0, ''));
    k.push(sv('rect', { x: 320 + 2 * C, y: 40 + C, width: C - 2, height: C - 2, rx: 2 }, 'fill:var(--sx-gold)'));
    const tag = m.x === 'row' ? `scale s per row of X` : m.x === 'col' ? 'scale s per column of X' : m.w === 'col' ? 'scale s per column of W' : 'scale moved into rows of W';
    k.push(svgText(470, 60, tag, 'start', 'lbl', `fill:${m.x ? 'var(--sx-red)' : 'var(--sx-blue)'}`));
    k.push(svgText(470, 82, 'gold: one output number', 'start', 'lbl', 'fill:var(--sx-gold)'));
    k.push(svgText(320, 176, `y${sub(1)}${sub(2)} = ` + m.sum(1, 2), 'middle', 'lbl val', 'font-family:var(--font-mono, monospace);font-size:13px'));
    svg.replaceChildren(...k);
    note.textContent = m.note;
  };
  const c = choice(fig, 'ms', draw);
  draw(c.value);
};
