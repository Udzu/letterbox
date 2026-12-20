// Renzoku: an n × n Latin square with some numbers given, and dots between neighbouring cells whose numbers are
// consecutive (differ by 1). Every pair of consecutive neighbours has a dot, so neighbours with no dot between them
// aren't consecutive. A dot is a pair of cells [a, b], with a < b.
// Kropki adds black dots, between neighbours where one number is twice the other (the others, white, being
// consecutive), and neighbours with no dot are neither. 1 and 2 are both, so either dot may join them.

import { rowsAndColumns, shuffle, solver } from "./latin.js";
import { hintsSolve } from "./hints.js";

export const RENZOKU_SIZES = [4, 5, 6, 7, 8, 9];

// How many numbers an easy puzzle keeps, as a share of its cells.
const EASY_GIVENS = 0.35;

// Every pair of neighbouring cells [a, b] in an n × n grid, with a < b.
export function neighbours(n) {
  const pairs = [];
  for (let cell = 0; cell < n * n; cell++) {
    if (cell % n < n - 1) pairs.push([cell, cell + 1]);
    if (cell < n * (n - 1)) pairs.push([cell, cell + n]);
  }
  return pairs;
}

const key = ([a, b]) => `${a},${b}`;
const consecutive = (x, y) => Math.abs(x - y) === 1;
const double = (x, y) => x === 2 * y || y === 2 * x;

// Whether two neighbours' numbers fit what's between them: "white" (consecutive), "black" (one twice the other) or
// nothing; with no black dots (Renzoku), nothing allows doubles.
function fits(x, y, between, kropki) {
  if (between === "white") return consecutive(x, y);
  if (between === "black") return double(x, y);
  return !consecutive(x, y) && !(kropki && double(x, y));
}

// What's between each pair of neighbours, keyed by key: "white", "black" or nothing.
function betweens(dots, black) {
  return new Map([...dots.map((p) => [key(p), "white"]), ...(black || []).map((p) => [key(p), "black"])]);
}

// The numbers each pair of neighbours may hold, for the solver: a cage of two cells (of kind "dot") for every pair.
// black is the black dots, or null for Renzoku.
export function dotCages(n, dots, black = null) {
  const between = betweens(dots, black);
  const tuples = {};
  for (const kind of ["white", "black", ""]) {
    tuples[kind] = [];
    for (let x = 1; x <= n; x++) for (let y = 1; y <= n; y++) if (x !== y && fits(x, y, kind, !!black)) tuples[kind].push([x, y]);
  }
  return neighbours(n).map((pair) => ({ cells: pair, tuples: tuples[between.get(key(pair)) || ""], kind: "dot" }));
}

// The dots of a solution: { dots, black }, with dots its consecutive neighbours and, for Kropki, black those where
// one number is twice the other (null for Renzoku); 1 and 2 get either, at random.
export function dotsOf(n, solution, { kropki = false, random = Math.random } = {}) {
  const dots = [];
  const black = kropki ? [] : null;
  for (const pair of neighbours(n)) {
    const [x, y] = pair.map((c) => solution[c]);
    const white = consecutive(x, y);
    if (kropki && double(x, y) && (!white || random() < 0.5)) black.push(pair);
    else if (white) dots.push(pair);
  }
  return { dots, black };
}

// The cells breaking a dot rule: neighbours, both filled in, whose numbers don't fit what's between them.
export function brokenDots(n, dots, values, black = null) {
  const between = betweens(dots, black);
  return neighbours(n).filter(([a, b]) => values[a] && values[b] && !fits(values[a], values[b], between.get(key([a, b])), !!black)).flat();
}

// A new puzzle: { givens, dots, black, solution }, with a single solution (black null unless kropki). The dots come
// from the solution (all of them, as missing ones are clues too), and numbers are taken away in a random order while
// the answer stays unique and, by difficulty:
// - easy: hints the page explains solve it, one after another (see hintsSolve in hints.js), with over 35% of the
//   cells given;
// - medium: the same, with as few numbers as that allows;
// - hard: as few numbers as keep the answer unique, needing more than the simplest rules (singles, and the numbers
//   each pair of neighbours may hold) if it can find one within the time allowed (in ms).
export function generateRenzoku(n, difficulty = "medium", { kropki = false, random = Math.random, time = 1000 } = {}) {
  const groups = rowsAndColumns(n);
  const latin = solver(n, groups);
  const empty = new Array(n * n).fill(0);
  const until = Date.now() + time;
  let fallback = null;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (fallback && Date.now() > until) break;
    const solution = latin.solve(empty, { limit: 1, random }).solution;
    const { dots, black } = dotsOf(n, solution, { kropki, random });
    const cages = dotCages(n, dots, black);
    const s = solver(n, groups, cages);
    const explained = (grid) => hintsSolve({ n, groups, cages, solution }, grid);
    const givens = solution.slice();
    const keep = difficulty === "easy" ? Math.ceil(n * n * EASY_GIVENS) : 0;
    let count = n * n;
    for (const cell of shuffle([...givens.keys()], random)) {
      if (count <= keep) break;
      givens[cell] = 0;
      // (a number is kept if the solver can't settle the answer without it within a few thousand steps)
      const { count: answers, gaveUp } = s.solve(givens, { steps: 2000 });
      if (answers === 1 && !gaveUp && (difficulty === "hard" || (s.singlesSolve(givens) && explained(givens)))) count--;
      else givens[cell] = solution[cell];
    }
    const result = { givens, dots, black, solution };
    if (difficulty !== "hard" || !s.singlesSolve(givens)) return result;
    fallback ??= result;
  }
  return fallback;
}
