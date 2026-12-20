// Calcudoku: an n × n Latin square split into cages, each with a target and an operation. The numbers in a cage
// make its target when added (+) or multiplied (×), or, in a cage of two cells, when the smaller is taken from the
// larger (−) or the larger divided by the smaller (÷). A cage of one cell (=) just holds its target. With hidden
// operations, only the targets are shown, and any operation that makes the target will do.
//
// A cage is { cells, op, target }, with op one of "+", "×", "−", "÷", "=".

import { rowsAndColumns, shuffle, solver } from "./latin.js";
import { hintsRun } from "./hints.js";

export const CALCUDOKU_SIZES = [3, 4, 5, 6, 7, 8, 9];
export const OPS = ["+", "−", "×", "÷"];

// Whether the numbers (an array) make the target with the operation.
export function makes(op, numbers, target) {
  const [a, b] = numbers;
  switch (op) {
    case "=": return numbers.length === 1 && a === target;
    case "+": return numbers.reduce((x, y) => x + y, 0) === target;
    case "×": return numbers.reduce((x, y) => x * y, 1) === target;
    case "−": return numbers.length === 2 && Math.abs(a - b) === target;
    case "÷": return numbers.length === 2 && Math.max(a, b) === target * Math.min(a, b);
  }
  return false;
}

// The operations a cage might have: with hidden operations, any that suits its size; otherwise its own.
const opsFor = (cage, hidden) => (cage.cells.length === 1 ? ["="]
  : !hidden ? [cage.op]
  : cage.cells.length === 2 ? OPS : ["+", "×"]);

// Whether the numbers in a cage (an array, in the order of its cells) meet its clue.
export const cageMet = (cage, numbers, hidden = false) => opsFor(cage, hidden).some((op) => makes(op, numbers, cage.target));

// Every way of filling a cage that meets its clue: numbers from 1 to n, different where cells share a row or column.
export function cageTuples(n, cage, hidden = false) {
  const { cells } = cage;
  const tuples = [];
  const tuple = [];
  const clash = (i, d) => tuple.some((e, j) => e === d && (Math.floor(cells[i] / n) === Math.floor(cells[j] / n) || cells[i] % n === cells[j] % n));
  (function fill(i) {
    if (i === cells.length) {
      if (cageMet(cage, tuple, hidden)) tuples.push(tuple.slice());
      return;
    }
    for (let d = 1; d <= n; d++) {
      if (clash(i, d)) continue;
      tuple.push(d);
      fill(i + 1);
      tuple.pop();
    }
  })(0);
  return tuples;
}

// The clue shown in a cage's first cell, e.g. "12×", or just "12" with hidden operations or in a single cell.
export const clue = (cage, hidden = false) => (cage.cells.length === 1 || hidden ? String(cage.target) : `${cage.target}${cage.op}`);

// How big cages tend to be at each difficulty: the chances of sizes 1, 2, 3, 4 and 5. With hidden operations,
// cages are smaller, as each says less.
const CAGE_SIZES = {
  easy: [0.12, 0.5, 0.3, 0.08, 0],
  medium: [0, 0.45, 0.38, 0.17, 0],
  hard: [0, 0.3, 0.4, 0.25, 0.05],
};
const HIDDEN_CAGE_SIZES = {
  easy: [0.15, 0.55, 0.27, 0.03, 0],
  medium: [0, 0.6, 0.32, 0.08, 0],
  hard: [0, 0.45, 0.38, 0.17, 0],
};

function pick(weights, random) {
  let r = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) if ((r -= weights[i]) < 0) return i;
  return weights.length - 1;
}

// Split an n × n grid into cages of connected cells, with sizes as the difficulty suggests. A cell left on its own
// where single cells aren't wanted joins a neighbouring cage.
function cagesFor(n, sizes, random) {
  const owner = new Array(n * n).fill(-1);
  const cages = [];
  const neighbours = (c) => [c % n > 0 && c - 1, c % n < n - 1 && c + 1, c >= n && c - n, c < n * (n - 1) && c + n].filter((x) => x !== false);
  for (const start of shuffle([...owner.keys()], random)) {
    if (owner[start] >= 0) continue;
    const size = pick(sizes, random) + 1;
    const cage = [start];
    owner[start] = cages.length;
    while (cage.length < size) {
      const free = cage.flatMap(neighbours).filter((c) => owner[c] < 0);
      if (!free.length) break;
      const next = free[Math.floor(random() * free.length)];
      owner[next] = cages.length;
      cage.push(next);
    }
    cages.push(cage);
  }
  if (sizes[0] === 0) {
    for (let i = 0; i < cages.length; i++) {
      if (cages[i].length !== 1) continue;
      const near = shuffle(neighbours(cages[i][0]).map((c) => owner[c]), random).sort((a, b) => cages[a].length - cages[b].length)[0];
      cages[near].push(cages[i][0]);
      owner[cages[i][0]] = near;
      cages[i] = [];
    }
  }
  return cages.filter((c) => c.length).map((c) => c.sort((a, b) => a - b));
}

// An operation and target for a cage, from the numbers in the solution: ÷ or − are favoured for pairs that allow
// them (as they say most about the numbers), and + or × for bigger cages.
function clueFor(cells, solution, random) {
  const numbers = cells.map((c) => solution[c]);
  if (cells.length === 1) return { op: "=", target: numbers[0] };
  if (cells.length === 2) {
    const [a, b] = [Math.max(...numbers), Math.min(...numbers)];
    const r = random();
    if (a % b === 0 && r < 0.4) return { op: "÷", target: a / b };
    if (r < 0.7) return { op: "−", target: a - b };
  }
  const product = numbers.reduce((x, y) => x * y, 1);
  if (random() < 0.5 && product <= 5000) return { op: "×", target: product };
  return { op: "+", target: numbers.reduce((x, y) => x + y, 0) };
}

// Every clue a cage's numbers allow, in no particular order.
function cluesFor(cells, solution) {
  const numbers = cells.map((c) => solution[c]);
  if (cells.length === 1) return [{ op: "=", target: numbers[0] }];
  const clues = [{ op: "+", target: numbers.reduce((x, y) => x + y, 0) }, { op: "×", target: numbers.reduce((x, y) => x * y, 1) }];
  if (cells.length === 2) {
    const [a, b] = [Math.max(...numbers), Math.min(...numbers)];
    clues.push({ op: "−", target: a - b });
    if (a % b === 0) clues.push({ op: "÷", target: a / b });
  }
  return clues;
}

// Split a cage's cells into two connected parts, as even as it can (so a part has one cell only when the cage has
// two or three), or null if it can't.
function split(n, cells, random) {
  const inCage = new Set(cells);
  const near = (c) => [c % n > 0 && c - 1, c % n < n - 1 && c + 1, c - n, c + n].filter((x) => x !== false && inCage.has(x));
  const connected = (part) => {
    const set = new Set(part);
    const seen = new Set([part[0]]);
    for (const queue = [part[0]]; queue.length; ) for (const d of near(queue.pop())) if (set.has(d) && !seen.has(d)) seen.add(d), queue.push(d);
    return seen.size === part.length;
  };
  let best = null;
  for (let attempt = 0; attempt < 12; attempt++) {
    const first = [cells[Math.floor(random() * cells.length)]];
    const want = Math.floor(cells.length / 2);
    while (first.length < want) {
      const free = first.flatMap(near).filter((c) => !first.includes(c));
      if (!free.length) break;
      first.push(free[Math.floor(random() * free.length)]);
    }
    const rest = cells.filter((c) => !first.includes(c));
    if (!rest.length || !connected(rest)) continue;
    if (!best || Math.min(first.length, rest.length) > Math.min(best[0].length, best[1].length)) best = [first, rest];
    if (Math.min(first.length, rest.length) === want) break;
  }
  return best && best.map((part) => part.sort((a, b) => a - b));
}

// Make the answer to the cages unique, changing them in place: while there are two answers, it changes a cage where
// they differ, to another clue its numbers allow with fewer fillings, or else splits it in two (bigger cages first;
// into cages of one cell only with singles). The solver for the result, or null if it gets stuck or the time (from
// Date.now()) passes until.
function makeUnique(n, cages, solution, { hidden, singles, random, until = Infinity }) {
  const groups = rowsAndColumns(n);
  const empty = new Array(n * n).fill(0);
  const tuples = cages.map((cage) => cageTuples(n, cage, hidden));
  for (let round = 0; round < 60; round++) {
    if (Date.now() > until) return null;
    const check = solver(n, groups, cages.map((cage, i) => ({ cells: cage.cells, tuples: tuples[i] })));
    // (a puzzle the solver can't settle within a few thousand steps is dropped: it would be slow, and hard to solve)
    const { count, solutions, gaveUp } = check.solve(empty, { steps: 3000 });
    if (gaveUp || count === 0) return null;
    if (count === 1) return check;
    const differ = new Set(solutions[0].map((v, c) => (v !== solutions[1][c] ? c : -1)).filter((c) => c >= 0));
    const touched = shuffle(cages.map((cage, i) => i).filter((i) => cages[i].cells.some((c) => differ.has(c))), random);
    let changed = false;
    for (const i of hidden ? [] : touched) {
      const { cells } = cages[i];
      const better = cluesFor(cells, solution).map((clue) => ({ clue, tuples: cageTuples(n, { cells, ...clue }) }))
        .filter((option) => option.tuples.length < tuples[i].length)
        .sort((a, b) => a.tuples.length - b.tuples.length)[0];
      if (!better) continue;
      cages[i] = { cells, ...better.clue };
      tuples[i] = better.tuples;
      changed = true;
      break;
    }
    if (changed) continue;
    for (const i of touched.sort((a, b) => cages[b].cells.length - cages[a].cells.length)) {
      const parts = cages[i].cells.length > 1 && split(n, cages[i].cells, random);
      if (!parts || (!singles && parts.some((part) => part.length === 1))) continue;
      const made = parts.map((cells) => ({ cells, ...clueFor(cells, solution, random) }));
      cages.splice(i, 1, ...made);
      tuples.splice(i, 1, ...made.map((cage) => cageTuples(n, cage, hidden)));
      changed = true;
      break;
    }
    if (!changed) return null;
  }
  return null;
}

// The most cages of one cell the last resort may make (see generateCalcudoku), as a share of the cells.
const MOST_SINGLES = 1 / 12;

// Change cage i (in place) to say more: a clue its numbers allow with fewer fillings, or else split it in two (into
// a cage of one cell only with singles). False if it can't.
function repair(n, cages, i, solution, { hidden, singles, random }) {
  const { cells } = cages[i];
  if (!hidden && cells.length > 1) {
    const now = cageTuples(n, cages[i]).length;
    const better = cluesFor(cells, solution).map((clue) => ({ clue, count: cageTuples(n, { cells, ...clue }).length }))
      .filter((option) => option.count < now).sort((a, b) => a.count - b.count)[0];
    if (better) {
      cages[i] = { cells, ...better.clue };
      return true;
    }
  }
  const parts = cells.length > 1 && split(n, cells, random);
  if (!parts || (!singles && parts.some((part) => part.length === 1))) return false;
  cages.splice(i, 1, ...parts.map((part) => ({ cells: part, ...clueFor(part, solution, random) })));
  return true;
}

// A new puzzle: { cages, solution }, with a single solution, the cages in reading order of their first cells. By
// difficulty: easy and medium puzzles can be solved by hints the page explains, one after another (see hintsSolve
// in hints.js), and hard ones need more than the simplest rules (singles, and the cages' possible fillings); if it
// can't find one that does within the time allowed (in ms), it settles for the first it found (for easy and medium,
// the one hints get furthest through). For easy and medium,
// where hints get stuck it gives the stuck cell's cage (or else one sharing its row or column) a clue with fewer
// fillings, or splits it (as a last resort, once half the time has gone, into a cage of one cell even where those
// aren't otherwise made, up to one for every 12 cells), and
// makes the answer unique again, while there's time. With hidden operations, the answer is unique without knowing them.
export function generateCalcudoku(n, difficulty = "medium", { hidden = false, random = Math.random, time = 1500 } = {}) {
  const latin = solver(n, rowsAndColumns(n));
  const empty = new Array(n * n).fill(0);
  const until = Date.now() + time;
  let fallback = null;
  for (let attempt = 0; attempt < 1000; attempt++) {
    if (fallback && Date.now() > until) break;
    const solution = latin.solve(empty, { limit: 1, random }).solution;
    const sizes = (hidden ? HIDDEN_CAGE_SIZES : CAGE_SIZES)[difficulty];
    const cages = cagesFor(n, sizes, random).map((cells) => ({ cells, ...clueFor(cells, solution, random) }));
    // (an attempt that's slow to make unique is dropped for a fresh one, which is usually quicker)
    const singles = sizes[0] > 0;
    const attemptUntil = Math.min(Date.now() + 400, fallback ? until : Infinity);
    let check = makeUnique(n, cages, solution, { hidden, singles, random, until: attemptUntil });
    if (!check) continue;
    if (difficulty === "hard") {
      cages.sort((a, b) => a.cells[0] - b.cells[0]);
      if (!check.singlesSolve(empty)) return { cages, solution };
      fallback ??= { cages, solution };
      continue;
    }
    let left = Infinity;
    for (let round = 0; check && round < n * n && Date.now() < attemptUntil + 400; round++) {
      // (cages of one cell show their numbers as given)
      const start = empty.slice();
      for (const { cells, target } of cages) if (cells.length === 1) start[cells[0]] = target;
      const run = hintsRun({ n, groups: rowsAndColumns(n), cages: cages.map((cage) => ({ cells: cage.cells, tuples: cageTuples(n, cage, hidden) })), solution }, start);
      const { stuck } = run;
      left = run.left;
      if (stuck < 0) {
        cages.sort((a, b) => a.cells[0] - b.cells[0]);
        return { cages, solution };
      }
      // (the stuck cell's cage, or else one sharing its row or column)
      const line = (c) => Math.floor(c / n) === Math.floor(stuck / n) || c % n === stuck % n;
      const own = cages.findIndex((cage) => cage.cells.includes(stuck));
      const near = shuffle(cages.map((_, i) => i).filter((i) => i !== own && cages[i].cells.some(line)), random);
      // (as a last resort, splitting off a cage of one cell, shown as given)
      const fix = (allow) => [own, ...near].some((i) => repair(n, cages, i, solution, { hidden, singles: allow, random }));
      const lone = cages.filter((cage) => cage.cells.length === 1).length;
      if (!fix(singles) && (singles || Date.now() < until - time / 2 || lone >= MOST_SINGLES * n * n || !fix(true))) break;
      check = makeUnique(n, cages, solution, { hidden, singles, random, until: attemptUntil });
    }
    // (an attempt that ran out of time still counts, if its answer is unique: left is from its last check)
    if (check && (!fallback || left < fallback.left)) {
      cages.sort((a, b) => a.cells[0] - b.cells[0]);
      fallback = { cages, solution, left };
    }
  }
  if (fallback) delete fallback.left;
  return fallback;
}
