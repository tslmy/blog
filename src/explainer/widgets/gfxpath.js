import { choice } from '../core/controls.js';
import { $, el } from '../core/dom.js';
import { svgLogos, htmlLogos, logoBase } from '../data/complogos.js';

// The road a Windows game's drawing calls take to the GPU, on each kind of machine. Graphics layers only:
// Wine (other calls) and any instruction translator are left out, and named in the note.
const TAG = { app: 'the game', gfx: 'translates', lib: "the machine's own", cpu: 'hardware' };
const D3D = { d11: 'Direct3D 8 to 11', d12: 'Direct3D 12' };

const roads = (api) => {
  const game = [`Windows game`, `calls ${D3D[api]}`, 'app'];
  const dx = api === 'd12'
    ? ['VKD3D-Proton', 'Direct3D 12 → Vulkan', 'gfx']
    : ['DXVK', `${D3D[api]} → Vulkan`, 'gfx'];
  return {
    win: [[game,
      ['Direct3D', "Microsoft's own, part of Windows", 'lib'],
      ['GPU driver', 'from the GPU maker', 'lib'],
      ['GPU', null, 'cpu']],
      'No translation at all: the game speaks the language Windows itself speaks.'],
    lin: [[game, dx,
      ['Vulkan driver', 'for example from Mesa, the open-source driver project', 'lib'],
      ['GPU', null, 'cpu']],
      api === 'd12'
        ? 'One translation layer. VKD3D-Proton needs a modern Vulkan driver: its README lists Vulkan 1.3 and several extensions as hard requirements.'
        : "One translation layer. Without DXVK, Wine's own WineD3D would take this step and draw through OpenGL instead."],
    macvk: [[game, dx,
      ['MoltenVK or KosmicKrisp', 'Vulkan → Metal', 'gfx'],
      ['Metal', "Apple's own graphics API", 'lib'],
      ['GPU', 'Apple silicon', 'cpu']],
      api === 'd12'
        ? 'Two translation layers. This road works only if the Vulkan-on-Metal layer offers every Vulkan feature that VKD3D-Proton requires.'
        : 'Two translation layers, stacked: Direct3D becomes Vulkan, then Vulkan becomes Metal. Metal is the end of the road, not a third step.'],
    macgptk: [[game,
      ["Game Porting Toolkit's translator", 'Direct3D → Metal', 'gfx'],
      ['Metal', "Apple's own graphics API", 'lib'],
      ['GPU', 'Apple silicon', 'cpu']],
      'One translation layer, straight to Metal, with no Vulkan in between. Apple\'s page does not list which Direct3D versions it covers; reports at its launch focused on Direct3D 12.'],
  };
};


// The overview above the stack, in the same style as the first figure: every Direct3D version and road at once.
// Columns follow what a layer turns the calls into. The picked pair's path is drawn bold.
const FW = 664, FH = 236, NH = 26;
const PY = { d11: 60, d12: 110 }, PL = { d11: 'Direct3D 8 to 11', d12: 'Direct3D 12' };
const MY = { win: 30, lin: 100, mac: 184 }, ML = { win: 'Windows: Direct3D', lin: 'Linux: Vulkan', mac: 'Mac: Metal' };
const MOF = { win: 'win', lin: 'lin', macvk: 'mac', macgptk: 'mac' };
const COL = { vk: 240, mtl: 395 };
const N = {
  dxvk: ['DXVK', 'vk', 60, 96], vkd3d: ['VKD3D-Proton', 'vk', 110, 112],
  mvk: ['MoltenVK / KosmicKrisp', 'mtl', 158, 166], gptk: ['Porting Toolkit', 'mtl', 210, 122],
};
const PATH = {
  win: { d11: [], d12: [] }, lin: { d11: ['dxvk'], d12: ['vkd3d'] },
  macvk: { d11: ['dxvk', 'mvk'], d12: ['vkd3d', 'mvk'] }, macgptk: { d11: ['gptk'], d12: ['gptk'] },
};
// Roads that skip the Vulkan column bend into their own lane (top for Windows, bottom for the Porting Toolkit)
// before that column, so no line runs behind a box it doesn't use.
const LANE_X = 176;
const LOGO = { gptk: ['apple'] };
const ROW_LOGO = { 'Windows game': ['app'], "Game Porting Toolkit's translator": ['apple'], Metal: ['apple'], 'Vulkan driver': ['vulkan'] };
// A box in the overview: its logos (if any) and its name, centred together.
const nodeSvg = (id, t, g, x, y, w, keys, base) => {
  const tw = t.length * 5.9, [ic, iw] = svgLogos(keys, 0, 0, 14, base), start = x - (iw + tw) / 2;
  const icons = iw ? svgLogos(keys, start, y - 7, 14, base)[0] : '';
  return `<g class="nd g-${g}" data-n="${id}"><rect x="${x - w / 2}" y="${y - NH / 2}" width="${w}" height="${NH}" rx="5"></rect>${icons}<text x="${iw ? start + iw + tw / 2 : x}" y="${y + 4}">${t}</text></g>`;
};
const curve = (x1, y1, x2, y2) => { const d = (x2 - x1) / 2; return `C${x1 + d} ${y1} ${x2 - d} ${y2} ${x2} ${y2}`; };
const pathD = (m, a) => {
  let x = 132, y = PY[a], d = `M${x} ${y}`;
  const ids = PATH[m][a];
  if (!ids.length) return d + curve(x, y, LANE_X, MY.win) + `L508 ${MY.win}`;
  if (ids[0] === 'gptk') { d += curve(x, y, LANE_X, N.gptk[2]); x = LANE_X; y = N.gptk[2]; }
  for (const id of ids) { const [, c, ny, w] = N[id], cx = COL[c]; d += (y === ny ? `L${cx - w / 2} ${ny}` : curve(x, y, cx - w / 2, ny)) + `L${cx + w / 2} ${ny}`; x = cx + w / 2; y = ny; }
  return d + curve(x, y, 508, MY[MOF[m]]);
};
const flowSvg = (base) => {
  let h = `<text class="hd g-gfx" x="${COL.vk}" y="14">turned into Vulkan</text><text class="hd g-gfx" x="${COL.mtl}" y="14">turned into Metal</text>`;
  for (const m in PATH) for (const a in PATH[m]) h += `<path class="fl" data-k="${m}.${a}" d="${pathD(m, a)}"></path>`;
  for (const id in N) { const [t, c, y, w] = N[id]; h += nodeSvg(id, t, 'gfx', COL[c], y, w, LOGO[id], base); }
  for (const a in PY) h += `<text class="end pr" data-api="${a}" x="124" y="${PY[a] + 4}">${PL[a]}</text><circle cx="130" cy="${PY[a]}" r="3"></circle>`;
  for (const m in MY) h += `<text class="end mc" data-gm="${m}" x="516" y="${MY[m] + 4}">${ML[m]}</text><circle cx="510" cy="${MY[m]}" r="3"></circle>`;
  return h;
};

export default (fig) => {
  const box = $(fig, '.sx-cl-stack'), note = $(fig, '.sx-note');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `-8 0 ${FW + 8} ${FH}`); svg.setAttribute('class', 'sx-cl-flow'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Every Direct3D version and machine, with the graphics translators each road passes through');
  const base = logoBase(fig);
  svg.innerHTML = flowSvg(base); box.before(svg);
  svg.addEventListener('click', (e) => {
    const t = e.target.closest('[data-api], [data-gm]'); if (!t) return;
    if (t.dataset.api) { fig.querySelector(`button[data-api="${t.dataset.api}"]`)?.click(); return; }
    const gm = t.dataset.gm, cur = mach.value;
    const next = gm !== 'mac' ? gm : (cur === 'macvk' ? 'macgptk' : 'macvk');
    fig.querySelector(`button[data-gmach="${next}"]`)?.click();
  });
  const row = ([name, sub, kind]) => {
    const r = el('div', `sx-cl-layer g-${kind}`);
    const t = el('div', 'sx-cl-txt'), b = el('b', null, name); if (ROW_LOGO[name]) b.insertAdjacentHTML('afterbegin', htmlLogos(ROW_LOGO[name], base)); t.append(b); if (sub) t.append(el('span', null, sub));
    r.append(t, el('em', null, TAG[kind])); return r;
  };
  const draw = () => {
    const [layers, text] = roads(api.value)[mach.value];
    box.replaceChildren(...layers.map(row));
    const rest = mach.value === 'win' ? ''
      : mach.value === 'lin' ? ' Not shown: Wine, which answers all the game\'s other Windows calls.'
        : ' Not shown: Wine, which answers all the game\'s other Windows calls, and Rosetta 2, which translates the game\'s x86 instructions.';
    note.textContent = text + rest;
    const key = `${mach.value}.${api.value}`, on = new Set(PATH[mach.value][api.value]);
    svg.querySelectorAll('.fl').forEach((f) => f.classList.toggle('on', f.dataset.k === key));
    const pick = svg.querySelector(`.fl[data-k="${key}"]`); if (pick) pick.parentNode.insertBefore(pick, svg.querySelector('.nd'));
    svg.querySelectorAll('.nd').forEach((n) => n.classList.toggle('on', on.has(n.dataset.n)));
    svg.querySelectorAll('.pr').forEach((t) => t.classList.toggle('on', t.dataset.api === api.value));
    svg.querySelectorAll('.mc').forEach((t) => t.classList.toggle('on', t.dataset.gm === MOF[mach.value]));
  };
  const api = choice(fig, 'api', draw), mach = choice(fig, 'gmach', draw);
  draw();
};
