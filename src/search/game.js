// The Search game's logic: making word search puzzles from a word list, and showing their clues.
//
// A puzzle is a size × size grid of the letters A–Z (cells numbered across the rows from 0), with words hidden along
// straight lines in any of eight directions (or four, without diagonals). Every word from the list (of at least the
// minimum length) that can be read along a line in the grid is one of the puzzle's words, in the one place it was
// hidden, or part of one: so in the harder modes, where the clues don't say what the words are, any word found is a
// clue. With bent words, a word's path can turn between letters (but not use a cell twice); then no other path spells
// one of the puzzle's words, though other list words can be read along bent paths.

import { letters } from "../words/game.js";

export { letters };

export const DIFFICULTIES = ["easy", "medium", "hard", "expert"];
export const DIFFICULTY_NAMES = { easy: "Easy", medium: "Medium", hard: "Hard", expert: "Expert" };

// [rows, columns] steps: the four that read forwards (left to right or down) first, then their reverses.
export const DIRECTIONS = [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1]];

// The steps words can take: all eight directions, or with diagonals false only the four across and down; with
// forwards, only those reading forwards (left to right or down, or diagonally to the right).
export function stepsFor(diagonals = true, forwards = false) {
  return DIRECTIONS.filter(([dr, dc], i) => (diagonals || !dr || !dc) && (!forwards || i < 4));
}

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

// A random path of length cells from start, each a step (of steps) from the last and none used twice, with
// ok(cell, i) for the i-th cell: null if none is found within a few hundred steps. Cells for which prefer(cell)
// holds are tried first, half the time.
function randomPath(size, start, length, steps, ok, random, prefer = () => false) {
  if (!ok(start, 0)) return null;
  const path = [start];
  const used = new Set(path);
  let budget = 300;
  const extend = () => {
    if (path.length === length) return true;
    if (--budget < 0) return false;
    const last = path.at(-1);
    const [r, c] = [Math.floor(last / size), last % size];
    const next = [];
    for (const [dr, dc] of steps) {
      const [r2, c2] = [r + dr, c + dc];
      const cell = r2 * size + c2;
      if (r2 >= 0 && c2 >= 0 && r2 < size && c2 < size && !used.has(cell) && ok(cell, path.length)) next.push(cell);
    }
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    if (random() < 0.5) next.sort((a, b) => prefer(b) - prefer(a));
    for (const cell of next) {
      path.push(cell);
      used.add(cell);
      if (extend()) return true;
      path.pop();
      used.delete(cell);
    }
    return false;
  };
  return extend() ? path : null;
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
// How many random paths are found for a bent word, to pick a place from.
const PATHS = 80;

// A new puzzle: { size, difficulty, minLength, bent, diagonals, letters (a string of size² letters), words: [{ key,
// entry, cells }], nearMisses (how many were planted) }, or null if no puzzle with the words asked for could be made
// in time. words are the candidates (from puzzleWords), avoid a trie of every list word to keep out of the grid
// (other than as the puzzle's words), and minLength the length from which they count. Easy puzzles have no
// backwards words (only left to right, downwards, or diagonally down or up to the right; when bent, each step one of
// those); hard and expert ones have near misses. With bent, words' paths can turn; without diagonals, words only go
// across and down.
export function makePuzzle({ size, count, difficulty, words, avoid, minLength, bent = false, diagonals = true, random = Math.random, time = 1500 }) {
  const until = Date.now() + time;
  const directions = stepsFor(diagonals, difficulty === "easy");
  const mode = { steps: stepsFor(diagonals), bent };
  // (places a word of some length could go, where ok(cell, i) holds for its i-th cell, each { cells, shared }, with
  // shared how many cells already have its letter: every straight line, or for bent words some random paths)
  const placesFor = (length, ok, filled) => {
    const places = [];
    if (bent) {
      for (let k = 0; k < PATHS; k++) {
        const cells = randomPath(size, Math.floor(random() * size * size), length, directions, ok, random, filled);
        if (cells) places.push({ cells, shared: cells.filter(filled).length });
      }
      return places;
    }
    for (let start = 0; start < size * size; start++) {
      for (const dir of directions) {
        const cells = lineCells(size, start, dir, length);
        if (cells && cells.every((cell, i) => ok(cell, i))) places.push({ cells, shared: cells.filter(filled).length });
      }
    }
    return places;
  };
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
    // (a place for a word, at random, favouring places crossing other words, which makes the grid denser; but not
    // where the hidden words' letters alone would spell an unwanted word, which filling the rest couldn't change)
    const place = (key) => {
      const options = placesFor(key.length, (cell, i) => grid[cell] === null || grid[cell] === key[i], (cell) => grid[cell] !== null)
        .filter(({ shared }) => shared < key.length)
        .map(({ cells, shared }) => ({ cells, weight: 1 + 2 * shared }));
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
        if (cells.every((cell) => !unwanted(grid, size, avoid, minLength, all, cell, mode).length)) return cells;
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
      const options = placesFor(miss.length, (cell) => grid[cell] === null, () => false);
      if (!options.length) continue;
      const { cells } = options[Math.floor(random() * options.length)];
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
      const found = unwanted(grid, size, avoid, minLength, placed, -1, mode);
      if (!found.length) return { size, difficulty, minLength, bent, diagonals, letters: grid.join(""), words: placed, nearMisses };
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
          const n = unwanted(grid, size, avoid, minLength, placed, cell, mode).length;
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
// least minLength letters, read along a line (in one of steps), that isn't one of the puzzle's words (words, each
// { cells }) or part of one, in either direction; and with bent, any other path (of steps) spelling one of the
// puzzle's words. With through (a cell), only those that pass through it.
export function unwanted(grid, size, avoid, minLength, words, through = -1, { steps = DIRECTIONS, bent = false } = {}) {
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
    for (const [dr, dc] of steps) {
      for (let back = 0; ; back++) {
        const [r, c] = [r0 - dr * back, c0 - dc * back];
        if (r < 0 || c < 0 || r >= size || c >= size) break;
        read(r, c, dr, dc, back);
      }
    }
  } else {
    for (let start = 0; start < size * size; start++) {
      for (const [dr, dc] of steps) read(Math.floor(start / size), start % size, dr, dc, 0);
    }
  }
  if (bent) {
    for (const { cells } of words) {
      const key = cells.map((cell) => grid[cell]);
      if (through >= 0 && !key.includes(grid[through])) continue;
      for (const path of pathsSpelling(grid, size, key, steps)) {
        if (through >= 0 && !path.includes(through)) continue;
        if (!same(path, cells) && !same(path, cells.slice().reverse())) found.push(path);
      }
    }
  }
  return found;
}

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// Every path (each cell a step, of steps, from the last, none used twice) spelling some letters in a grid.
function pathsSpelling(grid, size, key, steps) {
  const paths = [];
  const path = [];
  const extend = (cell) => {
    path.push(cell);
    if (path.length === key.length) paths.push(path.slice());
    else {
      const [r, c] = [Math.floor(cell / size), cell % size];
      for (const [dr, dc] of steps) {
        const [r2, c2] = [r + dr, c + dc];
        const next = r2 * size + c2;
        if (r2 >= 0 && c2 >= 0 && r2 < size && c2 < size && grid[next] === key[path.length] && !path.includes(next)) extend(next);
      }
    }
    path.pop();
  };
  grid.forEach((x, cell) => x === key[0] && extend(cell));
  return paths;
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

// Whether a word (its letters) could be one of the puzzle's words still to find (those not in found), given their
// clues: never when they're shown (easy); with the same first and last letters and length (medium); the same length
// (hard); or any word (expert).
export function fitsClue(key, words, found, difficulty) {
  if (difficulty === "easy") return false;
  return words.some((w, i) => !found.includes(i) && (difficulty === "expert" || (w.key.length === key.length &&
    (difficulty === "hard" || (w.key[0] === key[0] && w.key.at(-1) === key.at(-1))))));
}

// Whether a trie holds a word.
export function inTrie(trie, key) {
  let node = trie;
  for (const c of key) if (!(node = node[c])) return false;
  return node.end === true;
}

// The word a line (or path) of cells picks out (either way round), as its index in words, or -1.
export function wordAt(words, cells) {
  const reversed = cells.slice().reverse();
  return words.findIndex((w) => same(w.cells, cells) || same(w.cells, reversed));
}
