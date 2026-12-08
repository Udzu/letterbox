import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESETS, applyPresses, effects, prepare, press, randomBoard, solve } from "../src/toggles/toggles.js";

const board = (rows, cols, states = 2, preset = "plus", wrap = false) => ({ rows, cols, states, wrap, offsets: PRESETS[preset].offsets });

// a seeded random number generator, so failures repeat
function seeded(seed) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}

// the fewest moves by trying every press count (small boards only), or null
function bruteForce(system, cells) {
  const { n, states } = system;
  let best = null;
  const x = new Array(n).fill(0);
  for (let count = 0; count < states ** n; count++) {
    let c = count;
    for (let j = 0; j < n; j++) { x[j] = c % states; c = Math.floor(c / states); }
    if (applyPresses(cells, system.effect, x, states).every((v) => v === 0)) {
      const moves = x.reduce((a, b) => a + b, 0);
      if (best === null || moves < best) best = moves;
    }
  }
  return best;
}

test("a press changes the cell and its neighbours, wrapping round only when asked", () => {
  const { effect } = prepare(board(3, 3));
  assert.deepEqual(press([0, 0, 0, 0, 0, 0, 0, 0, 0], effect, 0, 2), [1, 1, 0, 1, 0, 0, 0, 0, 0]);
  const wrapped = effects(board(3, 3, 2, "plus", true));
  assert.deepEqual(wrapped[0].sort(), [0, 1, 2, 3, 6]);
  // a 2-wide wrapped board meets the same cell from both sides
  assert.deepEqual(effects(board(1, 2, 3, "plus", true))[0].sort(), [0, 0, 0, 1, 1]);
  // steps count mod states: 2 steps then 4 steps (which with 3 states is 1)
  assert.deepEqual(effects({ rows: 1, cols: 2, states: 3, wrap: false, offsets: [[0, 0, 2], [0, 1, 4], [0, -1, 3]] })[0], [0, 0, 1]);
});

test("the classic 5×5 board: a quarter of boards can be solved, the rest can't", () => {
  const system = prepare(board(5, 5));
  assert.equal(system.free, 2);
  const one = new Array(25).fill(0);
  one[0] = 1; // a single corner light can't be turned off
  assert.equal(solve(system, one), null);
  // every light on takes 15 presses
  assert.equal(solve(system, new Array(25).fill(1)).moves, 15);
});

test("solutions turn the board off and have the fewest moves, for any states, pattern and edges", () => {
  const random = seeded(7);
  const cases = [
    [2, 3, 2, "plus", false], [3, 3, 2, "ring", false], [3, 3, 2, "plus", true], [2, 4, 3, "plus", false],
    [3, 3, 3, "x", true], [2, 3, 4, "plus", false], [2, 3, 4, "ring", true], [2, 3, 6, "square", false],
    [3, 2, 6, "plus", true], [2, 2, 4, "square", true], [3, 3, 2, "knight", false], [2, 3, 5, "ring", false],
    [2, 3, 3, "steps", false], [3, 2, 4, "steps", true], [2, 3, 6, "steps", false], [2, 3, 2, "steps", false],
  ];
  for (const [rows, cols, states, preset, wrap] of cases) {
    // ("steps": a pattern moving cells 1 to 5 steps, counted mod states)
    const offsets = preset === "steps" ? [[0, 0, 2], [0, 1], [1, 0, 3], [-1, 1, 5]] : PRESETS[preset].offsets;
    const system = prepare({ rows, cols, states, wrap, offsets });
    for (let trial = 0; trial < 6; trial++) {
      const cells = Array.from({ length: rows * cols }, () => Math.floor(random() * states));
      const result = solve(system, cells);
      const label = `${rows}×${cols} ${states} ${preset} ${wrap} ${cells}`;
      assert.equal(result?.moves ?? null, bruteForce(system, cells), label);
      if (result) {
        assert.ok(result.exact, label);
        assert.ok(applyPresses(cells, system.effect, result.presses, states).every((v) => v === 0), label);
      }
    }
  }
});

test("random boards can always be solved, and big ones solve quickly", () => {
  const random = seeded(11);
  for (const [rows, cols, states, preset, wrap] of [[5, 5, 2, "plus", false], [12, 12, 2, "plus", false], [12, 12, 4, "ring", true], [10, 7, 6, "knight", true], [9, 9, 3, "square", false]]) {
    const system = prepare(board(rows, cols, states, preset, wrap));
    for (let trial = 0; trial < 3; trial++) {
      const cells = randomBoard(system, random);
      assert.ok(cells.some(Boolean));
      const result = solve(system, cells);
      assert.ok(result, `${rows}×${cols}`);
      assert.ok(applyPresses(cells, system.effect, result.presses, states).every((v) => v === 0));
    }
  }
});
