// Splitting an n × n grid at random into n groups of n cells (Chain Sudoku's chains, Jigsaw Sudoku's regions), each
// of which, with the rows and columns, holds 1 to n once.

import { generate, rowsAndColumns, shuffle, solver } from "./latin.js";

// Whether a group of cells lies along one row or one column (so adds nothing to the rows and columns).
export const straight = (n, group) => group.every((c) => Math.floor(c / n) === Math.floor(group[0] / n))
  || group.every((c) => c % n === group[0] % n);

// Split the grid at random into n groups of n cells, or null if it gets stuck (which is rare). near[cell] lists the
// cells that count as its neighbours, and nextCells(group, free) the free cells a growing group may take next (in
// any order: they're shuffled). Each group starts at the first free cell (in reading order) and grows, backing up
// when it can't go on, and is only kept if it isn't straight and the cells left over can still be split up: every
// patch of free cells (of neighbours) must hold a whole number of groups.
export function splitGrid(n, near, nextCells, random = Math.random) {
  const free = new Array(n * n).fill(true);
  const groups = [];
  let budget = 20000; // steps before giving up

  function splittable() {
    const seen = new Array(n * n).fill(false);
    for (let start = 0; start < n * n; start++) {
      if (!free[start] || seen[start]) continue;
      let size = 0;
      const stack = [start];
      seen[start] = true;
      while (stack.length) {
        const cell = stack.pop();
        size++;
        for (const b of near[cell]) {
          if (!free[b] || seen[b]) continue;
          seen[b] = true;
          stack.push(b);
        }
      }
      if (size % n) return false;
    }
    return true;
  }

  function grow(group) {
    if (--budget < 0) return false;
    if (group.length === n) {
      if (straight(n, group) || !splittable()) return false;
      groups.push(group.slice());
      if (groups.length === n) return true;
      const start = free.indexOf(true);
      free[start] = false;
      if (grow([start])) return true;
      free[start] = true;
      groups.pop();
      return false;
    }
    for (const next of shuffle(nextCells(group, free), random)) {
      free[next] = false;
      group.push(next);
      if (grow(group)) return true;
      group.pop();
      free[next] = true;
    }
    return false;
  }

  free[0] = false;
  return grow([0]) ? groups : null;
}

// Groups from make() that some grid fits, along with the rows, columns and any extra groups (such as diagonals).
// Groups that no grid fits are thrown away for new ones.
export function fitGroups(n, make, extra = [], random = Math.random) {
  for (;;) {
    const groups = make(n, random);
    if (!groups) continue;
    const { count, gaveUp } = solver(n, [...rowsAndColumns(n), ...groups, ...extra]).solve(new Array(n * n).fill(0), { limit: 1, steps: 5000 });
    if (count === 1 && !gaveUp) return groups;
  }
}

// A new puzzle: { groups, givens, solution }, with a single solution, made as for Sudoku (see generate in latin.js)
// with the groups from make() in place of boxes.
export function generateWithGroups(n, make, difficulty = "medium", random = Math.random) {
  const groups = fitGroups(n, make, [], random);
  return { groups, ...generate(n, [...rowsAndColumns(n), ...groups], difficulty, random) };
}
