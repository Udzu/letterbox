import { test } from "node:test";
import assert from "node:assert/strict";
import { FUTOSHIKI_SIZES, brokenClues, clueCages, clueText, fitsClue, generateFutoshiki } from "../src/squares/futoshiki.js";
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
      const { givens, less, solution } = generateFutoshiki(n, difficulty, { random, time: 60000 });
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

test("arithmetic clues: generated puzzles have one solution, clues that hold, and a mix of both kinds", () => {
  const random = seeded(5);
  for (const clues of ["mixed", "arithmetic"]) {
    for (const n of [4, 5, 6]) {
      for (const difficulty of ["easy", "medium", "hard"]) {
        const { givens, less, arithmetic, solution } = generateFutoshiki(n, difficulty, { random, clues, time: 60000 });
        if (clues === "arithmetic") assert.equal(less.length, 0);
        for (const c of arithmetic) {
          assert.ok(fitsClue(c, solution[c.cells[0]], solution[c.cells[1]]), `${c.op}${c.k}`);
          assert.ok(c.op === "+" ? c.k >= 1 : c.op === "|" ? c.k === undefined : c.k >= 2);
        }
        const s = solver(n, rowsAndColumns(n), clueCages(n, arithmetic), less);
        const result = s.solve(givens);
        assert.equal(result.count, 1, `${clues} ${n} ${difficulty}`);
        assert.deepEqual(result.solution, solution);
        if (difficulty !== "hard") assert.ok(s.singlesSolve(givens));
      }
    }
  }
  assert.ok(fitsClue({ op: "+", k: 3 }, 5, 2) && fitsClue({ op: "+", k: 3 }, 2, 5) && !fitsClue({ op: "+", k: 3 }, 2, 4));
  assert.ok(fitsClue({ op: "×", k: 3 }, 2, 6) && fitsClue({ op: "×", k: 3 }, 6, 2) && !fitsClue({ op: "×", k: 2 }, 2, 6));
  // ×?: one a multiple of the other (anything with 1), but not the same number
  assert.ok(fitsClue({ op: "|" }, 1, 5) && fitsClue({ op: "|" }, 6, 3) && !fitsClue({ op: "|" }, 4, 6) && !fitsClue({ op: "|" }, 2, 2));
  assert.deepEqual([{ op: "+", k: 3 }, { op: "×", k: 2 }, { op: "|" }].map(clueText), ["±3", "×2", "×?"]);
  assert.deepEqual(brokenClues([{ cells: [0, 1], op: "×", k: 2 }], [2, 5]), [0, 1]);
  assert.deepEqual(brokenClues([{ cells: [0, 1], op: "×", k: 2 }], [2, 0]), []);
});

test("the Futoshiki tab's clue menu: rules, drawing and stored puzzles", () => {
  const v = VARIANTS.futoshiki;
  const signs = v.generate({ n: 5, difficulty: "medium" });
  assert.equal(signs.clues, undefined); // (signs alone are stored as before)
  assert.equal(v.options[0].of(signs), "signs");
  const mixed = v.generate({ n: 5, difficulty: "medium", clues: "mixed" });
  assert.ok(v.valid(mixed));
  assert.equal(v.options[0].of(mixed), "mixed");
  assert.match(v.rules(mixed), /smaller number, ±k .* differ by k, ×k that one is k times the other, and ×\? that one is a multiple of the other\.$/);
  assert.ok(v.valid({ ...mixed, arithmetic: [{ cells: [0, 1], op: "|" }] }));
  assert.ok(!v.valid({ ...mixed, arithmetic: [{ cells: [0, 1], op: "|", k: 2 }] }));
  assert.ok(!v.valid({ ...mixed, arithmetic: [{ cells: [0, 1], op: "×", k: 1 }] }));
  assert.ok(!v.valid({ ...signs, arithmetic: [] })); // (clues without the setting)
  const puzzle = v.layout(mixed);
  assert.equal((puzzle.marks.match(/class="edge-text"/g) || []).length, mixed.arithmetic.length);
  assert.match(puzzle.marks, /[±×]\d/);
  assert.deepEqual(puzzle.broken(mixed.solution), []);
});
