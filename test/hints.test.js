import { test } from "node:test";
import assert from "node:assert/strict";
import { findHint } from "../src/squares/hints.js";
import { rowsAndColumns, sudokuGroups } from "../src/squares/latin.js";
import { VARIANTS } from "../src/squares/variants.js";

const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

test("hints find the simplest step first", () => {
  // a 4 × 4 Sudoku: 1 2 3 4 / 3 4 1 2 / 2 1 4 3 / 4 3 2 1
  const solution = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
  const puzzle = { n: 4, groups: sudokuGroups(4), solution };
  // the top row missing only its last number: 4 has one place left in the top right box
  const grid = solution.slice();
  grid[3] = 0;
  assert.deepEqual(findHint(puzzle, grid), { rule: "place", cell: 3, value: 4, area: [2, 3, 6, 7], group: 9 });
  // with rows and columns only, a cell whose row and column hold every other number
  const latin = { n: 3, groups: rowsAndColumns(3), solution: [1, 2, 3, 2, 3, 1, 3, 1, 2] };
  assert.equal(findHint(latin, [0, 2, 0, 0, 0, 0, 3, 0, 0]).rule, "place"); // (3 can only go in cell 2 of the top row)
  // (groups smaller than n give no places, so only a single: cell 0 can't be 2 or 3)
  assert.deepEqual(findHint({ ...latin, groups: [[0, 1], [0, 2]] }, [0, 2, 3, 0, 0, 0, 0, 0, 0]), { rule: "single", cell: 0, value: 1, area: [] });
  // a cage of two cells making 3 by + in a row of a 3 × 3 grid can only be 1 and 2; with 2 in the column of the first
  const cages = [{ cells: [0, 1], tuples: [[1, 2], [2, 1]] }];
  const hint = findHint({ ...latin, cages }, [0, 0, 0, 2, 0, 0, 0, 0, 0]);
  assert.deepEqual([hint.rule, hint.cell, hint.value], ["cage", 0, 1]);
  const signs = findHint({ ...latin, less: [[1, 0]] }, [0, 0, 0, 0, 0, 0, 2, 0, 0]); // 0 > 1 and 2 below 0: 0 is 3
  assert.deepEqual([signs.rule, signs.cell, signs.value], ["signs", 0, 3]);
});

test("hints always give a right number, and lead to the solution", () => {
  const random = seeded(4);
  for (const [kind, settings] of [["sudoku", { n: 9, difficulty: "hard" }], ["sudoku", { n: 7, difficulty: "hard", jigsaw: true }],
    ["chain", { n: 7, difficulty: "hard" }], ["calcudoku", { n: 6, difficulty: "hard" }], ["futoshiki", { n: 6, difficulty: "hard" }],
    ["renzoku", { n: 7, difficulty: "hard" }], ["renzoku", { n: 7, difficulty: "hard", kropki: true }]]) {
    const variant = VARIANTS[kind];
    const puzzle = variant.layout(variant.generate(settings));
    const grid = puzzle.givens.slice();
    // (some numbers filled in at random first, to start from partway through)
    grid.forEach((v, c) => !v && random() < 0.2 && (grid[c] = puzzle.solution[c]));
    const rules = new Set();
    while (grid.includes(0)) {
      const hint = findHint({ ...puzzle, ...variant.logic?.(puzzle) }, grid);
      assert.equal(grid[hint.cell], 0);
      assert.equal(hint.value, puzzle.solution[hint.cell], `${kind} ${hint.rule}`);
      grid[hint.cell] = hint.value;
      rules.add(hint.rule);
    }
    assert.ok(rules.has("place") || rules.has("single"), kind);
  }
});
