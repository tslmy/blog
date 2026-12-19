// Vector quantization of groups of weights, each group a point (an array of numbers): codebooks of points, which point
// a group rounds to, and how much the rounding costs. Pure functions, shared by the figures of the vector-quantization post.
import { rng } from './random.js';
import { evenLevels, fitLevels } from './quantizer.js';

const dist2 = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return s; };

// the index of the codebook point nearest to p
export const nearestPoint = (book, p) => {
  let best = 0, bd = Infinity;
  for (let k = 0; k < book.length; k++) { const d = dist2(book[k], p); if (d < bd) { bd = d; best = k; } }
  return best;
};

// k-means: `count` points fitted to the groups. It is Lloyd's algorithm in several dimensions: send every group to its
// nearest point, move each point to the average of its groups, repeat. Seeded with k-means++ (each new point picked with a
// chance that grows with its squared distance to the points so far), so every run of a figure gives the same codebook.
export const kmeans = (data, count, { steps = 30, seed = 5 } = {}) => {
  const r = rng(seed), dim = data[0].length, best = data.map(() => Infinity);
  const book = [data[Math.floor(r() * data.length)].slice()];
  while (book.length < count) {
    let total = 0;
    data.forEach((p, i) => { best[i] = Math.min(best[i], dist2(p, book[book.length - 1])); total += best[i]; });
    let u = r() * total, pick = data.length - 1;
    for (let i = 0; i < data.length; i++) { u -= best[i]; if (u <= 0) { pick = i; break; } }
    book.push(data[pick].slice());
  }
  for (let s = 0; s < steps; s++) {
    const sum = book.map(() => new Array(dim).fill(0)), cnt = new Array(count).fill(0);
    data.forEach((p) => { const k = nearestPoint(book, p); cnt[k]++; for (let i = 0; i < dim; i++) sum[k][i] += p[i]; });
    book.forEach((c, k) => { if (cnt[k]) for (let i = 0; i < dim; i++) c[i] = sum[k][i] / cnt[k]; });
  }
  return book;
};

// Every combination of one level per weight: the grid that rounding each weight on its own makes. levels[i] are the levels of weight i.
export const gridPoints = (levels) => levels.reduce((acc, ls) => acc.flatMap((p) => ls.map((l) => [...p, l])), [[]]);

// The levels of each weight on its own: fitted with Lloyd's algorithm, or spread evenly from the smallest value to the largest.
export const axisLevels = (data, count, fitted = true) => data[0].map((_, i) => {
  const xs = data.map((p) => p[i]);
  return fitted ? fitLevels(xs, count) : evenLevels(Math.min(...xs), Math.max(...xs), count);
});

// How each codebook point is used: the number of groups it gets, and the rounding error over all groups, as a share of their
// own size (root-mean-square). A point is "barely used" when it gets under a quarter of a fair share (groups / points).
export const usage = (book, data) => {
  const counts = new Array(book.length).fill(0); let e2 = 0, w2 = 0;
  data.forEach((p) => { const k = nearestPoint(book, p); counts[k]++; e2 += dist2(p, book[k]); w2 += dist2(p, p.map(() => 0)); });
  const fair = data.length / book.length;
  return { counts, fair, barely: counts.filter((c) => c < fair / 4).length, err: Math.sqrt(e2 / w2) };
};

// The same, with the error measured on fresh groups from the same source (test), so that a big codebook gets no credit for
// fitting the very groups it was fitted to. The counts, and so the "barely used" points, stay those of the groups drawn.
export const usageFresh = (book, data, test) => ({ ...usage(book, data), err: usage(book, test).err });

// The 2 x 2 Hadamard matrix, normalized: a 45-degree turn (and a flip), its own inverse.
export const had2 = ([a, b]) => [(a + b) / Math.SQRT2, (a - b) / Math.SQRT2];
