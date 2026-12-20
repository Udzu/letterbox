// Hints: the next step a person could take towards solving a puzzle, found from the numbers in the grid (and not
// from any marks). The steps are tried from the simplest:
// - "place": a number with only one place left in a group (a row, column, box and so on), not counting the
//   cells where its row, column or other groups already have it;
// - "single": a cell with only one number left, the others all being in its groups;
// - "cage": a cell of a cage where only one number lets the cage make its target (Calcudoku), or "clue", of a row
//   or column where only one number fits the clues at its ends (Skyscrapers: cages of kind "clue");
// - "arithmetic": a cell where an arithmetic clue between it and a neighbour (Futoshiki's ±k and ×k: cages of kind
//   "arithmetic") leaves only one number;
// - "signs": a cell where the signs next to it leave only one number (Futoshiki), or "chains", where the chains of
//   signs going up and down from it do (each step adding one to what the cell at the far end allows), or "dots", where the dots (and
//   missing dots) between it and its neighbours do (Renzoku: cages of kind "dot");
// - "capture": a cell where a Chesudoku Capture piece's count leaves only one number (rules of kind "capture"), or
//   "relation", a Relations clue's count (rules of kind "relation");
// - "steps": a cell with only one number left once all those rules have been used over and over (the one
//   settled soonest);
// - "none": no step those rules find, so just a cell with as few numbers left as any, to fill in.
// A hint is { rule, cell, value, area, why, marked }, with area the cells the reasoning is about (a group, cage or
// signs), for "place" group the index of the group, and why what rules out the rest, for saying why once the number
// is filled in:
// - "place": others, for each other empty cell of the group, { cell, group, at }: a group of its own with the number
//   at cell at;
// - "single": out, for each other number, { value, group, at }: a group of the cell's with it at cell at;
// - "cage" and "clue": fits, the tuples (numbers in the order of the cells, in area) that fit what the cells can hold;
// - "arithmetic": clue ({ op, k }), other (the other cell) and otherCandidates (what it can hold, a bit mask);
// - "signs": above and below, the number it must be more than and less than (0 and n + 1 for none);
// - "chains": above and below as for "signs", lower and upper, the chains of cells (from next to the cell to the far
//   end) that set them (empty for none), and lowEnd and highEnd, their far ends { cell, value (0 if empty), bound }
//   (null for none), with bound the smallest number the end of the chain going down could hold, and the largest
//   for the one going up;
// - "dots": next, for each neighbour whose dot (or missing dot) rules out some of its numbers, { cell, allowed }
//   (a bit mask);
// - "capture" and "relation": piece, the piece's (or clue's) cell, and counts, for each number ruled out, { value,
//   least, most, note }: the fewest and most it could capture (or count) with that number here (null if it can't at
//   all), and for Relations, any row or column of the clue's neighbours that rules the count out (see relations.js);
// and candidates, the cell's numbers its groups allow (a bit mask). marked is the cells whose numbers rule the
// others out ("place" and "single"), to pick out.

import { solver } from "./latin.js";

const bits = (n) => Array.from({ length: n }, (_, i) => 1 << i);
const single = (x) => x !== 0 && (x & (x - 1)) === 0;
const digitOf = (bit) => 31 - Math.clz32(bit) + 1;
const count = (x) => bits(31).filter((b) => x & b).length;

// The next hint for a grid (an array of n² numbers, 0 for empty, with no wrong numbers) of a puzzle { n, groups }
// with any cages ({ cells, tuples }, see solver in latin.js), signs (less), rules (see solver) and its solution
// (for "none").
export function findHint({ n, groups, cages = [], less = [], rules = [], solution }, grid) {
  const cells = n * n;
  const all = (1 << n) - 1;
  const groupsOf = Array.from({ length: cells }, () => []);
  groups.forEach((group, i) => group.forEach((cell) => groupsOf[cell].push(i)));
  // each empty cell's candidates: the numbers not already in its groups
  const basic = grid.map((v, cell) => {
    if (v) return 1 << (v - 1);
    let cands = all;
    for (const g of groupsOf[cell]) for (const c of groups[g]) if (grid[c]) cands &= ~(1 << (grid[c] - 1));
    return cands;
  });
  const empty = (cell) => !grid[cell];

  // a number with one place left in a group (groups other than rows and columns first, as they're easiest to see)
  const order = [...groups.keys()].filter((i) => i >= 2 * n).concat([...groups.keys()].filter((i) => i < 2 * n));
  for (const g of order) {
    const group = groups[g];
    if (group.length !== n) continue;
    for (const bit of bits(n)) {
      if (group.some((c) => grid[c] && basic[c] === bit)) continue;
      const places = group.filter((c) => empty(c) && basic[c] & bit);
      if (places.length !== 1) continue;
      // (for each other empty cell, a group of its own holding the number)
      const others = group.filter((c) => empty(c) && c !== places[0]).map((c) => {
        const own = groupsOf[c].find((h) => h !== g && groups[h].some((d) => grid[d] === digitOf(bit)));
        return { cell: c, group: own, at: groups[own].find((d) => grid[d] === digitOf(bit)) };
      });
      return { rule: "place", cell: places[0], value: digitOf(bit), area: group, group: g, why: { others }, marked: others.map((o) => o.at) };
    }
  }
  for (let cell = 0; cell < cells; cell++) {
    if (!empty(cell) || !single(basic[cell])) continue;
    // (for each other number, a group of the cell's holding it)
    const out = [];
    for (let v = 1; v <= n; v++) {
      if (basic[cell] === 1 << (v - 1)) continue;
      const group = groupsOf[cell].find((h) => groups[h].some((d) => grid[d] === v));
      out.push({ value: v, group, at: groups[group].find((d) => grid[d] === v) });
    }
    return { rule: "single", cell, value: digitOf(basic[cell]), area: [], why: { out }, marked: [...new Set(out.map((o) => o.at))] };
  }
  for (const { cells: inCage, tuples, kind } of cages) {
    if (kind === "dot" || !inCage.some(empty)) continue;
    const masks = inCage.map(() => 0);
    const fits = tuples.filter((t) => t.every((d, i) => basic[inCage[i]] & (1 << (d - 1))));
    for (const t of fits) t.forEach((d, i) => (masks[i] |= 1 << (d - 1)));
    const i = inCage.findIndex((c, i) => empty(c) && single(masks[i]));
    if (i >= 0 && kind === "arithmetic") {
      // (an arithmetic clue between two cells: what the other cell can hold)
      const other = inCage[1 - i];
      return { rule: "arithmetic", cell: inCage[i], value: digitOf(masks[i]), area: inCage, why: { clue: cages.find((c) => c.cells === inCage).clue, other, otherCandidates: basic[other], candidates: basic[inCage[i]] } };
    }
    if (i >= 0) {
      return { rule: kind === "clue" ? "clue" : "cage", cell: inCage[i], value: digitOf(masks[i]), area: inCage, why: { fits, candidates: basic[inCage[i]] } };
    }
  }
  for (let cell = 0; cell < cells; cell++) {
    if (!empty(cell)) continue;
    let cands = basic[cell];
    const area = [];
    let [above, below] = [0, n + 1];
    for (const [a, b] of less) {
      // (a < b: a is less than b's largest candidate, and b more than a's smallest)
      if (a === cell) {
        below = Math.min(below, digitOf(basic[b]));
        cands &= (1 << (31 - Math.clz32(basic[b]))) - 1;
      } else if (b === cell) {
        above = Math.max(above, digitOf(basic[a] & -basic[a]));
        cands &= ~((basic[a] & -basic[a]) * 2 - 1);
      } else continue;
      area.push(a === cell ? b : a);
    }
    if (area.length && single(cands)) return { rule: "signs", cell, value: digitOf(cands), area, why: { above, below, candidates: basic[cell] } };
  }
  // (chains of signs: a cell is more than the smallest number at the far end of any chain of signs going down from
  // it, plus one for each step, and less than the largest at the far end of a chain going up, less one for each)
  if (less.length) {
    const low = basic.map((m) => digitOf(m & -m));
    const high = basic.map((m) => 32 - Math.clz32(m));
    const lowFrom = new Array(cells).fill(-1);
    const highFrom = new Array(cells).fill(-1);
    for (let round = 0, changed = true; changed && round < cells; round++) {
      changed = false;
      for (const [a, b] of less) {
        if (low[a] + 1 > low[b]) [low[b], lowFrom[b], changed] = [low[a] + 1, a, true];
        if (high[b] - 1 < high[a]) [high[a], highFrom[a], changed] = [high[b] - 1, b, true];
      }
    }
    // (the chain from a cell to its far end)
    const chain = (c, from) => {
      const path = [c];
      while (from[path.at(-1)] >= 0) path.push(from[path.at(-1)]);
      return path;
    };
    for (let cell = 0; cell < cells; cell++) {
      if (!empty(cell)) continue;
      let [above, below, down, up] = [0, n + 1, null, null];
      for (const [a, b] of less) {
        if (b === cell && low[a] > above) [above, down] = [low[a], a];
        if (a === cell && high[b] < below) [below, up] = [high[b], b];
      }
      const cands = basic[cell] & ((1 << (below - 1)) - 1) & ~((1 << above) - 1);
      if (!single(cands)) continue;
      const lower = down === null ? [] : chain(down, lowFrom);
      const upper = up === null ? [] : chain(up, highFrom);
      // (what the far ends could hold: the smallest for the chain going down, the largest for the one going up)
      const end = (path, bound) => (path.length ? { cell: path.at(-1), value: grid[path.at(-1)], bound: bound[path.at(-1)] } : null);
      return {
        rule: "chains", cell, value: digitOf(cands), area: [...lower, ...upper],
        why: { above, below, lower, upper, lowEnd: end(lower, low), highEnd: end(upper, high), candidates: basic[cell] },
        marked: [lower.at(-1), upper.at(-1)].filter((c) => c !== undefined && grid[c]),
      };
    }
  }
  // (the dots: each neighbour's candidates allow only the numbers next to them, or only those not next to them)
  const dots = cages.filter((cage) => cage.kind === "dot");
  for (let cell = 0; cell < cells; cell++) {
    if (!empty(cell) || !dots.length) continue;
    let cands = basic[cell];
    const area = [];
    const next = [];
    for (const { cells: [a, b], tuples } of dots) {
      if (a !== cell && b !== cell) continue;
      const [other, mine] = a === cell ? [b, 0] : [a, 1];
      let allowed = 0;
      for (const t of tuples) if (basic[other] & (1 << (t[1 - mine] - 1))) allowed |= 1 << (t[mine] - 1);
      if ((cands & allowed) !== cands) {
        area.push(other);
        next.push({ cell: other, allowed });
      }
      cands &= allowed;
    }
    if (area.length && single(cands)) return { rule: "dots", cell, value: digitOf(cands), area, why: { next, candidates: basic[cell] } };
  }
  // (a rule, such as a Capture piece, narrowing the numbers its cells can hold to one in an empty cell)
  for (const rule of rules) {
    const cands = basic.slice();
    if (rule.prune(cands) < 0) continue;
    const cell = rule.cells.find((c) => empty(c) && single(cands[c]));
    if (cell === undefined) continue;
    const value = digitOf(cands[cell]);
    // (for each other number the cell could hold, the counts the piece could make with it there)
    const counts = [];
    for (let v = 1; v <= n; v++) {
      if (v === value || !(basic[cell] & (1 << (v - 1)))) continue;
      const trial = basic.slice();
      trial[cell] = 1 << (v - 1);
      const [least, most, note = null] = rule.range?.(trial) ?? [null, null];
      counts.push({ value: v, least, most, note });
    }
    return { rule: rule.kind, cell, value, area: rule.cells, why: { piece: rule.cells[0], counts, candidates: basic[cell] } };
  }
  const settledAt = new Array(cells);
  const deep = solver(n, groups, cages, less, rules).candidates(grid, settledAt);
  if (deep) {
    // (of the cells settled, one settled soonest, as it takes the fewest steps to see, and of those the one with
    // fewest numbers left before)
    const settled = [...deep.keys()].filter((c) => empty(c) && single(deep[c]));
    if (settled.length) {
      const easier = (c, best) => settledAt[c] < settledAt[best] || (settledAt[c] === settledAt[best] && count(basic[c]) < count(basic[best]));
      const cell = settled.reduce((best, c) => (easier(c, best) ? c : best));
      return { rule: "steps", cell, value: digitOf(deep[cell]), area: [] };
    }
  }
  const left = deep || basic;
  const open = [...left.keys()].filter(empty);
  const cell = open.reduce((best, c) => (count(left[c]) < count(left[best]) ? c : best));
  return { rule: "none", cell, value: solution[cell], area: [] };
}

// How far hints the page explains, taken one after another from a grid, get (as for findHint): { stuck, left },
// with stuck the cell of the first hint needing "steps" or "none" (-1 if they solve the puzzle), and left how many
// cells are still empty there.
export function hintsRun(puzzle, grid) {
  const values = grid.slice();
  let left = values.filter((v) => !v).length;
  for (; left; left--) {
    const { rule, cell, value } = findHint(puzzle, values);
    if (rule === "steps" || rule === "none") return { stuck: cell, left };
    values[cell] = value;
  }
  return { stuck: -1, left: 0 };
}

// Whether hints the page explains solve a puzzle from a grid, one after another (see hintsRun).
export const hintsSolve = (puzzle, grid) => hintsRun(puzzle, grid).stuck < 0;
