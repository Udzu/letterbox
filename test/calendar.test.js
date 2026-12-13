import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dateLabel, daysIn, fromHash, isReal, kindOf, matches, parseDate, toHash } from "../src/calendar/filter.js";

test("dates are read with or without a year, and may not exist", () => {
  assert.deepEqual(parseDate("04-23"), { month: 4, day: 23, year: null });
  assert.deepEqual(parseDate("1992-04-29"), { month: 4, day: 29, year: 1992 });
  assert.deepEqual(parseDate("08-33"), { month: 8, day: 33, year: null });
  assert.equal(parseDate("13-01"), null);
  assert.equal(parseDate("04-00"), null);
  assert.equal(parseDate("4-23"), null);
  assert.equal(daysIn(2), 29);
  assert.ok(isReal(2, 29));
  assert.ok(!isReal(2, 30));
  assert.ok(!isReal(8, 33));
  assert.equal(dateLabel({ month: 4, day: 29, year: 1992 }), "29 April 1992");
  assert.equal(dateLabel({ month: 2, day: 30, year: null }), "30 February");
});

test("a selection is a month, a day, a date or everything, and round-trips through the URL hash", () => {
  const song = { month: 4, day: 23 };
  assert.ok(matches(song, { month: null, day: null }));
  assert.ok(matches(song, { month: 4, day: null }));
  assert.ok(matches(song, { month: null, day: 23 }));
  assert.ok(matches(song, { month: 4, day: 23 }));
  assert.ok(!matches(song, { month: 5, day: 23 }));
  for (const s of [{ month: null, day: null }, { month: 4, day: null }, { month: null, day: 33 }, { month: 12, day: 31 }]) assert.deepEqual(fromHash(toHash(s)), { kind: null, ...s });
  assert.equal(toHash({ month: 2, day: 30 }), "#month=2&day=30");
  assert.deepEqual(fromHash("#month=13&day=0"), { month: null, day: null, kind: null });
});

test("the built data's songs are in date order, with no date repeated", () => {
  const { songs } = JSON.parse(readFileSync(new URL("../src/calendar/data.json", import.meta.url), "utf8"));
  assert.ok(songs.length > 0);
  songs.forEach((s, i) => {
    if (i) assert.ok(s.month * 100 + s.day > songs[i - 1].month * 100 + songs[i - 1].day, s.song);
  });
});

test("songs are of three kinds, which narrow down a selection", () => {
  assert.equal(kindOf({ month: 4, day: 23, year: null }), "no-year");
  assert.equal(kindOf({ month: 4, day: 29, year: 1992 }), "year");
  assert.equal(kindOf({ month: 2, day: 30, year: null }), "unreal");
  assert.ok(matches({ month: 4, day: 29, year: 1992 }, { month: 4, day: null, kind: "year" }));
  assert.ok(!matches({ month: 4, day: 23, year: null }, { month: 4, day: null, kind: "year" }));
  const s = { month: 8, day: null, kind: "unreal" };
  assert.equal(toHash(s), "#month=8&kind=unreal");
  assert.deepEqual(fromHash(toHash(s)), { kind: null, ...s });
  assert.deepEqual(fromHash("#kind=x"), { month: null, day: null, kind: null });
});
