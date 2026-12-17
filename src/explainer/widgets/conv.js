import { $, el, focusable, sv, svgLine, svgText } from '../core/dom.js';
import { gauss, nextSeed, rng } from '../core/random.js';
import { fillTable } from '../core/table.js';

// What "channels" and "filters" are in a convolution layer, and why each filter gets its own step. The page has three of
// these figures, one per view (data-view): "plain" shows the layer before rounding, "layer" rounds it with one step for the
// whole layer, and "filter" with one step per filter. All three show the same filters: a small made-up picture split into
// its 3 input channels (red, green, blue), 4 filters of 3 x 3 x 3 weights, and the 4 output channels they make, all drawn
// as heatmaps of their actual numbers, then each filter's 27 weights on a number line. The two rounded views share their
// bits and their filters: moving one slider or pressing one "new filters" button changes both. The rounding error of both
// views sits in one table outside the figures (id conv-errors). Hovering or tapping a filter, an output, a number line or
// a table row highlights everything that belongs to that filter, in every figure at once.
const C = 3, N = 6, K = 3, M = N - K + 1;               // input channels, picture size, filter size, output size
const SIZE = [1, .3, .06, .015];                        // typical weight of each filter: they differ a lot, as in real models
const INCOL = ['var(--pc7)', 'var(--pc5)', 'var(--pc0)'], INNAME = ['R', 'G', 'B'];
const FCOL = ['var(--cf0)', 'var(--cf1)', 'var(--cf2)', 'var(--cf3)'];   // filter f and the output channel it makes share a colour
// A heatmap cell: positive values in the item's own colour, negative ones in grey, stronger for larger magnitudes.
const shade = (v, max, col) => {
  const p = max > 0 ? Math.min(100, Math.abs(v) / max * 100) : 0;
  return `fill:color-mix(in srgb, ${v >= 0 ? col : 'var(--muted)'} ${p.toFixed(0)}%, var(--bg))`;
};

// What the figures share: the filters and the picture, the bits, and which filter is picked out.
const S = { seed: 8, bits: 4, hover: null, pinned: null, W: [], X: [], views: [] };
const lv = () => 2 ** (S.bits - 1) - 1;                 // symmetric: levels -lv..lv, e.g. -7..7 at 4 bits
const make = () => {
  const r = rng(S.seed);
  S.W = SIZE.map((s) => Array.from({ length: C }, () => Array.from({ length: K * K }, () => gauss(r) * s)));
  S.X = Array.from({ length: C }, () => {                // a smooth picture: a few soft blobs per channel, values 0 to 1
    const blobs = Array.from({ length: 3 }, () => [r() * N, r() * N, .7 + r() * 1.5, .4 + r() * .6]);
    const img = Array.from({ length: N * N }, (_, k) => blobs.reduce((a, [bx, by, w, h]) => a + h * Math.exp(-(((k % N) - bx) ** 2 + (Math.floor(k / N) - by) ** 2) / (2 * w * w)), 0));
    const hi = Math.max(...img); return img.map((v) => v / hi);
  });
};
const absMax = (a) => Math.max(...a.flat(2).map(Math.abs));
const stepOf = (mode, f) => (mode === 'layer' ? absMax(S.W) : absMax(S.W[f])) / lv();
const roundF = (mode, f) => { const st = stepOf(mode, f), L = lv(); return S.W[f].map((s) => s.map((x) => Math.max(-L, Math.min(L, Math.round(x / st))) * st)); };
const conv = (w) => Array.from({ length: M * M }, (_, k) => {          // one output channel: slide the filter over the picture
  const ox = k % M, oy = Math.floor(k / M); let a = 0;
  for (let c = 0; c < C; c++) for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) a += w[c][i * K + j] * S.X[c][(oy + i) * N + ox + j];
  return a;
});
// How each filter fares in one mode: how many of its weights round to zero, and its relative rounding error.
const errsOf = (mode) => S.W.map((_, f) => {
  const w = S.W[f].flat(), q = roundF(mode, f).flat();
  return { zero: q.filter((v) => v === 0).length, e: Math.sqrt(w.reduce((a, x, i) => a + (x - q[i]) ** 2, 0) / w.reduce((a, x) => a + x * x, 0)) };
});
const picked = () => S.hover ?? S.pinned;
const setHover = (f) => { if (f !== S.hover) { S.hover = f; highlightAll(); } };
const togglePin = (f) => { S.pinned = S.pinned === f ? null : f; highlightAll(); };

// The one table of rounding errors, outside the figures: both modes side by side, at the bits the sliders set.
const table = () => document.getElementById('conv-errors');
const fillErrors = () => {
  const tab = table(); if (!tab) return;
  const L = errsOf('layer'), F = errsOf('filter');
  fillTable(tab, [['Filter', 'Typical weight', 'Rounded to zero', 'Rounding error', 'Rounded to zero', 'Rounding error'],
    ...S.W.map((_, f) => [`filter ${f + 1}`, SIZE[f].toString(), `${L[f].zero} of 27`, `${(L[f].e * 100).toFixed(0)}%`, `${F[f].zero} of 27`, `${(F[f].e * 100).toFixed(0)}%`])]);
  // shade the error columns in red on one scale for both modes, so the two modes can be compared at a glance
  const rows = [...tab.querySelectorAll('tr')].slice(1), zmax = 27, emax = Math.max(...L.map((x) => x.e), ...F.map((x) => x.e), 1e-9);
  rows.forEach((tr, f) => {
    [[2, L[f].zero / zmax], [3, L[f].e / emax], [4, F[f].zero / zmax], [5, F[f].e / emax]].forEach(([j, p]) => {
      const td = tr.children[j]; td.classList.add('heat'); td.style.background = `color-mix(in srgb, var(--sx-red) ${(6 + 44 * Math.min(1, p)).toFixed(0)}%, transparent)`;
    });
    tr.style.cursor = 'pointer';
    tr.firstChild.style.color = FCOL[f];
    tr.addEventListener('pointerenter', () => setHover(f));
    tr.addEventListener('pointerleave', () => setHover(null));
    tr.addEventListener('click', () => togglePin(f));
  });
  const head = el('tr');                               // a row above the headers saying which mode each pair of columns is
  [['', 1], ['', 1], ['One step for the layer', 2], ['One step per filter', 2]].forEach(([t, n]) => { const th = el('th', n > 1 ? 'num' : null, t); th.colSpan = n; head.append(th); });
  tab.prepend(head);
  const cap = el('caption', null, `At ${S.bits} bits (${2 ** S.bits - 1} levels), the bits set by the sliders above.`);
  tab.prepend(cap);
};
function highlightAll() {
  const on = picked();
  S.views.forEach((v) => v.svg.querySelectorAll('[data-f]').forEach((e) => { e.style.opacity = on == null || +e.dataset.f === on ? '1' : '.2'; }));
  const tab = table();
  if (tab) [...tab.querySelectorAll('tr')].slice(2).forEach((tr, f) => {
    tr.style.opacity = on == null || f === on ? '1' : '.35';
    tr.style.outline = on === f ? `2px solid ${FCOL[f]}` : '';
  });
}
const drawAll = () => { S.views.forEach((v) => v.draw()); fillErrors(); highlightAll(); };

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), view = fig.dataset.view ?? 'layer';
  if (!S.W.length) make();
  // the bits slider and the "new filters" button: shared by every figure that has them
  const bitsIn = fig.querySelector('input[data-k=b]'), bitsOut = fig.querySelector('[data-o=b]');
  const showBits = () => { if (bitsIn) bitsIn.value = String(S.bits); if (bitsOut) bitsOut.textContent = `${S.bits} (${2 ** S.bits - 1} levels)`; };
  bitsIn?.addEventListener('input', () => { S.bits = +bitsIn.value; S.views.forEach((v) => v.showBits()); drawAll(); });
  fig.querySelector('[data-act=new]')?.addEventListener('click', () => { S.seed = nextSeed(S.seed); make(); drawAll(); });

  const grid = (x, y, n, cell, vals, max, col, frame) => {               // an n x n heatmap with a coloured frame
    const g = vals.map((v, k) => sv('rect', { x: x + (k % n) * cell, y: y + Math.floor(k / n) * cell, width: cell, height: cell }, `${shade(v, max, col)};stroke:var(--bg);stroke-width:.6`));
    g.push(sv('rect', { x, y, width: n * cell, height: n * cell, fill: 'none' }, `stroke:${frame};stroke-width:1.4`));
    return g;
  };
  const group = (f, kids) => { const g = sv('g', { 'data-f': f, class: 'sx-conv-f' }, 'cursor:pointer;transition:opacity .15s'); g.append(...kids); return g; };
  const draw = () => {
    const { W, X } = S, plain = view === 'plain';
    const Q = plain ? W : W.map((_, f) => roundF(view, f)), out = Q.map(conv), full = W.map(conv);
    // the weight that sets each step: the largest in the layer, or the largest in each filter
    const argmax = (fs) => { let b = null; fs.forEach((f) => W[f].forEach((s, c) => s.forEach((x, k) => { if (!b || Math.abs(x) > b.v) b = { f, c, k, v: Math.abs(x) }; }))); return b; };
    const setters = plain ? [] : view === 'layer' ? [argmax([0, 1, 2, 3])] : W.map((_, f) => argmax([f]));
    const setter = (f) => setters.find((s) => s.f === f);
    const kids = [svgText(10, 16, plain ? 'A convolution layer before rounding: 3 input channels in, one output channel per filter' : view === 'layer' ? 'The same layer, rounded with one step for the whole layer' : 'The same layer, rounded with one step per filter', 'start', 'lbl rowname')];
    // the picture itself (made up), then its three channels, each a 6 x 6 grid of one colour's strength
    const ROW = [52, 110, 168], IX = 98, IC = 8, PX = 8, PC = 10, PY = ROW[1] + 24 - N * PC / 2;
    kids.push(svgText(PX + N * PC / 2, PY - 8, 'picture', 'middle'));
    X[0].forEach((_, k) => kids.push(sv('rect', { x: PX + (k % N) * PC, y: PY + Math.floor(k / N) * PC, width: PC, height: PC }, `fill:rgb(${X.map((ch) => Math.round(ch[k] * 255)).join(',')})`)));
    kids.push(sv('rect', { x: PX, y: PY, width: N * PC, height: N * PC, fill: 'none' }, 'stroke:var(--muted);stroke-width:1'));
    kids.push(svgText(IX + 24, 44, 'its 3 channels', 'middle'));
    ROW.forEach((y, c) => {
      kids.push(svgLine(PX + N * PC + 3, PY + N * PC / 2, IX - 18, y + 24, '', 'stroke:var(--muted);stroke-width:1'));
      kids.push(...grid(IX, y, N, IC, X[c], 1, INCOL[c], INCOL[c]));
      kids.push(svgText(IX - 6, y + 28, INNAME[c], 'end', 'lbl', `fill:${INCOL[c]};font-weight:bold`));
    });
    // filters: column f, slice c in the row of input channel c
    const FX = (f) => 176 + f * 58, FC = 11, FS = K * FC;
    // one box around all the filters: together they are one layer. Channels cross its edge going in and coming out.
    const BX = FX(0) - 16, BW = FX(3) + FS + 16 - BX, BY = 22, BC = BX + BW / 2;
    kids.push(sv('rect', { x: BX, y: BY, width: BW, height: 210, rx: 8, fill: 'none' }, 'stroke:var(--text);stroke-width:1.3'));
    kids.push(sv('rect', { x: BC - 92, y: BY - 9, width: 184, height: 16 }, 'fill:var(--bg)'), svgText(BC, BY + 3, 'one layer: 4 filters of 3 × 3 × 3', 'middle', 'lbl', 'fill:var(--text);font-weight:bold'));
    ROW.forEach((y, c) => kids.push(svgLine(IX + N * IC + 2, y + 24, FX(0) - 14, y + 24, '', `stroke:${INCOL[c]};stroke-width:1.5`), sv('path', { d: `M${FX(0) - 14},${y + 20}l6,4l-6,4z` }, `fill:${INCOL[c]}`)));
    W.forEach((_, f) => {
      const mx = absMax(W[f]);
      const g = [sv('rect', { x: FX(f) - 8, y: 38, width: FS + 16, height: 186, rx: 4, fill: 'transparent' }, `stroke:${FCOL[f]};stroke-width:1.2;stroke-dasharray:3 2`)];
      g.push(svgText(FX(f) + FS / 2, 52, `filter ${f + 1}`, 'middle', 'lbl', `fill:${FCOL[f]};font-weight:bold`));
      ROW.forEach((y, c) => {
        const gy = y + 24 - FS / 2 + 4;
        g.push(...grid(FX(f), gy, K, FC, Q[f][c], mx, FCOL[f], INCOL[c]));
        const s = setter(f);
        if (s && s.c === c) g.push(sv('rect', { x: FX(f) + (s.k % K) * FC - 1, y: gy + Math.floor(s.k / K) * FC - 1, width: FC + 2, height: FC + 2, rx: 1.5, fill: 'none' }, 'stroke:var(--text);stroke-width:2.2'));
      });
      kids.push(group(f, g));
    });
    // outputs: one 4 x 4 channel per filter, in that filter's colour
    const OX = 440, OC = 9, OY = (f) => 46 + f * 46;
    kids.push(svgText(OX + 18, 38, 'output', 'middle'));
    out.forEach((o, f) => {
      const mx = Math.max(...full[f].map(Math.abs));
      const ay = OY(f) + M * OC / 2;
      kids.push(group(f, [svgLine(FX(3) + FS + 10, ay, OX - 9, ay, '', `stroke:${FCOL[f]};stroke-width:1.5`), sv('path', { d: `M${OX - 9},${ay - 4}l6,4l-6,4z` }, `fill:${FCOL[f]}`), sv('rect', { x: OX - 4, y: OY(f) - 4, width: 190, height: M * OC + 8, fill: 'transparent' }), ...grid(OX, OY(f), M, OC, o, mx, FCOL[f], FCOL[f]),
        svgText(OX + M * OC + 10, OY(f) + 14, `channel ${f + 1}`, 'start', 'lbl', `fill:${FCOL[f]};font-weight:bold`),
        svgText(OX + M * OC + 10, OY(f) + 28, `made by filter ${f + 1}`, 'start')]));
    });
    const top = sv('g', { transform: 'translate(0,24)' }); top.append(...kids.splice(1));
    kids.push(top);
    // the number lines. Before rounding, all four share one scale, so their sizes can be compared.
    const y0 = 286, every = Math.ceil(4 / (255 / lv()));                  // with many levels, draw every few ticks so they stay apart
    const XL = (v, f) => 330 + v / (plain ? absMax(W) : stepOf(view, f) * lv()) * 255;
    kids.push(svgText(10, y0 - 12, plain ? 'Each filter\'s 27 weights, all on one scale'
      : view === 'layer' ? `Each filter's 27 weights, one step for the whole layer (ticks: ${every > 1 ? `every ${every}nd level` : 'the levels'})` : 'Each filter\'s 27 weights, one step per filter (each row zoomed to its own size)', 'start', 'lbl rowname'));
    W.forEach((w3, f) => {
      const w = w3.flat(), q = Q[f].flat(), y = y0 + f * 40;
      const g = [sv('rect', { x: 4, y: y - 6, width: 630, height: 36, fill: 'transparent' }), svgText(10, y + 14, `filter ${f + 1}`, 'start', 'lbl', `fill:${FCOL[f]};font-weight:bold`)];
      if (plain) g.push(svgLine(XL(0, f), y, XL(0, f), y + 24, '', 'stroke:var(--muted);opacity:.6'));
      else {
        const st = stepOf(view, f);
        for (let k = -lv(); k <= lv(); k += 1) { if (k % every && Math.abs(k) !== lv()) continue; const xx = XL(k * st, f); if (xx > 70 && xx < 620) g.push(svgLine(xx, y, xx, y + 24, '', `stroke:${FCOL[f]};opacity:${lv() > 20 ? .2 : .45}`)); }
        w.forEach((x, i) => {                                        // an arrow from each weight to the level it rounds to
          const ax = Math.max(70, Math.min(620, XL(x, f))), tx = Math.max(70, Math.min(620, XL(q[i], f))), d = tx - ax, ay = y + 6 + (i % 3) * 6;
          if (Math.abs(d) < 6) return;
          const dir = Math.sign(d);
          g.push(svgLine(ax + dir * 3.2, ay, tx - dir * 3, ay, '', `stroke:${FCOL[f]};stroke-width:1;opacity:.75`),
            sv('path', { d: `M${tx},${ay}l${-dir * 4},-2.6v5.2z` }, `fill:${FCOL[f]};opacity:.9`));
        });
      }
      w.forEach((x, i) => {
        const xx = Math.max(70, Math.min(620, XL(x, f))), lost = !plain && q[i] === 0 && x !== 0;      // hollow: rounded to zero
        g.push(sv('circle', { cx: xx, cy: y + 6 + (i % 3) * 6, r: 2.6 }, lost ? `fill:var(--bg);stroke:${FCOL[f]};stroke-width:1.2` : `fill:${FCOL[f]};opacity:.85`));
        const s = setter(f);
        if (s && i === s.c * K * K + s.k) {                       // ring the weight that sets the step
          g.push(sv('circle', { cx: xx, cy: y + 6 + (i % 3) * 6, r: 5.5, fill: 'none' }, 'stroke:var(--text);stroke-width:1.6'));
          g.push(svgText(Math.max(110, Math.min(580, xx)), y - 1, 'sets the step', 'middle', 'lbl', 'fill:var(--text)'));
        }
      });
      kids.push(group(f, g));
    });
    svg.replaceChildren(...kids);
    focusable(svg, '.sx-conv-f', (e) => `filter ${+e.dataset.f + 1}`);
    if (!note) return;
    if (plain) { note.textContent = 'On one scale, filter 4 is so small next to filter 1 that its weights all sit near zero.'; return; }
    const lost = errsOf(view).filter((x) => x.zero > 20).length;
    note.textContent = view === 'layer'
      ? `One step for the layer is set by filter 1, the largest. ${lost ? (lost === 1 ? 'One of the 4 filters loses most of its weights to zero (hollow dots), so its output channel is nearly blank.' : `${lost} of the 4 filters lose most of their weights to zero (hollow dots), so their output channels are nearly blank.`) : 'The small filters lose many weights to zero.'}`
      : 'One step per filter: each filter\'s levels fit its own size, so even the smallest filter keeps its shape, and so does its output channel. Storing 4 steps instead of 1 costs almost nothing.';
  };
  S.views.push({ svg, draw, showBits });
  showBits();
  svg.addEventListener('pointerover', (ev) => { const g = ev.target.closest?.('[data-f]'); setHover(g ? +g.dataset.f : null); });
  svg.addEventListener('pointerleave', () => setHover(null));
  svg.addEventListener('click', (ev) => { const g = ev.target.closest?.('[data-f]'); togglePin(g ? +g.dataset.f : null); });
  draw(); fillErrors(); highlightAll();
};
