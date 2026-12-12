// Futoshiki: an n × n Latin square with some numbers given, and signs between some neighbouring cells saying which
// of the two is smaller. A sign is a pair of cells [a, b], with a's number less than b's.
// With arithmetic clues, some neighbours have instead a clue { cells: [a, b] (a < b), op, k }: op "+" for numbers
// that differ by k (shown as ±k), "×" for one k times the other (shown as ×k), or "|" (with no k) for one a multiple
// of the other (shown as ×?). CLUES are the kinds of clue a
// puzzle may have: signs, both (mixed), or arithmetic clues alone.

import { rowsAndColumns, shuffle, solver } from "./latin.js";

export const FUTOSHIKI_SIZES = [4, 5, 6, 7, 8, 9];

// How many clues (numbers, signs and arithmetic clues) an easy puzzle keeps, as a share of its cells.
const EASY_CLUES = 0.6;

export const CLUES = ["signs", "mixed", "arithmetic"];

// Whether two numbers fit an arithmetic clue.
export const fitsClue = ({ op, k }, x, y) => (op === "+" ? Math.abs(x - y) === k
  : op === "|" ? x !== y && (x % y === 0 || y % x === 0)
  : x === k * y || y === k * x);

// How a clue is shown: ±k, ×k or ×?.
export const clueText = ({ op, k }) => (op === "+" ? `±${k}` : op === "|" ? "×?" : `×${k}`);

// The arithmetic clues as cages of two cells (of kind "arithmetic", with the clue's op and k), each with the pairs
// of numbers it allows, for the solver (and hints).
export function clueCages(n, arithmetic = []) {
  return arithmetic.map((clue) => {
    const tuples = [];
    for (let x = 1; x <= n; x++) for (let y = 1; y <= n; y++) if (x !== y && fitsClue(clue, x, y)) tuples.push([x, y]);
    return { cells: clue.cells, tuples, kind: "arithmetic", clue: clue.op === "|" ? { op: "|" } : { op: clue.op, k: clue.k } };
  });
}

// The cells breaking an arithmetic clue: both filled in, with numbers that don't fit it.
export const brokenClues = (arithmetic = [], values) =>
  arithmetic.filter(({ cells: [a, b], ...clue }) => values[a] && values[b] && !fitsClue(clue, values[a], values[b])).flatMap((c) => c.cells);

// The arithmetic clue for two numbers, at random: where one divides the other, more often than not one times the
// other (a third of those just as a multiple), else their difference.
function clueFor(x, y, random) {
  const [small, big] = x < y ? [x, y] : [y, x];
  if (big % small !== 0 || random() >= 0.7) return { op: "+", k: big - small };
  return random() < 1 / 3 ? { op: "|" } : { op: "×", k: big / small };
}

// A new puzzle: { givens, less, arithmetic, solution }, with a single solution. It starts with every number and a
// clue between every two neighbours (by clues: a sign, a sign or an arithmetic clue at random, or an arithmetic
// clue), and takes clues away (numbers first, in a random order, then the rest) while the answer stays unique and,
// by difficulty:
// - easy: the simplest rules (singles, and that each sign's smaller number is less than the larger's largest
//   candidate, and so on) solve it, with clues for over 60% of the cells;
// - medium: those rules solve it, with as few clues as that allows;
// - hard: as few clues as keep the answer unique, needing more than those rules if it can find one within the time
//   allowed (in ms).
export function generateFutoshiki(n, difficulty = "medium", { random = Math.random, time = 1000, clues: kinds = "signs" } = {}) {
  const groups = rowsAndColumns(n);
  const latin = solver(n, groups);
  const empty = new Array(n * n).fill(0);
  const until = Date.now() + time;
  let fallback = null;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (fallback && Date.now() > until) break;
    const solution = latin.solve(empty, { limit: 1, random }).solution;
    // (each edge's clue: a sign, as [a, b], or an arithmetic clue)
    const edges = [];
    for (let cell = 0; cell < n * n; cell++) {
      for (const next of [cell % n < n - 1 ? cell + 1 : -1, cell < n * (n - 1) ? cell + n : -1]) {
        if (next < 0) continue;
        const [x, y] = [solution[cell], solution[next]];
        const sign = kinds === "signs" || (kinds === "mixed" && random() < 0.5);
        edges.push(sign ? (x < y ? [cell, next] : [next, cell]) : { cells: [cell, next], ...clueFor(x, y, random) });
      }
    }
    const givens = solution.slice();
    const kept = new Set(edges.keys());
    // (numbers go first, so the puzzle leans on its signs and clues, as Futoshiki does; then signs and arithmetic
    // clues in turn, so a mix keeps some of each)
    const signIds = shuffle([...edges.keys()].filter((i) => Array.isArray(edges[i])), random);
    const arithmeticIds = shuffle([...edges.keys()].filter((i) => !Array.isArray(edges[i])), random);
    const turns = Array.from({ length: Math.max(signIds.length, arithmeticIds.length) }, (_, i) => [signIds[i], arithmeticIds[i]]).flat().filter((i) => i !== undefined);
    const clues = shuffle([...givens.keys()].map((cell) => ["given", cell]), random).concat(turns.map((i) => ["edge", i]));
    const keep = difficulty === "easy" ? Math.ceil(n * n * EASY_CLUES) : 0;
    let count = clues.length;
    const signsKept = () => [...kept].map((i) => edges[i]).filter(Array.isArray);
    const arithmeticKept = () => [...kept].map((i) => edges[i]).filter((e) => !Array.isArray(e));
    const check = () => solver(n, groups, clueCages(n, arithmeticKept()), signsKept());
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
    const sorted = [...kept].sort((a, b) => a - b);
    const less = sorted.map((i) => edges[i]).filter(Array.isArray);
    const result = { givens, less, solution };
    if (kinds !== "signs") result.arithmetic = sorted.map((i) => edges[i]).filter((e) => !Array.isArray(e));
    if (difficulty !== "hard" || !check().singlesSolve(givens)) return result;
    fallback ??= result;
  }
  return fallback;
}
