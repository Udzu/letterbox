import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { counts, decade, filterSongs, fromHash, lifeText, OCCUPATIONS, period, sortSongs, toHash } from "../src/women/filter.js";

const woman = (name, born, died, approx = 0, diedApprox = 0) => ({ name, born, died, approx, diedApprox });
const SONGS = [
  { song: "Cleopatra", artist: "The Lumineers", occupations: ["Royalty"], women: [woman("Cleopatra", -69, -30)], year: -69, video: "a" },
  { song: "Joan of Arc", artist: "Leonard Cohen", occupations: ["Religion"], women: [woman("Joan of Arc", 1412, 1431, 1)], year: 1412, video: "b" },
  { song: "Saint Teresa of Avila", artist: "Nanci Griffith", occupations: ["Religion"], women: [woman("Teresa of Ávila", 1515, 1582)], year: 1515, video: "c" },
  { song: "Billie Holiday", artist: "Warpaint", occupations: ["Music"], women: [woman("Billie Holiday", 1915, 1959)], year: 1915, video: "d" },
  { song: "Grace Kelly", artist: "MIKA", occupations: ["Stage & screen", "Royalty"], women: [woman("Grace Kelly", 1929, 1982)], year: 1929, video: "e" },
];
const none = { period: null, decade: null, occupation: null, q: null, sort: null };
const names = (selection) => filterSongs(SONGS, { ...none, ...selection }).map((s) => s.song);

test("periods run from BC through AD 1–1399 to each century, with decades from the 1400s", () => {
  assert.equal(period(-69), "BC");
  assert.equal(period(636), "1–1399");
  assert.equal(period(1412), "1400s");
  assert.equal(period(1929), "1900s");
  assert.equal(decade(1929), "1920s");
  assert.equal(decade(636), null);
});

test("years show BC once for a BC life, and ~ and ? for estimates", () => {
  assert.equal(lifeText(woman("Cleopatra", -69, -30)), "69–30 BC");
  assert.equal(lifeText(woman("Jezebel", -870, -842, 2, 1)), "~870?–~842 BC");
  assert.equal(lifeText(woman("Mary", -18, null, 2)), "~18? BC–?");
  assert.equal(lifeText(woman("Joan of Arc", 1412, 1431, 1)), "~1412–1431");
});

test("filters combine, an occupation matches either of a song's, and search covers what the cards show", () => {
  assert.deepEqual(names({ period: "1900s" }), ["Billie Holiday", "Grace Kelly"]);
  assert.deepEqual(names({ period: "1900s", decade: "1910s" }), ["Billie Holiday"]);
  assert.deepEqual(names({ occupation: "Royalty" }), ["Cleopatra", "Grace Kelly"]);
  assert.deepEqual(names({ q: "avila" }), ["Saint Teresa of Avila"]);
  assert.deepEqual(names({ q: "30 bc" }), ["Cleopatra"]);
  assert.deepEqual(names({ q: "mika" }), ["Grace Kelly"]);
  assert.deepEqual(names({ q: "stage" }), ["Grace Kelly"]);
  assert.deepEqual(counts(SONGS, { ...none, occupation: "Religion" }, "period"), new Map([["1400s", 1], ["1500s", 1]]));
  assert.deepEqual(counts(SONGS, { ...none, period: "1900s", decade: "1920s" }, "decade"), new Map([["1910s", 1], ["1920s", 1]]));
});

test("the selection round-trips through the URL hash, dropping a decade outside its century", () => {
  const selection = { period: "1900s", decade: "1920s", occupation: "Politics & law", q: "a b&c", sort: "name" };
  assert.deepEqual(fromHash(toHash(selection)), selection);
  assert.equal(toHash(none), "");
  assert.equal(fromHash("#period=1800s&decade=1920s").decade, null);
  assert.equal(fromHash("#period=1–1399&decade=0630s").decade, null);
  assert.equal(fromHash("#occupation=Pirates").occupation, null);
  assert.equal(fromHash("#sort=birth").sort, null);
});

test("songs sort by birth (as they are) or by name", () => {
  const songs = SONGS.map((s, i) => ({ ...s, nameOrder: [2, 4, 5, 1, 3][i] }));
  assert.deepEqual(sortSongs(songs, null).map((s) => s.song), SONGS.map((s) => s.song));
  assert.deepEqual(sortSongs(songs, "name").map((s) => s.song), ["Billie Holiday", "Cleopatra", "Grace Kelly", "Joan of Arc", "Saint Teresa of Avila"]);
});

test("the built songs are in order of birth, each with women and known occupations", () => {
  const { songs } = JSON.parse(readFileSync(new URL("../src/women/data.json", import.meta.url), "utf8"));
  assert.equal(songs.length, 100);
  songs.forEach((s, i) => {
    if (i) assert.ok(s.year >= songs[i - 1].year, s.song);
    assert.ok(s.women.length && s.occupations.length && s.occupations.every((o) => OCCUPATIONS.includes(o)), s.song);
  });
});
