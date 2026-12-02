import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { charOf, codePoint, fromHash, GROUPS, inGroup, label, LETTERS, matches, matchesChar, matchesWords, pairOf, toHash, words } from "../src/aatozz/filter.js";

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
  assert.ok(!matches(song, { first: null, last: null, diagonal: true }));
  assert.ok(matches({ pair: "aa" }, { first: null, last: null, diagonal: true }));
});

test("a title's words have a letter, digit, & or + in them", () => {
  assert.equal(words("★").length, 0);
  assert.equal(words("Both Sides, Now").length, 3);
  assert.equal(words("I'm Like a Lawyer With the Way I'm Always Trying to Get You Off (Me & You)").length, 17);
  assert.equal(words("hope is a dangerous thing for a woman like me to have - but I have it").length, 16);
  assert.ok(matchesWords({ words: 3 }, { words: null, tens: null }));
  assert.ok(matchesWords({ words: 0 }, { words: 0, tens: null }));
  assert.ok(!matchesWords({ words: 3 }, { words: 4, tens: null }));
  assert.ok(matchesWords({ words: 14 }, { words: null, tens: 1 }));
  assert.ok(!matchesWords({ words: 20 }, { words: null, tens: 1 }));
});

test("a One title's character ignores quotes around it and a full stop after it", () => {
  assert.equal(charOf("!"), "!");
  assert.equal(charOf('"'), '"');
  assert.equal(charOf("."), ".");
  assert.equal(charOf('"A"'), "A");
  assert.equal(charOf("H."), "H");
  assert.equal(charOf("Y?"), "Y");
  assert.equal(charOf("?"), "?");
  assert.equal(charOf("🌈"), "🌈");
  assert.equal(charOf("No"), null);
  assert.equal(codePoint("¥"), "U+00A5");
  assert.equal(codePoint("🌈"), "U+1F308");
  const groups = (c) => Object.keys(GROUPS).filter((g) => inGroup(c, g));
  assert.deepEqual([" ", "!", "~", "0", "Q", "q", "¥", "‽", "Á", "🌈", "花", "ʰ", "ǅ"].map(groups), [[], ["punctuation"], ["symbols"], ["numbers"], ["letters", "upper"], ["letters", "lower"], ["symbols", "beyond"], ["punctuation", "beyond"], ["letters", "upper", "beyond"], ["symbols", "beyond"], ["letters", "unicase", "beyond"], ["letters", "unicase", "beyond"], ["letters", "beyond"]]);
  assert.ok(matchesChar({ char: "q" }, { char: null, group: "lower" }));
  assert.ok(matchesChar({ char: "Â" }, { char: null, group: "upper" }));
  assert.ok(!matchesChar({ char: "Q" }, { char: null, group: "lower" }));
  assert.ok(matchesChar({ char: "魚" }, { char: null, group: "unicase" }));
  assert.ok(!matchesChar({ char: "a" }, { char: null, group: "unicase" }));
  assert.ok(matchesChar({ char: "Q" }, { char: "Q", group: null }));
});

test("the selection round-trips through the URL hash", () => {
  const none = { list: null, first: null, last: null, diagonal: false, words: null, tens: null, char: null, group: null };
  for (const selection of [{ list: "one" }, { list: "one", char: "&" }, { list: "one", char: "+" }, { list: "one", char: " " }, { list: "one", char: "🌈" }, { list: "one", group: "numbers" }, { first: "a", last: "b" }, { first: "q" }, { last: "z" }, { diagonal: true }, { list: "countup" }, { list: "countup", words: 0 }, { list: "countup", words: 53 }, { list: "countup", tens: 0 }, { list: "countup", tens: 5 }]) {
    assert.deepEqual(fromHash(toHash({ ...none, ...selection })), { ...none, ...selection });
  }
  assert.equal(toHash(none), "");
  assert.equal(toHash({ ...none, diagonal: true }), "#diagonal");
  assert.equal(toHash({ ...none, list: "countup", words: 12 }), "#countup&words=12");
  assert.deepEqual(fromHash("#first=ab&last=1"), none);
  assert.equal(toHash({ ...none, list: "countup", tens: 1 }), "#countup&words=10-19");
  assert.deepEqual(fromHash("#countup&words=x"), { ...none, list: "countup" });
  assert.deepEqual(fromHash("#countup&words=10-29"), { ...none, list: "countup" });
  assert.equal(toHash({ ...none, list: "one", group: "numbers" }), "#one&group=numbers");
  assert.deepEqual(fromHash("#one&char=ab&group=x"), { ...none, list: "one" });
});

test("the built data has a song for each pair, Aa to Zz, in order", () => {
  const { songs } = JSON.parse(readFileSync(new URL("../src/aatozz/data.json", import.meta.url), "utf8"));
  assert.deepEqual(songs.map((s) => s.pair), LETTERS.flatMap((a) => LETTERS.map((b) => a + b)));
  for (const s of songs) assert.equal(pairOf(s.song), s.pair);
});

test("the built Count Up songs have more and more words, from none", () => {
  const { countup } = JSON.parse(readFileSync(new URL("../src/aatozz/data.json", import.meta.url), "utf8"));
  assert.equal(countup[0].words, 0);
  countup.forEach((s, i) => { assert.equal(words(s.song).length, s.words); if (i) assert.ok(s.words > countup[i - 1].words); });
});

test("the built One songs each have a character, in Unicode order", () => {
  const { one } = JSON.parse(readFileSync(new URL("../src/aatozz/data.json", import.meta.url), "utf8"));
  one.forEach((s, i) => { assert.equal(charOf(s.song), s.char); if (i) assert.ok(s.char.codePointAt(0) > one[i - 1].char.codePointAt(0)); });
});
