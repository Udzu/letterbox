import { test } from "node:test";
import assert from "node:assert/strict";
import { FUTOSHIKI_SIZES, generateFutoshiki } from "../src/squares/futoshiki.js";
import { rowsAndColumns, solver } from "../src/squares/latin.js";
import { VARIANTS } from "../src/squares/variants.js";

const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

test("signs narrow the candidates", () => {
  // on a 3 × 3 grid, 0 < 1 < 2 along the top row settles it as 1 2 3
  const s = solver(3, rowsAndColumns(3), [], [[0, 1], [1, 2]]);
  assert.ok(s.singlesSolve([0, 0, 0, 0, 0, 0, 0, 0, 0]) === false); // (the rest of the grid isn't settled)
  const { count, solutions } = s.solve(new Array(9).fill(0), { limit: 10 });
  assert.equal(count, 2);
  for (const g of solutions) assert.deepEqual(g.slice(0, 3), [1, 2, 3]);
  // contradictory signs: no solution
  assert.equal(solver(3, rowsAndColumns(3), [], [[0, 1], [1, 0]]).solve(new Array(9).fill(0)).count, 0);
});

test("generated puzzles have one solution, and signs that hold", () => {
  const random = seeded(3);
  for (const n of FUTOSHIKI_SIZES.filter((n) => n <= 7)) {
    for (const difficulty of ["easy", "medium", "hard"]) {
      const { givens, less, solution } = generateFutoshiki(n, difficulty, { random });
      for (const [a, b] of less) {
        assert.ok(solution[a] < solution[b]);
        assert.ok([1, n].includes(Math.abs(a - b)), "neighbours");
      }
      givens.forEach((g, c) => g && assert.equal(g, solution[c]));
      const s = solver(n, rowsAndColumns(n), [], less);
      const result = s.solve(givens);
      assert.equal(result.count, 1, `${n} ${difficulty}`);
      assert.deepEqual(result.solution, solution);
      if (difficulty !== "hard") assert.ok(s.singlesSolve(givens), `${n} ${difficulty}`);
      if (difficulty === "easy") assert.ok(givens.filter(Boolean).length + less.length >= n * n * 0.6);
    }
  }
});

test("the Futoshiki tab draws its signs and finds broken ones", () => {
  const stored = VARIANTS.futoshiki.generate({ n: 5, difficulty: "medium" });
  assert.ok(VARIANTS.futoshiki.valid(stored));
  assert.ok(!VARIANTS.futoshiki.valid({ ...stored, less: [[0, 7]] })); // not neighbours
  const puzzle = VARIANTS.futoshiki.layout(stored);
  assert.equal((puzzle.marks.match(/class="sign"/g) || []).length, stored.less.length);
  assert.deepEqual(puzzle.broken(stored.solution), []);
  const [a, b] = stored.less[0];
  const values = new Array(25).fill(0);
  values[a] = 4;
  values[b] = 2;
  assert.deepEqual(puzzle.broken(values), [a, b]);
});
