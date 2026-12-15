// Fills a <table> from rows of cells. The first row is the header; a cell is text, a DOM node, or { node | text, span, v }.
// Numbers sit in right-aligned columns: every column but the first. With rowHeaders the first column of the body is <th>.
// With heat, every number column of the body gets a background whose strength follows its value within the column (the
// first number in the cell's text), so the largest and smallest stand out without reading the digits.
import { el } from './dom.js';

const firstNumber = (s) => { const m = String(s).replace(/,/g, '').match(/^\s*[▸ ]*(-?\d+(\.\d+)?)/); return m ? +m[1] : null; };

export const fillTable = (table, rows, { rowHeaders = true, heat = false } = {}) => {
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
  for (const cells of sets) {
    const vals = cells.map((td) => (td.dataset.v != null ? +td.dataset.v : firstNumber(td.textContent)));
    const ok = vals.filter((v) => v != null), lo = Math.min(...ok), hi = Math.max(...ok);
    if (ok.length < 2 || hi === lo) continue;
    cells.forEach((td, k) => { if (vals[k] != null) { td.classList.add('heat'); td.style.background = `color-mix(in srgb, var(--sx-gold) ${(6 + 44 * (vals[k] - lo) / (hi - lo)).toFixed(0)}%, transparent)`; } });
  }
};
