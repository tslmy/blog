import { el } from '../core/dom.js';

// Sort a few failure messages and symptoms by the layer that gave up. The lines are made up, in the usual shape.
const PICK = ['translator', 'Wine', 'WoW64', 'libraries'];
const Q = [
  ['box64: Dynarec: Unimplemented Opcode (00) 62 F1 7C 48 10 06', 'translator', 'Raw instruction bytes (an opcode): the translator met an x86 instruction it can\'t translate yet. Wine never got the chance to be wrong.'],
  ['wine: Call from 7B012345 to unimplemented function dwmapi.dll.DwmGetDxSharedSurface, aborting', 'Wine', 'A DLL and a function name: Wine hasn\'t implemented that piece of Windows.'],
  ['fixme:dwmapi:DwmEnableBlurBehindWindow stub', 'Wine', 'A `fixme` line: Wine knows the function but only pretends to do it. Often harmless, sometimes the reason a window looks wrong.'],
  ['Error loading needed lib libgcc_s.so.1', 'libraries', 'The translated code wants an x86-64 Linux library and can\'t find it. Point the translator at the right folder of x86-64 libraries.'],
  ['64-bit notepad.exe opens. Every 32-bit program fails, and the prefix\'s syswow64 folder is nearly empty.', 'WoW64', '64-bit working proves Wine and the translator basically work. The size gap is what\'s left: WoW64 and its 32-bit DLLs.'],
];

const md = (s) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/`([^`]+)`/g, '<code>$1</code>');
export default (fig) => {
  const list = fig.querySelector('.sx-cl-quiz');
  Q.forEach(([line, ans, why], i) => {
    const item = el('div', 'sx-cl-q'), pre = el('pre', null, line), btns = el('div', 'sx-cl-btns'), fb = el('p', 'sx-note', ' ');
    fb.setAttribute('aria-live', 'polite');
    PICK.forEach((p) => {
      const b = el('button', null, p); b.type = 'button';
      b.addEventListener('click', () => {
        btns.querySelectorAll('button').forEach((x) => x.classList.remove('ok', 'no'));
        b.classList.add(p === ans ? 'ok' : 'no');
        fb.innerHTML = md((p === ans ? 'Yes. ' : `Not quite: it's ${ans === 'translator' ? 'the translator' : ans}. `) + why);
      });
      btns.append(b);
    });
    item.append(pre, btns, fb); list.append(item);
    item.dataset.i = i;
  });
};
