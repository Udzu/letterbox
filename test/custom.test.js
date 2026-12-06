import { test } from "node:test";
import assert from "node:assert/strict";
import { blankPuzzle, checkPuzzle, formatPuzzle, groupsOf, parsePuzzle, regionsOf, symbolsOf, usesOtherSymbols } from "../src/squares/custom.js";

const EXAMPLE = `Squares puzzle
title: Little Futoshiki
author: Uri
rules: Fill each row and column with 1 to 4.
Each sign points to the smaller number.
size: 4x4

solution:
1 3 4 2
4 2 1 3
2 4 3 1
3 1 2 4

given:
. . 4 .
. . . .
. . . .
3 . . .

regions:
a a b b
a a b b
c c d d
c c d d

lines:
r1c1 r2c1

edges:
r1c1 r1c2 <
r2c3 r3c3 v

labels:
r1c1 12+

colours:
. . 1 .
. 26

cages:
a a . .
b

notes: kept as it is
`;

test("a puzzle reads from text", () => {
  const { puzzle, errors } = parsePuzzle(EXAMPLE);
  assert.deepEqual(errors, []);
  assert.equal(puzzle.title, "Little Futoshiki");
  assert.equal(puzzle.rules, "Fill each row and column with 1 to 4.\nEach sign points to the smaller number.");
  assert.equal([puzzle.width, puzzle.height].join("x"), "4x4");
  assert.deepEqual(puzzle.solution.slice(0, 4), ["1", "3", "4", "2"]);
  assert.deepEqual(puzzle.given.map((g, c) => (g ? c : -1)).filter((c) => c >= 0), [2, 12]);
  assert.deepEqual(regionsOf(puzzle), [0, 0, 1, 1, 0, 0, 1, 1, 2, 2, 3, 3, 2, 2, 3, 3]);
  assert.ok(puzzle.lines.some(([a, b]) => a === 0 && b === 4), "a line inside a region");
  assert.deepEqual(puzzle.edges, [{ a: 0, b: 1, text: "<" }, { a: 6, b: 10, text: "v" }]);
  assert.deepEqual(puzzle.labels, { 0: "12+" });
  assert.deepEqual(puzzle.colours[2], [1]);
  assert.deepEqual(puzzle.colours[5], [2, 6]);
  assert.deepEqual(puzzle.cages, [[0, 1], [4]]);
  assert.deepEqual(puzzle.extra, ["notes: kept as it is"]);
});

test("a puzzle written as text reads back the same", () => {
  const { puzzle } = parsePuzzle(EXAMPLE);
  const again = parsePuzzle(formatPuzzle(puzzle));
  assert.deepEqual(again.errors, []);
  assert.deepEqual(again.puzzle, { ...puzzle, lines: again.puzzle.lines });
  assert.deepEqual(new Set(again.puzzle.lines.map(String)), new Set(puzzle.lines.map(String)));
  // a blank puzzle is just its size
  assert.equal(formatPuzzle(blankPuzzle(5, 3)), "Squares puzzle\nsize: 5x3\n");
  assert.deepEqual(parsePuzzle(formatPuzzle(blankPuzzle(5, 3))).puzzle, blankPuzzle(5, 3));
});

test("problems in the text are reported, and the rest still read", () => {
  assert.equal(parsePuzzle("title: x").puzzle, null);
  assert.match(parsePuzzle("size: 40x4").errors[0], /from 1x1/);
  const { puzzle, errors } = parsePuzzle(`size: 2x2
solution:
AB
B

given:
A x
x .

edges:
r1c1 r2c2 <

colours:
3 z`);
  assert.deepEqual(puzzle.solution, ["A", "B", "B", ""]);
  assert.deepEqual(puzzle.given, [true, false, false, false]);
  assert.equal(errors.length, 4, errors.join("\n"));
  assert.ok(errors.some((e) => /r1c2: “x” isn't the solution/.test(e)));
  assert.ok(errors.some((e) => /r2c1: “x” isn't the solution/.test(e)));
  assert.ok(errors.some((e) => /neighbouring cells/.test(e)));
  assert.ok(errors.some((e) => /Colours r1c2/.test(e)));
});

test("symbols, groups and checks come from the solution", () => {
  const { puzzle } = parsePuzzle(EXAMPLE);
  assert.deepEqual(symbolsOf(puzzle, false), ["1", "2", "3", "4"]);
  assert.ok(!usesOtherSymbols(puzzle));
  // rows, columns and the cages hold no repeats; the regions do (as only the lines make them)
  const names = groupsOf(puzzle).map(([name]) => name);
  assert.equal(names.filter((n) => n === "row").length, 4);
  assert.equal(names.filter((n) => n === "column").length, 4);
  assert.ok(names.includes("cage"));
  const letters = parsePuzzle("size: 3x1\nsolution:\nC A C").puzzle;
  assert.deepEqual(symbolsOf(letters, true), ["A", "C"]);
  assert.ok(usesOtherSymbols(letters));
  assert.deepEqual(groupsOf(letters).map(([name]) => name), []); // (the row repeats C, and columns of one cell don't count)
  assert.deepEqual(checkPuzzle(letters), { missing: 0, repeats: ["row 1 has C twice"], playable: true });
  assert.equal(checkPuzzle(blankPuzzle(2)).playable, false);
});

test("listed symbols and partial solutions", () => {
  const { puzzle, errors } = parsePuzzle("size: 3x1\nsymbols: A B C\nsolution:\nC . .\n");
  assert.deepEqual(errors, []);
  assert.deepEqual(symbolsOf(puzzle, true), ["A", "B", "C"]);
  assert.ok(usesOtherSymbols(puzzle));
  assert.match(formatPuzzle(puzzle), /^symbols: A B C$/m);
  assert.deepEqual(parsePuzzle(formatPuzzle(puzzle)).puzzle.symbols, ["A", "B", "C"]);
  // no symbols line when the solution uses them all
  assert.doesNotMatch(formatPuzzle(parsePuzzle("size: 2x1\nsymbols: 1 2\nsolution:\n1 2").puzzle), /symbols:/);
  // digits: while the solution isn't complete, up to the larger side
  const digits = parsePuzzle("size: 6x2\nsolution:\n1 2").puzzle;
  assert.deepEqual(symbolsOf(digits, false), ["1", "2", "3", "4", "5", "6"]);
  // groups ignore cells with no solution yet
  assert.deepEqual(groupsOf(digits).map(([name]) => name), ["row", "row", "column", "column", "column", "column", "column", "column"]);
  assert.deepEqual(groupsOf(parsePuzzle("size: 3x1\nsolution:\n1 . 1").puzzle), []);
});

test("the format's example on the page reads without problems", async () => {
  const { readFile } = await import("node:fs/promises");
  const html = await readFile(new URL("../src/squares/squares.template.html", import.meta.url), "utf8");
  const text = /<pre id="format-example">([\s\S]*?)<\/pre>/.exec(html)[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const { puzzle, errors } = parsePuzzle(text);
  assert.deepEqual(errors, []);
  assert.equal(puzzle.title, "Little Futoshiki");
  assert.ok(checkPuzzle(puzzle).playable);
  assert.deepEqual(checkPuzzle(puzzle).repeats, []);
  assert.equal(groupsOf(puzzle).filter(([name]) => name === "region").length, 4);
});
