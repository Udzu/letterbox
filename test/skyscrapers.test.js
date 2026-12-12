import { test } from "node:test";
import assert from "node:assert/strict";
import { SIDES, brokenClues, clueCages, cluesOf, generateSkyscrapers, lineCells, visible } from "../src/squares/skyscrapers.js";
import { rowsAndColumns, solver } from "../src/squares/latin.js";
import { blankPuzzle, formatPuzzle, hasOutside, outsideOf, parsePuzzle, resizePuzzle } from "../src/squares/custom.js";

test("visible counts the buildings seen from the front", () => {
  assert.equal(visible([1, 2, 3, 4]), 4);
  assert.equal(visible([4, 3, 2, 1]), 1);
  assert.equal(visible([2, 1, 4, 3]), 2);
});

test("clues read each line from its own side", () => {
  // 1 2 3 / 2 3 1 / 3 1 2
  const solution = [1, 2, 3, 2, 3, 1, 3, 1, 2];
  assert.deepEqual(lineCells(3, "right", 0), [2, 1, 0]);
  assert.deepEqual(lineCells(3, "bottom", 1), [7, 4, 1]);
  assert.deepEqual(cluesOf(3, solution), { top: [3, 2, 1], bottom: [1, 2, 2], left: [3, 2, 1], right: [1, 2, 2] });
});

test("clue cages keep only the orderings fitting both ends", () => {
  const clues = { top: [0, 0, 0, 0], bottom: [0, 0, 0, 0], left: [4, 0, 0, 0], right: [0, 0, 0, 2] };
  const cages = clueCages(4, clues);
  assert.equal(cages.length, 2);
  assert.deepEqual(cages[0].tuples, [[1, 2, 3, 4]]);
  assert.ok(cages[1].tuples.every((t) => visible(t.slice().reverse()) === 2));
  assert.ok(cages.every((c) => c.kind === "clue"));
});

test("a full line that misses its clue is broken", () => {
  const clues = { top: [0, 0, 0], bottom: [0, 0, 0], left: [3, 0, 0], right: [0, 0, 0] };
  assert.deepEqual(brokenClues(3, clues, [1, 2, 3, 0, 0, 0, 0, 0, 0]), []);
  assert.deepEqual(brokenClues(3, clues, [2, 1, 3, 0, 0, 0, 0, 0, 0]).sort(), [0, 1, 2]);
  assert.deepEqual(brokenClues(3, clues, [2, 1, 0, 0, 0, 0, 0, 0, 0]), []);
});

test("generated puzzles have one answer, matching their clues", () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const n of [4, 5, 6]) {
    for (const difficulty of ["easy", "medium", "hard"]) {
      const { clues, givens, solution } = generateSkyscrapers(n, difficulty, { random, time: 60000 });
      const full = cluesOf(n, solution);
      for (const side of SIDES) clues[side].forEach((v, i) => v && assert.equal(v, full[side][i]));
      givens.forEach((g, c) => g && assert.equal(g, solution[c]));
      const { count } = solver(n, rowsAndColumns(n), clueCages(n, clues)).solve(givens);
      assert.equal(count, 1, `${n} ${difficulty}`);
    }
  }
});

test("custom puzzles keep clues outside the grid through text and resizing", () => {
  const puzzle = blankPuzzle(3, 2);
  puzzle.outside.top[1] = "3";
  puzzle.outside.right[0] = "two words";
  const text = formatPuzzle(puzzle);
  assert.match(text, /outside:\ntop c2 3\nright r1 two words\n/);
  const { puzzle: back, errors } = parsePuzzle(text);
  assert.deepEqual(errors, []);
  assert.deepEqual(back.outside, puzzle.outside);
  assert.ok(hasOutside(back));
  const bad = parsePuzzle("size: 3x2\noutside:\ntop r1 3\nleft r3 x\nright r2 ok\n");
  assert.equal(bad.errors.length, 2);
  assert.equal(bad.puzzle.outside.right[1], "ok");
  const resized = resizePuzzle(puzzle, 2, 3);
  assert.deepEqual(resized.outside, { top: ["", "3"], bottom: ["", ""], left: ["", "", ""], right: ["two words", "", ""] });
  // (puzzles saved before there were outside clues)
  const old = blankPuzzle(2, 2);
  delete old.outside;
  assert.equal(hasOutside(old), false);
  assert.deepEqual(outsideOf(old).left, ["", ""]);
});
