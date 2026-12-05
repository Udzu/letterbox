import { test } from "node:test";
import assert from "node:assert/strict";
import { CHAIN_SIZES, generateChains, makeChains, touching } from "../src/squares/chains.js";
import { rowsAndColumns, solver } from "../src/squares/latin.js";
import { JIGSAW_SIZES, adjacent, generateJigsaw, joined, makeJigsaw } from "../src/squares/jigsaw.js";
import { straight } from "../src/squares/regions.js";
import { VARIANTS } from "../src/squares/variants.js";

const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

test("chains split the grid into winding paths of neighbours", () => {
  assert.ok(touching(5, 0, 6) && touching(5, 6, 0) && !touching(5, 0, 2) && !touching(5, 4, 5)); // (4 and 5 are on different rows)
  const random = seeded(5);
  for (const n of CHAIN_SIZES) {
    let chains = null;
    while (!chains) chains = makeChains(n, random);
    assert.equal(chains.length, n);
    assert.deepEqual(chains.flat().sort((a, b) => a - b), [...Array(n * n).keys()]);
    for (const chain of chains) {
      assert.equal(chain.length, n);
      chain.slice(1).forEach((cell, i) => assert.ok(touching(n, chain[i], cell)));
      const rows = new Set(chain.map((c) => Math.floor(c / n)));
      const columns = new Set(chain.map((c) => c % n));
      assert.ok(rows.size > 1 && columns.size > 1, "not straight along a row or column");
    }
  }
});

test("generated puzzles have one solution, filling rows, columns and chains", () => {
  const random = seeded(9);
  for (const n of [4, 5, 6, 7]) {
    for (const difficulty of ["easy", "medium", "hard"]) {
      const { chains, givens, solution } = generateChains(n, difficulty, random);
      const groups = [...rowsAndColumns(n), ...chains];
      for (const group of groups) assert.equal(new Set(group.map((c) => solution[c])).size, n);
      const s = solver(n, groups);
      assert.equal(s.solve(givens).count, 1, `${n} ${difficulty}`);
      if (difficulty !== "hard") assert.ok(s.singlesSolve(givens));
    }
  }
});

test("the Chain Sudoku tab draws its chains under round cells", () => {
  const stored = VARIANTS.chain.generate({ n: 5, difficulty: "easy" });
  assert.ok(VARIANTS.chain.valid(stored));
  const swapped = stored.chains.map((c) => c.slice());
  [swapped[0][0], swapped[0][4]] = [swapped[0][4], swapped[0][0]]; // (most likely no longer a path of neighbours)
  if (!swapped[0].slice(1).every((cell, i) => touching(5, swapped[0][i], cell))) assert.ok(!VARIANTS.chain.valid({ ...stored, chains: swapped }));
  const puzzle = VARIANTS.chain.layout(stored);
  assert.ok(puzzle.round);
  assert.equal((puzzle.under.match(/class="chain"/g) || []).length, 5);
  assert.equal(puzzle.groups.length, 15);
});

test("jigsaw regions are joined-up blobs, and the Sudoku tab can use them", () => {
  const random = seeded(7);
  for (const n of JIGSAW_SIZES) {
    let regions = null;
    while (!regions) regions = makeJigsaw(n, random);
    assert.equal(regions.length, n);
    assert.deepEqual(regions.flat().sort((a, b) => a - b), [...Array(n * n).keys()]);
    for (const region of regions) {
      assert.equal(region.length, n);
      assert.ok(joined(n, region));
      assert.ok(!straight(n, region));
    }
  }
  assert.ok(!joined(5, [0, 6]) && joined(5, [0, 1, 6]) && !adjacent(5, 4, 5));
  for (const n of [5, 6, 7]) {
    for (const difficulty of ["easy", "medium", "hard"]) {
      const { boxes, givens, solution } = generateJigsaw(n, difficulty, random);
      const groups = [...rowsAndColumns(n), ...boxes];
      for (const group of groups) assert.equal(new Set(group.map((c) => solution[c])).size, n);
      const s = solver(n, groups);
      assert.equal(s.solve(givens).count, 1, `${n} ${difficulty}`);
      if (difficulty !== "hard") assert.ok(s.singlesSolve(givens));
    }
  }
  const stored = VARIANTS.sudoku.generate({ n: 7, difficulty: "easy", jigsaw: true });
  assert.ok(VARIANTS.sudoku.valid(stored));
  assert.ok(!VARIANTS.sudoku.valid({ ...stored, boxes: stored.boxes.slice(1) }));
  assert.ok(!VARIANTS.sudoku.valid({ ...VARIANTS.sudoku.generate({ n: 4, difficulty: "easy" }), n: 5 }));
  const puzzle = VARIANTS.sudoku.layout(stored);
  assert.equal(puzzle.groups.length, 21);
  assert.match(VARIANTS.sudoku.details(stored), /7 × 7 jigsaw/);
  assert.deepEqual(VARIANTS.sudoku.sizesFor({ jigsaw: false }), [4, 6, 8, 9]);
});
