import { choice } from '../core/controls.js';
import { $ } from '../core/dom.js';
import { svgLogos, logoBase } from '../data/complogos.js';

// One Wine process on an ARM64 machine, three ways. Each row is a kind of code in the process: red rows are x86
// code that the translator turns into ARM64, plain rows are native ARM64 code. The grey arrow is one call on its
// way from the Windows program down to Linux; the accent line marks where it leaves x86 code.
const cd = (s) => `<tspan class="cd">${s}</tspan>`;
const X86 = 'x86, translated', NAT = 'ARM64, native';
const MODES = {
  thor: {
    rows: [
      ['The Windows program', 'its .exe and its own DLLs', X86, ['app']],
      ["Wine's Windows side", `${cd('ntdll')}, ${cd('kernel32')}, ${cd('user32')}, ${cd('d3d')}…`, X86, ['wine']],
      ["Wine's Unix side", `${cd('ntdll.so')}, ${cd('win32u.so')}, display driver`, X86, ['wine']],
      ['Linux libraries', 'x86 copies; a few wrapped to native', X86],
    ],
    cross: 4, crossText: 'the call leaves x86 code only at Linux itself',
    tr: ['box64', 'the program Linux', 'started; all of Wine', 'runs inside it'], trLogo: ['box64'],
    note: 'Wine built for x86-64, run whole under box64, as on my Thor. Every layer of Wine is x86 code, so the translator works on all of it, and the call stays inside translated code until it reaches the Linux kernel (or one of the few libraries box64 wraps).',
  },
  ec: {
    rows: [
      ['The Windows program', 'a 64-bit .exe and its own DLLs', X86, ['app']],
      ["Wine's Windows side", 'built as ARM64EC', NAT, ['wine']],
      ["Wine's Unix side", `${cd('ntdll.so')}, ${cd('win32u.so')}, display driver`, NAT, ['wine']],
      ['Linux libraries', `${cd('libc')}, X11, Mesa`, NAT],
    ],
    cross: 1, crossText: 'ARM64EC lets the call cross right here',
    tr: ['FEX', 'loaded as a DLL', `(${cd('libarm64ecfex.dll')})`], trLogo: ['fex'],
    note: 'Wine built for ARM64, running a 64-bit Windows program. Only the program\'s own code is x86. Wine\'s Windows-side DLLs are built as ARM64EC, which can call x86-64 code and be called by it, so the call leaves the translator as soon as the program calls Windows.',
  },
  wow: {
    rows: [
      ['The Windows program', 'a 32-bit .exe and its own DLLs', X86, ['app']],
      ["Wine's Windows side", `32-bit: ${cd('ntdll')}, ${cd('kernel32')}, ${cd('user32')}…`, X86, ['wine']],
      ['WoW64', '32-bit calls → 64-bit calls', NAT, ['wine']],
      ["Wine's Unix side", `${cd('ntdll.so')}, ${cd('win32u.so')}, display driver`, NAT, ['wine']],
      ['Linux libraries', `${cd('libc')}, X11, Mesa`, NAT],
    ],
    cross: 2, crossText: 'at the system call, the call leaves x86 code',
    tr: ['box64 or FEX', 'loaded as WoW64\'s', 'CPU part', `(${cd('wowbox64.dll')},`, `${cd('libwow64fex.dll')})`], trLogo: ['box64', 'fex'],
    note: 'Wine built for ARM64, running a 32-bit Windows program. The program and Wine\'s 32-bit DLLs are x86 code. When the program makes a system call, WoW64 takes it over in native code, converts it to 64-bit, and everything below runs natively.',
  },
};

// Layout: the rows, then the translator (TX, TW) inside the process box, then the CPU outside it (CX, CW).
const RX = 46, RW = 320, RH = 42, GAP = 28, TOP = 40, TX = 404, TW = 150, PR = TX + TW + 10, CX = PR + 34, CW = 140, VW = CX + CW + 8;
const arrow = (x1, y1, x2, y2, cls) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}" marker-end="url(#sx-cl-ip-${cls})"/>`;

export default (fig) => {
  const svg = $(fig, 'svg'), note = $(fig, '.sx-note'), base = logoBase(fig);
  const draw = () => {
    const m = MODES[mode.value], n = m.rows.length;
    const rowY = (i) => TOP + i * (RH + GAP), procB = rowY(n - 1) + RH + 16;
    let s = '<defs>' + ['call', 'ins'].map((c) => `<marker id="sx-cl-ip-${c}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" class="${c}h"/></marker>`).join('') + '</defs>';
    s += `<rect x="8" y="22" width="${PR - 8}" height="${procB - 22}" rx="10" class="proc"/><text x="16" y="16" class="lbl">one Linux process</text>`;
    m.rows.forEach(([name, sub, kind, logos], i) => {
      const y = rowY(i), x86 = kind === X86;
      s += `<rect x="${RX}" y="${y}" width="${RW}" height="${RH}" rx="6" class="${x86 ? 'chip' : 'os'}"/>`;
      const [ic, iw] = svgLogos(logos || [], RX + 9, y + 7, 13, base);
      s += ic + `<text x="${RX + 10 + iw}" y="${y + 18}" class="rowname">${name}</text>`;
      s += `<text x="${RX + 10}" y="${y + 34}" class="lbl">${sub}</text>`;
      s += `<text x="${RX + RW - 8}" y="${y + 18}" text-anchor="end" class="tag ${x86 ? 'tx' : 'tn'}">${kind}</text>`;
      if (x86) s += arrow(RX + RW, y + RH / 2, TX - 4, y + RH / 2, 'ins');
    });
    // the translator, inside the process, beside the x86 rows
    const x86rows = m.rows.map((r, i) => (r[2] === X86 ? i : -1)).filter((i) => i >= 0);
    const [trName, ...trLines] = m.tr, minH = 62 + 14 * (trLines.length - 1) + 30, mid = TX + TW / 2;
    const tTop = Math.min(rowY(x86rows[0]), procB - 10 - minH), tBot = Math.max(rowY(x86rows.at(-1)) + RH, tTop + minH);
    s += `<rect x="${TX}" y="${tTop}" width="${TW}" height="${tBot - tTop}" rx="7" class="chip"/>`;
    const tiw = svgLogos(m.trLogo, 0, 0, 16, base)[1];
    s += svgLogos(m.trLogo, mid - tiw / 2, tTop + 10, 16, base)[0];
    s += `<text x="${mid}" y="${tTop + 44}" text-anchor="middle" class="rowname">${trName}</text>`;
    trLines.forEach((t, i) => { s += `<text x="${mid}" y="${tTop + 62 + 14 * i}" text-anchor="middle" class="lbl">${t}</text>`; });
    s += `<text x="${mid}" y="${tBot - 10}" text-anchor="middle" class="lbl">x86 → ARM64</text>`;
    // the CPU, outside the process
    const cy = Math.max(tBot - 36, 120), cm = CX + CW / 2;
    s += arrow(TX + TW, cy + 29, CX - 4, cy + 29, 'ins');
    s += `<rect x="${CX}" y="${cy}" width="${CW}" height="58" rx="7" class="cpu"/><text x="${cm}" y="${cy + 22}" text-anchor="middle" class="rowname">ARM64 CPU</text>`
      + `<text x="${cm}" y="${cy + 38}" text-anchor="middle" class="lbl">also runs</text><text x="${cm}" y="${cy + 51}" text-anchor="middle" class="lbl">the blue rows</text>`;
    // one call, from the program down to the kernel
    s += `<line x1="28" y1="${TOP + RH / 2}" x2="28" y2="${procB + 30}" class="call" marker-end="url(#sx-cl-ip-call)"/>`;
    for (let i = 0; i < n; i++) s += `<line x1="28" y1="${rowY(i) + RH / 2}" x2="${RX}" y2="${rowY(i) + RH / 2}" class="call"/>`;
    s += `<rect x="${RX}" y="${procB + 34}" width="${RW}" height="30" rx="6" class="cpu"/><text x="${RX + RW / 2}" y="${procB + 54}" text-anchor="middle" class="rowname">Linux kernel</text>`;
    const cyL = m.cross >= n ? procB + 20 : rowY(m.cross) - GAP / 2;
    s += `<line x1="14" y1="${cyL}" x2="${RX + RW}" y2="${cyL}" class="cross"/><circle cx="28" cy="${cyL}" r="4.5" class="cross"/>`;
    s += `<text x="${RX + 6}" y="${cyL - 4}" class="crosst">${m.crossText}</text>`;
    svg.setAttribute('viewBox', `0 0 ${VW} ${procB + 72}`);
    svg.innerHTML = s;
    note.textContent = m.note;
  };
  const mode = choice(fig, 'ipmode', draw);
  draw();
};
