import { test } from "node:test";
import assert from "node:assert/strict";
import { RENZOKU_SIZES, brokenDots, dotCages, dotsOf, generateRenzoku, neighbours } from "../src/squares/renzoku.js";
import { findHint, hintsSolve } from "../src/squares/hints.js";
import { rowsAndColumns, solver } from "../src/squares/latin.js";
import { VARIANTS } from "../src/squares/variants.js";

const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

test("dots, and missing dots, narrow the candidates", () => {
  // 3 × 3: 1 2 3 / 2 3 1 / 3 1 2
  const solution = [1, 2, 3, 2, 3, 1, 3, 1, 2];
  const { dots } = dotsOf(3, solution);
  assert.equal(neighbours(3).length, 12);
  assert.deepEqual(dots, [[0, 1], [0, 3], [1, 2], [1, 4], [3, 4], [3, 6], [5, 8], [7, 8]]);
  const s = solver(3, rowsAndColumns(3), dotCages(3, dots));
  // (dots stay the same with each number x swapped for n + 1 − x, so with no numbers given there are two answers)
  const { count, solutions } = s.solve(new Array(9).fill(0), { limit: 10 });
  assert.equal(count, 2);
  assert.deepEqual(solutions.map(String).sort(), [solution, solution.map((x) => 4 - x)].map(String).sort());
  const one = s.solve([1, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(one.count, 1);
  assert.deepEqual(one.solution, solution);
  assert.deepEqual(brokenDots(3, dots, solution), []);
  // 1 and 3 with a dot between them, and 2 and 1 with none
  assert.deepEqual(brokenDots(3, dots, [1, 3, 0, 0, 0, 0, 0, 0, 0]), [0, 1]);
  assert.deepEqual(brokenDots(3, dots, [0, 0, 2, 0, 0, 1, 0, 0, 0]), [2, 5]);
});

test("generated puzzles have one solution, with every dot", () => {
  const random = seeded(5);
  for (const n of RENZOKU_SIZES.filter((n) => n <= 7)) {
    for (const difficulty of ["easy", "medium", "hard"]) for (const kropki of [false, true]) {
      const { givens, dots, black, solution } = generateRenzoku(n, difficulty, { kropki, random, time: 60000 });
      if (!kropki) assert.equal(black, null);
      if (!kropki) assert.deepEqual(dots, dotsOf(n, solution).dots);
      givens.forEach((g, c) => g && assert.equal(g, solution[c]));
      const cages = dotCages(n, dots, black);
      const s = solver(n, rowsAndColumns(n), cages);
      const result = s.solve(givens);
      assert.equal(result.count, 1, `${n} ${difficulty}`);
      assert.deepEqual(result.solution, solution);
      if (difficulty !== "hard") assert.ok(s.singlesSolve(givens), `${n} ${difficulty}`);
      if (difficulty !== "hard") assert.ok(hintsSolve({ n, groups: rowsAndColumns(n), cages, solution }, givens), `${n} ${difficulty} ${kropki} needs a step hints don't explain`);
      if (difficulty === "easy") assert.ok(givens.filter(Boolean).length >= n * n * 0.35);
    }
  }
});

test("a dots hint", () => {
  // 3 × 3 as above, with 3 given in cell 4: cell 1 has a dot to it, and 3 is taken in its column, so it's 2
  const solution = [1, 2, 3, 2, 3, 1, 3, 1, 2];
  const puzzle = { n: 3, groups: [[0, 1, 2], [3, 4, 5], [6, 7, 8]], cages: dotCages(3, dotsOf(3, solution).dots), solution };
  const hint = findHint(puzzle, [0, 0, 0, 0, 3, 0, 0, 0, 0]);
  assert.equal(hint.rule, "dots");
  assert.equal(hint.value, solution[hint.cell]);
});

test("the Renzoku tab draws its dots and finds broken ones", () => {
  const stored = VARIANTS.renzoku.generate({ n: 5, difficulty: "medium" });
  assert.ok(VARIANTS.renzoku.valid(stored));
  assert.ok(!VARIANTS.renzoku.valid({ ...stored, dots: [[0, 7]] })); // not neighbours
  const puzzle = VARIANTS.renzoku.layout(stored);
  assert.equal((puzzle.marks.match(/class="dot"/g) || []).length, stored.dots.length);
  assert.deepEqual(puzzle.broken(stored.solution), []);
});

test("Kropki: black dots for doubles, either dot for 1 and 2, and no dot for neither", () => {
  // 4 × 4: 1 2 3 4 / 2 1 4 3 / 3 4 1 2 / 4 3 2 1
  const solution = [1, 2, 3, 4, 2, 1, 4, 3, 3, 4, 1, 2, 4, 3, 2, 1];
  const { dots, black } = dotsOf(4, solution, { kropki: true, random: () => 0 }); // (1 and 2 get black dots)
  const all = [...dots, ...black].map(String);
  for (const [a, b] of neighbours(4)) {
    const [x, y] = [solution[a], solution[b]];
    const kind = black.some(([p, q]) => p === a && q === b) ? "black" : dots.some(([p, q]) => p === a && q === b) ? "white" : "";
    if (Math.min(x, y) === 1 && Math.max(x, y) === 2) assert.equal(kind, "black");
    else if (Math.abs(x - y) === 1) assert.equal(kind, "white");
    else if (x === 2 * y || y === 2 * x) assert.equal(kind, "black");
    else assert.ok(!all.includes(String([a, b])));
  }
  assert.deepEqual(brokenDots(4, dots, solution, black), []);
  // 2 and 4 next to each other with no dot: broken (fine in Renzoku)
  const pair = neighbours(4).find((p) => !all.includes(String(p)));
  const values = new Array(16).fill(0);
  [values[pair[0]], values[pair[1]]] = [2, 4];
  assert.deepEqual(brokenDots(4, dots, values, black), pair);
  assert.deepEqual(brokenDots(4, dots, values), []);
  const random = seeded(6);
  for (const n of [4, 6, 8]) {
    for (const difficulty of ["easy", "medium", "hard"]) {
      const { givens, dots, black, solution } = generateRenzoku(n, difficulty, { kropki: true, random, time: 60000 });
      assert.ok(black.length, "black dots");
      assert.deepEqual(brokenDots(n, dots, solution, black), []);
      const result = solver(n, rowsAndColumns(n), dotCages(n, dots, black)).solve(givens);
      assert.equal(result.count, 1, `${n} ${difficulty}`);
      assert.deepEqual(result.solution, solution);
    }
  }
  const stored = VARIANTS.renzoku.generate({ n: 6, difficulty: "medium", kropki: true });
  assert.ok(VARIANTS.renzoku.valid(stored));
  const puzzle = VARIANTS.renzoku.layout(stored);
  assert.equal((puzzle.marks.match(/class="dot hollow"/g) || []).length, stored.dots.length);
  assert.equal((puzzle.marks.match(/class="dot"/g) || []).length, stored.black.length);
  assert.match(VARIANTS.renzoku.details(stored), /Kropki/);
});
