import { choice } from '../core/controls.js';
import { $, el } from '../core/dom.js';
import { svgLogos, htmlLogos, logoBase } from '../data/complogos.js';

// Which layers stand between a program and a machine. Pick a program and a machine; the stack is drawn top (the
// program) to bottom (the CPU), and every layer is coloured by the gap it closes.
const GAP = { app: 'the program', chip: 'chip gap', os: 'OS gap', gfx: 'graphics', size: 'size gap', lib: 'support', host: 'host OS', cpu: 'hardware' };
const APP = { w64: ['64-bit Windows app', 'x86-64 code, calls Windows DLLs'], w32: ['32-bit Windows app', 'x86 code, 32-bit pointers, calls Windows DLLs'], lx: ['x86-64 Linux app', 'x86-64 code, calls Linux and its libraries'] };
const X64 = ['x86-64 CPU', 'Intel or AMD'], ARM = ['ARM64 CPU', 'Snapdragon, Raspberry Pi, Apple silicon…'];
const WIN = ['Windows', ''], LIN = ['Linux', ''], MAC = ['macOS', ''];
const wine = ['Wine', 'Windows DLLs and loader reimplemented on top of Linux, plus `wineserver` and a prefix (a fake C: drive)', 'os'];
const dx = ['DXVK, VKD3D-Proton', 'Direct3D 8 to 12 translated into Vulkan', 'gfx'];
const wow = ['WoW64', 'turns 32-bit calls into 64-bit ones', 'size'];
const tr = ['box64 or FEX', 'translate every x86 instruction in the process into ARM64', 'chip'];
const libs = ['x86-64 libraries', 'copies from an x86 system image, or native ARM64 ones wrapped', 'lib'];
const S = {
  winpc: {
    w64: [[], WIN, X64, 'Nothing stands in between: this is the program\'s home.'],
    w32: [[['WoW64', 'Windows\' own: converts 32-bit calls to 64-bit; the CPU runs the 32-bit code itself', 'size']], WIN, X64, 'Every 64-bit Windows since XP x64 has carried WoW64. On an x86-64 CPU it only fixes the size gap: the processor still runs 32-bit x86 code directly.'],
    lx: [[['WSL 2', 'a real Linux kernel in a small virtual machine', 'os']], WIN, X64, 'WSL 1 translated Linux system calls into Windows ones, like Wine in reverse. WSL 2 gave up on that and boots an actual Linux kernel instead.'],
  },
  linpc: {
    w64: [[wine, dx], LIN, X64, 'Only the OS gap. Proton is this exact stack, tuned and packaged by Valve for Steam.'],
    w32: [[['WoW64 mode', 'Wine\'s own WoW64: 32-bit calls turned into 64-bit ones, no 32-bit Linux libraries needed', 'size'], wine, dx], LIN, X64, 'The older way was a whole second, 32-bit Wine, which needed 32-bit copies of every Linux library. Wine\'s WoW64 mode keeps everything in 64-bit Linux processes.'],
    lx: [[], LIN, X64, 'Home again: nothing in between.'],
  },
  linarm: {
    w64: [[wine, dx, tr, libs], LIN, ARM, 'Two gaps, two layers, plus libraries the translated code can call. The other arrangement also exists: an ARM64 build of Wine that loads a translator inside it for the app\'s own code only (the Hangover project).'],
    w32: [[wow, wine, dx, tr, libs], LIN, ARM, 'All three gaps at once: the stack my AYN Thor runs its Windows desktops on. The translator has to handle 32-bit and 64-bit x86 in the same process, and the jump between them is a classic place for things to break.'],
    lx: [[['box64, FEX or QEMU', 'translate x86-64 to ARM64; the kernel hands x86 programs to them through `binfmt_misc`', 'chip'], libs], LIN, ARM, 'Only the chip gap. Linux calls work as they are, once the instructions are translated and the libraries line up.'],
  },
  winarm: {
    w64: [[['Prism', 'Microsoft\'s x86 and x64 emulator, built into Windows 11 on ARM', 'chip']], WIN, ARM, 'Only the chip gap. ARM64EC lets one process mix emulated x64 code with native ARM64 code, so an app can be ported one DLL at a time.'],
    w32: [[['WoW64', 'converts 32-bit calls to 64-bit', 'size'], ['Prism', 'translates x86 and x64 into ARM64', 'chip']], WIN, ARM, 'Same shape as the Thor\'s stack, but every layer comes from Microsoft and the OS gap is gone.'],
    lx: [[['box64, FEX or QEMU', 'translate x86-64 to ARM64, inside the Linux VM', 'chip'], ['WSL 2', 'an ARM64 Linux kernel in a virtual machine', 'os']], WIN, ARM, 'WSL 2 on ARM runs ARM64 Linux. An x86-64 Linux program inside it still needs a translator, as on any ARM64 Linux.'],
  },
  mac: {
    w64: [[['Wine', 'packaged as CrossOver, or in Apple\'s Game Porting Toolkit', 'os'], ['Porting Toolkit or DXVK + MoltenVK', 'Direct3D turned into Metal, directly or through Vulkan', 'gfx'], ['Rosetta 2', 'translates x86-64 into ARM64, mostly ahead of time', 'chip']], MAC, ARM, 'Same two gaps as an ARM64 Linux box, closed with Apple\'s translator instead of box64 or FEX.'],
    w32: [[['WoW64 mode', 'required here: macOS no longer runs 32-bit processes at all', 'size'], ['Wine', 'CrossOver or the Game Porting Toolkit', 'os'], ['Porting Toolkit or DXVK + MoltenVK', 'Direct3D turned into Metal', 'gfx'], ['Rosetta 2', 'translates x86 into ARM64', 'chip']], MAC, ARM, 'macOS stopped running 32-bit apps with Catalina, so 32-bit Windows apps only survive inside 64-bit processes, the job WoW64 does.'],
    lx: [[['Rosetta for Linux', 'Apple\'s translator, shared into Linux virtual machines', 'chip'], ['Linux VM', 'a real ARM64 Linux kernel, through Apple\'s Virtualization framework', 'os']], MAC, ARM, 'A virtual machine closes the OS gap; Rosetta, lent to the VM, closes the chip gap.'],
  },
};

// The overview above the stack: every program and machine pair at once, with the layers grouped by the gap they
// close. Columns follow the gaps, not the stacking order. The picked pair's path is drawn bold.
const FW = 682, FH = 312, NW = 126, NH = 26;
const PY = { w64: 80, w32: 156, lx: 232 }, PL = { w64: '64-bit Windows', w32: '32-bit Windows', lx: 'x86-64 Linux' };
const MY = { winpc: 36, linpc: 96, linarm: 156, winarm: 216, mac: 276 };
const ML = { winpc: 'Windows PC', linpc: 'Linux PC', linarm: 'ARM64 Linux', winarm: 'Windows on ARM', mac: 'Apple silicon Mac' };
const COL = { size: 205, os: 340, chip: 475 };
const N = {
  wowW: ['WoW64', 'size', 120], wowL: ['Wine’s WoW64', 'size', 196],
  wsl: ['WSL 2', 'os', 96], wine: ['Wine', 'os', 176], vm: ['Linux VM', 'os', 264],
  box: ['box64 / FEX', 'chip', 128], prism: ['Prism', 'chip', 184], ros: ['Rosetta 2', 'chip', 240], rosl: ['Rosetta (Linux)', 'chip', 290],
};
const PATH = {
  winpc: { w64: [], w32: ['wowW'], lx: ['wsl'] },
  linpc: { w64: ['wine'], w32: ['wowL', 'wine'], lx: [] },
  linarm: { w64: ['wine', 'box'], w32: ['wowL', 'wine', 'box'], lx: ['box'] },
  winarm: { w64: ['prism'], w32: ['wowW', 'prism'], lx: ['wsl', 'box'] },
  mac: { w64: ['wine', 'ros'], w32: ['wowL', 'wine', 'ros'], lx: ['vm', 'rosl'] },
};
const LOGO = { wowL: ['wine'], wine: ['wine'], box: ['box64', 'fex'], ros: ['apple'], rosl: ['apple'] };
// Logos for the stack's rows, by the row's name.
const ROW_LOGO = { '64-bit Windows app': ['app'], '32-bit Windows app': ['app'], Wine: ['wine'], 'WoW64 mode': ['wine'], 'box64 or FEX': ['box64', 'fex'], 'box64, FEX or QEMU': ['box64', 'fex', 'qemu'], 'Rosetta 2': ['apple'], 'Rosetta for Linux': ['apple'], macOS: ['apple'], 'Porting Toolkit or DXVK + MoltenVK': ['apple'] };
// A box in the overview: its logos (if any) and its name, centred together.
const nodeSvg = (id, t, g, x, y, w, keys, base) => {
  const tw = t.length * 5.9, [ic, iw] = svgLogos(keys, 0, 0, 14, base), start = x - (iw + tw) / 2;
  const icons = iw ? svgLogos(keys, start, y - 7, 14, base)[0] : '';
  return `<g class="nd g-${g}" data-n="${id}"><rect x="${x - w / 2}" y="${y - NH / 2}" width="${w}" height="${NH}" rx="5"></rect>${icons}<text x="${iw ? start + iw + tw / 2 : x}" y="${y + 4}">${t}</text></g>`;
};
const curve = (x1, y1, x2, y2) => { const d = (x2 - x1) / 2; return `C${x1 + d} ${y1} ${x2 - d} ${y2} ${x2} ${y2}`; };
const pathD = (m, p) => {
  let x = 112, y = PY[p], d = `M${x} ${y}`;
  for (const id of PATH[m][p]) { const [, g, ny] = N[id], cx = COL[g]; d += curve(x, y, cx - NW / 2, ny) + `L${cx + NW / 2} ${ny}`; x = cx + NW / 2; y = ny; }
  return d + curve(x, y, 554, MY[m]);
};
const flowSvg = (base) => {
  let h = `<text class="hd g-size" x="${COL.size}" y="16">size gap</text><text class="hd g-os" x="${COL.os}" y="16">OS gap</text><text class="hd g-chip" x="${COL.chip}" y="16">chip gap</text>`;
  for (const m in PATH) for (const p in PATH[m]) h += `<path class="fl" data-k="${m}.${p}" d="${pathD(m, p)}"></path>`;
  for (const id in N) { const [t, g, y] = N[id]; h += nodeSvg(id, t, g, COL[g], y, NW, LOGO[id], base); }
  for (const p in PY) h += `<text class="end pr" data-prog="${p}" x="104" y="${PY[p] + 4}">${PL[p]}</text><circle cx="110" cy="${PY[p]}" r="3"></circle>`;
  for (const m in MY) h += `<text class="end mc" data-mach="${m}" x="562" y="${MY[m] + 4}">${ML[m]}</text><circle cx="556" cy="${MY[m]}" r="3"></circle>`;
  return h;
};

export default (fig) => {
  const box = $(fig, '.sx-cl-stack'), note = $(fig, '.sx-note');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `-8 0 ${FW + 8} ${FH}`); svg.setAttribute('class', 'sx-cl-flow'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Every program and machine pair, with the layers each one passes through, grouped by the gap they close');
  const base = logoBase(fig);
  svg.innerHTML = flowSvg(base); box.before(svg);
  svg.addEventListener('click', (e) => {
    const t = e.target.closest('[data-prog], [data-mach]'); if (!t) return;
    const k = t.dataset.prog ? `[data-prog="${t.dataset.prog}"]` : `[data-mach="${t.dataset.mach}"]`;
    fig.querySelector(`button${k}`)?.click();
  });
const md = (s) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/`([^`]+)`/g, '<code>$1</code>');
  const row = ([name, sub, gap]) => {
    const r = el('div', `sx-cl-layer g-${gap}`);
    const t = el('div', 'sx-cl-txt'), b = el('b', null, name); if (ROW_LOGO[name]) b.insertAdjacentHTML('afterbegin', htmlLogos(ROW_LOGO[name], base)); t.append(b); if (sub) { const sp = el('span'); sp.innerHTML = md(sub); t.append(sp); }
    r.append(t, el('em', null, GAP[gap])); return r;
  };
  const draw = () => {
    const [mid, os, cpu, text] = S[mach.value][prog.value], a = APP[prog.value];
    box.replaceChildren(row([a[0], a[1], 'app']), ...mid.map(row), row([os[0], os[1], 'host']), row([cpu[0], cpu[1], 'cpu']));
    const key = `${mach.value}.${prog.value}`, on = new Set(PATH[mach.value][prog.value]);
    svg.querySelectorAll('.fl').forEach((f) => f.classList.toggle('on', f.dataset.k === key));
    const pick = svg.querySelector(`.fl[data-k="${key}"]`); if (pick) pick.parentNode.insertBefore(pick, svg.querySelector('.nd'));
    svg.querySelectorAll('.nd').forEach((n) => n.classList.toggle('on', on.has(n.dataset.n)));
    svg.querySelectorAll('.pr').forEach((t) => t.classList.toggle('on', t.dataset.prog === prog.value));
    svg.querySelectorAll('.mc').forEach((t) => t.classList.toggle('on', t.dataset.mach === mach.value));
    const gaps = new Set(mid.map((m) => m[2]).filter((g) => ['chip', 'os', 'size'].includes(g)));
    note.textContent = `${gaps.size ? `Gaps to close: ${[...gaps].map((g) => GAP[g].replace(' gap', '')).join(', ')}. ` : ''}${text}`;
  };
  const prog = choice(fig, 'prog', draw), mach = choice(fig, 'mach', draw);
  draw();
};
