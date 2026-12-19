import { $, sv, svgLine, svgText } from '../core/dom.js';
import { choice } from '../core/controls.js';

// Where can a scale go in Y = X·W and still come out of the sum? X is tokens × input channels, W is input channels ×
// outputs, drawn with different sizes and with arrows along their edges so the two directions are easy to tell apart.
// Each output number is a sum over input channels j of x[t][j]·w[j][o]; its scales are drawn in the highlight color.
// The figure's buttons (data-ms) pick the case; a figure with data-mode shows that one case and has no buttons.
// For a scale that every term shares (per token, per output), the formula first shows the scale inside each term,
// then the copies slide out of the sum and merge into one: this plays when the case is picked or first comes into view.
const T = 3, J = 4, O = 5, C = 24, TOK = 1, CHAN = 1, OUT = 2;   // 3 tokens, 4 input channels, 5 outputs; the output written out is y[1][2]
const sub = (n) => '₀₁₂₃₄'[n];
const xw = (j) => `x${sub(TOK)}${sub(j)}w${sub(j)}${sub(OUT)}`;
const JS = [0, 1, 2, 3];
// A formula is a list of [id, text, isScale]. Pieces with the same id in the start and end formulas slide between them.
const plus = (j) => (j ? [[`p${j}`, ' + ']] : []);
const inside = (s, after) => JS.flatMap((j) => [...plus(j), ...(after ? [[`t${j}`, xw(j)], [`s${j}`, s, 1]] : [[`s${j}`, s, 1], [`t${j}`, xw(j)]])]);
const outside = (s, after) => [...(after ? [] : [['s0', s, 1], ['dot', ' · ']]), ['(', '('], ...JS.flatMap((j) => [...plus(j), [`t${j}`, xw(j)]]), [')', ')'],
  ...(after ? [['dot', ' · '], ['s0', s, 1]] : [])];
const MODES = {
  tensor: { x: 'all', w: null, tag: 'Highlighted: one scale for all of X', end: outside('s'),
    note: 'One scale for the whole of X. Every term shares it, so it sits outside the sum from the start: the chip adds small integers, then multiplies by one number at the end.' },
  token: { x: 'row', w: null, tag: 'Highlighted: one scale per token, a row of X', start: inside(`s${sub(TOK)}`), end: outside(`s${sub(TOK)}`),
    note: `One scale per token (a row of X). All four terms of this sum carry the same s${sub(TOK)}, so it moves out of the sum, and the chip again multiplies by one number at the end.` },
  output: { x: null, w: 'col', tag: 'Highlighted: one scale per output channel, a column of W', start: inside(`s${sub(OUT)}`, 1), end: outside(`s${sub(OUT)}`, 1),
    note: `One scale per output channel (a column of W). Again every term carries the same s${sub(OUT)}, so it moves out. This is how weights are usually scaled.` },
  channel: { x: 'col', w: null, tag: 'Highlighted: one scale per input channel, a column of X',
    end: JS.flatMap((j) => [...plus(j), [`s${j}`, `s${sub(j)}`, 1], [`t${j}`, xw(j)]]),
    note: 'One scale per input channel (a column of X), which is what outliers need. Now each term has its own scale, so none comes out of the sum: the chip must multiply by a scale inside every step, and the fast integer path is lost.' },
  fold: { x: null, w: 'row', tag: 'Highlighted: the channel\'s scale, moved into a row of W',
    end: JS.flatMap((j) => [...plus(j), [`a${j}`, `x${sub(TOK)}${sub(j)}(`], [`s${j}`, `s${sub(j)}`, 1], [`b${j}`, `w${sub(j)}${sub(OUT)})`]]),
    note: 'Multiplication commutes, so each channel\'s scale can move into the matching row of W, ahead of time. X no longer carries it, the sum needs no scale inside, and W just holds slightly different numbers.' },
};

const Y0 = 52, FY = 200, CW = 7.8, PLAY_MS = 1600, HOLD = .25;
// One matrix with an arrow along its top edge (columns) and its left edge (rows), each named.
const grid = ({ x0, rows, cols, name, down, across, hl, idx, color, gold }) => {
  const w = cols * C, h = rows * C, ax = x0 - 7, ay = Y0 - 8;
  const kids = [svgText(x0 + w / 2, 14, name, 'middle', 'lbl rowname'),
    svgLine(x0, ay, x0 + w - 6, ay, '', 'stroke:var(--muted);stroke-width:1.3'), sv('path', { d: `M${x0 + w - 7},${ay - 4}l7,4l-7,4z` }, 'fill:var(--muted)'),
    svgText(x0 + w / 2, ay - 6, across, 'middle', 'lbl'),
    svgLine(ax, Y0, ax, Y0 + h - 6, '', 'stroke:var(--muted);stroke-width:1.3'), sv('path', { d: `M${ax - 4},${Y0 + h - 7}l4,7l4,-7z` }, 'fill:var(--muted)'),
    svgText(ax - 6, Y0 + h / 2, down, 'middle', 'lbl')];
  kids[kids.length - 1].setAttribute('transform', `rotate(-90 ${ax - 6} ${Y0 + h / 2})`);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const on = hl === 'all' || (hl === 'row' && r === idx) || (hl === 'col' && c === idx), g = gold && r === gold[0] && c === gold[1];
    kids.push(sv('rect', { x: x0 + c * C, y: Y0 + r * C, width: C - 2, height: C - 2, rx: 2 },
      `fill:${g ? 'var(--sx-gold)' : on ? color : 'var(--muted)'};opacity:${g || on ? .85 : .18}`));
  }
  return kids;
};
// x position of each piece of a formula that starts with "y₁₂ = " and is centred on the figure.
const place = (f) => {
  const all = [['y', `y${sub(TOK)}${sub(OUT)} = `], ...f], n = all.reduce((a, p) => a + [...p[1]].length, 0);
  let x = 320 - (n * CW) / 2;
  return new Map(all.map((p) => { const at = x; x += [...p[1]].length * CW; return [p[0], { x: at, text: p[1], scale: !!p[2] }]; }));
};
const ease = (u) => (u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout');
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pieces = [], raf = 0, pending = false, seen = false, mode;
  // Moves every piece to time t in [0, 1]: a short hold on the start formula, then the slide.
  const show = (t) => {
    const u = ease(Math.max(0, (t - HOLD) / (1 - HOLD)));
    pieces.forEach(({ node, a, b, fadeIn, fadeOut }) => {
      node.setAttribute('x', a.x + (b.x - a.x) * u);
      const o = fadeIn ? u * 3 - 2 : fadeOut ? 1 - (u - .9) * 10 : 1;
      node.style.opacity = Math.round(Math.min(1, Math.max(0, o)) * 100) / 100;
    });
  };
  const play = () => {
    pending = false;
    globalThis.cancelAnimationFrame?.(raf);
    if (reduce || typeof requestAnimationFrame !== 'function') { show(1); return; }
    const t0 = performance.now();
    const tick = (now) => { const t = Math.min(1, (now - t0) / PLAY_MS); show(t); if (t < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
  };
  const draw = (m0) => {
    mode = m0;
    globalThis.cancelAnimationFrame?.(raf);
    const m = MODES[mode], k = [], color = m.x ? 'var(--sx-red)' : 'var(--sx-blue)';
    k.push(...grid({ x0: 60, rows: T, cols: J, name: 'X (inputs)', down: 'tokens', across: 'input channels', hl: m.x, idx: m.x === 'row' ? TOK : CHAN, color: 'var(--sx-red)' }));
    k.push(svgText(170, Y0 + 44, '×', 'middle', 'lbl', 'font-size:22px'));
    k.push(...grid({ x0: 202, rows: J, cols: O, name: 'W (weights)', down: 'input channels', across: 'output channels', hl: m.w, idx: m.w === 'row' ? CHAN : OUT, color: 'var(--sx-blue)' }));
    k.push(svgText(340, Y0 + 44, '=', 'middle', 'lbl', 'font-size:22px'));
    k.push(...grid({ x0: 374, rows: T, cols: O, name: 'Y (outputs)', down: 'tokens', across: 'output channels', gold: [TOK, OUT] }));
    k.push(svgText(20, 172, m.tag, 'start', 'lbl', `fill:${color}`), svgText(620, 172, 'gold: the output written out below', 'end', 'lbl', 'fill:var(--sx-gold)'));
    const A = place(m.start ?? m.end), B = place(m.end);
    // Every piece of the start formula; scale copies that merge into s0 fade out as they land. Pieces only in the end formula fade in.
    pieces = [...A].map(([id, a]) => ({ id, a, b: B.get(id) ?? B.get('s0'), fadeOut: !B.has(id) }))
      .concat([...B].filter(([id]) => !A.has(id)).map(([id, b]) => ({ id, a: b, b, fadeIn: true })));
    pieces.forEach((p) => {
      p.node = svgText(p.a.x, FY, p.a.text, 'start', 'lbl val', `font-family:var(--font-mono, monospace);font-size:13px;white-space:pre${p.a.scale ? ';font-weight:700;fill:' + color : ''}`);
      p.node.setAttribute('textLength', [...p.a.text].length * CW);
      p.node.setAttribute('lengthAdjust', 'spacingAndGlyphs');
      k.push(p.node);
    });
    svg.replaceChildren(...k);
    note.textContent = m.note;
    show(m.start ? 0 : 1);
    if (m.start) { pending = true; if (seen) play(); }
  };
  if ('IntersectionObserver' in globalThis) {
    new IntersectionObserver((es) => { seen = es[0].isIntersecting; if (seen && pending) play(); }, { threshold: .6 }).observe(fig);
  } else seen = true;
  if (fig.dataset.mode) { draw(fig.dataset.mode); return; }
  const c = choice(fig, 'ms', draw);
  draw(c.value);
};
