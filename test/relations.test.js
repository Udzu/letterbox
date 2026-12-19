import { test } from "node:test";
import assert from "node:assert/strict";
import { brokenCages, brokenRelations, cageHolds, doneRelations, explained, generateRelations, neighbours, relationCageTuples, relationCages, relationCount, relationRule, relationSolver } from "../src/squares/relations.js";
import { findHint } from "../src/squares/hints.js";
import { explainHint } from "../src/squares/hint-text.js";
import { VARIANTS } from "../src/squares/variants.js";

const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

test("neighbours and relation counts", () => {
  assert.deepEqual(neighbours(3, 0), [1, 3, 4]);
  assert.deepEqual(neighbours(3, 4), [0, 1, 2, 3, 5, 6, 7, 8]);
  const grid = [1, 2, 3, 2, 3, 1, 3, 1, 2];
  assert.equal(relationCount(3, { cell: 4, rel: "=" }, grid), 2); // (3 is at both ends of a diagonal)
  assert.equal(relationCount(3, { cell: 4, rel: ">" }, grid), 6);
  assert.equal(relationCount(3, { cell: 4, rel: "<" }, grid), 0);
  assert.equal(relationCount(3, { cell: 0, rel: "|" }, grid), 3); // (1 divides everything)
  assert.equal(relationCount(3, { cell: 1, rel: "|" }, grid), 1); // (2 divides itself, below)
  assert.equal(relationCount(3, { cell: 4, rel: "⊥" }, grid), 6); // (3 isn't coprime with itself)
  assert.equal(relationCount(3, { cell: 4, rel: "≡" }, grid), 5); // (the 1s and 3s)
  assert.equal(relationCount(3, { cell: 4, rel: "≡₃" }, grid), 2); // (only the other 3s)
  assert.equal(relationCount(4, { cell: 0, rel: "≡₃" }, [1, 4, 2, 3, 4, 2, 3, 1, 2, 3, 1, 4, 3, 1, 4, 2]), 2); // (the 4s)
});

test("a clue rules out the numbers that can't meet its count", () => {
  // 3 × 3, a > 3 clue in the corner: it must be greater than all 3 neighbours, so it's 3 (with 2, the two in the
  // row below couldn't both be 1) and they're 1 or 2
  const rule = relationRule(3, { cell: 0, rel: ">", count: 3 });
  const cands = new Array(9).fill(7);
  assert.equal(rule.prune(cands), 1);
  assert.deepEqual([cands[0], cands[1], cands[3], cands[4], cands[8]], [4, 3, 3, 3, 7]);
  assert.deepEqual(rule.range(cands).slice(0, 2), [3, 3]);
  assert.equal(rule.prune([4, 4, ...new Array(7).fill(7)]), -1); // (a neighbour holding 3 too)
});

test("generated puzzles have one solution, and clues that hold", () => {
  const random = seeded(7);
  for (const n of [4, 5, 6, 7]) {
    for (const difficulty of ["easy", "medium", "hard"]) {
      const { clues, givens, solution } = generateRelations(n, difficulty, { random, time: 60000 });
      for (const clue of clues) assert.equal(relationCount(n, clue, solution), clue.count);
      const s = relationSolver(n, clues);
      const result = s.solve(givens);
      assert.equal(result.count, 1, `${n} ${difficulty}`);
      assert.deepEqual(result.solution, solution);
      if (difficulty !== "hard") assert.ok(s.singlesSolve(givens));
      if (difficulty !== "hard") assert.ok(explained(n, clues, givens, solution), `${n} ${difficulty} needs a step hints don't explain`);
      assert.ok(clues.every((c) => !givens[c.cell]), `a number and a clue in one cell: ${n} ${difficulty}`);
    }
  }
});

test("the Relations tab shows its clues, finds broken ones and gives hints that fit", () => {
  const v = VARIANTS.relations;
  const stored = v.generate({ n: 6, difficulty: "medium" });
  assert.ok(v.valid(stored));
  const puzzle = v.layout(stored);
  assert.equal(Object.keys(puzzle.labels).length, stored.clues.length);
  for (const c of stored.clues) assert.ok(puzzle.labels[c.cell].endsWith(String(c.count)));
  assert.deepEqual(puzzle.broken(stored.solution), []);
  assert.match(v.details(stored), /^6 × 6, medium, /);
  const grid = stored.givens.slice();
  while (grid.some((x) => !x)) {
    const hint = findHint({ ...puzzle, ...v.logic(stored) }, grid);
    assert.notEqual(hint.rule, "none");
    assert.equal(hint.value, stored.solution[hint.cell]);
    const text = explainHint(hint, puzzle);
    if (text !== null) assert.doesNotMatch(text, /undefined|NaN|null|Infinity/, text);
    grid[hint.cell] = hint.value;
  }
  assert.ok(!v.valid({ ...stored, clues: [{ cell: 0, rel: ">", count: 4 }] })); // (a corner has 3 neighbours)
  assert.ok(!v.valid({ ...stored, clues: [{ cell: 0, rel: "≠", count: 1 }] }));
  const clue = stored.clues[0];
  const wrong = { ...stored, clues: [{ ...clue, count: clue.count + 1 }] };
  assert.ok(v.layout(wrong).broken(stored.solution).includes(clue.cell));
});

test("a clue counts the neighbours in a row as different numbers", () => {
  // (a played easy puzzle: <5 at r1c2 can only be 1, as row 2's three cells can't all be bigger than 2 or 3)
  const stored = {
    n: 4, difficulty: "easy", givens: [4, ...new Array(15).fill(0)], solution: [4, 1, 2, 3, 2, 4, 3, 1, 1, 3, 4, 2, 3, 2, 1, 4],
    clues: [{ cell: 1, rel: "<", count: 5 }, { cell: 2, rel: "≡", count: 1 }, { cell: 4, rel: "|", count: 2 }, { cell: 5, rel: "=", count: 2 },
      { cell: 7, rel: "=", count: 0 }, { cell: 11, rel: "<", count: 3 }, { cell: 12, rel: "<", count: 0 }],
  };
  const v = VARIANTS.relations;
  const puzzle = v.layout(stored);
  const hint = findHint({ ...puzzle, ...v.logic(stored) }, stored.givens);
  assert.deepEqual([hint.rule, hint.cell, hint.value], ["relation", 1, 1]);
  assert.equal(explainHint(hint, puzzle), "With 2 or 3 here this clue <5 would count at most 4, as at most 2 of its 3 neighbours in row 2 can be bigger. That leaves only 1.");
  assert.ok(explained(4, stored.clues, stored.givens, stored.solution));
  // (= only counts diagonal neighbours: those in its own row and column can't be the same)
  const cands = new Array(16).fill(15);
  assert.equal(relationRule(4, { cell: 5, rel: "=", count: 5 }).prune(cands), -1);
});

test("clues go grey with just enough neighbours, and red with too many or too few left", () => {
  const n = 4, clues = [{ cell: 5, rel: ">", count: 2 }];
  const v = new Array(16).fill(0);
  assert.deepEqual(doneRelations(n, clues, v), []); // (its own cell blank)
  v[5] = 2;
  v[0] = 1;
  assert.deepEqual([doneRelations(n, clues, v), brokenRelations(n, clues, v)], [[], []]);
  v[1] = 1;
  assert.deepEqual([doneRelations(n, clues, v), brokenRelations(n, clues, v)], [[5], []]);
  v[2] = 1;
  assert.deepEqual([doneRelations(n, clues, v), brokenRelations(n, clues, v)], [[], [5, 0, 1, 2]]);
  const w = new Array(16).fill(0);
  w[5] = 2;
  for (const t of [0, 1, 2, 4, 6, 8, 9]) w[t] = 3; // (one blank neighbour left, but two needed)
  assert.deepEqual(brokenRelations(n, clues, w).sort((a, b) => a - b), [0, 1, 2, 4, 5, 6, 8, 9]);
});

test("cage relations hold for every two numbers, and cages are filled only in ways that keep them", () => {
  assert.ok(cageHolds("≡", [1, 3, 5]) && !cageHolds("≡", [1, 2]));
  assert.ok(cageHolds("≡₃", [1, 4, 7]) && !cageHolds("≡₃", [5, 7]));
  assert.ok(cageHolds("⊥", [1, 1, 5, 7]) && !cageHolds("⊥", [5, 5]) && !cageHolds("⊥", [2, 3, 4]));
  assert.ok(cageHolds("⊥̸", [2, 4, 6, 8]) && cageHolds("⊥̸", [5, 5]) && !cageHolds("⊥̸", [6, 9, 4]));
  assert.ok(cageHolds("|", [1, 2, 4, 8]) && !cageHolds("|", [2, 3]));
  // (two cells in a row can't repeat; two diagonal ones can)
  assert.deepEqual(relationCageTuples(4, { cells: [0, 1], rel: "|" }).map(String), ["1,2", "1,3", "1,4", "2,1", "2,4", "3,1", "4,1", "4,2"]);
  assert.ok(relationCageTuples(4, { cells: [0, 5], rel: "⊥̸" }).map(String).includes("3,3"));
  const values = [1, 2, ...new Array(14).fill(0)];
  assert.deepEqual(brokenCages([{ cells: [0, 1], rel: "≡" }, { cells: [4, 5], rel: "≡" }], values), [0, 1]);
});

test("generated puzzles with cages have one solution, cages and clues that hold, and no clue under a cage's label", () => {
  const random = seeded(11);
  for (const n of [4, 6, 7]) {
    for (const difficulty of ["easy", "medium", "hard"]) {
      const { clues, cages, givens, solution } = generateRelations(n, difficulty, { cages: true, random, time: 60000 });
      assert.ok(cages.length > 0);
      for (const cage of cages) assert.ok(cageHolds(cage.rel, cage.cells.map((c) => solution[c])), `${n} ${difficulty} ${cage.rel}`);
      assert.equal(new Set(cages.flatMap((c) => c.cells)).size, cages.flatMap((c) => c.cells).length);
      for (const clue of clues) assert.equal(relationCount(n, clue, solution), clue.count);
      assert.ok(!clues.some((k) => cages.some((c) => c.cells[0] === k.cell)), `a clue under a cage's label: ${n} ${difficulty}`);
      const s = relationSolver(n, clues, relationCages(n, cages));
      const result = s.solve(givens);
      assert.equal(result.count, 1, `${n} ${difficulty}`);
      assert.deepEqual(result.solution, solution);
      if (difficulty !== "hard") assert.ok(s.singlesSolve(givens));
      if (difficulty !== "hard") assert.ok(explained(n, clues, givens, solution, relationCages(n, cages)), `${n} ${difficulty} needs a step hints don't explain`);
    }
  }
});

test("the Relations tab with cages draws them, finds broken ones and gives hints that fit", () => {
  const v = VARIANTS.relations;
  const stored = v.generate({ n: 6, difficulty: "medium", cages: true });
  assert.ok(v.valid(stored));
  assert.equal(v.options[0].of(stored), true);
  const puzzle = v.layout(stored);
  assert.equal(Object.keys(puzzle.labels).length, stored.clues.length + stored.cages.length);
  assert.match(puzzle.marks, /class="cage"/);
  assert.deepEqual(puzzle.broken(stored.solution), []);
  assert.match(v.details(stored), /^6 × 6 with cages, medium, /);
  assert.match(v.rules(stored), /dashed cage/);
  const grid = stored.givens.slice();
  while (grid.some((x) => !x)) {
    const hint = findHint({ ...puzzle, ...v.logic(stored) }, grid);
    assert.notEqual(hint.rule, "none");
    assert.equal(hint.value, stored.solution[hint.cell]);
    const text = explainHint(hint, puzzle);
    if (text !== null) assert.doesNotMatch(text, /undefined|NaN|null|Infinity/, text);
    grid[hint.cell] = hint.value;
  }
  const cage = stored.cages[0];
  assert.ok(!v.valid({ ...stored, clues: [{ cell: cage.cells[0], rel: ">", count: 0 }] })); // (a clue under its label)
  assert.ok(!v.valid({ ...stored, cages: [{ ...cage, rel: "<" }] }));
  const wrong = stored.solution.slice();
  [wrong[cage.cells[0]], wrong[cage.cells[1]]] = [1, 2];
  if (!cageHolds(cage.rel, cage.cells.map((c) => wrong[c]))) assert.ok(puzzle.broken(wrong).includes(cage.cells[0]));
  assert.equal(v.options[0].of(VARIANTS.relations.generate({ n: 4, difficulty: "medium" })), false);
});
