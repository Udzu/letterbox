import { test } from "node:test";
import assert from "node:assert/strict";
import { EXAMPLES, NEIGHBOURHOODS, complement, isRule, mirror, outputs, pathData, rowText, run, startRow, step } from "../src/automata/elementary.js";

const text = (row) => Array.from(row).join("");
const row = (s) => Uint8Array.from(s, Number);

test("the neighbourhoods go from 111 to 000, and outputs reads a rule's bits", () => {
  assert.deepEqual(NEIGHBOURHOODS[0], [1, 1, 1]);
  assert.deepEqual(NEIGHBOURHOODS[3], [1, 0, 0]);
  assert.deepEqual(NEIGHBOURHOODS[7], [0, 0, 0]);
  assert.deepEqual(outputs(30), [0, 1, 1, 1, 1, 0, 0, 0]); // 30 = 00011110, bit 0 first
  assert.ok(isRule(0) && isRule(255) && !isRule(256) && !isRule(-1) && !isRule(1.5));
});

test("mirror and complement give the known equivalent rules", () => {
  assert.equal(mirror(30), 86);
  assert.equal(complement(30), 135);
  assert.equal(mirror(complement(30)), 149);
  assert.equal(mirror(110), 124);
  assert.equal(complement(110), 137);
  assert.equal(mirror(90), 90);
  assert.equal(complement(90), 165);
  for (let rule = 0; rule < 256; rule++) {
    assert.equal(mirror(mirror(rule)), rule);
    assert.equal(complement(complement(rule)), rule);
    assert.equal(mirror(complement(rule)), complement(mirror(rule)));
  }
});

test("mirrored and complemented rules give mirrored and negative pictures", () => {
  const start = startRow("random", 31, { random: (() => { let s = 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; })() });
  for (const rule of [30, 45, 110]) {
    const rows = run(start, rule, 20, true);
    run(start.slice().reverse(), mirror(rule), 20, true).forEach((r, g) => assert.equal(text(r), text(rows[g]).split("").reverse().join("")));
    run(start.map((c) => 1 - c), complement(rule), 20, true).forEach((r, g) => assert.equal(text(r), text(rows[g].map((c) => 1 - c))));
  }
});

test("step applies the rule, with wrapped or dead ends", () => {
  assert.equal(text(step(row("0001000"), 30, true)), "0011100");
  assert.equal(text(step(row("0011100"), 30, true)), "0110010");
  assert.equal(text(step(row("0001000"), 90, true)), "0010100");
  assert.equal(text(step(row("1000000"), 90, true)), "0100001"); // the ends are neighbours
  assert.equal(text(step(row("1000000"), 90, false)), "0100000");
  assert.equal(text(step(row("0000000"), 1, false)), "1111111"); // 000 → 1
  assert.equal(text(step(row("1100110"), 184, true)), "1010101"); // traffic: a car moves right if there's room
});

test("run gives the start row and each generation after it", () => {
  const rows = run(row("000010000"), 90, 3, false);
  assert.deepEqual(rows.map(text), ["000010000", "000101000", "001000100", "010101010"]);
});

test("startRow makes single-cell, random and custom rows", () => {
  assert.equal(text(startRow("one", 5)), "00100");
  assert.equal(text(startRow("one", 4)), "0010");
  assert.equal(text(startRow("random", 4, { random: (() => { const r = [0.1, 0.9, 0.4, 0.6]; return () => r.shift(); })() })), "1010");
  assert.equal(text(startRow("custom", 7, { cells: "101" })), "0010100");
  assert.equal(text(startRow("custom", 3, { cells: "11011" })), "101");
  assert.equal(rowText(row("0010100")), "101");
  assert.equal(rowText(row("000")), "");
});

test("pathData draws runs of cells as rectangles", () => {
  assert.equal(pathData([row("0110"), row("1001")], 2), "M2 0h4v2h-4zM0 2h2v2h-2zM6 2h2v2h-2z");
});

test("the examples are valid", () => {
  for (const e of EXAMPLES) {
    assert.ok(isRule(e.rule), e.name);
    assert.ok(["one", "random", "custom"].includes(e.start), e.name);
  }
});
