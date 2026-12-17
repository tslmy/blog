import { SERIES, barRow } from '../core/bars.js';
import { reseedable, switches } from '../core/controls.js';
import { $, svgLine, svgText } from '../core/dom.js';
import { gauss, rng } from '../core/random.js';
import { fillTable } from '../core/table.js';
import { axisLevels, gridPoints, kmeans, usage } from '../core/vq.js';

// What a bigger group buys and costs at 2 bits per weight: the rounding error of a grid of each weight's own levels against a
// codebook fitted to the whole group (k-means), for groups of 1 to 4 weights, and how the codebook grows. The codebooks are
// fitted on one set of groups and measured on a fresh set, so that a codebook cannot just memorize its groups.
const SIZES = [1, 2, 3, 4], N = 4000, BITS = 2;
const fmt = (v) => v.toLocaleString('en-US'), bytes = (b) => (b >= 2 ** 20 ? `${(b / 2 ** 20).toFixed(b >= 10 * 2 ** 20 ? 0 : 1)} MiB` : b >= 1024 ? `${(b / 1024).toFixed(b >= 10240 ? 0 : 1)} KiB` : `${b} bytes`);

export default (fig) => {
  const svg = $(fig, 'svg'), tab = $(fig, '.sx-stat'), note = $(fig, '.sx-readout');
  const seed = reseedable(fig, 5, () => run());
  const sw = switches(fig, () => run());
  let job = 0;
  const groups = (r, d, rho) => Array.from({ length: N }, () => { const a = gauss(r); return Array.from({ length: d }, () => Math.sqrt(rho) * a + Math.sqrt(1 - rho) * gauss(r)); });
  const draw = (res) => {
    const top = Math.max(...res.flatMap((x) => (x ? [x.grid, x.book] : [0]))) * 1.08 || 1, scale = 330 / top, kids = [];
    res.forEach((x, i) => {
      const d = SIZES[i], y = 30 + i * 62;
      kids.push(svgText(10, y - 6, `Groups of ${d} (${fmt(2 ** (BITS * d))} points)`, 'start', 'lbl rowname'));
      if (!x) { kids.push(svgText(190, y + 20, 'fitting…')); return; }
      kids.push(...barRow({ label: 'one weight at a time', y, height: 18, scale, parts: [[x.grid, SERIES.gold]], value: (x.grid * 100).toFixed(1) + '%' }),
        ...barRow({ label: 'the group at once', y: y + 22, height: 18, scale, parts: [[x.book, SERIES.blue]], value: (x.book * 100).toFixed(1) + '%' }));
    });
    kids.push(svgLine(190, 270, 190 + 330, 270, 'ax'), svgText(190, 286, 'rounding error, as a share of the weights\' size, on fresh groups'));
    svg.replaceChildren(...kids);
    const ms = (v) => (v == null ? '…' : v >= 60000 ? `${(v / 60000).toFixed(0)} min` : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.max(1, Math.round(v))} ms`);
    fillTable(tab, [['Group size', 'Codebook points', 'Codebook in 16-bit numbers', 'Distances to check per group', 'Time to fit the codebook here'],
      ...[1, 2, 3, 4, 8].map((d, i) => { const K = 2 ** (BITS * d); return [`${d} weight${d > 1 ? 's' : ''}`, { text: fmt(K), v: Math.log2(K) }, { text: bytes(K * d * 2), v: Math.log2(K * d * 2) }, { text: fmt(K), v: Math.log2(K) }, d === 8 ? (res[3] ? { text: `about ${ms(res[3].ms * 512)} (estimated, not run)`, v: Math.log10(Math.max(1, res[3].ms * 512)) } : { text: '…' }) : { text: ms(res[i]?.ms), v: res[i] ? Math.log10(Math.max(1, res[i].ms)) : null }]; })], { heat: true });
    const last = res[res.length - 1];
    if (last) note.textContent = `${sw.corr ? 'Weights that move together' : 'Independent weights'}: at the same 2 bits per weight, a group of 4 rounds with ${(last.book * 100).toFixed(1)}% error against ${(last.grid * 100).toFixed(1)}% one weight at a time, and its codebook has ${fmt(2 ** (BITS * 4))} points. Each group of 4 picks one of them, so finding the nearest takes ${fmt(2 ** (BITS * 4))} distances, and reading it back takes one look-up.`;
  };
  const run = () => {
    const me = ++job, res = SIZES.map(() => null), rho = sw.corr ? .6 : 0;
    note.textContent = 'Fitting the codebooks…'; draw(res);
    const step = (i) => {
      if (me !== job || i >= SIZES.length) return;
      const d = SIZES[i], r = rng(seed() + 1000 * d), fit = groups(r, d, rho), test = groups(r, d, rho), K = 2 ** (BITS * d);
      const t0 = performance.now(), book = kmeans(fit, K, { steps: 25 }), t1 = performance.now();
      res[i] = { grid: usage(gridPoints(axisLevels(fit, 2 ** BITS)), test).err, book: usage(book, test).err, ms: t1 - t0 };
      draw(res);
      setTimeout(() => step(i + 1), 0);                // one group size at a time, so the page stays responsive while the largest one fits
    };
    setTimeout(() => step(0), 0);
  };
  run();
};
