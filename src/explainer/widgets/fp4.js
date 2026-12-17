import { reseedable, switches } from '../core/controls.js';
import { $, sv, svgLine, svgText } from '../core/dom.js';
import { gauss, rng } from '../core/random.js';
import { fillTable } from '../core/table.js';

// Three 4-bit formats on blocks of 32 weights. INT4: 15 even levels per block of 32, the step set by the largest size and kept
// as a 16-bit number. MXFP4: each weight is a tiny float (E2M1: 0, 0.5, 1, 1.5, 2, 3, 4, 6 and their negatives), and each block
// of 32 shares a scale that must be a power of two (8 bits, E8M0), chosen as the OCP MX spec does, so the largest weight lands
// between 4 and 8 and anything above 6 clips. NVFP4: the same tiny floats, blocks of 16, and a scale that is itself an 8-bit
// float (E4M3), set so the largest weight maps to 6. (NVFP4 also has one 32-bit scale per tensor, left out here.)
const E2M1 = [0, .5, 1, 1.5, 2, 3, 4, 6], N = 3000;
const fp4 = (v) => Math.sign(v) * E2M1.reduce((a, g) => (Math.abs(g - Math.abs(v)) < Math.abs(a - Math.abs(v)) ? g : a));
const e4m3 = (x) => { if (x <= 0) return 0; if (x > 448) return 448; const st = 2 ** (Math.max(-6, Math.floor(Math.log2(x))) - 3); return Math.round(x / st) * st; };
const amax = (b) => Math.max(...b.map(Math.abs)) || 1e-9;
const FORMATS = [
  { name: 'INT4, blocks of 32', bits: 4 + 16 / 32, scale: '16-bit number', run: (b) => { const st = amax(b) / 7; return { q: b.map((x) => Math.round(x / st) * st), grids: [[...Array(15)].map((_, i) => (i - 7) * st)] }; } },
  { name: 'MXFP4, blocks of 32', bits: 4 + 8 / 32, scale: 'power of two (8 bits)', run: (b) => { const sc = 2 ** (Math.floor(Math.log2(amax(b))) - 2); return { q: b.map((x) => fp4(x / sc) * sc), grids: [E2M1.flatMap((g) => (g ? [g * sc, -g * sc] : [0]))] }; } },
  { name: 'NVFP4, blocks of 16', bits: 4 + 8 / 16, scale: '8-bit float (E4M3)', run: (b) => {
    const out = { q: [], grids: [] };
    [b.slice(0, 16), b.slice(16)].forEach((h) => { const sc = e4m3(amax(h) / 6); out.q.push(...h.map((x) => fp4(x / sc) * sc)); out.grids.push(E2M1.flatMap((g) => (g ? [g * sc, -g * sc] : [0]))); });
    return out; } },
];
const block = (r, outlier) => { const b = Array.from({ length: 32 }, () => gauss(r)); if (outlier) b[(r() * 32) | 0] *= 4; return b; };
const relErr = (b, q) => Math.sqrt(q.reduce((a, x, i) => a + (x - b[i]) ** 2, 0) / b.reduce((a, x) => a + x * x, 0));

export default (fig) => {
  const svg = $(fig, 'svg'), tab = $(fig, '.sx-stat'), note = $(fig, '.sx-readout');
  let b = [];
  const avg = [false, true].map((outlier) => { const r = rng(9), acc = FORMATS.map(() => [0, 0]);
    for (let i = 0; i < N; i++) { const bl = block(r, outlier), p = bl.reduce((a, x) => a + x * x, 0); FORMATS.forEach((f, k) => { acc[k][0] += f.run(bl).q.reduce((a, x, j) => a + (x - bl[j]) ** 2, 0); acc[k][1] += p; }); }
    return acc.map(([e, p]) => Math.sqrt(e / p)); });
  fillTable(tab, [['Format', 'Scale stored as', 'Bits per weight', 'Error, plain blocks', 'Error, one weight 4× larger'],
    ...FORMATS.map((f, k) => [f.name, f.scale, f.bits.toFixed(2), `${(avg[0][k] * 100).toFixed(1)}%`, `${(avg[1][k] * 100).toFixed(1)}%`])], { rowHeaders: true, heat: true });
  const seed = reseedable(fig, 12, () => { make(); draw(); });
  const sw = switches(fig, () => { make(); draw(); });
  const make = () => { b = block(rng(seed()), sw.outlier); };
  const draw = () => {
    const R = amax(b) * 1.08, X = (v) => 330 + v / R * 290, kids = [], errs = [];
    kids.push(svgText(10, 18, 'One block of 32 weights; ticks are the values each format can store for it', 'start', 'lbl rowname'));
    FORMATS.forEach((f, k) => {
      const y = 60 + k * 70, o = f.run(b), e = relErr(b, o.q); errs.push(e);
      kids.push(svgText(10, y - 22, f.name, 'start', 'lbl rowname'), svgText(630, y - 22, `${(e * 100).toFixed(1)}% error`, 'end', 'lbl val'), svgLine(X(-R), y, X(R), y, 'ax'));
      o.grids.forEach((g, h) => g.forEach((v) => { if (Math.abs(v) <= R) kids.push(svgLine(X(v), y - 10 + (o.grids.length > 1 ? h * 10 : 0), X(v), y + (o.grids.length > 1 ? h * 10 : 10), '', `stroke:var(${h ? '--sx-purple' : '--sx-gold'});stroke-width:1.5`)); }));
      b.forEach((x, i) => { const half = o.grids.length > 1 && i >= 16; kids.push(svgLine(X(x), y + 14, X(o.q[i]), y + 22, '', 'stroke:var(--sx-red);stroke-width:1;opacity:.6'), sv('circle', { cx: X(x), cy: y + 14, r: 2.4 }, `fill:var(${half ? '--sx-purple' : '--sx-blue'})`)); });
    });
    svg.replaceChildren(...kids);
    const best = errs.indexOf(Math.min(...errs));
    note.textContent = `This block: INT4 ${(errs[0] * 100).toFixed(1)}%, MXFP4 ${(errs[1] * 100).toFixed(1)}%, NVFP4 ${(errs[2] * 100).toFixed(1)}%, so ${FORMATS[best].name.split(',')[0]} rounds it best. The largest weight is ${amax(b).toFixed(2)}; for MXFP4 it sets a power-of-two scale of ${(2 ** (Math.floor(Math.log2(amax(b))) - 2)).toFixed(3)}, so the largest value it can store is ${(6 * 2 ** (Math.floor(Math.log2(amax(b))) - 2)).toFixed(2)}${6 * 2 ** (Math.floor(Math.log2(amax(b))) - 2) < amax(b) ? ', and that weight clips' : ''}.`;
  };
  make(); draw();
};
