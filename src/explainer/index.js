// Entry point for posts with live figures: typesets generated TeX with KaTeX, fills every
// <figure class="widget" data-widget="..."> with its figure (loaded on demand), and adds the contents column.
import katex from 'katex';
import { setKatex } from './core/math.js';
import { mountToc } from './core/toc.js';
import { mountXref } from './core/xref.js';

setKatex(katex);

const widgets = {
  callsplit: () => import('./widgets/callsplit.js'),
  codebooks: () => import('./widgets/codebooks.js'),
  compatstack: () => import('./widgets/compatstack.js'),
  cq: () => import('./widgets/cq.js'),
  floatbits: () => import('./widgets/floatbits.js'),
  fwht: () => import('./widgets/fwht.js'),
  gfxpath: () => import('./widgets/gfxpath.js'),
  inproc: () => import('./widgets/inproc.js'),
  grids: () => import('./widgets/grids.js'),
  grouping: () => import('./widgets/grouping.js'),
  groupingrot: () => import('./widgets/groupingrot.js'),
  hadamard: () => import('./widgets/hadamard.js'),
  hist: () => import('./widgets/hist.js'),
  libcall: () => import('./widgets/libcall.js'),
  lloyd: () => import('./widgets/lloyd.js'),
  minifloat: () => import('./widgets/minifloat.js'),
  outlierloss: () => import('./widgets/outlierloss.js'),
  pca: () => import('./widgets/pca.js'),
  pca3d: () => import('./widgets/pca3d.js'),
  quantize: () => import('./widgets/quantize.js'),
  reuse: () => import('./widgets/reuse.js'),
  rot2d: () => import('./widgets/rot2d.js'),
  rot3dg: () => import('./widgets/rot3dg.js'),
  sizecalc: () => import('./widgets/sizecalc.js'),
  spread: () => import('./widgets/spread.js'),
  pipeline: () => import('./widgets/pipeline.js'),
  conv: () => import('./widgets/conv.js'),
  convslide: () => import('./widgets/convslide.js'),
  unroll: () => import('./widgets/unroll.js'),
  awq: () => import('./widgets/awq.js'),
  awqkeep: () => import('./widgets/awqkeep.js'),
  coupling: () => import('./widgets/coupling.js'),
  gdmap: () => import('./widgets/gdmap.js'),
  hqq: () => import('./widgets/hqq.js'),
  hqqsteps: () => import('./widgets/hqqsteps.js'),
  matscale: () => import('./widgets/matscale.js'),
  rotturns: () => import('./widgets/rotturns.js'),
  ruler: () => import('./widgets/ruler.js'),
  scalers: () => import('./widgets/scalers.js'),
  smooth: () => import('./widgets/smooth.js'),
  vq2d: () => import('./widgets/vq2d.js'),
  vq3d: () => import('./widgets/vq3d.js'),
  vqsurf: () => import('./widgets/vqsurf.js'),
  vqmethods: () => import('./widgets/vqmethods.js'),
  whichlayer: () => import('./widgets/whichlayer.js'),
};

document.querySelectorAll('figure.widget[data-widget]').forEach((fig) => {
  const load = widgets[fig.dataset.widget];
  if (load) load().then((m) => m.default(fig));
});
mountXref();
mountToc('.explainer h2[id], .explainer h3[id]');
