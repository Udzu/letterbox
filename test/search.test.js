import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseWords } from "../src/patterns/wordlist.js";
import { clueText, fitsClue, letters, lineCells, makePuzzle, puzzleWords, stepsFor, trieOf, unwanted, wordAt } from "../src/search/game.js";

const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const english = parseWords(readFileSync(new URL("../wordlists/english.txt", import.meta.url), "utf8"));
const englishTrie = trieOf(english.map(letters).filter((k) => /^[A-Z]+$/.test(k)));

test("the words a list gives a puzzle", () => {
  const entries = ["Zürich", "moon", "Moon", "New York", "ox", "encyclopaedias", "naïve", "Москва"];
  const settings = { size: 12, minLength: 3, capitals: false, phrases: false };
  assert.deepEqual(puzzleWords(entries, settings).map((w) => w.key), ["MOON", "NAIVE"]);
  const all = puzzleWords(entries, { ...settings, capitals: true, phrases: true });
  assert.deepEqual(all.map((w) => [w.key, w.entry]), [["ZURICH", "Zürich"], ["MOON", "moon"], ["NEWYORK", "New York"], ["NAIVE", "naïve"]]);
});

test("clues by difficulty", () => {
  const word = { key: "NEWYORK", entry: "New York" };
  assert.equal(clueText(word, "easy"), "NEW YORK");
  assert.equal(clueText(word, "medium"), "N## ###K");
  assert.equal(clueText({ key: "INTERESTING", entry: "interesting" }, "medium"), "I#########G"); // (whatever the length)
  assert.equal(clueText({ key: "CLUE", entry: "clue" }, "medium"), "C##E");
  assert.equal(clueText(word, "hard"), "### ####");
  assert.equal(clueText(word, "expert"), null);
  assert.equal(clueText({ key: "STRASS", entry: "Straß" }, "medium"), "S####S"); // (ß as two letters)
});

test("unwanted words: any list word in the grid but the hidden ones and their parts", () => {
  // 3 × 3: CAT along the top, hidden, and down the left, not
  const grid = [..."CATAXXTXX"];
  const avoid = trieOf(["CAT", "TAC", "AT"]);
  const spelt = (words) => unwanted(grid, 3, avoid, 3, words).map((cells) => cells.join(",")).sort();
  // (CAT and TAC down the left; not along the top, either way round, nor AT, being too short)
  assert.deepEqual(spelt([{ cells: [0, 1, 2] }]), ["0,3,6", "6,3,0"]);
  assert.deepEqual(spelt([{ cells: [0, 1, 2] }, { cells: [6, 3, 0] }]), []);
  // (only those through a cell)
  assert.deepEqual(unwanted(grid, 3, avoid, 3, [{ cells: [0, 1, 2] }], 3).length, 2);
  assert.deepEqual(unwanted(grid, 3, avoid, 3, [{ cells: [0, 1, 2] }], 4).length, 0);
});

test("generated puzzles hide each word once, with no other list word in the grid", () => {
  const random = seeded(3);
  for (const [size, count, difficulty, minLength] of [[8, 6, "easy", 4], [12, 10, "medium", 4], [12, 10, "hard", 3], [15, 15, "expert", 5]]) {
    const words = puzzleWords(english, { size, minLength, capitals: false, phrases: false });
    const p = makePuzzle({ size, count, difficulty, words, avoid: englishTrie, minLength, random, time: 10000 });
    assert.ok(p, `${size} ${difficulty}`);
    assert.equal(p.words.length, count);
    assert.equal(p.letters.length, size * size);
    for (const w of p.words) {
      assert.equal(w.cells.map((c) => p.letters[c]).join(""), w.key);
      assert.equal(wordAt(p.words, w.cells.slice().reverse()), p.words.indexOf(w));
    }
    assert.deepEqual(unwanted([...p.letters], size, englishTrie, minLength, p.words), [], `${size} ${difficulty}`);
    if (difficulty === "easy") {
      // (no backwards words: each reads left to right, down, or diagonally down or up to the right)
      for (const w of p.words) assert.ok([1, size, size + 1, 1 - size].includes(w.cells[1] - w.cells[0]));
    }
    if (difficulty !== "easy" && difficulty !== "medium") assert.ok(p.nearMisses > 0, "near misses");
  }
});

test("lines of cells", () => {
  assert.deepEqual(lineCells(4, 0, [1, 1], 4), [0, 5, 10, 15]);
  assert.equal(lineCells(4, 1, [1, 1], 4), null);
  assert.deepEqual(lineCells(4, 12, [-1, 1], 3), [12, 9, 6]);
});

test("bent puzzles and ones without diagonals: each word's path is the only one spelling it", () => {
  const random = seeded(4);
  for (const [size, count, difficulty, bent, diagonals] of [[12, 10, "medium", true, true], [12, 10, "hard", true, false], [8, 6, "easy", true, true], [12, 10, "hard", false, false]]) {
    const words = puzzleWords(english, { size, minLength: 4, capitals: false, phrases: false });
    const p = makePuzzle({ size, count, difficulty, words, avoid: englishTrie, minLength: 4, bent, diagonals, random, time: 10000 });
    assert.ok(p, `${size} ${difficulty} ${bent} ${diagonals}`);
    assert.equal(p.words.length, count);
    const steps = stepsFor(diagonals, difficulty === "easy").map(([dr, dc]) => dr * size + dc);
    for (const w of p.words) {
      assert.equal(w.cells.map((c) => p.letters[c]).join(""), w.key);
      // (each step one the puzzle allows, and none wrapping round the grid's edge)
      for (let i = 1; i < w.cells.length; i++) {
        const [a, b] = [w.cells[i - 1], w.cells[i]];
        assert.ok(steps.includes(b - a) && Math.abs((a % size) - (b % size)) <= 1);
      }
      assert.equal(new Set(w.cells).size, w.cells.length);
    }
    assert.deepEqual(unwanted([...p.letters], size, englishTrie, 4, p.words, -1, { steps: stepsFor(diagonals), bent }), []);
  }
});

test("unwanted: another path spelling a hidden word, when bent", () => {
  // 3 × 3: CAT along the top, hidden; and the C below it, then diagonally up to the same A and T
  const grid = [..."CATCXXTXX"];
  const avoid = trieOf([]);
  const hidden = [{ cells: [0, 1, 2] }];
  assert.deepEqual(unwanted(grid, 3, avoid, 3, hidden, -1, { bent: false }), []);
  assert.deepEqual(unwanted(grid, 3, avoid, 3, hidden, -1, { bent: true }).map((p) => p.join(",")), ["3,1,2"]);
  // (but not without diagonals)
  assert.deepEqual(unwanted(grid, 3, avoid, 3, hidden, -1, { bent: true, steps: stepsFor(false) }), []);
});

test("which other words could be ones still to find, given the clues", () => {
  const words = [{ key: "COIN" }, { key: "CHAIN" }];
  assert.equal(fitsClue("CHIN", words, [], "easy"), false);
  assert.equal(fitsClue("CHIN", words, [], "medium"), true);
  assert.equal(fitsClue("CHIN", words, [0], "medium"), false); // (COIN found already)
  assert.equal(fitsClue("CORN", words, [], "medium"), true);
  assert.equal(fitsClue("CORD", words, [], "medium"), false);
  assert.equal(fitsClue("CORD", words, [], "hard"), true);
  assert.equal(fitsClue("CORDS", words, [1], "hard"), false);
  assert.equal(fitsClue("ANYTHING", words, [], "expert"), true);
});
