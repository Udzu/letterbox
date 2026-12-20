import { test } from "node:test";
import assert from "node:assert/strict";
import { CALCUDOKU_SIZES, cageMet, cageTuples, clue, generateCalcudoku, makes } from "../src/squares/calcudoku.js";
import { rowsAndColumns, solver } from "../src/squares/latin.js";
import { hintsSolve } from "../src/squares/hints.js";
import { VARIANTS } from "../src/squares/variants.js";

const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

test("operations make their targets", () => {
  assert.ok(makes("+", [1, 2, 3], 6));
  assert.ok(makes("×", [2, 3, 4], 24));
  assert.ok(makes("−", [2, 5], 3) && makes("−", [5, 2], 3));
  assert.ok(makes("÷", [2, 6], 3) && makes("÷", [6, 2], 3));
  assert.ok(!makes("÷", [4, 6], 1) && !makes("−", [1, 2, 3], 0));
  assert.ok(makes("=", [4], 4));
  // hidden operations: any that suits the cage's size
  assert.ok(cageMet({ cells: [0, 1], op: "+", target: 3 }, [1, 4], true)); // 4 − 1
  assert.ok(!cageMet({ cells: [0, 1], op: "+", target: 3 }, [1, 4], false));
  assert.ok(!cageMet({ cells: [0, 1, 2], op: "+", target: 1 }, [3, 2, 1], true)); // no − for three cells
  assert.equal(clue({ cells: [0, 1], op: "×", target: 12 }), "12×");
  assert.equal(clue({ cells: [0, 1], op: "×", target: 12 }, true), "12");
  assert.equal(clue({ cells: [5], op: "=", target: 2 }), "2");
});

test("a cage's fillings keep numbers in a row or column different", () => {
  // cells 0 and 1 share a row on a 4 × 4 grid; 0 and 5 share neither
  assert.deepEqual(cageTuples(4, { cells: [0, 1], op: "+", target: 4 }), [[1, 3], [3, 1]]);
  assert.deepEqual(cageTuples(4, { cells: [0, 5], op: "+", target: 4 }), [[1, 3], [2, 2], [3, 1]]);
  // an L of three cells, where 0 and 5 may match
  assert.ok(cageTuples(4, { cells: [0, 1, 5], op: "×", target: 4 }).some((t) => t[0] === t[2]));
});

test("generated puzzles have one solution and cages that cover the grid", () => {
  const random = seeded(11);
  for (const n of CALCUDOKU_SIZES.filter((n) => n <= 7)) {
    for (const difficulty of ["easy", "medium", "hard"]) {
      for (const hidden of [false, true]) {
        const { cages, solution } = generateCalcudoku(n, difficulty, { hidden, random, time: 60000 });
        const cells = cages.flatMap((cage) => cage.cells).sort((a, b) => a - b);
        assert.deepEqual(cells, [...Array(n * n).keys()], `${n} ${difficulty}`);
        for (const cage of cages) assert.ok(cageMet(cage, cage.cells.map((c) => solution[c])));
        if (difficulty !== "easy") assert.ok(cages.every((cage) => cage.cells.length > 1), `${n} ${difficulty}: no single cells`);
        const check = solver(n, rowsAndColumns(n), cages.map((cage) => ({ cells: cage.cells, tuples: cageTuples(n, cage, hidden) })));
        const result = check.solve(new Array(n * n).fill(0));
        assert.equal(result.count, 1, `${n} ${difficulty} ${hidden}`);
        assert.deepEqual(result.solution, solution);
        if (difficulty !== "hard") assert.ok(check.singlesSolve(new Array(n * n).fill(0)), `${n} ${difficulty} ${hidden}`);
        // (easy and medium: hints solve it, from the cages of one cell)
        const start = new Array(n * n).fill(0);
        for (const cage of cages) if (cage.cells.length === 1) start[cage.cells[0]] = cage.target;
        const puzzle = { n, groups: rowsAndColumns(n), cages: cages.map((cage) => ({ cells: cage.cells, tuples: cageTuples(n, cage, hidden) })), solution };
        if (difficulty !== "hard") assert.ok(hintsSolve(puzzle, start), `${n} ${difficulty} ${hidden} needs a step hints don't explain`);
      }
    }
  }
});

test("the Calcudoku tab lays out cages and finds broken ones", () => {
  const stored = VARIANTS.calcudoku.generate({ n: 4, difficulty: "medium" });
  assert.ok(VARIANTS.calcudoku.valid(stored));
  assert.ok(!VARIANTS.calcudoku.valid({ ...stored, cages: stored.cages.slice(1) })); // cells left out
  const puzzle = VARIANTS.calcudoku.layout(stored);
  assert.equal(Object.keys(puzzle.labels).length, stored.cages.filter((c) => c.cells.length > 1).length);
  // cages of one cell are given, with no clue
  const easy = VARIANTS.calcudoku.generate({ n: 6, difficulty: "easy" });
  const singles = easy.cages.filter((c) => c.cells.length === 1);
  assert.deepEqual(easy.givens.map((g, c) => (g ? c : -1)).filter((c) => c >= 0), singles.map((c) => c.cells[0]).sort((a, b) => a - b));
  for (const cage of singles) assert.equal(easy.givens[cage.cells[0]], cage.target);
  assert.deepEqual(puzzle.broken(stored.solution), []);
  const wrong = stored.solution.slice();
  const cage = stored.cages.find((c) => c.op === "+" || c.op === "×"); // (changing one number always breaks these)
  wrong[cage.cells[0]] = (wrong[cage.cells[0]] % 4) + 1;
  assert.deepEqual(puzzle.broken(wrong).sort(), cage.cells.slice().sort());
  assert.deepEqual(puzzle.broken(new Array(16).fill(0)), []); // (empty cages aren't broken)
  assert.ok(VARIANTS.sudoku.valid(VARIANTS.sudoku.generate({ n: 4, difficulty: "easy" })));
});
