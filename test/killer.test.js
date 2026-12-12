import { test } from "node:test";
import assert from "node:assert/strict";
import { cageOutlines, generateKiller, killerCages, makeCages, sumTuples } from "../src/squares/killer.js";
import { solver, sudokuGroups } from "../src/squares/latin.js";
import { VARIANTS, diagonals } from "../src/squares/variants.js";
import { findHint } from "../src/squares/hints.js";

const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

test("a cage's fillings use different numbers", () => {
  assert.deepEqual(sumTuples(4, 2, 4), [[1, 3], [3, 1]]); // (not 2 + 2)
  assert.equal(sumTuples(9, 3, 24).length, 6); // 7 + 8 + 9, in any order
  assert.deepEqual(sumTuples(9, 2, 18), []);
  assert.deepEqual(diagonals(4), [[0, 5, 10, 15], [3, 6, 9, 12]]);
});

test("killer puzzles have one solution, and cages that cover the grid with their totals", () => {
  const random = seeded(2);
  for (const n of [4, 6, 9]) {
    for (const difficulty of ["easy", "medium", "hard"]) {
      const groups = [...sudokuGroups(n), ...(difficulty === "medium" ? diagonals(n) : [])];
      const { cages, givens, solution } = generateKiller(n, groups, difficulty, { random, time: 60000 });
      assert.deepEqual(cages.flatMap((c) => c.cells).sort((a, b) => a - b), [...Array(n * n).keys()]);
      for (const { cells, total } of cages) {
        assert.equal(cells.reduce((sum, c) => sum + solution[c], 0), total);
        assert.equal(new Set(cells.map((c) => solution[c])).size, cells.length, "no repeats in a cage");
      }
      for (const group of groups) assert.equal(new Set(group.map((c) => solution[c])).size, n);
      const s = solver(n, [...groups, ...cages.map((c) => c.cells)], killerCages(n, cages));
      assert.equal(s.solve(givens).count, 1, `${n} ${difficulty}`);
      if (difficulty !== "hard") assert.ok(s.singlesSolve(givens), `${n} ${difficulty}`);
    }
  }
});

// (cages of one cell join a neighbouring cage, including one that another cage of one cell has joined)
test("cages cover the grid once, each in one piece", () => {
  const random = seeded(5);
  const groups = sudokuGroups(9);
  const connected = (cells) => {
    const seen = new Set([cells[0]]);
    for (const c of seen) {
      for (const b of [c - 9, c + 9, c % 9 ? c - 1 : -1, c % 9 < 8 ? c + 1 : -1]) if (cells.includes(b)) seen.add(b);
    }
    return seen.size === cells.length;
  };
  for (const difficulty of ["easy", "medium", "hard"]) {
    for (let i = 0; i < 300; i++) {
      const { solution } = solver(9, groups).solve(new Array(81).fill(0), { limit: 1, random });
      const cages = makeCages(9, solution, difficulty, random);
      assert.deepEqual(cages.flatMap((c) => c.cells).sort((a, b) => a - b), [...Array(81).keys()], difficulty);
      for (const { cells } of cages) assert.ok(connected(cells), `${difficulty} ${cells}`);
    }
  }
});

test("the Sudoku tab mixes Killer, Jigsaw and X", () => {
  const stored = VARIANTS.sudoku.generate({ n: 6, difficulty: "medium", killer: true, jigsaw: true, x: true });
  assert.ok(VARIANTS.sudoku.valid(stored));
  assert.ok(!VARIANTS.sudoku.valid({ ...stored, cages: stored.cages.slice(1) }));
  const puzzle = VARIANTS.sudoku.layout(stored);
  assert.equal(puzzle.groups.length, 6 * 3 + 2 + stored.cages.length);
  assert.equal(puzzle.groupNames.length, puzzle.groups.length);
  for (const d of diagonals(6)) assert.equal(new Set(d.map((c) => stored.solution[c])).size, 6);
  assert.deepEqual(new Set(puzzle.shaded), new Set(diagonals(6).flat()));
  assert.match(puzzle.marks, /class="cage"/);
  assert.match(VARIANTS.sudoku.details(stored), /6 × 6 killer jigsaw X/);
  assert.match(VARIANTS.sudoku.rules(stored), /long diagonal.*dashed cage/);
  assert.deepEqual(puzzle.broken(stored.solution), []);
  const cage = stored.cages.find((c) => c.cells.length > 1);
  const wrong = stored.solution.slice();
  wrong[cage.cells[0]] = (wrong[cage.cells[0]] % 6) + 1;
  assert.ok(cage.cells.every((c) => puzzle.broken(wrong).includes(c)));
  // single-cell cages are given, and hints lead to the solution
  for (const c of stored.cages) if (c.cells.length === 1) assert.equal(stored.givens[c.cells[0]], c.total);
  const grid = stored.givens.slice();
  while (grid.includes(0)) {
    const hint = findHint({ ...puzzle, ...VARIANTS.sudoku.logic(puzzle) }, grid);
    assert.equal(hint.value, stored.solution[hint.cell]);
    grid[hint.cell] = hint.value;
  }
});

test("cage outlines break for the total, and go round inside corners", () => {
  // an L of three cells in a 2 × 2 grid: 0, 1 and 2, with 3 on its own
  const svg = cageOutlines(2, [{ cells: [0, 1, 2], total: 6 }, { cells: [3], total: 4 }]);
  assert.match(svg, /M0\.17 0\.10H1\.00/); // (the top line starts after the total)
  assert.match(svg, /M0\.10 0\.28V1\.00/); // (and the left one below it)
  assert.match(svg, /M0\.90 0\.90H1\.90/); // (the bottom of cell 1, from the inside corner)
  assert.match(svg, /M0\.90 0\.90V1\.90/); // (the right side of cell 2, from the inside corner)
});
