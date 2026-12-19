// Fills a <table> from rows of cells. The first row is the header; a cell is text, a DOM node, or { node | text, span, v }.
// Numbers sit in right-aligned columns: every column but the first. With rowHeaders the first column of the body is <th>.
// With heat, every number column of the body gets a background whose strength follows its value within the column (the
// first number in the cell's text), so the largest and smallest stand out without reading the digits. A column whose header
// talks about errors shades in red (wrongness) instead of gold; with heat: 'rows', pass red: true when the rows hold errors.
// red can also list column indices (0 is the first column) for columns that get worse as they grow, such as size or time.
import { el } from './dom.js';

const firstNumber = (s) => { const m = String(s).replace(/,/g, '').match(/^\s*[▸ ]*(-?\d+(\.\d+)?)/); return m ? +m[1] : null; };

export const fillTable = (table, rows, { rowHeaders = true, heat = false, red = false } = {}) => {
  table.replaceChildren(...rows.map((cells, i) => {
    const tr = el('tr');
    cells.forEach((cell, j) => {
      const c = typeof cell === 'object' && !(cell instanceof Node) ? cell : { node: cell };
      const td = el(i === 0 || (j === 0 && rowHeaders) ? 'th' : 'td', j ? 'num' : null);
      if (c.span) td.colSpan = c.span;
      if (c.v != null) td.dataset.v = c.v;               // the value to shade by, when the text carries units
      td.append(c.node ?? c.text ?? '');
      tr.append(td);
    });
    return tr;
  }));
  if (!heat) return;
  const body = [...table.querySelectorAll('tr')].slice(1), n = rows[0].length;      // heat: 'rows' compares within each row, anything else within each column
  const sets = heat === 'rows' ? body.map((tr) => [...tr.children].slice(1)) : Array.from({ length: n - 1 }, (_, j) => body.map((tr) => tr.children[j + 1]).filter(Boolean));
  const isErr = (j) => red === true || (Array.isArray(red) && red.includes(j + 1)) || /error|rounded to zero/i.test(rows[0][j + 1]?.text ?? rows[0][j + 1] ?? '');
  sets.forEach((cells, j) => {
    const color = heat === 'rows' ? (red === true ? 'var(--sx-red)' : 'var(--sx-gold)') : isErr(j) ? 'var(--sx-red)' : 'var(--sx-gold)';
    const vals = cells.map((td) => (td.dataset.v != null ? +td.dataset.v : firstNumber(td.textContent)));
    const ok = vals.filter((v) => v != null), lo = Math.min(...ok), hi = Math.max(...ok);
    if (ok.length < 2 || hi === lo) return;
    cells.forEach((td, k) => { if (vals[k] != null) { td.classList.add('heat'); td.style.background = `color-mix(in srgb, ${color} ${(6 + 44 * (vals[k] - lo) / (hi - lo)).toFixed(0)}%, transparent)`; } });
  });
};
