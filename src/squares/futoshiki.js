// Futoshiki: an n × n Latin square with some numbers given, and signs between some neighbouring cells saying which
// of the two is smaller. A sign is a pair of cells [a, b], with a's number less than b's.

import { rowsAndColumns, shuffle, solver } from "./latin.js";

export const FUTOSHIKI_SIZES = [4, 5, 6, 7, 8, 9];

// How many clues (numbers and signs) an easy puzzle keeps, as a share of its cells.
const EASY_CLUES = 0.6;

// A new puzzle: { givens, less, solution }, with a single solution. It starts with every number and every sign
// between neighbours, and takes clues away (numbers first, in a random order, then signs) while the answer stays
// unique and, by difficulty:
// - easy: the simplest rules (singles, and that each sign's smaller number is less than the larger's largest
//   candidate, and so on) solve it, with clues for over 60% of the cells;
// - medium: those rules solve it, with as few clues as that allows;
// - hard: as few clues as keep the answer unique, needing more than those rules if it can find one within the time
//   allowed (in ms).
export function generateFutoshiki(n, difficulty = "medium", { random = Math.random, time = 1000 } = {}) {
  const groups = rowsAndColumns(n);
  const latin = solver(n, groups);
  const empty = new Array(n * n).fill(0);
  const until = Date.now() + time;
  let fallback = null;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (fallback && Date.now() > until) break;
    const solution = latin.solve(empty, { limit: 1, random }).solution;
    const signs = [];
    for (let cell = 0; cell < n * n; cell++) {
      for (const next of [cell % n < n - 1 ? cell + 1 : -1, cell < n * (n - 1) ? cell + n : -1]) {
        if (next >= 0) signs.push(solution[cell] < solution[next] ? [cell, next] : [next, cell]);
      }
    }
    const givens = solution.slice();
    const kept = new Set(signs.map((s, i) => i));
    // (numbers go first, so the puzzle leans on its signs, as Futoshiki does)
    const clues = shuffle([...givens.keys()].map((cell) => ["given", cell]), random).concat(shuffle(signs.map((s, i) => ["sign", i]), random));
    const keep = difficulty === "easy" ? Math.ceil(n * n * EASY_CLUES) : 0;
    let count = clues.length;
    const check = () => solver(n, groups, [], [...kept].map((i) => signs[i]));
    for (const [kind, which] of clues) {
      if (count <= keep) break;
      if (kind === "given") givens[which] = 0;
      else kept.delete(which);
      // (a clue is kept if the solver can't settle the answer without it within a few thousand steps: the puzzle
      // would be slow to check, and very hard to solve)
      const s = check();
      const { count: answers, gaveUp } = s.solve(givens, { steps: 2000 });
      if (answers === 1 && !gaveUp && (difficulty === "hard" || s.singlesSolve(givens))) count--;
      else if (kind === "given") givens[which] = solution[which];
      else kept.add(which);
    }
    const less = [...kept].sort((a, b) => a - b).map((i) => signs[i]);
    const result = { givens, less, solution };
    if (difficulty !== "hard" || !check().singlesSolve(givens)) return result;
    fallback ??= result;
  }
  return fallback;
}
