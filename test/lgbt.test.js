import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { counts, decade, filterSongs, fromHash, toHash } from "../src/lgbt/filter.js";

const SONGS = [
  { year: 1928, language: "English", song: "Prove It On Me Blues", artist: "Ma Rainey", video: "a" },
  { year: 1928, language: "German", song: "Wenn die beste Freundin", artist: "Marlene Dietrich", video: "b" },
  { year: 1972, language: "English", song: "Queen Bitch", artist: "David Bowie", video: "c" },
  { year: 1974, language: "English", song: "Rebel Rebel", artist: "David Bowie", video: "d" },
  { year: 1977, language: "French", song: "Déréglée", artist: "Marie France", video: null },
];
const none = { decade: null, year: null, language: null, artist: null, q: null };
const names = (selection) => filterSongs(SONGS, { ...none, ...selection }).map((s) => s.song);

test("filters combine, and search covers the song, artist and year, ignoring case and accents", () => {
  assert.deepEqual(names({ decade: "1920s" }), ["Prove It On Me Blues", "Wenn die beste Freundin"]);
  assert.deepEqual(names({ decade: "1970s", year: "1974" }), ["Rebel Rebel"]);
  assert.deepEqual(names({ language: "German" }), ["Wenn die beste Freundin"]);
  assert.deepEqual(names({ artist: "David Bowie", decade: "1970s" }), ["Queen Bitch", "Rebel Rebel"]);
  assert.deepEqual(names({ q: "deregle" }), ["Déréglée"]);
  assert.deepEqual(names({ q: "1928 rainey" }), ["Prove It On Me Blues"]);
  assert.deepEqual(names({ q: "french" }), []); // the language only shows as a flag
});

test("counts for a facet ignore its own filter (and decades ignore the year)", () => {
  assert.deepEqual(counts(SONGS, { ...none, decade: "1970s", year: "1974" }, "decade"), new Map([["1920s", 2], ["1970s", 3]]));
  assert.deepEqual(counts(SONGS, { ...none, language: "English" }, "artist"), new Map([["Ma Rainey", 1], ["David Bowie", 2]]));
  assert.equal(decade(1989), "1980s");
});

test("the selection round-trips through the URL hash, dropping a year outside its decade", () => {
  const selection = { decade: "1970s", year: "1977", language: "French", artist: "Marie France", q: "a b&c" };
  assert.deepEqual(fromHash(toHash(selection)), selection);
  assert.equal(toHash(none), "");
  assert.equal(fromHash("#decade=1970s&year=1985").year, null);
  assert.equal(fromHash("#decade=seventies").decade, null);
});

test("the built Queer Old Songs run from the 1920s to the 1980s, in order, each with a known language", () => {
  const { lists, flags } = JSON.parse(readFileSync(new URL("../src/lgbt/data.json", import.meta.url), "utf8"));
  const songs = lists.queer;
  assert.equal(songs.length, 173);
  assert.equal(decade(songs[0].year), "1920s");
  assert.equal(decade(songs.at(-1).year), "1980s");
  songs.forEach((s, i) => { if (i) assert.ok(s.year >= songs[i - 1].year); assert.ok(s.language === "English" || s.language === "Yiddish" || flags[s.language], s.song); });
});
