import { choice } from '../core/controls.js';
import { $ } from '../core/dom.js';
import { svgLogos, logoBase } from '../data/complogos.js';

// One Wine process running a 32-bit Windows program: calls go down through WoW64 (the ABI), instructions go
// sideways to the CPU, through a translator only when the CPU is not x86.
const box = (x, y, w, h, cls, a, b) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" class="${cls}"/>`
  + `<text x="${x + w / 2}" y="${y + (b ? h / 2 - 3 : h / 2 + 5)}" text-anchor="middle" class="rowname">${a}</text>`
  + (b ? `<text x="${x + w / 2}" y="${y + h / 2 + 14}" text-anchor="middle" class="lbl">${b}</text>` : '');
const arrow = (x1, y1, x2, y2, cls) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}" marker-end="url(#sx-cl-ah-${cls})"/>`;

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-note'), base = logoBase(fig);
  const draw = () => {
    const arm = cpu.value === 'arm', ys = [30, 130, 230], names = [['32-bit program', 'its code and its DLLs'], ['WoW64', '32-bit calls → 64-bit'], ['64-bit Wine DLLs', 'ntdll, win32u, user32…']];
    let s = '<defs>' + ['call', 'ins'].map((c) => `<marker id="sx-cl-ah-${c}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" class="${c}h"/></marker>`).join('') + '</defs>';
    s += `<rect x="8" y="14" width="250" height="300" rx="10" class="proc"/><text x="16" y="10" class="lbl">one Wine process</text>`;
    ys.forEach((y, i) => { s += box(24, y, 218, 60, ['app', 'size', 'os'][i], ...names[i]); });
    // the program's window icon, just left of its centred name (bold 13px is about 7.2px a letter)
    s += svgLogos(['app'], 133 - names[0][0].length * 3.6 - 20, 30 + 30 - 3 - 13, 15, base)[0];
    s += arrow(133, 90, 133, 126, 'call') + `<text x="141" y="113" class="lbl">32-bit call</text>`;
    s += arrow(133, 190, 133, 226, 'call') + `<text x="141" y="213" class="lbl">same call, 64-bit</text>`;
    s += arrow(133, 290, 133, 340, 'call') + `<text x="133" y="358" text-anchor="middle" class="lbl">Linux: <tspan class="cd">wineserver</tspan>, X11, libraries</text>`;
    const cx = arm ? 470 : 330;
    if (arm) s += box(320, 30, 110, 260, 'chip', 'translator', 'x86 → ARM64');
    ys.forEach((y) => { s += arrow(242, y + 30, arm ? 316 : cx - 4, arm ? y + 30 : 170, 'ins'); });
    if (arm) s += arrow(430, 160, cx - 4, 160, 'ins');
    s += box(cx, 130, 110, 60, 'cpu', arm ? 'ARM64 CPU' : 'x86-64 CPU', arm ? 'Snapdragon…' : 'Intel, AMD');
    svg.innerHTML = s;
    note.textContent = arm
      ? 'Grey arrows are calls, which WoW64 converts from the 32-bit ABI to the 64-bit one. Red arrows are instructions: all three layers are x86 code, so the translator has to turn every one of them into ARM64, 32-bit and 64-bit alike.'
      : 'On an x86-64 PC the red arrows go straight to the CPU, which runs both 32-bit and 64-bit x86 itself. Only WoW64\'s job is left: converting the calls.';
  };
  const cpu = choice(fig, 'cpu', draw);
  draw();
};
