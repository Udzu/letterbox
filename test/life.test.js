import { test } from "node:test";
import assert from "node:assert/strict";
import { EXAMPLES, RULES, bounds, centre, fitCells, formatRule, orient, key, keyX, keyY, onBoard, parsePattern, parseRule, randomCells, step, toRLE, wrapCells } from "../src/automata/life.js";

const LIFE = parseRule("B3/S23");
const cellsOf = (rle) => parsePattern(rle).cells;
const run = (cells, rule, n, board = null) => {
  for (let i = 0; i < n; i++) cells = step(cells, rule, board);
  return cells;
};
const coords = (cells) => [...cells].map((k) => [keyX(k), keyY(k)]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
const shifted = (cells, dx, dy) => new Set([...cells].map((k) => key(keyX(k) + dx, keyY(k) + dy)));
const same = (a, b) => assert.deepEqual(coords(a), coords(b));

test("keys hold negative and large coordinates", () => {
  for (const [x, y] of [[0, 0], [-1, -1], [12345, -678], [-(2 ** 25), 2 ** 25 - 1]]) {
    assert.equal(keyX(key(x, y)), x);
    assert.equal(keyY(key(x, y)), y);
  }
});

test("rulestrings are read in their usual forms", () => {
  assert.equal(formatRule(parseRule("B3/S23")), "B3/S23");
  assert.equal(formatRule(parseRule("b36s23")), "B36/S23");
  assert.equal(formatRule(parseRule("S23/B3")), "B3/S23");
  assert.equal(formatRule(parseRule("23/3")), "B3/S23");
  assert.equal(formatRule(parseRule("B2/S")), "B2/S");
  assert.equal(formatRule(parseRule(" B 3 / S 2 3 ")), "B3/S23");
  for (const bad of ["", "B9/S23", "B3S23X", "Life", "3/23/4"]) assert.equal(parseRule(bad), null, bad);
  for (const [, rule] of RULES) assert.equal(formatRule(parseRule(rule)), rule);
});

test("a blinker oscillates and a block stays put", () => {
  const blinker = cellsOf("3o!");
  same(step(blinker, LIFE), new Set([key(1, -1), key(1, 0), key(1, 1)]));
  same(run(blinker, LIFE, 2), blinker);
  const block = cellsOf("2o$2o!");
  same(step(block, LIFE), block);
});

test("the spaceships move and the pulsar has period 3", () => {
  const glider = cellsOf("bob$2bo$3o!");
  same(run(glider, LIFE, 4), shifted(glider, 1, 1));
  for (const name of ["Lightweight spaceship", "Middleweight spaceship", "Heavyweight spaceship"]) {
    const ship = cellsOf(EXAMPLES.find((e) => e.name === name).rle);
    same(run(ship, LIFE, 4), shifted(ship, -2, 0));
  }
  for (const rle of ["2o$2o!", "b2o$o2bo$b2o!"]) {
    const still = cellsOf(rle); // a block and a beehive
    same(step(still, LIFE), still);
  }
  const pulsar = cellsOf(EXAMPLES.find((e) => e.name === "Pulsar").rle);
  assert.equal(pulsar.size, 48);
  same(run(pulsar, LIFE, 3), pulsar);
  assert.notEqual(step(pulsar, LIFE).size, 48);
});

test("the methuselahs last as long as they should", () => {
  const diehard = cellsOf(EXAMPLES.find((e) => e.name === "Diehard").rle);
  assert.equal(run(diehard, LIFE, 129).size > 0, true);
  assert.equal(run(diehard, LIFE, 130).size, 0);
  const r = run(cellsOf("b2o$2o$bo!"), LIFE, 1103);
  assert.equal(r.size, 116); // stable from generation 1103, with 6 gliders flying off
});

test("the Gosper glider gun makes a glider every 30 generations", () => {
  const gun = cellsOf(EXAMPLES.find((e) => e.name === "Gosper glider gun").rle);
  assert.equal(gun.size, 36);
  const later = run(gun, LIFE, 30);
  const box = bounds(gun);
  const inside = new Set([...later].filter((k) => keyX(k) <= box.maxX && keyY(k) <= box.maxY));
  same(inside, gun);
  assert.equal(run(gun, LIFE, 120).size, 36 + 4 * 5);
});

test("the HighLife replicator copies itself", () => {
  const replicator = cellsOf(EXAMPLES.find((e) => e.name.startsWith("Replicator")).rle);
  assert.equal(replicator.size, 12);
  assert.equal(run(replicator, parseRule("B36/S23"), 12).size, 24);
});

test("wrapped boards join their edges", () => {
  const board = { width: 8, height: 8 };
  const glider = cellsOf("bob$2bo$3o!");
  same(run(glider, LIFE, 32, board), glider); // 8 cells across and down, a cell every 4 generations
  assert.equal(onBoard(-4, -4, board), true);
  assert.equal(onBoard(4, 0, board), false);
  same(wrapCells(new Set([key(4, 0), key(-5, -5)]), board), new Set([key(-4, 0), key(3, 3)]));
  // B0 works on a wrapped board: every empty cell is born
  assert.equal(step(new Set(), parseRule("B0/S"), board).size, 64);
});

test("boards with dead edges have no cells beyond them", () => {
  const full = new Set();
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) full.add(key(x, y));
  // on a 3 × 3 board, the corners have 3 neighbours and survive, the rest have more and die
  same(step(full, LIFE, { width: 3, height: 3, wrap: false }), new Set([key(-1, -1), key(1, -1), key(-1, 1), key(1, 1)]));
  // wrapped, every cell sees all eight others, so all die
  assert.equal(step(full, LIFE, { width: 3, height: 3, wrap: true }).size, 0);
  // a glider stops at the edge instead of going round
  const board = { width: 8, height: 8, wrap: false };
  const later = run(cellsOf("bob$2bo$3o!"), LIFE, 40, board);
  assert.ok([...later].every((k) => onBoard(keyX(k), keyY(k), board)));
  assert.notDeepEqual(coords(later), coords(run(cellsOf("bob$2bo$3o!"), LIFE, 40, { ...board, wrap: true })));
  // B0 fills a dead-edged board too
  assert.equal(step(new Set(), parseRule("B0/S"), board).size, 64);
  same(fitCells(new Set([key(0, 0), key(4, 0)]), board), new Set([key(0, 0)]));
  same(fitCells(new Set([key(0, 0), key(4, 0)]), { ...board, wrap: true }), new Set([key(0, 0), key(-4, 0)]));
});

test("S0 keeps lonely cells alive", () => {
  same(step(new Set([key(0, 0)]), parseRule("B3/S0"), null), new Set([key(0, 0)]));
});

test("patterns are read from RLE and plain text, and written as RLE", () => {
  const rle = "#N Glider\n#C a comment\nx = 3, y = 3, rule = B3/S23\nbo$2bo$3o!\n";
  const { cells, rule } = parsePattern(rle);
  assert.equal(rule, "B3/S23");
  same(cells, cellsOf("bob$2bo$3o!"));
  same(parsePattern("!Name: Glider\n.O.\n..O\nOOO\n").cells, cells);
  assert.equal(parsePattern("!Name: Glider\n.O.\n..O\nOOO\n").name, "Glider");
  assert.equal(parsePattern("#N Glider\nbo$2bo$3o!").name, "Glider");
  assert.equal(parsePattern("bo$2bo$3o!").name, null);
  same(parsePattern("2o2$2o!").cells, new Set([key(0, 0), key(1, 0), key(0, 2), key(1, 2)]));
  assert.match(parsePattern("").error, /no pattern/);
  assert.match(parsePattern("3b!").error, /no live cells/);
  assert.match(parsePattern("2o%o!").error, /“%”/);
  assert.match(parsePattern("asdasd").error, /“a”/); // only b and o are cells
  assert.match(parsePattern("2A$bB!").error, /“A”/); // (no multi-state patterns)
  assert.match(parsePattern("99999999o!").error, /too big/);
  assert.match(parsePattern("1000001o!").error, /over 1,000,000 live cells/);
  assert.match(parsePattern("1000o$".repeat(1001) + "!").error, /over 1,000,000 live cells/);
  same(parsePattern("#C a comment\n.O.\n#C another\n..O\nOOO\n").cells, cells); // comments in plaintext aren't rows
  assert.equal(toRLE(cells, "B3/S23"), "x = 3, y = 3, rule = B3/S23\nbo$2bo$3o!\n");
  assert.equal(toRLE(parsePattern("2o2$2o!").cells, "B3/S23"), "x = 2, y = 3, rule = B3/S23\n2o2$2o!\n");
  for (const e of EXAMPLES) same(cellsOf(toRLE(cellsOf(e.rle), e.rule)), cellsOf(e.rle));
  const big = randomCells(0, 0, 50, 50, { random: (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })() });
  const text = toRLE(big, "B3/S23");
  assert.ok(text.split("\n").every((line) => line.length <= 70));
  same(cellsOf(text), centre(big).size ? shifted(big, -bounds(big).minX, -bounds(big).minY) : big);
});

test("orient turns and flips patterns", () => {
  const glider = centre(cellsOf("bob$2bo$3o!")); // heading down and right
  same(orient(glider, 4), glider);
  same(orient(glider, 0, true), centre(cellsOf("bob$o$3o!")));
  same(orient(orient(glider, 0, true), 0, true), glider);
  same(orient(glider, 1), centre(cellsOf("o$obo$2o!"))); // a quarter turn clockwise: heading down and left
  // all eight orientations of a glider are different, and each still flies
  const all = [0, 1, 2, 3].flatMap((t) => [orient(glider, t), orient(glider, t, true)]);
  assert.equal(new Set(all.map((c) => JSON.stringify(coords(c)))).size, 8);
  for (const g of all) assert.equal(run(g, LIFE, 4).size, 5);
  // turning the gun points its gliders the other way
  const gun = cellsOf(EXAMPLES.find((e) => e.name === "Gosper glider gun").rle);
  assert.equal(run(orient(gun, 2), LIFE, 120).size, 56);
});

test("the examples start on a wrapped 100 × 100 board", () => {
  for (const e of EXAMPLES) assert.deepEqual(e.board, { width: 100, height: 100, wrap: true }, e.name);
});

test("centre puts the middle of a pattern at the origin", () => {
  const c = centre(cellsOf("3o!"));
  same(c, new Set([key(-1, 0), key(0, 0), key(1, 0)]));
  assert.deepEqual(bounds(c), { minX: -1, maxX: 1, minY: 0, maxY: 0 });
});
