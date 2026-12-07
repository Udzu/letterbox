// Hints: the next step a person could take towards solving a puzzle, found from the numbers in the grid (and not
// from any marks). The steps are tried from the simplest:
// - "place": a number with only one place left in a group (a row, column, box and so on), not counting the
//   cells where its row, column or other groups already have it;
// - "single": a cell with only one number left, the others all being in its groups;
// - "cage": a cell of a cage where only one number lets the cage make its target (Calcudoku), or "clue", of a row
//   or column where only one number fits the clues at its ends (Skyscrapers: cages of kind "clue");
// - "signs": a cell where the signs next to it leave only one number (Futoshiki), or "dots", where the dots (and
//   missing dots) between it and its neighbours do (Renzoku: cages of kind "dot");
// - "capture": a cell where a ChesuDoku Capture piece's count leaves only one number (rules of kind "capture");
// - "steps": a cell with only one number left once all those rules have been used over and over (the one
//   settled soonest);
// - "none": no step those rules find, so just a cell with as few numbers left as any, to fill in.
// A hint is { rule, cell, value, area }, with area the cells the reasoning is about (a group, cage or signs) and,
// for "place", group the index of the group.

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
      if (places.length === 1) return { rule: "place", cell: places[0], value: digitOf(bit), area: group, group: g };
    }
  }
  for (let cell = 0; cell < cells; cell++) {
    if (empty(cell) && single(basic[cell])) return { rule: "single", cell, value: digitOf(basic[cell]), area: [] };
  }
  for (const { cells: inCage, tuples, kind } of cages) {
    if (kind === "dot" || !inCage.some(empty)) continue;
    const masks = inCage.map(() => 0);
    for (const t of tuples) {
      if (t.every((d, i) => basic[inCage[i]] & (1 << (d - 1)))) t.forEach((d, i) => (masks[i] |= 1 << (d - 1)));
    }
    const i = inCage.findIndex((c, i) => empty(c) && single(masks[i]));
    if (i >= 0) return { rule: kind === "clue" ? "clue" : "cage", cell: inCage[i], value: digitOf(masks[i]), area: inCage };
  }
  for (let cell = 0; cell < cells; cell++) {
    if (!empty(cell)) continue;
    let cands = basic[cell];
    const area = [];
    for (const [a, b] of less) {
      // (a < b: a is less than b's largest candidate, and b more than a's smallest)
      if (a === cell) cands &= (1 << (31 - Math.clz32(basic[b]))) - 1;
      else if (b === cell) cands &= ~((basic[a] & -basic[a]) * 2 - 1);
      else continue;
      area.push(a === cell ? b : a);
    }
    if (area.length && single(cands)) return { rule: "signs", cell, value: digitOf(cands), area };
  }
  // (the dots: each neighbour's candidates allow only the numbers next to them, or only those not next to them)
  const dots = cages.filter((cage) => cage.kind === "dot");
  for (let cell = 0; cell < cells; cell++) {
    if (!empty(cell) || !dots.length) continue;
    let cands = basic[cell];
    const area = [];
    for (const { cells: [a, b], tuples } of dots) {
      if (a !== cell && b !== cell) continue;
      const [other, mine] = a === cell ? [b, 0] : [a, 1];
      let allowed = 0;
      for (const t of tuples) if (basic[other] & (1 << (t[1 - mine] - 1))) allowed |= 1 << (t[mine] - 1);
      if ((cands & allowed) !== cands) area.push(other);
      cands &= allowed;
    }
    if (area.length && single(cands)) return { rule: "dots", cell, value: digitOf(cands), area };
  }
  // (a rule, such as a Capture piece, narrowing the numbers its cells can hold to one in an empty cell)
  for (const rule of rules) {
    const cands = basic.slice();
    if (rule.prune(cands) < 0) continue;
    const cell = rule.cells.find((c) => empty(c) && single(cands[c]));
    if (cell !== undefined) return { rule: rule.kind, cell, value: digitOf(cands[cell]), area: rule.cells };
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
