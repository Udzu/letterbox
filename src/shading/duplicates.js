// Duplicates (similar to Hitori): a grid of numbers; shade cells so that no number is unshaded twice in a row or
// column, no two shaded cells are side by side, and the unshaded cells are all joined up. A puzzle is
// { n, numbers }, numbers being an array of n² numbers from 1 to n, with its solution (SHADED and UNSHADED).

import { SHADED, UNKNOWN, UNSHADED, groupsOf, joining, levelOf, probe, settler, shuffle, sides, untilLevel } from "./grid.js";
import { rowsAndColumns, solver } from "../squares/latin.js";

// The puzzle for its numbers: { near, start, settle, valid } (see grid.js).
export function duplicatesPuzzle(n, numbers) {
  const near = sides(n);
  const cells = n * n;
  // (for each cell, the other cells in its row and column with the same number)
  const twins = Array.from({ length: cells }, () => []);
  for (const line of rowsAndColumns(n)) {
    for (const a of line) for (const b of line) if (a !== b && numbers[a] === numbers[b]) twins[a].push(b);
  }
  const row = (c) => Math.floor(c / n);
  const start = () => new Array(cells).fill(UNKNOWN);

  const rules = [
    // (a number with no twin is never shaded)
    { why: "unique", rule(state, set) {
      for (let c = 0; c < cells; c++) if (!twins[c].length) set(c, UNSHADED);
    } },
    // (beside a shaded cell, the cells are unshaded)
    { why: "beside", rule(state, set) {
      for (let c = 0; c < cells; c++) {
        if (state[c] !== SHADED) continue;
        for (const b of near[c]) {
          if (state[b] === SHADED) return false;
          set(b, UNSHADED);
        }
      }
    } },
    // (a number unshaded in a row or column shades its twins there)
    { why: "twin", rule(state, set) {
      for (let c = 0; c < cells; c++) {
        if (state[c] !== UNSHADED) continue;
        for (const t of twins[c]) {
          if (state[t] === UNSHADED) return false;
          set(t, SHADED);
        }
      }
    } },
    // (between two of the same number, a cell is unshaded: one of them is shaded, and its neighbours can't be)
    { why: "between", rule(state, set) {
      for (let c = 0; c < cells; c++) {
        const k = c % n;
        if ((k > 0 && k < n - 1 && numbers[c - 1] === numbers[c + 1]) || (row(c) > 0 && row(c) < n - 1 && numbers[c - n] === numbers[c + n])) set(c, UNSHADED);
      }
    } },
    // (two of the same number side by side: one stays unshaded, so the others in that line are shaded)
    { why: "pair", rule(state, set) {
      for (let c = 0; c < cells; c++) {
        for (const b of [c % n < n - 1 ? c + 1 : -1, c + n < cells ? c + n : -1]) {
          if (b < 0 || numbers[b] !== numbers[c]) continue;
          const inLine = b === c + 1 ? (t) => row(t) === row(c) : (t) => t % n === c % n;
          for (const t of twins[c]) if (t !== b && inLine(t)) set(t, SHADED);
        }
      }
    } },
    // (the unshaded cells stay joined up)
    { why: "joined", rule(state, set) {
      const { ok, needed } = joining(state, near, UNSHADED);
      if (!ok) return false;
      for (const c of needed) set(c, UNSHADED);
    } },
  ];

  function valid(state) {
    if (state.includes(UNKNOWN)) return false;
    for (let c = 0; c < cells; c++) {
      if (state[c] === SHADED && near[c].some((b) => state[b] === SHADED)) return false;
      if (state[c] === UNSHADED && twins[c].some((t) => state[t] === UNSHADED)) return false;
    }
    return groupsOf(state, near, (c) => state[c] === UNSHADED).groups.length === 1;
  }
  return { near, start, settle: settler(rules), valid };
}

// A random shading: cells in a random order shaded (with chance density) where no neighbour is shaded and the
// unshaded cells stay joined up.
export function randomShading(n, { density = 0.6, random = Math.random } = {}) {
  const near = sides(n);
  const state = new Array(n * n).fill(UNSHADED);
  for (const c of shuffle([...state.keys()], random)) {
    if (random() >= density || near[c].some((b) => state[b] === SHADED)) continue;
    state[c] = SHADED;
    if (!joining(state, near, UNSHADED).ok) state[c] = UNSHADED;
  }
  return state;
}

// A shaded cell's number: one of the unshaded numbers in its row or column (other than the one it has, if it can),
// more likely (by `twinning` times as much) one whose unshaded cell has no twin yet, so that fewer numbers are the
// only one of their kind in their row and column (which are the simplest cells to settle).
function pickNumber(n, numbers, solution, c, random, { not, twinning = 0 } = {}) {
  const r = Math.floor(c / n);
  const k = c % n;
  // (for each unshaded number in the row or column, how many of its cells there have no twin yet: up to two)
  const lonely = new Map();
  for (let i = 0; i < n; i++) {
    for (const d of [r * n + i, i * n + k]) {
      if (d === c || solution[d] !== UNSHADED || numbers[d] === not) continue;
      lonely.set(numbers[d], (lonely.get(numbers[d]) ?? 0) + (sameIn(n, numbers, d).length === 0 ? 1 : 0));
    }
  }
  if (!lonely.size) return not;
  const values = [...lonely.keys()];
  const weights = values.map((v) => 1 + twinning * lonely.get(v) ** 2);
  let x = random() * weights.reduce((a, b) => a + b, 0);
  const at = weights.findIndex((w) => (x -= w) < 0);
  return values[at < 0 ? values.length - 1 : at];
}

// The other cells in c's row and column with its number.
function sameIn(n, numbers, c) {
  const r = Math.floor(c / n);
  const k = c % n;
  const found = [];
  for (let i = 0; i < n; i++) {
    for (const d of [r * n + i, i * n + k]) if (d !== c && numbers[d] === numbers[c]) found.push(d);
  }
  return found;
}

// One try at a puzzle: a random shading, a random Latin square for the unshaded cells, and for each shaded cell a
// number unshaded in its row or column; then, while the rules (with probing, unless easy) leave cells undecided, a
// shaded cell in each undecided area gets a new number. Gives { puzzle, level } or null.
function attempt(n, difficulty, { random, repairs = 60, spread = 3, density = 1, twinning = 5 }) {
  const solution = randomShading(n, { random, density });
  const latin = solver(n, rowsAndColumns(n)).solve(new Array(n * n).fill(0), { limit: 1, random }).solution;
  const numbers = latin.slice();
  // (the shaded cells' numbers, in a random order, each seeing those before it; meanwhile they don't count)
  for (let c = 0; c < n * n; c++) if (solution[c] === SHADED) numbers[c] = 0;
  for (const c of shuffle([...numbers.keys()], random)) if (solution[c] === SHADED) numbers[c] = pickNumber(n, numbers, solution, c, random, { twinning });
  for (let r = 0; r <= repairs; r++) {
    const puzzle = duplicatesPuzzle(n, numbers);
    const state = puzzle.start();
    if (!puzzle.settle(state) || (difficulty !== "easy" && !probe(puzzle, state))) return null;
    if (!state.includes(UNKNOWN)) return { puzzle: { n, numbers: numbers.slice(), solution }, level: levelOf(puzzle) };
    // (an undecided shaded cell, or a shaded twin of an undecided unshaded one: its twins all being shaded)
    const open = shuffle(state.flatMap((v, c) => (v === UNKNOWN ? [c] : [])), random);
    const changed = [];
    const far = (c) => changed.every((d) => Math.abs((c % n) - (d % n)) + Math.abs(Math.floor(c / n) - Math.floor(d / n)) > spread);
    for (const c of open) {
      if (!far(c)) continue;
      const twins = solution[c] === SHADED ? [c] : sameIn(n, numbers, c);
      if (!twins.length) continue;
      const t = twins[Math.floor(random() * twins.length)];
      numbers[t] = pickNumber(n, numbers, solution, t, random, { not: numbers[t], twinning });
      changed.push(c);
    }
    if (changed.length === 0) return null;
  }
  return null;
}

// A new puzzle: { n, numbers, solution, level }, of the difficulty asked for ("easy": the rules alone solve it;
// "hard": it takes probing too) if one is made within time (ms), else the last one made.
export function generateDuplicates(n, difficulty = "easy", { random = Math.random, time = 1500, ...options } = {}) {
  const { puzzle, level } = untilLevel((d) => attempt(n, d, { random, ...options }), difficulty, time);
  return { ...puzzle, level };
}
