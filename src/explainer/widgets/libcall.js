import { choice } from '../core/controls.js';
import { $ } from '../core/dom.js';

// Two ways a translator can satisfy an x86 program's call into a library: translate an x86 copy, or wrap the native one.
const box = (x, y, w, h, cls, a, b) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" class="${cls}"/>`
  + `<text x="${x + w / 2}" y="${y + (b ? h / 2 - 3 : h / 2 + 5)}" text-anchor="middle" class="rowname">${a}</text>`
  + (b ? `<text x="${x + w / 2}" y="${y + h / 2 + 14}" text-anchor="middle" class="lbl">${b}</text>` : '');
const arrow = (x1, y1, x2, y2, cls) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}" marker-end="url(#sx-cl-ah2-${cls})"/>`;

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-note');
  const draw = () => {
    const wrap = how.value === 'wrap';
    let s = '<defs>' + ['call', 'ins'].map((c) => `<marker id="sx-cl-ah2-${c}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" class="${c}h"/></marker>`).join('') + '</defs>';
    s += box(20, 20, 200, 56, 'chip', 'x86 program', 'translated');
    s += arrow(220, 48, 296, 48, 'call') + `<text x="258" y="40" text-anchor="middle" class="lbl">vkCreateDevice()</text>`;
    if (wrap) {
      s += box(300, 20, 140, 56, 'lib', 'thunk', 'moves the arguments');
      s += arrow(440, 48, 496, 48, 'call');
      s += box(500, 20, 120, 56, 'os', 'libvulkan', 'native ARM64');
      s += arrow(560, 76, 560, 120, 'call') + box(470, 124, 150, 50, 'os', 'GPU driver', 'native ARM64');
    } else {
      s += box(300, 20, 150, 56, 'chip', 'libvulkan', 'an x86 copy, translated');
      s += arrow(375, 76, 375, 120, 'call') + box(300, 124, 150, 50, 'chip', 'GPU driver', 'an x86 copy, translated');
      s += arrow(450, 149, 500, 149, 'call') + box(504, 124, 116, 50, 'os', 'kernel', 'native');
    }
    svg.innerHTML = s;
    note.textContent = wrap
      ? 'Wrapping: the translator recognises the library and calls the machine\'s own copy. A thunk moves the arguments from where x86-64 code puts them to where ARM64 code expects them. Fast, but someone has to write a wrapper for every library, and box64 leans on this.'
      : 'Bringing a copy: the program gets an x86 build of the library, from a whole x86 system image, and the translator runs it like the program itself. It behaves exactly like a PC, but every instruction pays the translation cost. FEX leans on this, with thunks mainly for graphics.';
  };
  const how = choice(fig, 'how', draw);
  draw();
};
