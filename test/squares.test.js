import { test } from "node:test";
import assert from "node:assert/strict";
import { DIFFICULTIES, SUDOKU_BOXES, clashes, generate, rowsAndColumns, solver, sudokuBoxes, sudokuGroups } from "../src/squares/latin.js";
import { VARIANTS } from "../src/squares/variants.js";

// a seeded random number generator, so the tests are repeatable
const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const grid = (text) => [...text.replace(/\s/g, "")].map((ch) => (ch === "." ? 0 : Number(ch)));

// a valid filled grid: every group holds 1 to n once
const isSolution = (n, groups, g) => groups.every((group) => new Set(group.map((c) => g[c])).size === n) && g.every((v) => v >= 1 && v <= n);

test("the groups of each size of Sudoku", () => {
  for (const n of Object.keys(SUDOKU_BOXES).map(Number)) {
    const groups = sudokuGroups(n);
    assert.equal(groups.length, 3 * n);
    for (const group of groups) assert.equal(group.length, n);
    // each box is a w × h rectangle, and the boxes cover the grid
    assert.deepEqual(sudokuBoxes(n).flat().sort((a, b) => a - b), [...Array(n * n).keys()]);
  }
  assert.deepEqual(sudokuBoxes(6)[1], [3, 4, 5, 9, 10, 11]); // boxes 3 wide and 2 high
  assert.deepEqual(rowsAndColumns(2), [[0, 1], [2, 3], [0, 2], [1, 3]]);
});

test("the solver solves a known puzzle and counts solutions", () => {
  const { solve, singlesSolve, unique } = solver(9, sudokuGroups(9));
  const puzzle = grid(`
    53..7.... 6..195... .98....6. 8...6...3 4..8.3..1 7...2...6 .6....28. ...419..5 ....8..79`);
  const { count, solution } = solve(puzzle);
  assert.equal(count, 1);
  assert.equal(solution.join(""), "534678912672195348198342567859761423426853791713924856961537284287419635345286179");
  assert.ok(singlesSolve(puzzle));
  assert.ok(unique(puzzle));
  // the "hardest" puzzle (Arto Inkala's) needs more than singles
  const hard = grid("8.......... 36......7..9.2...5...7.......457.....1...3...1....68..85...1..9....4..");
  assert.equal(solve(hard).count, 1);
  assert.equal(singlesSolve(hard), false);
  // an empty grid has many solutions, and a contradiction none
  assert.equal(solve(new Array(81).fill(0)).count, 2);
  const broken = puzzle.slice();
  broken[2] = 5; // a second 5 in the top row
  assert.equal(solve(broken).count, 0);
});

test("generated puzzles have one solution, symmetric givens, and suit their difficulty", () => {
  const random = seeded(42);
  for (const n of Object.keys(SUDOKU_BOXES).map(Number)) {
    const groups = sudokuGroups(n);
    const { solve, singlesSolve } = solver(n, groups);
    for (const difficulty of DIFFICULTIES) {
      const { givens, solution } = generate(n, groups, difficulty, random);
      assert.ok(isSolution(n, groups, solution), `${n} ${difficulty}`);
      const result = solve(givens);
      assert.equal(result.count, 1);
      assert.deepEqual(result.solution, solution);
      givens.forEach((g, c) => {
        if (g) assert.equal(g, solution[c]);
        assert.equal(!g, !givens[n * n - 1 - c]); // symmetric under a half turn
      });
      const count = givens.filter(Boolean).length;
      if (difficulty === "easy") assert.ok(count >= n * n * 0.45, `${n} easy: ${count}`);
      if (difficulty !== "hard") assert.ok(singlesSolve(givens));
    }
  }
  // a 9 × 9 hard puzzle needs more than singles
  assert.equal(solver(9, sudokuGroups(9)).singlesSolve(generate(9, sudokuGroups(9), "hard", seeded(7)).givens), false);
});

test("clashes find numbers repeated in a group", () => {
  const values = new Array(16).fill(0);
  values[0] = 1;
  values[3] = 1; // the same row
  values[5] = 1; // the same box as cell 0
  values[10] = 2;
  assert.deepEqual([...clashes(values, sudokuGroups(4))].sort((a, b) => a - b), [0, 3, 5]);
});

test("each option can be read back from the puzzles it makes (for saying what the next puzzle will be)", () => {
  for (const [kind, variant] of Object.entries(VARIANTS)) {
    for (const { key, choices, of } of variant.options || []) {
      for (const value of choices ? choices.map(([v]) => v) : [false, true]) {
        const settings = { n: (variant.sizesFor?.({ [key]: value }) ?? variant.sizes)[0], difficulty: "easy", [key]: value };
        const stored = variant.generate(settings);
        assert.equal(of ? of(stored) : (stored[key] ?? (choices ? choices[0][0] : false)), value, `${kind} ${key}`);
      }
    }
  }
});
