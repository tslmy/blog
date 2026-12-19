import { $, sv, svgLine, svgText } from '../core/dom.js';
import { choice } from '../core/controls.js';
import { goldColor } from '../core/colors.js';
import { gauss, rng } from '../core/random.js';
import { violinShapes } from '../core/violin.js';

// Gradient descent on two of OmniQuant's numbers at a time, drawn as a map. A toy layer has 3 input channels; channel 1's
// inputs are large and sit off to one side, channel 2's sit a little off to the other side. Channel 0 stays as it is, and the
// map's two axes are one kind of number (scale or shift) for channels 1 and 2. The colour is the layer's expected output
// error after rounding to 4 bits: the step noise (step² / 12) on one side times the size of the other side. The arrows point downhill (minus the gradient); the ball follows them with Adam, the kind of gradient descent
// OmniQuant trains with, which keeps each step about the same size. Under the map, violins show the inputs and weights at the
// ball's current step, with only this tab's change applied.
const T = 64, O = 64, LEVELS = 7.5, N = 32, HOLD = 300, GRID = 40, MX = 60, MY = 34, SIZE = 220;
const softMax = (v) => Math.pow(v.reduce((t, x) => t + Math.abs(x) ** 10, 0), .1);   // a smooth stand-in for max, so the gradient exists everywhere
const SD = [1, 16, 2.5], MEAN = [0, 12, -3], WSD = [1, .7, 1.2];

const r = rng(5);
const X = Array.from({ length: T }, () => SD.map((a, j) => gauss(r) * a + MEAN[j]));
const W = WSD.map((b) => Array.from({ length: O }, () => gauss(r) * b));
const colOf = (M, j) => M.map((row) => row[j]);
// Expected output error when X and W are each rounded with one step for the whole tensor.
const tensorErr = (Xp, Wp) => {
  const stepX = softMax([0, 1, 2].map((j) => Math.max(...colOf(Xp, j).map(Math.abs)))) / LEVELS;
  const stepW = softMax(Wp.map((row) => Math.max(...row.map(Math.abs)))) / LEVELS;
  const wss = Wp.reduce((t, row) => t + row.reduce((u, w) => u + w * w, 0), 0), xss = Xp.reduce((t, row) => t + row.reduce((u, x) => u + x * x, 0), 0);
  return (stepX ** 2 / 12) * wss * T + (stepW ** 2 / 12) * xss * O;
};
const scaled = (s, z = [0, 0, 0]) => [X.map((row) => row.map((x, j) => (x - z[j]) / s[j])), W.map((row, j) => row.map((w) => w * s[j]))];
const tick = (v, label) => [v, label];

const KINDS = {
  scale: {
    f: ([a, b]) => Math.log(tensorErr(...scaled([1, Math.exp(a), Math.exp(b)]))),
    apply: ([a, b]) => scaled([1, Math.exp(a), Math.exp(b)]),
    d1: [-1, 3], d2: [-2, 2], start: [0, 0], lr: .22,
    t1: [.5, 1, 2, 4, 8, 16].map((t) => tick(Math.log(t), `×${t}`)), t2: [.25, .5, 1, 2, 4].map((t) => tick(Math.log(t), `×${t}`)),
    a1: 'scale of channel 1 (the large one)', a2: 'scale of channel 2',
    note: 'Scales: each input channel is divided by its scale, and its row of W is multiplied by it. Channel 1 wants a large scale, but too large and its row of W becomes the new outlier.',
  },
  shift: {          // shifts in units of each channel's spread, with no scales, so the tab shows one change only
    f: ([a, b]) => Math.log(tensorErr(...scaled([1, 1, 1], [0, a * SD[1], b * SD[2]]))),
    apply: ([a, b]) => scaled([1, 1, 1], [0, a * SD[1], b * SD[2]]),
    d1: [-2, 3], d2: [-3, 2], start: [0, 0], lr: .12,
    t1: [-2, -1, 0, 1, 2, 3].map((u) => tick(u, String(u * SD[1]))), t2: [-3, -2, -1, 0, 1, 2].map((u) => tick(u, String(u * SD[2]))),
    a1: 'shift of channel 1', a2: 'shift of channel 2',
    note: 'Shifts: a number is subtracted from each input channel. A channel that sits off to one side wastes part of its range, so the best shift moves its middle to zero. The shift times W goes into the bias, which is not rounded.',
  },
};
const grad = (f, p) => p.map((_, i) => { const h = 1e-4, q = p.slice(); q[i] += h; return (f(q) - f(p)) / h; });
const adam = (k, p0) => {
  const out = [p0]; let m = [0, 0], v = [0, 0];
  for (let t = 1; t <= N; t++) {
    const p = out.at(-1), g = grad(k.f, p);
    m = m.map((x, d) => .8 * x + .2 * g[d]); v = v.map((x, d) => .99 * x + .01 * g[d] ** 2);
    out.push(p.map((x, d) => {
      const lo = Math.min(...(d ? k.d2 : k.d1)), hi = Math.max(...(d ? k.d2 : k.d1));
      return Math.min(hi, Math.max(lo, x - k.lr * (m[d] / (1 - .8 ** t)) / (Math.sqrt(v[d] / (1 - .99 ** t)) + 1e-8)));
    }));
  }
  return out;
};

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout'), prev = $(fig, '[data-act=prev]'), next = $(fig, '[data-act=next]'), play = $(fig, '[data-act=play]'), again = $(fig, '[data-act=restart]');
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const maps = {};
  let K, base, low, high, path = [], k = 0, timer = 0, vx = 1, vw = 1;
  const px = (v) => MX + (v - K.d1[0]) / (K.d1[1] - K.d1[0]) * SIZE, py = (v) => MY + (K.d2[1] - v) / (K.d2[1] - K.d2[0]) * SIZE;
  const toP = (x, y) => [K.d1[0] + (x - MX) / SIZE * (K.d1[1] - K.d1[0]), K.d2[1] - (y - MY) / SIZE * (K.d2[1] - K.d2[0])];
  const arrow = (x1, y1, x2, y2, style, head = 5) => {
    const a = Math.atan2(y2 - y1, x2 - x1), h = (d) => `${x2 - head * Math.cos(a + d)},${y2 - head * Math.sin(a + d)}`;
    return [svgLine(x1, y1, x2, y2, '', style), sv('polygon', { points: `${x2},${y2} ${h(.45)} ${h(-.45)}` }, style.replace(/stroke:[^;]+/, (s) => `fill:${s.slice(7)}`))];
  };
  // The landscape for one kind of number, once: log error on a grid, its lowest point, the arrows and the axes.
  const landscape = (name) => {
    if (maps[name]) return maps[name];
    const cells = []; let best = K.start, lo = Infinity, hi = -Infinity;
    for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) {
      const p = toP(MX + (j + .5) * SIZE / GRID, MY + (i + .5) * SIZE / GRID), v = K.f(p);
      cells.push([i, j, v]); if (v < lo) { lo = v; best = p; } hi = Math.max(hi, v);
    }
    const kids = [], cw = SIZE / GRID;
    cells.forEach(([i, j, v]) => kids.push(sv('rect', { x: MX + j * cw, y: MY + i * cw, width: cw + .3, height: cw + .3 }, `fill:${goldColor(v - lo, hi - lo)}`)));
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {      // minus the gradient, as a short arrow at each point of a coarse grid
      const x = MX + (j + .5) * SIZE / 9, y = MY + (i + .5) * SIZE / 9, g = grad(K.f, toP(x, y));
      const dx = -g[0] / (K.d1[1] - K.d1[0]), dy = g[1] / (K.d2[1] - K.d2[0]), d = Math.hypot(dx, dy) || 1;
      kids.push(...arrow(x - dx / d * 7, y - dy / d * 7, x + dx / d * 7, y + dy / d * 7, 'stroke:var(--text);stroke-width:1;opacity:.45', 3.5));
    }
    kids.push(sv('rect', { x: MX, y: MY, width: SIZE, height: SIZE, fill: 'none' }, 'stroke:var(--text);opacity:.3'));
    K.t1.forEach(([v, s]) => kids.push(svgLine(px(v), MY + SIZE, px(v), MY + SIZE + 4, 'ax'), svgText(px(v), MY + SIZE + 15, s, 'middle')));
    K.t2.forEach(([v, s]) => kids.push(svgLine(MX - 4, py(v), MX, py(v), 'ax'), svgText(MX - 7, py(v) + 4, s, 'end')));
    kids.push(svgText(MX + SIZE / 2, MY + SIZE + 30, K.a1, 'middle', 'lbl'));
    const side = svgText(16, MY + SIZE / 2, K.a2, 'middle', 'lbl'); side.setAttribute('transform', `rotate(-90 16 ${MY + SIZE / 2})`); kids.push(side);
    kids.push(svgText(MX, MY - 12, 'Error for each pair (darker = worse)', 'start', 'lbl rowname'));
    kids.push(svgText(px(best[0]) + 8, py(best[1]) - 6, 'lowest', 'start', 'lbl'), sv('circle', { cx: px(best[0]), cy: py(best[1]), r: 3 }, 'fill:none;stroke:var(--text);stroke-width:1.5'));
    return (maps[name] = { kids, lo, hi });
  };
  const CX = 345, CW = 270, CY = 50, CH = 180;
  const render = () => {
    const kids = [...base], p = path[k], e0 = Math.exp(K.f(path[0])), pct = (q) => Math.exp(K.f(q)) / e0 * 100;
    kids.push(sv('polyline', { points: path.slice(0, k + 1).map((q) => `${px(q[0])},${py(q[1])}`).join(' '), fill: 'none' }, 'stroke:var(--sx-red);stroke-width:1.5;stroke-dasharray:3 2'));
    if (k < N) {
      const q = path[k + 1];
      if (Math.hypot(px(q[0]) - px(p[0]), py(q[1]) - py(p[1])) > 3) kids.push(...arrow(px(p[0]), py(p[1]), px(q[0]), py(q[1]), 'stroke:var(--sx-red);stroke-width:2.5', 7));
    }
    kids.push(sv('circle', { cx: px(p[0]), cy: py(p[1]), r: 6 }, 'fill:var(--sx-red);stroke:var(--bg);stroke-width:1.5'));
    // Right: the error after each step, as a share of where it started.
    const lowPct = Math.exp(low) / e0 * 100, floor = Math.max(0, Math.floor((lowPct - 5) / 10) * 10);
    const Y = (v) => CY + CH - (v - floor) / (100 - floor) * CH, Xs = (i) => CX + i / N * CW;
    kids.push(svgText(CX, CY - 22, 'Error after each step', 'start', 'lbl rowname'));
    kids.push(svgLine(CX, CY + CH, CX + CW, CY + CH, 'ax'), svgLine(CX, CY, CX, CY + CH, 'ax'));
    [floor, (floor + 100) / 2, 100].forEach((v) => kids.push(svgText(CX - 5, Y(v) + 4, `${v}%`, 'end')));
    [0, 8, 16, 24, 32].forEach((i) => kids.push(svgText(Xs(i), CY + CH + 15, String(i), 'middle')));
    kids.push(svgText(CX + CW / 2, CY + CH + 30, 'step', 'middle', 'lbl'));
    kids.push(svgLine(CX, Y(lowPct), CX + CW, Y(lowPct), '', 'stroke:var(--text);opacity:.5;stroke-dasharray:4 3'), svgText(CX + CW, Y(lowPct) - 4, 'lowest possible', 'end', 'lbl'));
    kids.push(sv('polyline', { points: path.slice(0, k + 1).map((q, i) => `${Xs(i)},${Y(pct(q))}`).join(' '), fill: 'none' }, 'stroke:var(--sx-red);stroke-width:2'));
    kids.push(sv('circle', { cx: Xs(k), cy: Y(pct(p)), r: 3.5 }, 'fill:var(--sx-red)'));
    kids.push(svgText(CX, CY - 6, `step ${k} of ${N}: ${pct(p).toFixed(0)}% of the starting error`, 'start', 'lbl', 'fill:var(--text)'));
    kids.push(...strip(p));
    svg.replaceChildren(...kids);
    prev.disabled = k === 0; next.disabled = k === N;
  };
  // Under the map: the inputs (one violin per channel) and the weights (one per row) at this step. The gold lines mark the
  // largest value, which sets the step for the whole tensor.
  const SY = 392, SH = 50, XC = [100, 180, 260], WC = [400, 480, 560];
  const strip = (p) => {
    const [Xp, Wp] = K.apply(p), out = [], gold = 'stroke:var(--sx-gold);stroke-dasharray:4 3';
    out.push(svgText(60, 322, 'Inputs X, one violin per channel', 'start', 'lbl rowname'), svgText(360, 322, 'Weights W, one violin per row', 'start', 'lbl rowname'));
    const yX = (x) => SY - x / vx * SH, yW = (w) => SY - w / vw * SH;
    out.push(svgLine(60, SY, 300, SY, 'ax'), svgLine(360, SY, 600, SY, 'ax'));
    XC.forEach((cx, j) => { out.push(...violinShapes(colOf(Xp, j), cx, yX, 18, 'var(--sx-blue)'), svgText(cx, SY + SH + 16, `channel ${j}`, 'middle')); });
    WC.forEach((cx, j) => {
      out.push(...violinShapes(Wp[j], cx, yW, 18, 'var(--sx-purple)'), svgText(cx, SY + SH + 16, `row ${j}`, 'middle'));
    });
    const mx = Math.max(...Xp.flat().map(Math.abs)), mw = Math.max(...Wp.flat().map(Math.abs));
    out.push(svgLine(60, yX(mx), 300, yX(mx), '', gold), svgLine(60, yX(-mx), 300, yX(-mx), '', gold));
    out.push(svgLine(360, yW(mw), 600, yW(mw), '', gold), svgLine(360, yW(-mw), 600, yW(-mw), '', gold));
    out.push(svgText(300, 336, 'gold: the largest value sets the step', 'end', 'lbl', 'fill:var(--sx-gold)'), svgText(600, 336, 'gold: the largest value sets the step', 'end', 'lbl', 'fill:var(--sx-gold)'));
    return out;
  };
  const stop = () => { clearInterval(timer); timer = 0; play.textContent = '▶ play'; };
  const start = () => {
    if (k >= N) k = 0;
    play.textContent = '❚❚ pause'; render();
    timer = setInterval(() => { if (k >= N) { stop(); return; } k++; render(); }, HOLD);
  };
  // The violins keep one height scale for the whole walk, so that a change in size shows.
  const fit = () => {
    vx = Math.max(...path.map((q) => Math.max(...K.apply(q)[0].flat().map(Math.abs))));
    vw = Math.max(...path.map((q) => Math.max(...K.apply(q)[1].flat().map(Math.abs))));
  };
  const run = (p0) => { stop(); path = adam(K, p0); fit(); k = reduce ? N : 0; reduce ? render() : start(); };
  const show = (name) => {
    K = KINDS[name]; note.textContent = K.note;
    const m = landscape(name); base = m.kids; low = m.lo; high = m.hi;
    run(K.start);
  };
  const tab = choice(fig, 'gd', show);
  prev.addEventListener('click', () => { stop(); k = Math.max(0, k - 1); render(); });
  next.addEventListener('click', () => { stop(); k = Math.min(N, k + 1); render(); });
  play.addEventListener('click', () => (timer ? stop() : start()));
  again?.addEventListener('click', () => run(K.start));
  svg.addEventListener('click', (ev) => {                       // drop the ball where the reader clicks on the map
    const pt = svg.createSVGPoint?.(); if (!pt) return;
    pt.x = ev.clientX; pt.y = ev.clientY; const q = pt.matrixTransform(svg.getScreenCTM().inverse());
    if (q.x < MX || q.x > MX + SIZE || q.y < MY || q.y > MY + SIZE) return;
    run(toP(q.x, q.y));
  });
  K = KINDS[tab.value]; note.textContent = K.note;
  ({ kids: base, lo: low, hi: high } = landscape(tab.value));
  path = adam(K, K.start); fit(); k = reduce ? N : 0; render();
  if (!reduce && typeof IntersectionObserver === 'function') new IntersectionObserver((es, ob) => { if (es[0].isIntersecting) { ob.disconnect(); start(); } }, { threshold: .6 }).observe(svg);
};
