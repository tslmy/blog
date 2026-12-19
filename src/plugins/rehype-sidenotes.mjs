// Converts standard GFM footnotes ([^1]) into Tufte-style sidenotes.
// Desktop: note floats in the right margin. Mobile: tap the number to reveal inline.
import { visit, SKIP } from 'unist-util-visit';

const hasClass = (n, c) => {
  const cn = n.properties?.className;
  return Array.isArray(cn) ? cn.includes(c) : cn === c;
};

export default function rehypeSidenotes() {
  return (tree) => {
    const notes = new Map(); // footnote id -> children of the note
    let section = null;

    visit(tree, 'element', (node, i, parent) => {
      if (node.tagName === 'section' && node.properties?.dataFootnotes !== undefined) {
        section = { node, parent, i };
        visit(node, 'element', (li) => {
          if (li.tagName !== 'li' || !String(li.properties?.id ?? '').startsWith('user-content-fn-')) return;
          const id = li.properties.id.replace('user-content-fn-', '');
          const children = structuredClone(li.children);
          // drop back-reference links and unwrap the paragraph
          const strip = (nodes) =>
            nodes
              .filter((c) => !(c.type === 'element' && c.tagName === 'a' && c.properties?.dataFootnoteBackref !== undefined))
              .map((c) => (c.children ? { ...c, children: strip(c.children) } : c));
          const cleaned = strip(children).flatMap((c) => (c.type === 'element' && c.tagName === 'p' ? c.children : [c]));
          notes.set(id, cleaned.filter((c) => !(c.type === 'text' && !c.value.trim())));
        });
        return SKIP;
      }
    });
    if (!notes.size) return;

    // A note whose reference sits in a table cell cannot float into the margin: the table already fills it. Those notes
    // are listed under their table instead, numbered the same way, and the number in the cell links to the note.
    let n = 0;
    const tableNotes = new Map(); // table wrapper node -> [{ uid, n, body }]
    const walk = (node, ancestors) => {
      if (!node.children) return;
      node.children.forEach((child, i) => {
        if (child.type !== 'element') return;
        const a = child.tagName === 'sup' && child.children.find((c) => c.type === 'element' && c.tagName === 'a' && c.properties?.dataFootnoteRef !== undefined);
        const body = a && notes.get(String(a.properties.href).replace('#user-content-fn-', ''));
        if (!body) { walk(child, [...ancestors, child]); return; }
        n += 1;
        const uid = `sn-${n}`;
        const t = ancestors.findLastIndex((x) => x.tagName === 'table');
        if (t >= 0) {
          const wrap = t > 0 && ancestors[t - 1].tagName === 'div' && hasClass(ancestors[t - 1], 'wide') ? ancestors[t - 1] : ancestors[t];
          if (!tableNotes.has(wrap)) tableNotes.set(wrap, { parent: wrap === ancestors[t] ? ancestors[t - 1] : null, list: [] });
          tableNotes.get(wrap).list.push({ uid, n, body });
          node.children[i] = { type: 'element', tagName: 'a', properties: { href: `#${uid}`, className: ['sidenote-number', 'table-note-ref'] }, children: [] };
          return;
        }
        node.children[i] = {
          type: 'element',
          tagName: 'span',
          properties: { className: ['sidenote-wrap'] },
          children: [
            { type: 'element', tagName: 'label', properties: { htmlFor: uid, className: ['sidenote-number'] }, children: [] },
            { type: 'element', tagName: 'input', properties: { type: 'checkbox', id: uid, className: ['sidenote-toggle'] }, children: [] },
            { type: 'element', tagName: 'span', properties: { className: ['sidenote'] }, children: body },
          ],
        };
      });
    };
    walk(tree, [tree]);
    tableNotes.forEach(({ list }, wrap) => {
      const box = { type: 'element', tagName: 'div', properties: { className: ['table-notes'] }, children: list.map(({ uid, n: k, body }) => (
        { type: 'element', tagName: 'p', properties: { id: uid }, children: [{ type: 'element', tagName: 'span', properties: { className: ['table-note-n'] }, children: [{ type: 'text', value: String(k) }] }, { type: 'text', value: ' ' }, ...body] })) };
      if (wrap.tagName === 'div') wrap.children.push(box);
      else wrap.children.push(box);   // a bare table: rare, keep the notes with it
    });

    if (section) section.parent.children.splice(section.i, 1);
  };
}
