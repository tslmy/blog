import { choice, ranges } from '../core/controls.js';
import { $, svgText } from '../core/dom.js';
import { SERIES, barRow } from '../core/bars.js';

// What a Llama-3.1-8B-shaped model holds in memory: its weights, at 16 or 4 bits, and its KV cache. Each token keeps a key and
// a value for each of 32 layers and 8 key-value heads of 128 numbers: 2 x 32 x 8 x 128 = 65,536 numbers per token. The
// 2-bit option counts what KIVI also stores: a 16-bit scale and zero-point for every 32 numbers, and the last 128 tokens of
// each sequence kept at 16 bits.
const PARAMS = 8.03e9, PER_TOKEN = 2 * 32 * 8 * 128, GIB = 2 ** 30;
const kvBits = { 16: () => 16, 8: () => 8 + 32 / 32, 2: () => 2 + 32 / 32 };
const kvBytes = (bits, ctx, batch) => (bits === '2'
  ? (Math.max(0, ctx - 128) * kvBits[2]() + Math.min(ctx, 128) * 16) * PER_TOKEN / 8 * batch
  : ctx * kvBits[bits]() * PER_TOKEN / 8 * batch);
const gib = (b) => `${(b / GIB).toFixed(b / GIB >= 10 ? 0 : 1)} GiB`;

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-readout');
  const kv = choice(fig, 'kv', () => draw());
  const ctl = ranges(fig, () => draw(), { ctx: (v) => `${(2 ** v / 1024).toLocaleString('en-US')}K tokens`, batch: String });
  const draw = () => {
    const ctx = 2 ** ctl.ctx, batch = ctl.batch, kb = kv.value;
    const rows = [['weights, 16-bit', PARAMS * 2, SERIES.gold], ['weights, 4.5-bit', PARAMS * 4.5 / 8, SERIES.gold],
      ['KV cache, 16-bit', kvBytes('16', ctx, batch), kb === '16' ? SERIES.blue : SERIES.muted], ['KV cache, 8-bit', kvBytes('8', ctx, batch), kb === '8' ? SERIES.blue : SERIES.muted],
      ['KV cache, 2-bit (KIVI)', kvBytes('2', ctx, batch), kb === '2' ? SERIES.blue : SERIES.muted]];
    const top = Math.max(...rows.map((r) => r[1])), scale = 360 / top;
    svg.replaceChildren(svgText(10, 16, `Memory for ${batch} sequence${batch > 1 ? 's' : ''} of ${(ctx / 1024).toLocaleString('en-US')}K tokens`, 'start', 'lbl rowname'),
      ...rows.flatMap(([label, v, color], i) => barRow({ label, labelX: 170, x: 180, y: 30 + i * 30, height: 20, scale, parts: [[v, color]], value: gib(v) })));
    const k = kvBytes(kb, ctx, batch), w4 = PARAMS * 4.5 / 8;
    note.textContent = `Each token adds ${(PER_TOKEN * 2 / 1024).toFixed(0)} KiB of keys and values at 16 bits. With 4.5-bit weights (${gib(w4)}) and ${kb === '8' ? 'an' : 'a'} ${kb}-bit cache (${gib(k)}), the cache is ${(k / (k + w4) * 100).toFixed(0)}% of the memory.`;
  };
  draw();
};
