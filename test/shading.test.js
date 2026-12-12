import { test } from "node:test";
import assert from "node:assert/strict";
import { SHADED, UNKNOWN, UNSHADED, findOther, levelOf, nextStep, probe } from "../src/shading/grid.js";
import { duplicatesClashes, islandsClashes, kurottoClashes, lookoutClashes, stripsClashes, tapaClashes, rectanglesClashes, roomsClashes } from "../src/shading/clashes.js";
import { generateIslands, islandsPuzzle } from "../src/shading/islands.js";
import { generateDuplicates, duplicatesPuzzle } from "../src/shading/duplicates.js";
import { generateRooms, roomsPuzzle } from "../src/shading/rooms.js";
import { generateRectangles, rectanglesPuzzle } from "../src/shading/rectangles.js";
import { generateLookout, lookoutPuzzle, lookoutViews, seen } from "../src/shading/lookout.js";
import { clueOf, generateTapa, tapaPuzzle } from "../src/shading/tapa.js";
import { generateStrips, stripsPuzzle } from "../src/shading/strips.js";
import { generateKurotto, kurottoPuzzle } from "../src/shading/kurotto.js";
import { DIFFICULTIES, KINDS, SIZES } from "../src/shading/kinds.js";

const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
// the processor time this thread has used, in ms
const cpuTime = () => { const { user, system } = process.threadCpuUsage(); return (user + system) / 1000; };
// (time for making puzzles of the level asked for, long enough that a busy machine doesn't run out and settle for another)
const TIME = 60000;

const MAKERS = [
  ["islands", (n, d, random, time) => generateIslands(n, d, { random, time }), (p) => islandsPuzzle(p.n, p.clues)],
  ["duplicates", (n, d, random, time) => generateDuplicates(n, d, { random, time }), (p) => duplicatesPuzzle(p.n, p.numbers)],
  ["rooms", (n, d, random, time) => generateRooms(n, d, { random, time }), (p) => roomsPuzzle(p.n, p.rooms, p.clues)],
  ["rectangles", (n, d, random, time) => generateRectangles(n, d, { random, time }), (p) => rectanglesPuzzle(p.n, p.clues)],
  ["lookout", (n, d, random, time) => generateLookout(n, d, { random, time }), (p) => lookoutPuzzle(p.n, p.clues)],
  ["lookout (chess)", (n, d, random, time) => generateLookout(n, d, { random, chess: true, time }), (p) => lookoutPuzzle(p.n, p.clues, p.pieces)],
  ["tapa", (n, d, random, time) => generateTapa(n, d, { random, time }), (p) => tapaPuzzle(p.n, p.clues)],
  ["strips", (n, d, random, time) => generateStrips(n, d, { random, time }), (p) => stripsPuzzle(p.n, p.clues)],
  ["kurotto", (n, d, random, time) => generateKurotto(n, d, { random, time }), (p) => kurottoPuzzle(p.n, p.clues)],
];

test("generated puzzles have one solution, at the difficulty asked for", () => {
  const random = seeded(1);
  for (const [kind, make, puzzleOf] of MAKERS) {
    for (const difficulty of DIFFICULTIES) {
      for (const n of [6, 8]) {
        const p = make(n, difficulty, random, TIME);
        const puzzle = puzzleOf(p);
        assert.ok(puzzle.valid(p.solution.slice()), `${kind} ${n} ${difficulty}`);
        assert.equal(p.level, difficulty, `${kind} ${n} ${difficulty}`);
        assert.equal(levelOf(puzzle), difficulty);
        const { other, gaveUp } = findOther(puzzle, p.solution, { steps: 200000 });
        assert.ok(!other && !gaveUp, `${kind} ${n} ${difficulty}: one solution`);
      }
    }
  }
});

test("the biggest puzzles are made quickly", () => {
  const random = seeded(2);
  for (const [kind, make] of MAKERS) {
    // (in processor time, which a busy machine doesn't stretch as much as the time on the clock; islands can take
    // a few seconds even when idle, as it keeps going until it has made one puzzle)
    const start = cpuTime();
    const p = make(SIZES.at(-1), "hard", random);
    assert.equal(p.solution.length, SIZES.at(-1) ** 2);
    assert.ok(cpuTime() - start < (kind === "islands" ? 8000 : 3000), kind);
  }
});

// (the rules and probing never decide a cell against the solution, from states that are right so far)
test("the rules only make deductions that hold", () => {
  const random = seeded(3);
  for (const [kind, make, puzzleOf] of MAKERS) {
    for (let t = 0; t < 12; t++) {
      const p = make(6 + 2 * (t % 2), t % 3 ? "easy" : "hard", random);
      const puzzle = puzzleOf(p);
      for (const share of [0, 0.2, 0.5]) {
        const state = puzzle.start();
        for (const c of state.keys()) if (state[c] === UNKNOWN && random() < share) state[c] = p.solution[c];
        assert.ok(puzzle.settle(state) && probe(puzzle, state), kind);
        state.forEach((v, c) => v !== UNKNOWN && assert.equal(v, p.solution[c], `${kind} cell ${c}`));
      }
    }
  }
});

test("hints step through to the solution", () => {
  const random = seeded(4);
  for (const [kind, make, puzzleOf] of MAKERS) {
    const p = make(8, "hard", random);
    const puzzle = puzzleOf(p);
    const state = puzzle.start();
    const whys = new Set();
    for (let step = nextStep(puzzle, state); step; step = nextStep(puzzle, state)) {
      assert.equal(step.value, p.solution[step.cell], kind);
      assert.ok(KINDS[kind.split(" ")[0]].why[step.why], `${kind} ${step.why}`);
      if (step.why === "probe") {
        // (an explained probe: the steps from the other answer, until a rule is broken)
        assert.ok(KINDS[kind.split(" ")[0]].broken[step.broken], `${kind} broken ${step.broken}`);
        assert.ok(step.chain.every(({ cell, value }) => state[cell] === UNKNOWN && value !== undefined));
        assert.match(KINDS[kind.split(" ")[0]].why.probe(step.value === SHADED, step, KINDS[kind.split(" ")[0]].broken), /^If this cell were/);
      }
      whys.add(step.why);
      state[step.cell] = step.value;
    }
    assert.deepEqual(state, p.solution, kind);
    assert.ok(whys.has("probe"), `${kind}: a hard puzzle needs probing`);
  }
});

test("the kinds check stored puzzles", () => {
  const random = seeded(5);
  const p = generateIslands(6, "easy", { random });
  assert.ok(KINDS.islands.valid({ ...p, difficulty: "easy" }));
  assert.ok(!KINDS.islands.valid({ ...p, n: 9 }));
  assert.ok(!KINDS.duplicates.valid(p));
  assert.equal(KINDS.islands.details(p), `${p.clues.filter(Boolean).length} islands`);
  const d = generateDuplicates(6, "easy", { random });
  assert.equal(KINDS.duplicates.details(d), `${d.solution.filter((v) => v === SHADED).length} cells to shade`);
});

test("clashes: none in a solution, where every number's island is done", () => {
  const random = seeded(6);
  const p = generateIslands(8, "easy", { random });
  const { clashes, done } = islandsClashes(p, p.solution);
  assert.equal(clashes.size, 0);
  assert.equal(done.size, p.clues.filter(Boolean).length);
  const d = generateDuplicates(8, "easy", { random });
  assert.equal(duplicatesClashes(d, d.solution).clashes.size, 0);
});

test("clashes: what breaks the rules", () => {
  const S = SHADED;
  const U = UNSHADED;
  const _ = UNKNOWN;
  // (islands, 3 × 3: a 2 × 2 shaded block, and a 2 walled in at one cell)
  const clues = [0, 0, 0, 0, 0, 0, 0, 0, 2];
  assert.deepEqual([...islandsClashes({ n: 3, clues }, [S, S, _, S, S, S, _, S, U]).clashes].sort(), [0, 1, 3, 4, 8]);
  // (an island with two numbers; a done one; an unnumbered one walled in)
  assert.deepEqual([...islandsClashes({ n: 3, clues: [1, 1, 0, 0, 0, 0, 0, 0, 0] }, [U, U, S, S, S, _, _, _, _]).clashes], [0, 1]);
  assert.deepEqual([...islandsClashes({ n: 3, clues: [1, 0, 0, 0, 0, 0, 0, 0, 0] }, [U, S, _, S, _, _, _, _, _]).done], [0]);
  assert.deepEqual([...islandsClashes({ n: 3, clues: [1, 0, 0, 0, 0, 0, 0, 0, 0] }, [U, S, _, S, S, S, _, S, U]).clashes], [8]);
  // (duplicates: shaded side by side, a number marked unshaded twice, cells cut off)
  const numbers = [1, 1, 2, 2, 3, 1, 3, 2, 1];
  assert.deepEqual([...duplicatesClashes({ n: 3, numbers }, [S, S, _, _, _, _, _, _, _]).clashes].sort(), [0, 1]);
  assert.deepEqual([...duplicatesClashes({ n: 3, numbers }, [U, U, _, _, _, _, _, _, _]).clashes].sort(), [0, 1]);
  assert.deepEqual([...duplicatesClashes({ n: 3, numbers }, [_, S, _, S, _, _, _, _, _]).clashes], [0]);
});

test("clashes in rooms", () => {
  const S = SHADED;
  const U = UNSHADED;
  const _ = UNKNOWN;
  // (3 × 3: rooms are the left column, the middle column and the right column; the left one numbered 1)
  const p = { n: 3, rooms: [0, 1, 2, 0, 1, 2, 0, 1, 2], clues: [1, -1, -1] };
  // (a line of unshaded cells across all three rooms)
  assert.deepEqual([...roomsClashes(p, [U, U, U, _, _, _, _, _, _]).clashes].sort(), [0, 1, 2]);
  // (too many shaded in a room, and side by side)
  assert.deepEqual([...roomsClashes(p, [S, _, _, S, _, _, _, _, _]).clashes].sort(), [0, 3]);
  // (a room with just enough is done)
  assert.deepEqual([...roomsClashes(p, [S, _, _, U, _, _, _, _, _]).done], []);
  assert.deepEqual([...roomsClashes(p, [S, _, _, U, _, _, U, _, _]).done], [0]);
  const random = seeded(9);
  const r = generateRooms(8, "easy", { random });
  assert.equal(roomsClashes(r, r.solution).clashes.size, 0);
});

test("clashes in rectangles", () => {
  const S = SHADED;
  const U = UNSHADED;
  const _ = UNKNOWN;
  const clues = [2, 0, 0, 0, 0, 0, 0, 0, 0];
  // (an L of unshaded cells, three of a 2 × 2 block with a shaded one)
  assert.deepEqual([...rectanglesClashes({ n: 3, clues }, [U, U, _, U, S, _, _, _, _]).clashes].sort(), [0, 1, 3, 4]);
  // (a 2 walled in at its size is done)
  assert.deepEqual([...rectanglesClashes({ n: 3, clues }, [U, U, S, S, S, U, _, _, _]).done], [0]);
  const random = seeded(4);
  const r = generateRectangles(8, "easy", { random });
  assert.equal(rectanglesClashes(r, r.solution).clashes.size, 0);
});

test("clashes in lookout", () => {
  const S = SHADED;
  const U = UNSHADED;
  const _ = UNKNOWN;
  // (a 2 in the corner of a 3 × 3 grid)
  const clues = [2, 0, 0, 0, 0, 0, 0, 0, 0];
  // (seeing three already, or at most one)
  assert.deepEqual([...lookoutClashes({ n: 3, clues }, [U, U, U, _, _, _, _, _, _]).clashes], [0]);
  assert.deepEqual([...lookoutClashes({ n: 3, clues }, [U, S, _, S, _, _, _, _, _]).clashes], [0]);
  // (seeing just two, either way, is done)
  assert.deepEqual([...lookoutClashes({ n: 3, clues }, [U, U, S, S, _, _, _, _, _]).done], [0]);
  const random = seeded(3);
  const r = generateLookout(8, "easy", { random });
  assert.equal(lookoutClashes(r, r.solution).clashes.size, 0);
  const chess = generateLookout(8, "easy", { random, chess: true });
  assert.equal(lookoutClashes(chess, chess.solution).clashes.size, 0);
});

test("chess pieces in lookout", () => {
  const S = SHADED;
  const U = UNSHADED;
  const _ = UNKNOWN;
  // (a bishop in the middle counts the corners it sees, and a king the eight cells around it, neither counting itself)
  const all = [U, U, U, U, U, U, U, U, U];
  const bishop = lookoutViews(3, ["", "", "", "", "B", "", "", "", ""])[4];
  assert.equal(bishop.self, 0);
  assert.deepEqual(seen(all, bishop.lines, bishop.self), { low: 4, high: 4 });
  const king = lookoutViews(3, ["", "", "", "", "K", "", "", "", ""])[4];
  assert.equal(king.self, 0);
  assert.deepEqual(seen(all, king.lines, king.self), { low: 8, high: 8 });
  // (a knight in the corner of a 3 × 3 grid attacks two cells; a 2 there with one of them shaded clashes)
  const knight = { n: 3, clues: [2, 0, 0, 0, 0, 0, 0, 0, 0], pieces: ["N", "", "", "", "", "", "", "", ""] };
  assert.deepEqual([...lookoutClashes(knight, [U, _, _, _, _, S, _, _, _]).clashes], [0]);
  assert.deepEqual([...lookoutClashes(knight, [U, _, _, _, _, U, _, U, _]).done], [0]);
});

test("runs clues", () => {
  assert.deepEqual(clueOf(0), [0]);
  assert.deepEqual(clueOf(255), [8]);
  // (a run wrapping round from the last cell to the first, and one of 2)
  assert.deepEqual(clueOf(0b10011001), [2, 2]);
  assert.deepEqual(clueOf(0b00100101), [1, 1, 1]);
});

test("clashes in runs", () => {
  const S = SHADED;
  const U = UNSHADED;
  const _ = UNKNOWN;
  // (a 3 in the middle of a 3 × 3 grid)
  const clues = [null, null, null, null, [3], null, null, null, null];
  // (four shaded already, or the cells around all unshaded but two)
  assert.deepEqual([...tapaClashes({ n: 3, clues }, [S, S, S, S, U, _, _, _, _]).clashes], [4]);
  assert.deepEqual([...tapaClashes({ n: 3, clues }, [U, U, U, U, U, U, _, _, U]).clashes], [4]);
  // (just three in a row, all decided, is done)
  assert.deepEqual([...tapaClashes({ n: 3, clues }, [S, S, S, U, U, U, U, U, U]).done], [4]);
  const random = seeded(3);
  const r = generateTapa(8, "easy", { random });
  assert.equal(tapaClashes(r, r.solution).clashes.size, 0);
});

test("clashes in strips", () => {
  const S = SHADED;
  const U = UNSHADED;
  const _ = UNKNOWN;
  // (a bent strip)
  assert.deepEqual([...stripsClashes({ n: 3, clues: [0, 0, 0, 0, 0, 0, 0, 0, 0] }, [S, S, _, S, _, _, _, _, _]).clashes].sort(), [0, 1, 3]);
  // (two walled-in strips of one cell touching at a corner, and a 2 walled in with three cells)
  const clues = [0, 0, 0, 0, 0, 0, 0, 0, 2];
  assert.deepEqual([...stripsClashes({ n: 3, clues }, [S, U, _, U, S, U, _, U, U]).clashes].sort(), [0, 4, 8]);
  // (the 2 walled in with two cells is done)
  assert.deepEqual([...stripsClashes({ n: 3, clues }, [_, _, _, _, S, S, S, U, U]).done], [8]);
  const random = seeded(3);
  const r = generateStrips(8, "easy", { random });
  assert.equal(stripsClashes(r, r.solution).clashes.size, 0);
});

test("clashes in clusters", () => {
  const S = SHADED;
  const U = UNSHADED;
  const _ = UNKNOWN;
  // (a 2 in the middle of a 3 × 3 grid)
  const clues = [-1, -1, -1, -1, 2, -1, -1, -1, -1];
  // (clusters of three beside it already, or room for only one)
  assert.deepEqual([...kurottoClashes({ n: 3, clues }, [S, S, _, S, U, _, _, _, _]).clashes], [4]);
  assert.deepEqual([...kurottoClashes({ n: 3, clues }, [U, S, U, U, U, U, U, U, U]).clashes], [4]);
  // (two cells, walled in, is done)
  assert.deepEqual([...kurottoClashes({ n: 3, clues }, [S, S, U, U, U, U, _, U, _]).done], [4]);
  const random = seeded(3);
  const r = generateKurotto(8, "easy", { random });
  assert.equal(kurottoClashes(r, r.solution).clashes.size, 0);
});
