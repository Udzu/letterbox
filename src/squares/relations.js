// Relations: an n × n Latin square with clues in some cells' corners, each a relation and a count: how many of the
// cell's (up to 8) neighbours, sideways and diagonally, its number has that relation with. The relations:
// - "=": the same number (only diagonal neighbours can be, as the others share a row or column);
// - ">": greater than the neighbour's; "<": less than it;
// - "|": divides the neighbour's (a number divides itself);
// - "⊥": coprime with the neighbour's (no common factor but 1; only 1 is coprime with itself);
// - "≡": the same parity as the neighbour's (both odd or both even), shown as ≡₂;
// - "≡₃": the same remainder on division by 3 as the neighbour's.
// A clue is { cell, rel, count }.
//
// With the option of cages, some dashed cages of neighbouring cells also have a relation that every two numbers in
// the cage have (numbers may repeat in a cage where they share no row or column):
// - "≡": the same parity; "≡₃": the same remainder on division by 3;
// - "⊥": coprime; "⊥̸": not coprime (a common factor other than 1);
// - "|": one divides the other.
// A cage is { cells, rel }, its cells in order, its relation shown in its first (top-left) cell, which never has a
// clue.

import { rowsAndColumns, shuffle, solver } from "./latin.js";
import { findHint } from "./hints.js";

export const RELATIONS_SIZES = [4, 5, 6, 7, 8, 9];
export const RELS = ["=", ">", "<", "|", "⊥", "≡", "≡₃"];
export const REL_GLYPHS = { "=": "=", ">": ">", "<": "<", "|": "∣", "⊥": "⊥", "≡": "≡₂", "≡₃": "≡₃" };

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
export const RELATE = {
  "=": (v, w) => v === w,
  ">": (v, w) => v > w,
  "<": (v, w) => v < w,
  "|": (v, w) => w % v === 0,
  "⊥": (v, w) => gcd(v, w) === 1,
  "≡": (v, w) => (v - w) % 2 === 0,
  "≡₃": (v, w) => (v - w) % 3 === 0,
};

// The cells around a cell.
export function neighbours(n, cell) {
  const [r, c] = [Math.floor(cell / n), cell % n];
  const around = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const [x, y] = [r + dr, c + dc];
      if ((dr || dc) && x >= 0 && y >= 0 && x < n && y < n) around.push(x * n + y);
    }
  }
  return around;
}

// How many of a cell's neighbours its number has the relation with in a grid (0 for empty cells, which count as
// neither).
export const relationCount = (n, { cell, rel }, values) =>
  neighbours(n, cell).filter((t) => values[t] && RELATE[rel](values[cell], values[t])).length;

// For a relation and size, related[v] is a bit mask of the numbers w that v has the relation with.
function relatedMasks(n, rel) {
  const related = [0];
  for (let v = 1; v <= n; v++) {
    let mask = 0;
    for (let w = 1; w <= n; w++) if (RELATE[rel](v, w)) mask |= 1 << (w - 1);
    related.push(mask);
  }
  return related;
}

// A clue as a rule for the solver (see solver in latin.js): { cells, prune, range, kind: "relation" }. prune narrows
// the candidates (bit masks) of the clue's cell and its neighbours to those some way of meeting its count allows,
// giving -1 if none does, 1 if it changed any and 0 if not.
export function relationRule(n, clue) {
  const { cell, rel, count } = clue;
  const all = (1 << n) - 1;
  const related = relatedMasks(n, rel);
  const around = neighbours(n, cell);
  const masks = new Int32Array(around.length);
  const [r0, c0] = [Math.floor(cell / n), cell % n];
  // the neighbours by row and by column: { line, index, cells, own } (own: the clue's own row or column, whose cells
  // can't hold its number), as the cells of each hold different numbers
  const lines = ["row", "column"].map((line) => {
    const at = (t) => (line === "row" ? Math.floor(t / n) : t % n);
    const indices = [...new Set(around.map(at))];
    return indices.map((index) => ({ line, index, cells: around.filter((t) => at(t) === index), own: index === (line === "row" ? r0 : c0) }));
  });
  const bitCount = (x) => {
    let k = 0;
    for (; x; x &= x - 1) k++;
    return k;
  };
  // For the number v here: { must, may, least, most, note }, with must the neighbours that must be related and may
  // those that may be, and least and most the fewest and most related neighbours there can be, also counting that
  // the neighbours in a row (or column) hold different numbers, so no more of them can be related than there are
  // numbers related to v (and no more unrelated than there are unrelated ones). note is the row or column that most
  // tightens least (or most) when the count falls outside them: { line, index, size, bound, side: "least" or
  // "most", by }, the bound being how many of its cells must (or can) be related, and by how much tighter that is;
  // null if none does, or unless explain.
  function tally(cands, v, explain = false) {
    const yes = related[v];
    const no = all & ~yes;
    let must = 0;
    let may = 0;
    for (const t of around) {
      if (!(cands[t] & ~yes)) must++;
      else if (cands[t] & yes) may++;
    }
    let [least, most, lowNote, highNote] = [must, must + may, null, null];
    // (the rows and columns only matter if the count isn't already ruled out)
    if (count < least || count > most) return { must, may, least, most, note: null };
    for (const segments of lines) {
      let [low, high] = [0, 0];
      const [lows, highs] = [[], []];
      for (const { line, index, cells, own } of segments) {
        let [segMust, segMay, union] = [0, 0, 0];
        for (const t of cells) {
          union |= cands[t];
          if (!(cands[t] & ~yes)) segMust++;
          else if (cands[t] & yes) segMay++;
        }
        if (own) union &= ~(1 << (v - 1));
        const segMost = Math.min(segMust + segMay, bitCount(union & yes));
        const segLeast = Math.max(segMust, cells.length - bitCount(union & no));
        if (explain && segMost < segMust + segMay) highs.push({ line, index, size: cells.length, bound: segMost, side: "most", by: segMust + segMay - segMost });
        if (explain && segLeast > segMust) lows.push({ line, index, size: cells.length, bound: segLeast, side: "least", by: segLeast - segMust });
        high += segMost;
        low += segLeast;
      }
      const biggest = (notes) => notes.reduce((best, x) => (!best || x.by > best.by ? x : best), null);
      if (high < most) [most, highNote] = [high, biggest(highs)];
      if (low > least) [least, lowNote] = [low, biggest(lows)];
    }
    return { must, may, least, most, note: count < least ? lowNote : count > most ? highNote : null };
  }
  function prune(cands) {
    let here = 0;
    masks.fill(0);
    for (let v = 1; v <= n; v++) {
      const bit = 1 << (v - 1);
      if (!(cands[cell] & bit)) continue;
      const { must, may, least, most } = tally(cands, v);
      if (count < least || count > most) continue;
      here |= bit;
      const yes = related[v];
      around.forEach((t, i) => {
        // (an undecided neighbour must be related if every undecided one is needed, and not if none is)
        masks[i] |= cands[t] & yes && cands[t] & ~yes ? (count > must ? yes : 0) | (count < must + may ? ~yes & all : 0) : all;
      });
    }
    let changed = 0;
    if ((cands[cell] & here) !== cands[cell]) {
      cands[cell] &= here;
      if (!cands[cell]) return -1;
      changed = 1;
    }
    for (let i = 0; i < around.length; i++) {
      const t = around[i];
      if ((cands[t] & masks[i]) === cands[t]) continue;
      cands[t] &= masks[i];
      if (!cands[t]) return -1;
      changed = 1;
    }
    return changed;
  }
  // The fewest and most neighbours the cell could have the relation with, given these candidates and whatever its
  // count says, as [least, most, note], or null if it can't hold any of its numbers (for explaining hints). note is
  // the row or column that rules its count out (see tally), when it holds one number with a note.
  function range(cands) {
    let [least, most, notes] = [Infinity, -1, []];
    for (let v = 1; v <= n; v++) {
      if (!(cands[cell] & (1 << (v - 1)))) continue;
      const t = tally(cands, v, true);
      least = Math.min(least, t.least);
      most = Math.max(most, t.most);
      notes.push(t.note);
    }
    return most < 0 ? null : [least, most, notes.length === 1 ? notes[0] : null];
  }
  return { cells: [cell, ...around], prune, range, kind: "relation" };
}

export const relationRules = (n, clues) => clues.map((clue) => relationRule(n, clue));

// How a clue stands, with its cell filled: the neighbours that have its relation (matching), and those that don't
// (others), and how many are still blank.
function standing(n, { cell, rel }, values) {
  const matching = [], others = [];
  let blank = 0;
  for (const t of neighbours(n, cell)) {
    if (!values[t]) blank++;
    else (RELATE[rel](values[cell], values[t]) ? matching : others).push(t);
  }
  return { matching, others, blank };
}

// The cells breaking a clue, with its cell filled: too many neighbours with its relation (the clue's cell and those
// neighbours), or too few blank neighbours left to make up its count (the clue's cell and the filled neighbours
// without it).
export function brokenRelations(n, clues, values) {
  const bad = [];
  for (const clue of clues) {
    if (!values[clue.cell]) continue;
    const { matching, others, blank } = standing(n, clue, values);
    if (matching.length > clue.count) bad.push(clue.cell, ...matching);
    else if (matching.length + blank < clue.count) bad.push(clue.cell, ...others);
  }
  return bad;
}

// The clues that are done (to grey out): their cell filled and exactly their count of neighbours with their
// relation, so any blank neighbours must be without it.
export const doneRelations = (n, clues, values) =>
  clues.filter((clue) => values[clue.cell] && standing(n, clue, values).matching.length === clue.count).map((c) => c.cell);

export const CAGE_RELS = ["≡", "≡₃", "⊥", "⊥̸", "|"];
export const CAGE_GLYPHS = { "≡": "≡₂", "≡₃": "≡₃", "⊥": "⊥", "⊥̸": "⊥̸", "|": "∣" };
export const CAGE_RELATE = {
  "≡": (v, w) => (v - w) % 2 === 0,
  "≡₃": (v, w) => (v - w) % 3 === 0,
  "⊥": (v, w) => gcd(v, w) === 1,
  "⊥̸": (v, w) => gcd(v, w) > 1,
  "|": (v, w) => v % w === 0 || w % v === 0,
};

// Whether every two of the numbers (an array) have the relation.
export const cageHolds = (rel, numbers) => numbers.every((v, i) => numbers.every((w, j) => j <= i || CAGE_RELATE[rel](v, w)));

// Every way of filling a cage that meets its relation, as arrays in the order of its cells: numbers from 1 to n,
// different where cells share a row or column.
export function relationCageTuples(n, { cells, rel }) {
  const tuples = [];
  const tuple = [];
  const clash = (i, d) => tuple.some((e, j) => e === d && (Math.floor(cells[i] / n) === Math.floor(cells[j] / n) || cells[i] % n === cells[j] % n));
  (function fill(i) {
    if (i === cells.length) {
      tuples.push(tuple.slice());
      return;
    }
    for (let d = 1; d <= n; d++) {
      if (clash(i, d) || !tuple.every((e) => CAGE_RELATE[rel](e, d))) continue;
      tuple.push(d);
      fill(i + 1);
      tuple.pop();
    }
  })(0);
  return tuples;
}

// The cages for the solver (see solver in latin.js).
export const relationCages = (n, cages = []) => cages.map((cage) => ({ cells: cage.cells, tuples: relationCageTuples(n, cage) }));

// The cells of full cages whose numbers break their relation.
export const brokenCages = (cages, values) => cages.filter((c) => c.cells.every((d) => values[d]) && !cageHolds(c.rel, c.cells.map((d) => values[d])))
  .flatMap((c) => c.cells);

// How big cages tend to be: the chances of sizes 2, 3 and 4.
const CAGE_SIZES = [0.45, 0.38, 0.17];

// Cages for a solution, grown from cells in a random order: each takes neighbouring cells (in a random order) while
// some relation still holds for all its numbers, up to a size picked at random, and gets the relation that holds
// allowing fewest ways to fill it (as it says the most). A cell that can't start a cage of two is left out.
export function makeRelationCages(n, solution, random = Math.random) {
  const owner = new Array(n * n).fill(-1);
  const next = (c) => [c % n > 0 && c - 1, c % n < n - 1 && c + 1, c >= n && c - n, c < n * (n - 1) && c + n].filter((x) => x !== false);
  const cages = [];
  for (const start of shuffle([...owner.keys()], random)) {
    if (owner[start] >= 0) continue;
    let r = random();
    let size = 2;
    for (const chance of CAGE_SIZES) {
      if ((r -= chance) < 0) break;
      size++;
    }
    const cells = [start];
    let rels = CAGE_RELS;
    while (cells.length < size) {
      const free = shuffle([...new Set(cells.flatMap(next))].filter((c) => owner[c] < 0 && !cells.includes(c)), random);
      const found = free.map((c) => [c, rels.filter((rel) => cageHolds(rel, [...cells, c].map((d) => solution[d])))]).find(([, still]) => still.length);
      if (!found) break;
      cells.push(found[0]);
      rels = found[1];
    }
    if (cells.length < 2) continue;
    cells.sort((a, b) => a - b);
    for (const c of cells) owner[c] = cages.length;
    const ways = shuffle(rels.map((rel) => [rel, relationCageTuples(n, { cells, rel }).length]), random);
    cages.push({ cells, rel: ways.reduce((best, w) => (w[1] < best[1] ? w : best))[0] });
  }
  return cages.sort((a, b) => a.cells[0] - b.cells[0]);
}

// A solver for the clues and any cages (given as for the solver: see relationCages).
export const relationSolver = (n, clues, cages = []) => solver(n, rowsAndColumns(n), cages, [], relationRules(n, clues));

// Whether a puzzle can be solved by hints the page explains, one after another (see hints.js): a number with one
// place left in a row or column, a cell with one number left, or one clue's count leaving one number.
export function explained(n, clues, givens, solution, cages = []) {
  const puzzle = { n, groups: rowsAndColumns(n), cages, rules: relationRules(n, clues), solution };
  const grid = givens.slice();
  while (grid.includes(0)) {
    const { rule, cell, value } = findHint(puzzle, grid);
    if (rule === "steps" || rule === "none") return false;
    grid[cell] = value;
  }
  return true;
}

// How many numbers and clues an easy puzzle keeps, as a share of the cells.
const EASY_CLUES = 0.45;

// A new puzzle: { clues, givens, solution }, with a single solution. Every cell of a random Latin square gets a clue
// with a random relation (from rels) and its true count; then numbers and then clues are taken away in a random
// order while the answer stays unique, avoiding cells with both: a number that has to stay takes its cell's clue
// away instead if it can, and clues in cells with numbers go first. By difficulty:
// - easy: hints the page explains solve it, one after another (see explained), with about 45% of the cells as
//   clues;
// - medium: the same, with as few clues as that allows;
// - hard: as few clues as keep the answer unique, needing more than the solver's simplest rules (see singlesSolve
//   in latin.js) if it can find one within the time allowed (in ms).
// Clues stop being taken away after three times the time allowed, so a big hard puzzle may keep a few extra. If a
// cell keeps both a number and a clue, it tries again within the time allowed, and otherwise gives the puzzle with
// fewest such cells. With cages (true), it first makes cages for the solution (see makeRelationCages), which stay,
// and gives them too ({ clues, cages, givens, solution }), with no clue in a cage's first cell.
export function generateRelations(n, difficulty = "medium", { rels = RELS, cages: caged = false, random = Math.random, time = 1500 } = {}) {
  const empty = new Array(n * n).fill(0);
  const until = Date.now() + time;
  const deadline = until + 2 * time;
  let fallback = null;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (fallback && Date.now() > until) break;
    const solution = solver(n, rowsAndColumns(n)).solve(empty, { limit: 1, random }).solution;
    const cages = caged ? makeRelationCages(n, solution, random) : [];
    const solverCages = relationCages(n, cages);
    const labelled = new Set(cages.map((c) => c.cells[0]));
    let clues = empty.flatMap((_, cell) => (labelled.has(cell) ? [] : [cell])).map((cell) => {
      const clue = { cell, rel: rels[Math.floor(random() * rels.length)] };
      clue.count = relationCount(n, clue, solution);
      return clue;
    });
    const givens = solution.slice();
    const keep = difficulty === "easy" ? Math.ceil(n * n * EASY_CLUES) : 0;
    let total = n * n + clues.length;
    // (a hard puzzle is first made as a medium one, which is quick to check, then thinned with the full solver)
    for (const hard of difficulty === "hard" ? [false, true] : [false]) {
      const settled = (s, without = clues) => {
        if (!hard) return s.singlesSolve(givens) && explained(n, without, givens, solution, solverCages);
        const { count, gaveUp } = s.solve(givens, { steps: 3000 });
        return count === 1 && !gaveUp;
      };
      let all = relationSolver(n, clues, solverCages);
      for (const cell of shuffle([...empty.keys()], random)) {
        if (total <= keep || Date.now() > deadline) break;
        if (!givens[cell]) continue;
        givens[cell] = 0;
        if (settled(all)) {
          total--;
          continue;
        }
        givens[cell] = solution[cell];
        const without = clues.filter((p) => p.cell !== cell);
        if (without.length === clues.length) continue;
        const fewer = relationSolver(n, without, solverCages);
        if (settled(fewer, without)) {
          clues = without;
          all = fewer;
          total--;
        }
      }
      const shuffled = shuffle(clues.slice(), random);
      for (const clue of [...shuffled.filter((p) => givens[p.cell]), ...shuffled.filter((p) => !givens[p.cell])]) {
        if (!givens[clue.cell] && (total <= keep || Date.now() > deadline)) break;
        const without = clues.filter((p) => p !== clue);
        if (settled(relationSolver(n, without, solverCages), without)) {
          clues = without;
          total--;
        }
      }
    }
    clues.sort((a, b) => a.cell - b.cell);
    const result = caged ? { clues, cages, givens, solution } : { clues, givens, solution };
    const both = clues.filter((p) => givens[p.cell]).length;
    const short = 2 * both + (difficulty === "hard" && relationSolver(n, clues, solverCages).singlesSolve(givens) ? 1 : 0);
    if (!short) return result;
    if (!fallback || short < fallback.short) fallback = { result, short };
  }
  return fallback.result;
}
