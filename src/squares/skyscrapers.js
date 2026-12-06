// Skyscrapers: an n × n Latin square in which each number is the height of a building, with clues outside the grid
// saying how many buildings can be seen from there, looking along the row or column (a building hides those lower
// than it behind it). Clues are { top, bottom, left, right }: a number for each column (top and bottom) or row (left
// and right), 0 for none.

import { rowsAndColumns, shuffle, solver } from "./latin.js";

export const SKYSCRAPERS_SIZES = [4, 5, 6, 7];
export const SIDES = ["top", "bottom", "left", "right"];

// How many buildings can be seen looking along heights, from the first.
export function visible(heights) {
  let seen = 0;
  let tallest = 0;
  for (const h of heights) {
    if (h > tallest) {
      seen++;
      tallest = h;
    }
  }
  return seen;
}

// Every ordering of 1 to n (kept for each n, as they're needed often).
const orderings = new Map();
function permutations(n) {
  if (orderings.has(n)) return orderings.get(n);
  const all = [];
  const walk = (prefix, left) => {
    if (!left.length) return all.push(prefix);
    left.forEach((d, i) => walk([...prefix, d], [...left.slice(0, i), ...left.slice(i + 1)]));
  };
  walk([], Array.from({ length: n }, (_, i) => i + 1));
  orderings.set(n, all);
  return all;
}

// The cells of a side's line i, in order looking in from that side.
export function lineCells(n, side, i) {
  const cells = Array.from({ length: n }, (_, k) => (side === "top" || side === "bottom" ? k * n + i : i * n + k));
  return side === "bottom" || side === "right" ? cells.reverse() : cells;
}

// The clues of a solution: every one.
export function cluesOf(n, solution) {
  return Object.fromEntries(SIDES.map((side) => [side, Array.from({ length: n }, (_, i) => visible(lineCells(n, side, i).map((c) => solution[c])))]));
}

// The clues as cages for the solver and hints (see solver in latin.js): one for each row or column with a clue at
// either end, its cells looking in from the top or left, its tuples the orderings that give both clues.
export function clueCages(n, clues) {
  const cages = [];
  for (const [front, back] of [["top", "bottom"], ["left", "right"]]) {
    for (let i = 0; i < n; i++) {
      const [a, b] = [clues[front][i], clues[back][i]];
      if (!a && !b) continue;
      const tuples = permutations(n).filter((p) => (!a || visible(p) === a) && (!b || visible(p.slice().reverse()) === b));
      cages.push({ cells: lineCells(n, front, i), tuples, kind: "clue" });
    }
  }
  return cages;
}

// The cells breaking a clue: those of each full row or column whose buildings don't match it.
export function brokenClues(n, clues, values) {
  const bad = [];
  for (const side of SIDES) {
    for (let i = 0; i < n; i++) {
      const cells = lineCells(n, side, i);
      if (clues[side][i] && cells.every((c) => values[c]) && visible(cells.map((c) => values[c])) !== clues[side][i]) bad.push(...cells);
    }
  }
  return bad;
}

// How many clues (and numbers) an easy puzzle keeps, as a share of the places for clues.
const EASY_CLUES = 0.75;

// A new puzzle: { clues, givens, solution }, with a single solution. It starts with every clue and number, and
// takes them away (numbers first, in a random order, then clues) while the answer stays unique and, by difficulty:
// - easy: the simplest rules (singles, and each clue's row or column keeping only the numbers that some ordering
//   allowed by it, and by what the cells can hold, puts there) solve it, with over 75% of the clues;
// - medium: those rules solve it, with as few clues as that allows;
// - hard: as few clues as keep the answer unique, needing more than those rules if it can find one within the time
//   allowed (in ms).
export function generateSkyscrapers(n, difficulty = "medium", { random = Math.random, time = 1500 } = {}) {
  const groups = rowsAndColumns(n);
  const latin = solver(n, groups);
  const empty = new Array(n * n).fill(0);
  const until = Date.now() + time;
  let fallback = null;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (fallback && Date.now() > until) break;
    const solution = latin.solve(empty, { limit: 1, random }).solution;
    const clues = cluesOf(n, solution);
    const givens = solution.slice();
    const check = () => solver(n, groups, clueCages(n, clues));
    // (a puzzle is kept if the solver settles it within a few thousand steps: otherwise it'd be slow to check,
    // and very hard to solve)
    const settled = (s) => {
      const { count, gaveUp } = s.solve(givens, { steps: 3000 });
      return count === 1 && !gaveUp && (difficulty === "hard" || s.singlesSolve(givens));
    };
    // (numbers go first, so the puzzle leans on its clues)
    const withClues = check();
    for (const cell of shuffle([...empty.keys()], random)) {
      givens[cell] = 0;
      if (!settled(withClues)) givens[cell] = solution[cell];
    }
    const places = SIDES.flatMap((side) => clues[side].map((_, i) => [side, i]));
    const keep = difficulty === "easy" ? Math.ceil(places.length * EASY_CLUES) : 0;
    let count = places.length;
    for (const [side, i] of shuffle(places, random)) {
      if (count <= keep) break;
      const clue = clues[side][i];
      clues[side][i] = 0;
      if (settled(check())) count--;
      else clues[side][i] = clue;
    }
    const result = { clues, givens, solution };
    if (difficulty !== "hard" || !check().singlesSolve(givens)) return result;
    fallback ??= result;
  }
  return fallback;
}
