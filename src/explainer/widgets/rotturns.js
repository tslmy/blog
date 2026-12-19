// Building a rotation from 2D turns, one pair at a time. One row of 16 weights with one outlier, rounded to 3 bits with one
// step per row. Every method's rotation is written as a recipe of moves: a turn of two weights (with a sign flip for the
// Hadamard pairs), a set of sign flips, or a shuffle between blocks. Three SVGs: the bars with a 2D inset of the pair being
// turned; the row's total size (sum of squares) split into pieces, next to the rounding error after each move; the recipe.
// Pointing at a weight in any of the three lights it up in all three.
const N = 16, L = 3, OUT = 5, BITS = 3;                 // 3 bits: levels −3..3 times the step
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); if (tag === 'text') e.setAttribute('class', 'lbl'); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
const mulberry = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

// ---- the numbers ----
const stepOf = (v) => Math.max(...v.map(Math.abs)) / L;
const err = (v) => { const s = stepOf(v); return Math.sqrt(v.reduce((a, x) => a + (x - Math.round(x / s) * s) ** 2, 0) / v.length); };
const turnPair = (a, b, th, flip) => { const c = Math.cos(th), s = Math.sin(th); let a2 = a * c - b * s, b2 = a * s + b * c; return [a2, flip ? -b2 : b2]; };

// A state is { v: values by position, id: which original weight sits at each position }.
const apply = (st, op) => {
  const v = st.v.slice(), id = st.id.slice();
  if (op.k === 'turn') { [v[op.i], v[op.j]] = turnPair(v[op.i], v[op.j], op.th, op.flip); }
  else if (op.k === 'signs') { op.idx.forEach((i) => { v[i] = -v[i]; }); }
  else if (op.k === 'shuffle') { const nv = [], nid = []; op.to.forEach((p, i) => { nv[p] = v[i]; nid[p] = id[i]; }); return { v: nv, id: nid }; }
  return { v, id };
};

const hadRounds = (r0, r1, block = N) => {   // Hadamard rounds r0..r1-1: pairs (i, i + 2^r), inside blocks of `block`
  const ops = [];
  for (let r = r0; r < r1; r++) { const d = 1 << r; for (let i = 0; i < N; i++) if (!(i & d) && Math.floor(i / block) === Math.floor((i + d) / block)) ops.push({ k: 'turn', i, j: i + d, th: -Math.PI / 4, flip: true, round: r }); }
  return ops;
};

const METHODS = {
  quarot: { name: 'QuaRot', note: 'QuaRot uses the plain Hadamard matrix: 4 rounds for 16 weights, each round turning 8 pairs by 45°. In round 1 the pairs are neighbors, in round 2 two apart, then 4 apart, then 8 apart. Each round doubles how many weights share the outlier: 1, 2, 4, 8, 16.',
    build: () => hadRounds(0, 4) },
  quipsharp: { name: 'QuIP#', note: 'QuIP# first flips the signs of a random set of weights, then does the same 4 Hadamard rounds. The random signs guard against a row that happens to line up badly with the Hadamard matrix. Both steps are fast and need no stored matrix.',
    build: (r) => [{ k: 'signs', idx: Array.from({ length: N }, (_, i) => i).filter(() => r() < .5) }, ...hadRounds(0, 4)] },
  quip: { caveat: "QuIP's random rotation is drawn as 6 rounds of random pairs turned by random angles, which comes close to a random rotation.", name: 'QuIP', note: 'QuIP uses a random rotation, drawn here as 6 rounds; each round pairs up all 16 weights at random and turns every pair by a random angle. It spreads the outlier too, but less evenly than the Hadamard rounds here, and a random rotation is slower to apply than a Hadamard.',
    build: (r) => {   // 6 rounds; each round pairs up all 16 weights at random and turns every pair by a random angle
      const ops = [];
      for (let round = 0; round < 6; round++) {
        const p = Array.from({ length: N }, (_, i) => i); for (let i = N - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
        for (let n = 0; n < N; n += 2) ops.push({ k: 'turn', i: Math.min(p[n], p[n + 1]), j: Math.max(p[n], p[n + 1]), th: r() * 2 * Math.PI, flip: false, round });
      }
      return ops; } },
  duquant: { caveat: "DuQuant builds each block's rotation by a greedy search (blocks of 128 in the paper); here each block of 4 uses the 4 × 4 Hadamard instead.", name: 'DuQuant', note: 'DuQuant turns only inside small blocks (4 weights here), which is cheap. After the first block turns, the outlier is spread over its own block only. Then it shuffles the weights so each block gets a share of the large ones (a zigzag by size), and turns inside the blocks again.',
    build: null },   // depends on the values after the first block turns; built in make()
  spin: { caveat: 'SpinQuant learns the whole rotation on calibration data; here it adds turns whose angles are tuned on this one row.', name: 'SpinQuant', note: 'SpinQuant starts from a random Hadamard, the same as QuIP#, and then learns the rotation to lower the rounding error. Here the learning is drawn as 12 extra turns, each between the largest and the smallest weight, at the angle that gives this row the lowest error.',
    build: null },
};


export default (fig) => {
  const $ = (s) => fig.querySelector(s);
  let method = 'quarot', seed = 7, row, ops, states, rand;
  const make = () => {
    const r = mulberry(seed);
    const v = Array.from({ length: N }, () => gauss(r) * 0.9); v[OUT] = 8 * (r() < .5 ? -1 : 1);
    row = { v, id: Array.from({ length: N }, (_, i) => i) };
    rand = mulberry(seed * 31 + 5);
    if (method === 'duquant') {
      const first = hadRounds(0, 2, 4); let st = row; first.forEach((o) => { st = apply(st, o); });
      // Zigzag: sort by size, deal into blocks 0,1,2,3,3,2,1,0,...
      const order = st.v.map((x, i) => [Math.abs(x), i]).sort((a, b) => b[0] - a[0]).map((p) => p[1]);
      const fill = [0, 0, 0, 0], to = [];
      order.forEach((pos, n) => { const z = n % 8, b = z < 4 ? z : 7 - z; to[pos] = b * 4 + fill[b]++; });
      ops = [...first.map((o) => ({ ...o, stage: 1 })), { k: 'shuffle', to }, ...hadRounds(0, 2, 4).map((o) => ({ ...o, stage: 2 }))];
    } else if (method === 'spin') {
      ops = METHODS.quipsharp.build(rand);
      let st = row; ops.forEach((o) => { st = apply(st, o); });
      for (let n = 0; n < 12; n++) {
        const a = st.v.map(Math.abs), i = a.indexOf(Math.max(...a)), j = a.indexOf(Math.min(...a));
        let best = 0, bestE = err(st.v);
        for (let d = -90; d <= 90; d += 1) { const th = d * Math.PI / 180, t = apply(st, { k: 'turn', i, j, th }); const e = err(t.v); if (e < bestE - 1e-9) { bestE = e; best = th; } }
        const op = { k: 'turn', i: Math.min(i, j), j: Math.max(i, j), th: i < j ? best : -best, flip: false, learned: true };
        ops.push(op); st = apply(st, op);
      }
    } else ops = METHODS[method].build(rand);
    states = [row]; ops.forEach((o) => states.push(apply(states[states.length - 1], o)));
    svg3.setAttribute('aria-valuemax', ops.length); pos = 0; setK(0);
  };

  // ---- drawing ----
  const svg1 = $('.sx-rt1'), svg2 = $('.sx-rt2'), svg3 = $('.sx-rt3'), readout = $('.sx-readout');
  const BX = 40, BW = 30, BY = 150, BS = 110 / 8;          // bars: x of the first, width per bar, baseline, px per unit
  const IX = 690, IY = 110, IS = 62 / 8;                    // inset centre and scale
  const opName = (o) => o.k === 'turn' ? `turn weights ${o.i + 1} and ${o.j + 1} by ${Math.abs(Math.round((((o.th * 180 / Math.PI) % 360) + 540) % 360 - 180))}°${o.flip ? ', then flip the sign of weight ' + (o.j + 1) : ''}${o.learned ? ' (angle tuned on this row)' : ''}`
    : o.k === 'signs' ? `flip the signs of weights ${o.idx.map((i) => i + 1).join(', ')}` : 'shuffle the weights between blocks (zigzag by size)';

  // The row part-way through move k (t from 0 to 1): values by position, and the x position of each bar.
  const frame = (k, t) => {
    const st = states[k], o = ops[k];
    const v = st.v.slice(), x = st.v.map((_, i) => i), id = st.id.slice();
    if (!o || t <= 0) return { v, x, id };
    if (o.k === 'turn') {
      const tt = o.flip ? Math.min(1, t / .75) : t, [a, b] = turnPair(st.v[o.i], st.v[o.j], o.th * tt, false);
      v[o.i] = a; v[o.j] = b;
      if (o.flip && t > .75) v[o.j] = b * (1 - 2 * (t - .75) / .25);
    } else if (o.k === 'signs') o.idx.forEach((i) => { v[i] = st.v[i] * (1 - 2 * t); });
    else if (o.k === 'shuffle') o.to.forEach((p, i) => { x[i] = i + (p - i) * t; });
    return { v, x, id };
  };

  let hov = null, last = [0, 0], pieces = [], cols = [];
  const draw = (k, t) => {
    last = [k, t];
    const f = frame(k, t), o = ops[k], done = t >= 1 ? k + 1 : k, cur = states[Math.min(done, states.length - 1)];
    const K1 = [], K2 = [], K3 = []; let kids = K1;
    const vNow = f.v, max = Math.max(...vNow.map(Math.abs)), step = max / L, big = vNow.map(Math.abs).indexOf(max);
    // Rounding levels and the largest weight.
    for (let q = -L; q <= L; q++) if (q) kids.push(el('line', { x1: BX - 6, x2: BX + N * BW, y1: BY - q * step * BS, y2: BY - q * step * BS, stroke: 'var(--faint)', 'stroke-width': 1 }));
    [-1, 1].forEach((sgn) => kids.push(el('line', { x1: BX - 6, x2: BX + N * BW, y1: BY - sgn * max * BS, y2: BY - sgn * max * BS, stroke: 'var(--red)', 'stroke-dasharray': '5 3', 'stroke-width': 1.2 })));
    kids.push(el('text', { x: BX + N * BW + 4, y: BY - max * BS + 4, style: 'fill:var(--red)' }, `largest ${max.toFixed(1)}`));
    kids.push(el('text', { x: BX + N * BW + 4, y: BY - max * BS + 18, style: 'fill:var(--muted)' }, `step ${step.toFixed(2)}`));
    kids.push(el('line', { x1: BX - 6, x2: BX + N * BW, y1: BY, y2: BY, stroke: 'var(--muted)' }));
    const lit = o && o.k === 'turn' && t > 0 && t < 1 ? [o.i, o.j] : o && o.k === 'signs' && t > 0 && t < 1 ? o.idx : [];
    if (hov != null) kids.unshift(el('rect', { x: BX + f.x[hov] * BW, y: 36, width: BW, height: 250, fill: 'var(--faint)', rx: 3 }));
    vNow.forEach((val, p) => {
      const x = BX + f.x[p] * BW, h = val * BS, isLit = lit.includes(p);
      kids.push(el('rect', { x: x + 4, y: Math.min(BY, BY - h), width: BW - 8, height: Math.max(1, Math.abs(h)), rx: 2,
        fill: isLit ? 'var(--pair)' : 'var(--bar)', stroke: p === big ? 'var(--red)' : p === hov ? 'var(--text)' : 'none', 'stroke-width': 2 }));
      kids.push(el('text', { x: x + BW / 2, y: BY + 128, 'text-anchor': 'middle', style: isLit ? 'fill:var(--pair)' : 'fill:var(--muted)' }, String(f.id[p] + 1)));
    });
    kids.push(el('text', { x: BX - 8, y: BY + 128, 'text-anchor': 'end', style: 'fill:var(--muted)' }, 'weight'));
    // Inset: the pair as a point in 2D.
    kids.push(el('rect', { x: IX - 70, y: IY - 70, width: 140, height: 140, fill: 'var(--bg)', stroke: 'var(--faint)' }));
    kids.push(el('line', { x1: IX - 66, x2: IX + 66, y1: IY, y2: IY, stroke: 'var(--muted)' }), el('line', { x1: IX, x2: IX, y1: IY - 66, y2: IY + 66, stroke: 'var(--muted)' }));
    if (o && o.k === 'turn') {
      const a0 = states[k].v[o.i], b0 = states[k].v[o.j], rr = Math.hypot(a0, b0) * IS;
      kids.push(el('circle', { cx: IX, cy: IY, r: rr, fill: 'none', stroke: 'var(--faint)', 'stroke-dasharray': '3 3' }));
      kids.push(el('text', { x: IX + 64, y: IY - 4, 'text-anchor': 'end', style: 'fill:var(--muted)' }, `w${f.id[o.i] + 1}`), el('text', { x: IX + 4, y: IY - 58, style: 'fill:var(--muted)' }, `w${f.id[o.j] + 1}`));
      kids.push(el('line', { x1: IX, y1: IY, x2: IX + a0 * IS, y2: IY - b0 * IS, stroke: 'var(--muted)', 'stroke-width': 1.2, 'stroke-dasharray': '2 2' }));
      // Square of rounding levels around the point (the step of the row right now).
      const s = step * IS;
      kids.push(el('rect', { x: IX - L * s, y: IY - L * s, width: 2 * L * s, height: 2 * L * s, fill: 'none', stroke: 'var(--red)', 'stroke-dasharray': '4 3' }));
      // The path still ahead: an arc for the turn, then a straight arrow for the sign flip. Each shrinks as the point moves.
      const P = (a, b) => [IX + a * IS, IY - b * IS];
      const head = (x, y, dx, dy) => { const n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n, sz = 7;
        return el('path', { d: `M${x},${y}L${x - sz * ux - sz * .5 * uy},${y - sz * uy + sz * .5 * ux}L${x - sz * ux + sz * .5 * uy},${y - sz * uy - sz * .5 * ux}Z`, fill: 'var(--pair)' }); };
      const tt = t <= 0 ? 0 : o.flip ? Math.min(1, t / .75) : Math.min(1, t), R = Math.hypot(a0, b0), phi0 = Math.atan2(b0, a0);
      const [ae, be] = turnPair(a0, b0, o.th, false);
      if (Math.abs(o.th) * (1 - tt) > .02 && R * IS > 4) {
        const pts = []; for (let n = 0; n <= 48; n++) { const ph = phi0 + o.th * (tt + (1 - tt) * n / 48); pts.push(P(R * Math.cos(ph), R * Math.sin(ph))); }
        kids.push(el('path', { d: pts.map((q, n) => `${n ? 'L' : 'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(''), fill: 'none', stroke: 'var(--pair)', 'stroke-width': 1.5 }));
        const [x1, y1] = pts[47], [x2, y2] = pts[48]; kids.push(head(x2, y2, x2 - x1, y2 - y1));
      }
      if (o.flip && Math.abs(be) * IS > 4) {
        const bNow = t > .75 ? be * (1 - 2 * (t - .75) / .25) : be, [x1, y1] = P(ae, bNow), [x2, y2] = P(ae, -be);
        if (Math.abs(y2 - y1) > 3) kids.push(el('line', { x1, y1, x2, y2, stroke: 'var(--pair)', 'stroke-width': 1.5, 'stroke-dasharray': '4 2' }), head(x2, y2, x2 - x1, y2 - y1));
      }
      // The pair itself: a line from the origin to the point.
      const [px, py] = P(f.v[o.i], f.v[o.j]);
      kids.push(el('line', { x1: IX, y1: IY, x2: px, y2: py, stroke: 'var(--pair)', 'stroke-width': 3, 'stroke-linecap': 'round' }));
    } else {
      kids.push(el('text', { x: IX, y: IY + 4, 'text-anchor': 'middle', style: 'fill:var(--muted)' }, o ? (o.k === 'signs' ? 'sign flips' : 'a shuffle') : 'done'));
    }
    // The total size, split into pieces.
    kids = K2;
    const TY = 312, TW = N * BW, tot = vNow.reduce((a, x) => a + x * x, 0);
    kids.push(el('text', { x: BX, y: TY - 8, style: 'font-weight:600;fill:var(--text)' }, `Sum of squares: ${tot.toFixed(1)}, the same after every move`));
    let acc = 0; pieces = [];
    vNow.forEach((val, p) => { const w = val * val / tot * TW; pieces.push([BX + acc, BX + acc + w, p]); kids.push(el('rect', { x: BX + acc, y: TY, width: Math.max(0, w - .5), height: 14, fill: lit.includes(p) ? 'var(--pair)' : p === big ? 'var(--red)' : 'var(--bar)', opacity: lit.includes(p) || p === big || p === hov ? 1 : .35 + .5 * (p % 2), stroke: p === hov ? 'var(--text)' : 'none', 'stroke-width': 2 })); acc += w; });
    if (hov != null) kids.push(el('text', { x: BX + TW, y: TY + 30, 'text-anchor': 'end', style: 'fill:var(--muted)' }, `weight ${f.id[hov] + 1}: ${(vNow[hov] ** 2).toFixed(1)} of ${tot.toFixed(1)} (${(100 * vNow[hov] ** 2 / tot).toFixed(0)}%)`));
    // Error chart.
    const EX = 625, EY = 308, EW = 130, EH = 60, es = states.map((s) => err(s.v)), eMax = Math.max(...es) * 1.05;
    const ex = (i) => EX + i / Math.max(1, ops.length) * EW, ey = (e) => EY + EH - e / eMax * EH;
    kids.push(el('text', { x: EX + EW / 2, y: EY - 8, 'text-anchor': 'middle', style: 'font-weight:600;fill:var(--text)' }, 'Rounding error'));
    kids.push(el('line', { x1: EX, x2: EX + EW, y1: EY + EH, y2: EY + EH, stroke: 'var(--muted)' }), el('line', { x1: EX, x2: EX, y1: EY, y2: EY + EH, stroke: 'var(--muted)' }));
    kids.push(el('path', { d: es.map((e, i) => `${i ? 'L' : 'M'}${ex(i).toFixed(1)},${ey(e).toFixed(1)}`).join(''), fill: 'none', stroke: 'var(--red)', 'stroke-width': 1.6 }));
    kids.push(el('circle', { cx: ex(k + Math.max(0, Math.min(1, t))), cy: ey(err(vNow)), r: 4, fill: 'var(--red)' }));
    kids.push(el('text', { x: EX, y: EY + EH + 14, style: 'fill:var(--muted)' }, 'start'), el('text', { x: EX + EW, y: EY + EH + 14, 'text-anchor': 'end', style: 'fill:var(--muted)' }, 'end'));
    // The recipe: one column per move, one row per weight position.
    kids = K3;
    const RY = 408, RH = 6, RW = Math.min(14, (720 - BX) / Math.max(1, ops.length + 4)); let rx = BX; cols = [];
    if (hov != null) kids.push(el('rect', { x: BX - 4, y: RY + hov * RH - RH / 2, width: 690, height: RH, fill: 'var(--faint)' }), el('text', { x: BX - 6, y: RY + hov * RH + 4, 'text-anchor': 'end', style: 'fill:var(--pair);font-weight:600' }, String(hov + 1)));
    kids.push(el('text', { x: BX - 6, y: RY + 5, 'text-anchor': 'end', style: 'fill:var(--muted)' }, '1'), el('text', { x: BX - 6, y: RY + (N - 1) * RH + 5, 'text-anchor': 'end', style: 'fill:var(--muted)' }, '16'));
    ops.forEach((op, n) => {
      if (n && ((op.round !== undefined && op.round !== ops[n - 1].round) || op.k !== ops[n - 1].k || op.stage !== ops[n - 1].stage || (op.learned && !ops[n - 1].learned))) rx += RW * .8;
      const g = el('g', { class: 'col' }), state = n < done ? 1 : n === k && t > 0 ? 2 : 0;
      const col = state === 2 ? 'var(--pair)' : state === 1 ? 'var(--text)' : 'var(--muted)', op8 = state ? 1 : .45;
      g.appendChild(el('rect', { class: 'hit', x: rx, y: RY - 4, width: RW, height: N * RH + 4, fill: 'transparent' }));
      for (let i = 0; i < N; i++) g.appendChild(el('circle', { cx: rx + RW / 2, cy: RY + i * RH, r: .8, fill: 'var(--muted)', opacity: .5 }));
      if (op.k === 'turn') {
        g.appendChild(el('line', { x1: rx + RW / 2, x2: rx + RW / 2, y1: RY + op.i * RH, y2: RY + op.j * RH, stroke: col, 'stroke-width': 1.4, opacity: op8 }));
        [op.i, op.j].forEach((i) => g.appendChild(el('circle', { cx: rx + RW / 2, cy: RY + i * RH, r: 2.4, fill: col, opacity: op8 })));
      } else if (op.k === 'signs') op.idx.forEach((i) => g.appendChild(el('line', { x1: rx + RW / 2 - 3, x2: rx + RW / 2 + 3, y1: RY + i * RH, y2: RY + i * RH, stroke: col, 'stroke-width': 2, opacity: op8 })));
      else { const w = RW * 3; g.firstChild.setAttribute('width', w); op.to.forEach((p, i) => g.appendChild(el('line', { x1: rx + 1, x2: rx + w - 1, y1: RY + i * RH, y2: RY + p * RH, stroke: col, 'stroke-width': 1, opacity: op8 }))); rx += w - RW; }
      cols.push([+g.firstChild.getAttribute('x'), rx + RW]);
      kids.push(g); rx += RW;
    });
    // The playhead: where the animation is in the recipe.
    const ph = !ops.length ? BX : k >= ops.length ? cols[ops.length - 1][1] : cols[k][0] + Math.max(0, Math.min(1, t)) * (cols[k][1] - cols[k][0]);
    kids.push(el('line', { x1: ph, x2: ph, y1: RY - 8, y2: RY + N * RH + 2, stroke: 'var(--text)', 'stroke-width': 2 }), el('path', { d: `M${ph - 5},${RY - 12}L${ph + 5},${RY - 12}L${ph},${RY - 6}Z`, fill: 'var(--text)' }));
    kids.push(el('text', { x: 750, y: RY + N * RH + 14, 'text-anchor': 'end', style: 'fill:var(--muted)' }, `move ${done} of ${ops.length}`));
    const lab = { 0: 'round 1', 1: 'round 2', 2: 'round 3', 3: 'round 4' };
    svg1.replaceChildren(...K1); svg2.replaceChildren(...K2); svg3.replaceChildren(...K3);
    const shown = o && t > 0 && t < 1 ? `Move ${k + 1} of ${ops.length}: ${opName(o)}.` : done === 0 ? 'The row before any move. Press play, or step through.' : `After move ${done} of ${ops.length}: ${opName(ops[done - 1])}.`;
    readout.textContent = `${shown} Largest weight ${max.toFixed(2)}, step ${step.toFixed(2)}, rounding error ${err(vNow).toFixed(3)} (at the start: ${err(states[0].v).toFixed(3)}).`;
  };

  // ---- controls and animation ----
  let pos = 0, playing = false, anim = null;
  const setK = (k) => { pos = Math.max(0, Math.min(ops.length, k)); svg3.setAttribute('aria-valuenow', pos); svg3.setAttribute('aria-valuetext', pos ? `after move ${pos} of ${ops.length}: ${opName(ops[pos - 1])}` : 'before the first move'); draw(pos, 0); };
  const stop = () => { playing = false; cancelAnimationFrame(anim); $('[data-act=play]').setAttribute('aria-pressed', 'false'); $('[data-act=play]').textContent = '▶ play'; };
  const animateMove = (k, then) => {
    const o = ops[k], dur = o.k === 'shuffle' ? 1400 : o.k === 'signs' ? 900 : Math.max(220, 700 - 8 * ops.length);
    const t0 = performance.now();
    const tick = (now) => { const t = Math.min(1, (now - t0) / dur), e = t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2; draw(k, e);
      if (t < 1) anim = requestAnimationFrame(tick); else { setK(k + 1); then && then(); } };
    anim = requestAnimationFrame(tick);
  };
  const play = () => { if (pos >= ops.length) setK(0); playing = true; const b = $('[data-act=play]'); b.setAttribute('aria-pressed', 'true'); b.textContent = '⏸ pause';
    const go = () => { if (!playing) return; if (pos >= ops.length) { stop(); return; } animateMove(pos, () => setTimeout(go, 120)); }; go(); };
  // The method's note under the buttons, and what the figure simplifies for it (only for the methods it simplifies).
  const showNote = () => { $('.sx-mnote').textContent = METHODS[method].note; const c = $('.sx-caveat'); if (c) { c.textContent = METHODS[method].caveat ?? ''; c.hidden = !METHODS[method].caveat; } };
  fig.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => {
    stop(); method = b.dataset.m; fig.querySelectorAll('[data-m]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    showNote(); make(); }));
  $('[data-act=play]').addEventListener('click', () => (playing ? stop() : play()));
  $('[data-act=next]').addEventListener('click', () => { stop(); if (pos < ops.length) animateMove(pos); });
  $('[data-act=prev]').addEventListener('click', () => { stop(); setK(pos - 1); });
  $('[data-act=start]').addEventListener('click', () => { stop(); setK(0); });
  $('[data-act=end]').addEventListener('click', () => { stop(); setK(ops.length); });
  $('[data-act=new]').addEventListener('click', () => { stop(); seed = (seed * 1103515245 + 12345) % 2147483647; make(); });
  // The recipe is also the progress bar: click or drag on it to jump to a move, or use the arrow keys when it has focus.
  const moveAt = (x) => cols.filter(([a, b]) => (a + b) / 2 < x).length;
  svg3.addEventListener('pointerdown', (e) => { stop(); setK(moveAt(svgPt(svg3, e).x)); });
  svg3.addEventListener('pointermove', (e) => { if (e.buttons & 1) setK(moveAt(svgPt(svg3, e).x)); });
  svg3.addEventListener('keydown', (e) => {
    const to = { ArrowRight: pos + 1, ArrowUp: pos + 1, ArrowLeft: pos - 1, ArrowDown: pos - 1, Home: 0, End: ops.length }[e.key];
    if (to === undefined) return; e.preventDefault(); stop(); setK(to); });
  // Hover: a weight's bar, its piece of the total, and its row of the recipe light up together.
  const svgPt = (svg, e) => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
  const setHov = (h) => { if (h !== hov) { hov = h; draw(...last); } };
  svg1.addEventListener('pointermove', (e) => { const q = svgPt(svg1, e), p = Math.floor((q.x - BX) / BW); setHov(q.x < BX + N * BW && p >= 0 && p < N && q.y < 290 ? p : null); });
  svg2.addEventListener('pointermove', (e) => { const q = svgPt(svg2, e), hit = pieces.find(([a, b]) => q.x >= a && q.x < b); setHov(hit && q.y > 300 && q.y < 335 ? hit[2] : null); });
  svg3.addEventListener('pointermove', (e) => { const q = svgPt(svg3, e), p = Math.round((q.y - 408) / 6); setHov(p >= 0 && p < N ? p : null); });
  [svg1, svg2, svg3].forEach((s) => s.addEventListener('pointerleave', () => setHov(null)));
  showNote();
  make();

};
