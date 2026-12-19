// Killer Sudoku: Sudoku (or Jigsaw or X Sudoku) with the grid split into cages, each with the total of its numbers,
// which don't repeat within it. A cage is { cells, total }, its cells in reading order.

import { shuffle, solver } from "./latin.js";

// The ways to fill a cage of k cells with different numbers from 1 to n adding up to total, each an array in the
// order of the cage's cells.
export function sumTuples(n, k, total) {
  const tuples = [];
  const tuple = [];
  const used = new Array(n + 1).fill(false);
  (function fill(sum) {
    if (tuple.length === k) {
      if (sum === total) tuples.push(tuple.slice());
      return;
    }
    for (let d = 1; d <= n && sum + d <= total; d++) {
      if (used[d]) continue;
      used[d] = true;
      tuple.push(d);
      fill(sum + d);
      tuple.pop();
      used[d] = false;
    }
  })(0);
  return tuples;
}

// The cages as the solver takes them: { cells, tuples }.
export const killerCages = (n, cages) => cages.map(({ cells, total }) => ({ cells, tuples: sumTuples(n, cells.length, total) }));

// How big cages tend to be at each difficulty: the chances of sizes 1 to 5 (a cage may end up smaller, when it
// has nowhere to grow).
const CAGE_SIZES = {
  easy: [0.04, 0.5, 0.36, 0.1, 0],
  medium: [0.02, 0.36, 0.38, 0.18, 0.06],
  hard: [0, 0.25, 0.38, 0.25, 0.12],
};

// Split the grid at random into cages of neighbouring cells (sharing a side), with no number repeated in a cage.
export function makeCages(n, solution, difficulty, random) {
  const owner = new Array(n * n).fill(-1);
  const cages = [];
  const near = (c) => [c - n, c + n, c % n ? c - 1 : -1, c % n < n - 1 ? c + 1 : -1].filter((b) => b >= 0 && b < n * n);
  for (const start of shuffle([...owner.keys()], random)) {
    if (owner[start] >= 0) continue;
    let r = random();
    let size = 1;
    for (const p of CAGE_SIZES[difficulty]) {
      if ((r -= p) < 0) break;
      size++;
    }
    size = Math.min(size, CAGE_SIZES[difficulty].length);
    const cells = [start];
    owner[start] = cages.length;
    while (cells.length < size) {
      const next = shuffle([...new Set(cells.flatMap(near))], random)
        .find((b) => owner[b] < 0 && !cells.some((c) => solution[c] === solution[b]));
      if (next === undefined) break;
      cells.push(next);
      owner[next] = cages.length;
    }
    cages.push(cells);
  }
  // (a cage of one cell joins a neighbouring cage that doesn't have its number, if there is one: it would show as a
  // given number; easy puzzles keep about half of them; one that another has joined since stays as it is)
  for (const cage of cages.filter((c) => c.length === 1)) {
    if (cage.length !== 1 || (difficulty === "easy" && random() < 0.5)) continue;
    const [cell] = cage;
    const next = near(cell).find((b) => {
      const c = cages[owner[b]];
      return c !== cage && c.length < 6 && !c.some((d) => solution[d] === solution[cell]);
    });
    if (next === undefined) continue;
    cages[owner[next]].push(cell);
    owner[cell] = owner[next];
    cage.pop();
  }
  return cages.filter((c) => c.length).map((cells) => {
    cells.sort((a, b) => a - b);
    return { cells, total: cells.reduce((sum, c) => sum + solution[c], 0) };
  });
}

// A new puzzle: { cages, givens, solution }, with a single solution, for the groups given (rows, columns, boxes and
// so on). It makes cages, then takes away given numbers (in a random order) while the answer stays unique and, by
// difficulty:
// - easy and medium: the simplest rules (singles, and what the cages' possible fillings allow) solve it, with
//   smaller cages for easy;
// - hard: as few givens as keep the answer unique, needing more than those rules if it can find one within the
//   time allowed (in ms).
// Of its attempts, it keeps the one with fewest numbers given.
export function generateKiller(n, groups, difficulty = "medium", { random = Math.random, time = 1500 } = {}) {
  const cells = n * n;
  const until = Date.now() + time;
  let fallback = null;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (fallback && Date.now() > until) break;
    const solution = solver(n, groups).solve(new Array(cells).fill(0), { limit: 1, random }).solution;
    const cages = makeCages(n, solution, difficulty, random);
    // (each cage is also a group: its numbers can't repeat)
    const s = solver(n, [...groups, ...cages.map((c) => c.cells)], killerCages(n, cages));
    const givens = solution.slice();
    for (const cell of shuffle([...givens.keys()], random)) {
      givens[cell] = 0;
      // (a given is kept if the solver can't settle the answer without it within a few thousand steps)
      const { count, gaveUp } = s.solve(givens, { steps: 3000 });
      if (count !== 1 || gaveUp || (difficulty !== "hard" && !s.singlesSolve(givens))) givens[cell] = solution[cell];
    }
    const result = { cages, givens, solution };
    // (counting cages of one cell, which show as given, except in easy puzzles, which are meant to keep some)
    const singles = difficulty === "easy" ? 0 : cages.filter((c) => c.cells.length === 1 && !givens[c.cells[0]]).length;
    const filled = givens.filter(Boolean).length + singles;
    // (preferring puzzles with no numbers given, and for hard, ones the simplest rules don't solve)
    if (filled === 0 && (difficulty !== "hard" || !s.singlesSolve(givens))) return result;
    if (!fallback || filled < fallback.filled) fallback = { ...result, filled };
  }
  const { filled, ...result } = fallback;
  return result;
}

// The cages' outlines, as SVG (in units of a cell): dashed lines a little inside each cage's edge, broken in each
// cage's first cell to leave room for its label (by default its total) in the top left. n is the grid's width,
// height its height, size the labels' size as a share of a cell (as the board's labelSize), and labels any other
// labels in cages' cells (an object from cell to text), which the lines are broken for in the same way.
export function cageOutlines(n, cages, { height = n, label = (cage) => String(cage.total), size = 0.2, labels = {} } = {}) {
  const e = 0.1; // how far in from the cell's edge
  const owner = new Array(n * height);
  cages.forEach((cage, i) => cage.cells.forEach((c) => (owner[c] = i)));
  const segments = [];
  for (const [i, cage] of cages.entries()) {
    const { cells } = cage;
    const text = label(cage) ?? "";
    for (const cell of cells) {
      const [r, c] = [Math.floor(cell / n), cell % n];
      const has = (dr, dc) => r + dr >= 0 && r + dr < height && c + dc >= 0 && c + dc < n && owner[(r + dr) * n + c + dc] === i;
      // where a side's line ends at a corner: inside this cell if the cage turns there, at the cell's edge if it
      // goes straight on, and just into the next cell if it turns the other way (round an inside corner)
      const end = (along, across, sign) => (!has(...along) ? sign * e : has(...along) && has(along[0] + across[0], along[1] + across[1]) ? -sign * e : 0);
      const here = cell === cells[0] ? text : labels[cell] ?? "";
      const labelled = here.length > 0;
      // (past the label, in the first cell; combining marks such as a slash take no room of their own)
      const labelWidth = Math.min(0.06 + 0.55 * size * [...here.replace(/\p{M}/gu, "")].length, 1);
      // top and bottom
      for (const [dr, y] of [[-1, r + e], [1, r + 1 - e]]) {
        if (has(dr, 0)) continue;
        let x0 = c + end([0, -1], [dr, 0], 1);
        const x1 = c + 1 - end([0, 1], [dr, 0], 1);
        if (labelled && dr < 0) x0 = Math.max(x0, c + labelWidth);
        segments.push(`M${x0.toFixed(2)} ${y.toFixed(2)}H${x1.toFixed(2)}`);
      }
      // left and right
      for (const [dc, x] of [[-1, c + e], [1, c + 1 - e]]) {
        if (has(0, dc)) continue;
        let y0 = r + end([-1, 0], [0, dc], 1);
        const y1 = r + 1 - end([1, 0], [0, dc], 1);
        if (labelled && dc < 0) y0 = Math.max(y0, r + 0.08 + size);
        segments.push(`M${x.toFixed(2)} ${y0.toFixed(2)}V${y1.toFixed(2)}`);
      }
    }
  }
  return `<path class="cage" d="${segments.join("")}"/>`;
}
