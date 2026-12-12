import { test } from "node:test";
import assert from "node:assert/strict";
import { findHint } from "../src/squares/hints.js";
import { explainHint } from "../src/squares/hint-text.js";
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
  assert.deepEqual(findHint(puzzle, grid), { rule: "place", cell: 3, value: 4, area: [2, 3, 6, 7], group: 9, why: { others: [] }, marked: [] });
  // with rows and columns only, a cell whose row and column hold every other number
  const latin = { n: 3, groups: rowsAndColumns(3), solution: [1, 2, 3, 2, 3, 1, 3, 1, 2] };
  assert.equal(findHint(latin, [0, 2, 0, 0, 0, 0, 3, 0, 0]).rule, "place"); // (3 can only go in cell 2 of the top row)
  // (groups smaller than n give no places, so only a single: cell 0 can't be 2 or 3)
  const single = findHint({ ...latin, groups: [[0, 1], [0, 2]] }, [0, 2, 3, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([single.rule, single.cell, single.value, single.area], ["single", 0, 1, []]);
  assert.deepEqual(single.why.out, [{ value: 2, group: 0, at: 1 }, { value: 3, group: 1, at: 2 }]);
  assert.deepEqual(single.marked, [1, 2]);
  // a cage of two cells making 3 by + in a row of a 3 × 3 grid can only be 1 and 2; with 2 in the column of the first
  const cages = [{ cells: [0, 1], tuples: [[1, 2], [2, 1]] }];
  const hint = findHint({ ...latin, cages }, [0, 0, 0, 2, 0, 0, 0, 0, 0]);
  assert.deepEqual([hint.rule, hint.cell, hint.value], ["cage", 0, 1]);
  const signs = findHint({ ...latin, less: [[1, 0]] }, [0, 0, 0, 0, 0, 0, 2, 0, 0]); // 0 > 1 and 2 below 0: 0 is 3
  assert.deepEqual([signs.rule, signs.cell, signs.value], ["signs", 0, 3]);
  // a row of a 4 × 4 grid going up all the way (0 < 1 < 2 < 3): no one sign settles a cell, but the chain puts 1 first
  const four = { n: 4, groups: rowsAndColumns(4), groupNames: [..."rrrrcccc"].map((k) => (k === "r" ? "row" : "column")) };
  const chains = findHint({ ...four, less: [[0, 1], [1, 2], [2, 3]] }, new Array(16).fill(0));
  assert.deepEqual([chains.rule, chains.cell, chains.value, chains.area], ["chains", 0, 1, [1, 2, 3]]);
  assert.equal(explainHint(chains, four), "A chain of 3 signs goes up from it to row 1, column 4, so it's less than 2, leaving only 1.");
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

test("hints say why, once their number is filled in", () => {
  const n = 4;
  const solution = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
  const latin = { n, groups: rowsAndColumns(n), groupNames: [..."rrrr"].map(() => "row").concat([..."cccc"].map(() => "column")), solution };
  // 4 in the top row: columns 2 and 3 (rows 2 and 3 holding their 4s) rule those cells out, and the last is filled
  const grid = [0, 0, 0, 0, 0, 4, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0];
  grid[0] = 1;
  const place = findHint(latin, grid);
  assert.equal(place.rule, "place");
  assert.match(explainHint(place, latin), /^4 can only go here in this row: columns 2 and 3 already have a 4\.$/);
  assert.deepEqual(place.marked.sort((a, b) => a - b), [5, 10]);
  // the last empty cell of a row
  const last = findHint(latin, [1, 2, 3, 0, ...new Array(12).fill(0)]);
  assert.equal(explainHint(last, latin), "4 goes here: it's the last empty cell in this row.");
  // a single: its row and column hold the rest
  // (a single, as findHint gives it: 2 in its row, 3 and 4 in its column)
  const single = { rule: "single", cell: 0, value: 1, area: [], why: { out: [{ value: 2, group: 0, at: 1 }, { value: 3, group: 4, at: 4 }, { value: 4, group: 4, at: 8 }] } };
  assert.equal(explainHint(single, latin), "1 is the only number left here: its row has 2 and its column has 3 and 4.");
  assert.equal(explainHint({ rule: "steps", cell: 0, value: 1, area: [] }, latin), null);
});

test("every hint's explanation reads as a sentence", () => {
  const random = seeded(9);
  for (const [kind, settings] of [["sudoku", { n: 6, difficulty: "medium", killer: true }], ["sudoku", { n: 6, difficulty: "medium", x: true }],
    ["chain", { n: 6, difficulty: "medium" }], ["calcudoku", { n: 5, difficulty: "medium" }], ["futoshiki", { n: 5, difficulty: "medium" }],
    ["renzoku", { n: 6, difficulty: "medium", kropki: true }], ["skyscrapers", { n: 5, difficulty: "medium" }],
    ["chesudoku", { n: 6, difficulty: "medium", rules: "mixed" }], ["chesudoku", { n: 6, difficulty: "medium", rules: "capture" }], ["relations", { n: 6, difficulty: "medium" }]]) {
    const variant = VARIANTS[kind];
    const stored = variant.generate(settings);
    const puzzle = variant.layout(stored);
    const grid = puzzle.givens.slice();
    grid.forEach((v, c) => !v && random() < 0.1 && (grid[c] = puzzle.solution[c]));
    while (grid.includes(0)) {
      const hint = findHint({ ...puzzle, ...variant.logic?.(stored) }, grid);
      const text = explainHint(hint, puzzle);
      if (text !== null) {
        assert.match(text, /^[A-Z0-9][^]*[^ ,:]\.$/, `${kind} ${hint.rule}: ${text}`);
        assert.doesNotMatch(text, /undefined|NaN|null|Infinity|: \.|  /, `${kind} ${hint.rule}: ${text}`);
      }
      for (const c of hint.marked || []) assert.ok(grid[c], "marked cells hold numbers");
      grid[hint.cell] = hint.value;
    }
  }
});
