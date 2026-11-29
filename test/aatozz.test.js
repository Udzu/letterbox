import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fromHash, label, LETTERS, matches, pairOf, toHash } from "../src/aatozz/filter.js";

test("a title's pair is its first and last letters, ignoring anything else", () => {
  assert.equal(pairOf("Abacab"), "ab");
  assert.equal(pairOf("G. O. V."), "gv");
  assert.equal(pairOf("O. J"), "oj");
  assert.equal(pairOf("Bar-B-Q"), "bq");
  assert.equal(pairOf("Ex-Factor"), "er");
  assert.equal(pairOf("Éclair"), "er");
  assert.equal(pairOf("…"), null);
  assert.equal(label("gv"), "Gv");
});

test("a selection is a row, a column, a square or everything", () => {
  const song = { pair: "ab" };
  assert.ok(matches(song, { first: null, last: null }));
  assert.ok(matches(song, { first: "a", last: null }));
  assert.ok(matches(song, { first: null, last: "b" }));
  assert.ok(matches(song, { first: "a", last: "b" }));
  assert.ok(!matches(song, { first: "a", last: "c" }));
  assert.ok(!matches(song, { first: "b", last: null }));
});

test("the selection round-trips through the URL hash", () => {
  for (const selection of [{ first: "a", last: "b" }, { first: "q", last: null }, { first: null, last: "z" }]) assert.deepEqual(fromHash(toHash(selection)), selection);
  assert.equal(toHash({ first: null, last: null }), "");
  assert.deepEqual(fromHash("#first=ab&last=1"), { first: null, last: null });
});

test("the built data has a song for each pair, Aa to Zz, in order", () => {
  const { songs } = JSON.parse(readFileSync(new URL("../src/aatozz/data.json", import.meta.url), "utf8"));
  assert.deepEqual(songs.map((s) => s.pair), LETTERS.flatMap((a) => LETTERS.map((b) => a + b)));
  for (const s of songs) assert.equal(pairOf(s.song), s.pair);
});
