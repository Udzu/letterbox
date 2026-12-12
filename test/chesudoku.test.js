import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bishopLines, captureRule, captures, generateChesudoku, leaps, pieceSolver, rays, truceHolds,
} from "../src/squares/chesudoku.js";
import { findHint } from "../src/squares/hints.js";
import { rowsAndColumns, solver } from "../src/squares/latin.js";
import { VARIANTS } from "../src/squares/variants.js";

const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

test("where pieces attack", () => {
  // 4 × 4: cell 5 is row 1, column 1
  assert.deepEqual(rays(4, 5, "B"), [[10, 15], [8], [2], [0]]);
  assert.deepEqual(rays(4, 0, "R"), [[1, 2, 3], [4, 8, 12]]);
  assert.deepEqual(leaps(4, 0, "N").sort((a, b) => a - b), [6, 9]);
  assert.deepEqual(leaps(4, 5, "P"), [0, 2]); // (white pawns attack upwards)
  assert.deepEqual(leaps(4, 5, "p"), [8, 10]);
  assert.deepEqual(leaps(4, 1, "P"), []);
  assert.deepEqual(bishopLines(4, 5), [[0, 5, 10, 15], [2, 5, 8]]);
  assert.deepEqual(bishopLines(4, 3), [[3, 6, 9, 12]]); // (a corner has one diagonal)
});

test("sliding pieces stop at the first number at least as big as their own", () => {
  // a rook on 3 in the row 1 3 2 4, with the column 3 1 2 4 below: it attacks 1 and 2 to its right, stopping at 4,
  // 1 to its left, and 1 and 2 below
  const values = [1, 3, 2, 4, 0, 1, 0, 0, 0, 2, 0, 0, 0, 4, 0, 0];
  assert.equal(captures(4, { cell: 1, kind: "R" }, values), 4);
  assert.equal(captures(4, { cell: 1, kind: "R" }, [2, 3, 3, 1, 0, 1, 0, 0, 0, 2, 0, 0, 0, 4, 0, 0]), 3); // (3 blocks)
  assert.equal(captures(4, { cell: 0, kind: "K" }, [4, 3, 0, 0, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 3);
});

test("a Capture piece's pruning never rules out the answer, and finds wrong counts", () => {
  const random = seeded(11);
  for (let trial = 0; trial < 40; trial++) {
    const n = 5 + (trial % 3);
    const solution = solver(n, rowsAndColumns(n)).solve(new Array(n * n).fill(0), { limit: 1, random }).solution;
    for (const kind of ["R", "B", "Q", "N", "K", "P", "p"]) {
      const cell = Math.floor(random() * n * n);
      if (!["R", "B", "Q"].includes(kind) && !leaps(n, cell, kind).length) continue;
      const piece = { cell, kind, count: captures(n, { cell, kind }, solution) };
      // random candidates that include the answer
      const cands = solution.map((v) => (1 << (v - 1)) | Math.floor(random() * (1 << n)));
      assert.notEqual(captureRule(n, piece).prune(cands), -1);
      cands.forEach((c, i) => assert.ok(c & (1 << (solution[i] - 1)), `${kind} ${i}`));
      const full = solution.map((v) => 1 << (v - 1));
      assert.equal(captureRule(n, piece).prune(full.slice()), 0);
      assert.equal(captureRule(n, { ...piece, count: piece.count + 1 }).prune(full.slice()), -1);
    }
  }
});

test("generated puzzles have one solution, and pieces whose rules hold", () => {
  const random = seeded(5);
  for (const rules of ["truce", "capture", "mixed"]) {
    for (const n of [4, 5, 6, 7]) {
      for (const difficulty of ["easy", "medium", "hard"]) {
        const { pieces, givens, solution } = generateChesudoku(n, difficulty, { rules, random, time: 60000 });
        for (const piece of pieces) {
          if (piece.count === undefined) assert.ok(truceHolds(n, piece, solution));
          else assert.equal(captures(n, piece, solution), piece.count);
        }
        if (rules === "truce") assert.ok(pieces.every((p) => p.count === undefined));
        if (rules === "capture") assert.ok(pieces.every((p) => p.count !== undefined));
        const s = pieceSolver(n, pieces);
        const result = s.solve(givens);
        assert.equal(result.count, 1, `${rules} ${n} ${difficulty}`);
        assert.deepEqual(result.solution, solution);
        if (difficulty !== "hard") assert.ok(s.singlesSolve(givens));
        assert.ok(pieces.every((p) => !givens[p.cell]), `a number and a piece in one cell: ${rules} ${n} ${difficulty}`);
      }
    }
  }
});

test("the Chesudoku tab shows its pieces, finds broken ones and gives hints that fit", () => {
  const v = VARIANTS.chesudoku;
  for (const rules of ["truce", "capture", "mixed"]) {
    const stored = v.generate({ n: 6, difficulty: "medium", rules });
    assert.ok(v.valid(stored));
    const puzzle = v.layout(stored);
    assert.equal(Object.keys(puzzle.labels).length, stored.pieces.length);
    for (const p of stored.pieces) assert.ok(puzzle.labels[p.cell].endsWith(p.count === undefined ? "︎" : String(p.count)));
    assert.deepEqual(puzzle.broken(stored.solution), []);
    assert.match(v.details(stored), /^6 × 6 (Truce|Capture|Mixed), medium/);
    // hints all the way through, each matching the solution
    const grid = stored.givens.slice();
    while (grid.some((x) => !x)) {
      const hint = findHint({ ...puzzle, ...v.logic(stored) }, grid);
      assert.notEqual(hint.rule, "none");
      assert.equal(hint.value, stored.solution[hint.cell]);
      grid[hint.cell] = hint.value;
    }
  }
  const stored = v.generate({ n: 6, difficulty: "easy", rules: "capture" });
  assert.ok(!v.valid({ ...stored, rules: "truce" })); // (Capture pieces in a Truce puzzle)
  assert.ok(!v.valid({ ...stored, pieces: [{ cell: 0, kind: "P", count: 0 }] })); // (a pawn that attacks nothing)
  // a wrong count shows as broken
  const piece = stored.pieces[0];
  const wrong = { ...stored, pieces: [{ ...piece, count: piece.count + 1 }] };
  assert.ok(v.layout(wrong).broken(stored.solution).includes(piece.cell));
});

test("a hint that takes steps picks the cell settled soonest", () => {
  // (from a played puzzle: on the empty grid, 6 can only go in row 5, column 4 of column 4, after a round of the
  // pieces' rules; the top left cell, which ties on its numbers at the start, takes most of the puzzle to settle)
  const stored = {
    n: 6, difficulty: "medium", rules: "capture", givens: new Array(36).fill(0),
    pieces: [{ cell: 5, kind: "R", count: 7 }, { cell: 8, kind: "Q", count: 1 }, { cell: 13, kind: "K", count: 6 }, { cell: 14, kind: "Q", count: 18 },
      { cell: 23, kind: "N", count: 2 }, { cell: 26, kind: "Q", count: 3 }, { cell: 27, kind: "P", count: 1 }, { cell: 30, kind: "P", count: 1 },
      { cell: 31, kind: "P", count: 1 }, { cell: 33, kind: "P", count: 1 }],
    solution: [1, 6, 4, 2, 3, 5, 6, 3, 2, 4, 5, 1, 3, 5, 6, 1, 4, 2, 4, 2, 1, 5, 6, 3, 5, 1, 3, 6, 2, 4, 2, 4, 5, 3, 1, 6],
  };
  const v = VARIANTS.chesudoku;
  assert.ok(v.valid(stored));
  const hint = findHint({ ...v.layout(stored), ...v.logic(stored) }, stored.givens);
  assert.deepEqual([hint.rule, hint.cell, hint.value], ["steps", 27, 6]);
});
