// The Search game's logic: making word search puzzles from a word list, and showing their clues.
//
// A puzzle is a size × size grid of the letters A–Z (cells numbered across the rows from 0), with words hidden along
// straight lines in any of eight directions. Every word from the lists (of at least the minimum length) that can be
// read along a line in the grid is one of the puzzle's words, in the one place it was hidden, or part of one: so in
// the harder modes, where the clues don't say what the words are, any word found is a clue.

import { letters } from "../words/game.js";

export { letters };

export const DIFFICULTIES = ["easy", "medium", "hard", "expert"];
export const DIFFICULTY_NAMES = { easy: "Easy", medium: "Medium", hard: "Hard", expert: "Expert" };

// [rows, columns] steps: the four that read forwards (left to right or down) first, then their reverses.
export const DIRECTIONS = [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1]];
const FORWARDS = DIRECTIONS.slice(0, 4);

// The words a list's entries give a puzzle: each entry's letters without accents, in capitals ("Zürich" → ZURICH,
// and with phrases, "New York" → NEWYORK), with lengths from minLength to size, in the list's order, each with the
// first entry that gives it (an entry without capitals if there is one). Without phrases, entries with anything
// but letters are left out; without capitals, entries with capital letters.
export function puzzleWords(entries, { size, minLength, capitals, phrases }) {
  const words = new Map();
  for (const entry of entries) {
    const key = letters(entry);
    if (!/^[A-Z]+$/.test(key) || key.length < minLength || key.length > size) continue;
    const plain = entry.normalize("NFD").replace(/\p{M}/gu, "");
    if (!phrases && !/^\p{L}+$/u.test(plain)) continue;
    const capital = /\p{Lu}/u.test(entry);
    if (!capitals && capital) continue;
    const known = words.get(key);
    if (!known) words.set(key, entry);
    else if (/\p{Lu}/u.test(known) && !capital) words.set(key, entry);
  }
  return [...words].map(([key, entry]) => ({ key, entry }));
}

// A trie of words, for finding them in the grid: nested objects from letters, with end set where a word ends.
export function trieOf(keys) {
  const root = {};
  for (const key of keys) {
    let node = root;
    for (const c of key) node = node[c] ??= {};
    node.end = true;
  }
  return root;
}

// How often each letter comes up in some words, as cumulative counts for picking letters at random.
export function letterWeights(keys) {
  const counts = new Array(26).fill(1); // (every letter can come up)
  for (const key of keys) for (const c of key) counts[c.charCodeAt(0) - 65]++;
  let total = 0;
  return counts.map((n) => (total += n));
}

const randomLetter = (weights, random) => {
  const x = random() * weights[25];
  let i = 0;
  while (weights[i] <= x) i++;
  return String.fromCharCode(65 + i);
};

// The cells along a line: from a cell, in a direction, for a length (null if it leaves the grid).
export function lineCells(size, start, [dr, dc], length) {
  const [r, c] = [Math.floor(start / size), start % size];
  const [r2, c2] = [r + dr * (length - 1), c + dc * (length - 1)];
  if (r2 < 0 || c2 < 0 || r2 >= size || c2 >= size) return null;
  return Array.from({ length }, (_, i) => (r + dr * i) * size + c + dc * i);
}

// Whether one word holds another, either way round (CAT in CATALOGUE or in TACT), so finding it would be ambiguous.
const nested = (a, b) => {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return long.includes(short) || long.includes([...short].reverse().join(""));
};

// The share of the puzzle's words planted again with a letter changed or missing (near misses), by difficulty.
const NEAR_MISSES = { easy: 0, medium: 0, hard: 0.5, expert: 0.5 };
// For lists of more than this many words, those early in the list are likelier to be picked (lists are mostly in
// order of how common or well known their words are); a word's weight is 1 / (its place + RANK_SPREAD)², so about
// half the words picked are from the first RANK_SPREAD, 90% from the first ten times as many, and the rest later.
const RANKED = 1000;
// How many letters are tried in a cell holding part of an unwanted word.
const LETTER_TRIES = 6;
// How many places are tried for a word before it's left out.
const PLACE_TRIES = 30;
const RANK_SPREAD = 1000;

// A new puzzle: { size, difficulty, letters (a string of size² letters), words: [{ key, entry, cells }], nearMisses
// (how many were planted) }, or null if no puzzle with the words asked for could be made in time. words are the
// candidates (from puzzleWords), avoid a trie of every list word to keep out of the grid (other than as the
// puzzle's words), and minLength the length from which they count. Easy puzzles have no backwards words (only left
// to right, downwards, or diagonally down or up to the right); hard and expert ones have near misses.
export function makePuzzle({ size, count, difficulty, words, avoid, minLength, random = Math.random, time = 1500 }) {
  const until = Date.now() + time;
  const directions = difficulty === "easy" ? FORWARDS : DIRECTIONS;
  const weights = letterWeights(words.map((w) => w.key));
  // (cumulative weights for picking words)
  let total = 0;
  const cumulative = words.map((_, i) => (total += words.length > RANKED ? 1 / (i + RANK_SPREAD) ** 2 : 1));
  const pickIndex = () => {
    const x = random() * total;
    let [lo, hi] = [0, words.length - 1];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] <= x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  let best = null;
  for (let attempt = 0; attempt === 0 || Date.now() < until; attempt++) {
    const result = attemptPuzzle();
    if (result && result.words.length === count) return result;
    if (result && (!best || result.words.length > best.words.length)) best = result;
  }
  return best;

  function attemptPuzzle() {
    const grid = new Array(size * size).fill(null);
    const owner = new Array(size * size).fill(-1); // (the word or near miss whose letter a cell holds, if any)
    const placed = [];
    // (each word, tried in a few places; a word that won't fit is swapped for another)
    const fits = (cells, key) => cells.every((cell, i) => grid[cell] === null || grid[cell] === key[i]);
    // (a place for a word, at random, favouring places crossing other words, which makes the grid denser; but not
    // where the hidden words' letters alone would spell an unwanted word, which filling the rest couldn't change)
    const place = (key) => {
      const options = [];
      for (let start = 0; start < size * size; start++) {
        for (const dir of directions) {
          const cells = lineCells(size, start, dir, key.length);
          if (!cells || !fits(cells, key)) continue;
          const shared = cells.filter((cell) => grid[cell] !== null).length;
          if (shared === key.length) continue;
          options.push({ cells, weight: 1 + 2 * shared });
        }
      }
      let total = options.reduce((sum, o) => sum + o.weight, 0);
      for (let tries = 0; tries < PLACE_TRIES && options.length; tries++) {
        let x = random() * total;
        let i = 0;
        while (i < options.length - 1 && (x -= options[i].weight) >= 0) i++;
        const [{ cells, weight }] = options.splice(i, 1);
        total -= weight;
        const before = cells.map((cell) => grid[cell]);
        cells.forEach((cell, j) => (grid[cell] = key[j]));
        const all = [...placed, { cells }];
        if (cells.every((cell) => !unwanted(grid, size, avoid, minLength, all, cell).length)) return cells;
        cells.forEach((cell, j) => (grid[cell] = before[j]));
      }
      return null;
    };
    const chosen = [];
    for (let tries = 0; chosen.length < count && tries < count * 20; tries++) {
      const word = words[pickIndex()];
      if (chosen.some((w) => w.key === word.key || nested(w.key, word.key))) continue;
      chosen.push(word);
    }
    chosen.sort((a, b) => b.key.length - a.key.length);
    for (const word of chosen) {
      const cells = place(word.key);
      if (!cells) continue;
      cells.forEach((cell, i) => {
        grid[cell] = word.key[i];
        if (owner[cell] < 0) owner[cell] = placed.length;
      });
      placed.push({ ...word, cells });
    }
    if (!placed.length) return null;
    // near misses: a word with one letter changed (not its first), or without its last, in empty cells
    let nearMisses = 0;
    const misses = []; // (each near miss's cells)
    const wanted = Math.round(placed.length * NEAR_MISSES[difficulty]);
    for (let tries = 0; nearMisses < wanted && tries < wanted * 10; tries++) {
      const { key } = placed[Math.floor(random() * placed.length)];
      let miss;
      if (key.length > minLength && random() < 0.3) miss = key.slice(0, -1);
      else {
        const at = 1 + Math.floor(random() * (key.length - 1));
        const other = String.fromCharCode(65 + Math.floor(random() * 25));
        miss = key.slice(0, at) + (other >= key[at] ? String.fromCharCode(other.charCodeAt(0) + 1) : other) + key.slice(at + 1);
      }
      if (holdsWord(miss) || holdsWord([...miss].reverse().join(""))) continue;
      const options = [];
      for (let start = 0; start < size * size; start++) {
        for (const dir of directions) {
          const cells = lineCells(size, start, dir, miss.length);
          if (cells && cells.every((cell) => grid[cell] === null)) options.push(cells);
        }
      }
      if (!options.length) continue;
      const cells = options[Math.floor(random() * options.length)];
      cells.forEach((cell, i) => {
        grid[cell] = miss[i];
        owner[cell] = -2 - misses.length;
      });
      misses.push(cells);
      nearMisses++;
    }
    // fill the rest at random, then change filled letters until no unwanted word is left
    const free = [];
    grid.forEach((x, cell) => {
      if (x === null) {
        free.push(cell);
        grid[cell] = randomLetter(weights, random);
      }
    });
    const isFree = new Uint8Array(size * size);
    for (const cell of free) isFree[cell] = 1;
    for (let round = 0; round < 500; round++) {
      const found = unwanted(grid, size, avoid, minLength, placed);
      if (!found.length) return { size, difficulty, letters: grid.join(""), words: placed, nearMisses };
      for (const cells of found) {
        let changeable = cells.filter((cell) => isFree[cell]);
        if (!changeable.length) {
          // (made only of hidden words' and near misses' letters: a near miss among them is taken away, its letters
          // becoming free to change; with none, the attempt fails)
          const miss = cells.map((cell) => owner[cell]).find((o) => o <= -2);
          if (miss === undefined) return null;
          for (const cell of misses[-2 - miss]) {
            isFree[cell] = 1;
            owner[cell] = -1;
          }
          nearMisses--;
          changeable = misses[-2 - miss];
        }
        // (of a few letters tried, the one making the fewest unwanted words through the cell)
        const cell = changeable[Math.floor(random() * changeable.length)];
        let [bestLetter, fewest] = [grid[cell], Infinity];
        for (let t = 0; t < LETTER_TRIES && fewest > 0; t++) {
          grid[cell] = randomLetter(weights, random);
          const n = unwanted(grid, size, avoid, minLength, placed, cell).length;
          if (n < fewest) [bestLetter, fewest] = [grid[cell], n];
        }
        grid[cell] = bestLetter;
      }
      if (Date.now() > until + time) return null;
    }
    return null;
  }

  // (whether some list word of at least minLength letters is part of a string)
  function holdsWord(text) {
    for (let start = 0; start < text.length; start++) {
      let node = avoid;
      for (let k = start; k < text.length; k++) {
        if (!(node = node[text[k]])) break;
        if (node.end && k - start + 1 >= minLength) return true;
      }
    }
    return false;
  }
}

// The unwanted words in a grid (an array of letters): each a list of cells, being a word in the trie avoid, of at
// least minLength letters, read along a line, that isn't one of the puzzle's words (words, each { cells }) or part
// of one, in either direction. With through (a cell), only those that pass through it.
export function unwanted(grid, size, avoid, minLength, words, through = -1) {
  // (each cell's words, as the line each lies on and its place along it)
  const along = Array.from({ length: size * size }, () => []);
  words.forEach(({ cells }, w) => cells.forEach((cell, i) => along[cell].push([w, i])));
  const within = (cells) => {
    // (whether the cells are consecutive cells of one word, either way round)
    for (const [w, i] of along[cells[0]]) {
      const own = words[w].cells;
      const step = own[i + 1] === cells[1] ? 1 : own[i - 1] === cells[1] ? -1 : 0;
      if (step && cells.every((cell, j) => own[i + step * j] === cell)) return true;
    }
    return false;
  };
  const found = [];
  // (reading from a start cell in a direction, keeping words at least `reach` long: those passing through)
  const read = (r, c, dr, dc, reach) => {
    let node = avoid;
    for (let k = 0; ; k++) {
      const [x, y] = [r + dr * k, c + dc * k];
      if (x < 0 || y < 0 || x >= size || y >= size) break;
      node = node[grid[x * size + y]];
      if (!node) break;
      if (node.end && k + 1 >= minLength && k >= reach) {
        const cells = Array.from({ length: k + 1 }, (_, i) => (r + dr * i) * size + c + dc * i);
        if (!within(cells)) found.push(cells);
      }
    }
  };
  if (through >= 0) {
    const [r0, c0] = [Math.floor(through / size), through % size];
    for (const [dr, dc] of DIRECTIONS) {
      for (let back = 0; ; back++) {
        const [r, c] = [r0 - dr * back, c0 - dc * back];
        if (r < 0 || c < 0 || r >= size || c >= size) break;
        read(r, c, dr, dc, back);
      }
    }
    return found;
  }
  for (let start = 0; start < size * size; start++) {
    for (const [dr, dc] of DIRECTIONS) read(Math.floor(start / size), start % size, dr, dc, 0);
  }
  return found;
}

// A word's clue, by difficulty: easy shows the entry in capitals; medium only its first and last letters, with #
// for the others, keeping any spaces and punctuation;
// hard only # for each letter; expert has none (null).
export function clueText({ key, entry }, difficulty) {
  if (difficulty === "expert") return null;
  const shown = entry.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
  if (difficulty === "easy") return shown;
  const keep = new Set(difficulty === "medium" ? [0, key.length - 1] : []);
  let i = 0;
  return [...shown].map((c) => {
    if (!/\p{L}/u.test(c)) return c;
    // (a letter that folds into two, such as ß, counts as two)
    const n = letters(c).length;
    const out = [...Array(n)].map((_, j) => (keep.has(i + j) ? key[i + j] : "#")).join("");
    i += n;
    return out;
  }).join("");
}

// The word a line of cells picks out (either way round), as its index in words, or -1.
export function wordAt(words, cells) {
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const reversed = cells.slice().reverse();
  return words.findIndex((w) => same(w.cells, cells) || same(w.cells, reversed));
}
