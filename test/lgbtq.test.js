import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { counts, decade, filterSongs, fromHash, generation, lifeText, toHash } from "../src/lgbtq/filter.js";

const SONGS = [
  { year: 1928, language: "English", song: "Prove It On Me Blues", artist: "Ma Rainey", video: "a" },
  { year: 1928, language: "German", song: "Wenn die beste Freundin", artist: "Marlene Dietrich", video: "b" },
  { year: 1972, language: "English", song: "Queen Bitch", artist: "David Bowie", video: "c" },
  { year: 1974, language: "English", song: "Rebel Rebel", artist: "David Bowie", video: "d" },
  { year: 1977, language: "French", song: "Déréglée", artist: "Marie France", video: null },
];
const none = { list: null, decade: null, year: null, language: null, artist: null, nationality: null, generation: null, team: null, q: null };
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
  const selection = { ...none, decade: "1970s", year: "1977", language: "French", artist: "Marie France", q: "a b&c" };
  assert.deepEqual(fromHash(toHash(selection)), selection);
  assert.equal(toHash(none), "");
  assert.equal(fromHash("#decade=1970s&year=1985").year, null);
  assert.equal(fromHash("#decade=seventies").decade, null);
  const jazz = { ...none, list: "jazz", nationality: "British", generation: "Silent", team: "mixed" };
  assert.deepEqual(fromHash(toHash(jazz)), jazz);
  assert.equal(toHash(jazz), "#jazz&nationality=British&generation=Silent&team=mixed");
  assert.equal(fromHash("#jazz&generation=Hippies&team=all").generation, null);
});

const JAZZ = [
  { song: "Ev'ry Time We Say Goodbye", artist: "Ella Fitzgerald", writers: [{ name: "Cole Porter", nationality: "American", born: 1891, died: 1964, approx: 0 }], year: 1891, approx: 0, note: null, mixed: false, video: "a" },
  { song: "Maybe This Time", artist: "Liza Minnelli", writers: [{ name: "John Kander", nationality: "American", born: 1927, died: null, approx: 0 }, { name: "Fred Ebb", nationality: "American", born: 1928, died: 2004, approx: 0 }], year: 1927, approx: 0, note: null, mixed: false, video: "b" },
  { song: "Abrah", artist: "Debra Kreisberg", writers: [{ name: "Debra Kreisberg", nationality: "American", born: 1969, died: null, approx: 1 }], year: 1969, approx: 1, note: null, mixed: false, video: "c" },
  { song: "Sugar Rum Cherry", artist: "Duke Ellington", writers: [{ name: "Piotr Tchaikovsky", nationality: "Russian", born: 1840, died: 1893, approx: 0 }], year: 1840, approx: 0, note: "arranged Billy Strayhorn, …", mixed: false, video: "d" },
  { song: "Down Hearted Blues", artist: "Bessie Smith", writers: [{ name: "Alberta Hunter", nationality: "American", born: 1895, died: 1984, approx: 0 }], year: 1895, approx: 0, note: null, mixed: true, video: "e" },
];
const jazzNames = (selection) => filterSongs(JAZZ, { ...none, list: "jazz", ...selection }).map((s) => s.song);

test("LGBTQ Jazz songs filter by generation (of the first songwriter) and co-writers, and search covers what the cards show", () => {
  assert.deepEqual(jazzNames({ generation: "Greatest" }), ["Maybe This Time"]);
  assert.deepEqual(jazzNames({ generation: "Gen X" }), ["Abrah"]);
  assert.deepEqual(jazzNames({ team: "mixed" }), ["Down Hearted Blues"]);
  assert.equal(jazzNames({ team: "queer" }).length, 4);
  assert.deepEqual(jazzNames({ nationality: "Russian" }), ["Sugar Rum Cherry"]);
  assert.deepEqual(counts(JAZZ, { ...none, generation: "Greatest" }, "nationality"), new Map([["American", 1]])); // a pair counts once
  assert.deepEqual(jazzNames({ q: "russian" }), []); // the nationality only shows as a flag
  assert.deepEqual(jazzNames({ q: "ebb" }), ["Maybe This Time"]);
  assert.deepEqual(jazzNames({ q: "strayhorn" }), ["Sugar Rum Cherry"]);
  assert.deepEqual(jazzNames({ q: "lost generation" }), ["Ev'ry Time We Say Goodbye", "Down Hearted Blues"]);
  assert.deepEqual(jazzNames({ q: "1964" }), ["Ev'ry Time We Say Goodbye"]);
  assert.deepEqual(counts(JAZZ, { ...none, team: "queer" }, "generation"), new Map([["Lost", 1], ["Greatest", 1], ["Gen X", 1], ["Gilded", 1]]));
  assert.equal(generation(1927), "Greatest");
  assert.equal(generation(1928), "Silent");
  assert.equal(generation(1996), "Millennials");
  assert.equal(lifeText(JAZZ[0].writers[0]), "1891–1964");
  assert.equal(lifeText(JAZZ[2].writers[0]), "b. ~1969");
  assert.equal(lifeText({ born: 1957, approx: 2, died: null }), "b. ~1957?");
});

test("the built Queer Old Songs run from the 1920s to the 1980s, in order, each with a known language", () => {
  const { lists, flags } = JSON.parse(readFileSync(new URL("../src/lgbtq/data.json", import.meta.url), "utf8"));
  const songs = lists.queer;
  assert.equal(songs.length, 173);
  assert.equal(decade(songs[0].year), "1920s");
  assert.equal(decade(songs.at(-1).year), "1980s");
  songs.forEach((s, i) => { if (i) assert.ok(s.year >= songs[i - 1].year); assert.ok(s.language === "English" || s.language === "Yiddish" || flags[s.language], s.song); });
});

test("the built LGBTQ Jazz songs are in order of their songwriters' birth, each in a generation", () => {
  const { lists } = JSON.parse(readFileSync(new URL("../src/lgbtq/data.json", import.meta.url), "utf8"));
  const songs = lists.jazz;
  assert.equal(songs.length, 100);
  songs.forEach((s, i) => { if (i) assert.ok(s.year >= songs[i - 1].year, s.song); assert.ok(generation(s.year), s.song); assert.ok(s.writers.length, s.song); });
  const { flags } = JSON.parse(readFileSync(new URL("../src/lgbtq/data.json", import.meta.url), "utf8"));
  for (const s of songs) for (const w of s.writers) assert.ok(flags[w.nationality], `${w.name}: ${w.nationality}`);
});
