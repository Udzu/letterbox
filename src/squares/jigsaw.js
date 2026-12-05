// Jigsaw Sudoku: Sudoku with its boxes replaced by n irregular regions of n cells, each joined up by cells sharing a
// side. A region is an array of its cells, in order.

import { generateWithGroups, splitGrid } from "./regions.js";

export const JIGSAW_SIZES = [4, 5, 6, 7, 8, 9];

// Whether two cells of an n × n grid share a side.
export const adjacent = (n, a, b) => Math.abs(a - b) === n || (Math.abs(a - b) === 1 && Math.floor(a / n) === Math.floor(b / n));

// Split an n × n grid at random into n regions of n cells, or null if it gets stuck (which is rare). Each region
// grows by any free cell next to it, so it's a blob rather than a path (see splitGrid in regions.js).
export function makeJigsaw(n, random = Math.random) {
  const near = Array.from({ length: n * n }, (_, a) => [a - n, a + n, a - 1, a + 1].filter((b) => b >= 0 && b < n * n && adjacent(n, a, b)));
  const regions = splitGrid(n, near, (region, free) => [...new Set(region.flatMap((c) => near[c]))].filter((b) => free[b]), random);
  return regions && regions.map((r) => r.sort((a, b) => a - b));
}

// Whether a region's cells are joined up by cells sharing a side.
export function joined(n, region) {
  const cells = new Set(region);
  const seen = new Set([region[0]]);
  const stack = [region[0]];
  while (stack.length) {
    const a = stack.pop();
    for (const b of cells) {
      if (!seen.has(b) && adjacent(n, a, b)) {
        seen.add(b);
        stack.push(b);
      }
    }
  }
  return seen.size === cells.size;
}

// A new puzzle: { boxes, givens, solution }, with a single solution.
export function generateJigsaw(n, difficulty = "medium", random = Math.random) {
  const { groups, ...rest } = generateWithGroups(n, makeJigsaw, difficulty, random);
  return { boxes: groups, ...rest };
}
