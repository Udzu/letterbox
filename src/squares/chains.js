// Chain Sudoku: an n × n Latin square whose cells are also split into n chains of n cells, each holding 1 to n
// once. Each step along a chain goes to a neighbouring cell, sideways, up or down, or diagonally. A chain is an
// array of its cells in order along it.

import { generateWithGroups, splitGrid } from "./regions.js";

export const CHAIN_SIZES = [4, 5, 6, 7, 8, 9];

// Whether two cells of an n × n grid are neighbours (diagonally too).
export const touching = (n, a, b) => a !== b && Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1 && Math.abs((a % n) - (b % n)) <= 1;

// Split an n × n grid at random into n chains of n cells, or null if it gets stuck (which is rare). Each chain
// wanders from its last cell through free neighbours (see splitGrid in regions.js).
export function makeChains(n, random = Math.random) {
  const near = Array.from({ length: n * n }, (_, a) => [...Array(n * n).keys()].filter((b) => touching(n, a, b)));
  return splitGrid(n, near, (chain, free) => near[chain.at(-1)].filter((b) => free[b]), random);
}

// A new puzzle: { chains, givens, solution }, with a single solution.
export function generateChains(n, difficulty = "medium", random = Math.random) {
  const { groups, ...rest } = generateWithGroups(n, makeChains, difficulty, random);
  return { chains: groups, ...rest };
}
