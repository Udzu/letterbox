// The Search page: find words hidden in a grid of letters, with the words taken from the word list
// shared with the other pages (see game.js).

import { parseWords } from "../patterns/wordlist.js";
import { DIFFICULTIES, DIFFICULTY_NAMES, clueText, fitsClue, inTrie, letters, makePuzzle, puzzleWords, stepsFor, trieOf, wordAt } from "./game.js";

const SETTINGS_KEY = "search-settings";
const GAME_KEY = "search-game";
const DEFAULTS = { difficulty: "easy", size: 12, count: 10, minLength: 4, capitals: false, phrases: false, diagonals: true, bent: false };
const LIMITS = { size: [5, 20], count: [1, 40], minLength: [2, 10] };
// the colours of found words' marks, in turn
const COLOURS = ["#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4", "#42d4f4", "#f032e6", "#9a6324", "#469990", "#808000"];

const $ = (id) => document.getElementById(id);

const storage = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch (e) {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  },
};

const count = (n, noun) => `${n.toLocaleString()} ${noun}${n === 1 ? "" : "s"}`;
const entries = (n) => `${n.toLocaleString()} ${n === 1 ? "entry" : "entries"}`;
const duration = (ms) => {
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
};

// ---- the lists, kept in IndexedDB under the same keys as the Patterns page's

const DB = { name: "patterns", store: "wordlist" };
const SLOTS = {
  words: { key: "list", load: "load-words", clear: "clear-words", info: "words-info", file: "words-file", none: "None loaded", list: null },
};

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB.name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(DB.store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storeList(slot, value) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DB.store, "readwrite");
      if (value === null) tx.objectStore(DB.store).delete(slot.key);
      else tx.objectStore(DB.store).put(value, slot.key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // storage unavailable: the list lasts until the page is closed
  }
}

async function fetchList(slot) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const request = db.transaction(DB.store).objectStore(DB.store).get(slot.key);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  }
}

const makeList = (name, text) => ({ name, entries: parseWords(text) });

async function loadListFile(slot) {
  const file = $(slot.file).files[0];
  if (!file) return;
  $(slot.info).textContent = "Loading…";
  const text = await file.text();
  $(slot.file).value = "";
  slot.list = makeList(file.name, text);
  listsChanged();
  storeList(slot, { name: file.name, text });
}

function clearList(slot) {
  slot.list = null;
  listsChanged();
  storeList(slot, null);
}

// the words to avoid in the grid (every word in the list, as a trie), made when first needed
let avoidCache = null;
function avoidTrie() {
  if (!avoidCache) {
    const keys = [];
    for (const slot of Object.values(SLOTS)) {
      for (const entry of slot.list?.entries ?? []) {
        const key = letters(entry);
        if (/^[A-Z]+$/.test(key)) keys.push(key);
      }
    }
    avoidCache = trieOf(keys);
  }
  return avoidCache;
}

// the words a puzzle can hide, for the current lists and some settings
let wordsCache = null;
function hideable(s) {
  const key = JSON.stringify([s.size, s.minLength, s.capitals, s.phrases]);
  if (wordsCache?.key !== key) {
    const source = SLOTS.words.list;
    wordsCache = { key, words: source ? puzzleWords(source.entries, s) : null };
  }
  return wordsCache.words;
}

function listsChanged() {
  avoidCache = null;
  wordsCache = null;
  for (const slot of Object.values(SLOTS)) {
    $(slot.clear).disabled = slot.list === null;
    $(slot.info).textContent = slot.list === null ? slot.none : `${slot.list.name}: ${entries(slot.list.entries.length)}`;
  }
  showCounts();
  changed();
}

// ---- settings

function readSettings() {
  const int = (id, [min, max]) => {
    const n = Number($(id).value);
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  };
  return {
    difficulty: $("difficulty").value,
    size: int("size", LIMITS.size),
    count: int("count", LIMITS.count),
    minLength: int("min-length", LIMITS.minLength),
    capitals: $("capitals").checked,
    phrases: $("phrases").checked,
    diagonals: $("diagonals").checked,
    bent: $("bent").checked,
  };
}

function loadSettings() {
  const s = { ...DEFAULTS, ...storage.get(SETTINGS_KEY) };
  if (!DIFFICULTIES.includes(s.difficulty)) s.difficulty = DEFAULTS.difficulty;
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    if (!Number.isInteger(s[key]) || s[key] < min || s[key] > max) s[key] = DEFAULTS[key];
  }
  return s;
}

function applySettings(s) {
  $("difficulty").value = s.difficulty;
  $("size").value = s.size;
  $("count").value = s.count;
  $("min-length").value = s.minLength;
  $("capitals").checked = s.capitals;
  $("phrases").checked = s.phrases;
  $("diagonals").checked = s.diagonals;
  $("bent").checked = s.bent;
}

// After a setting changes (soon after, for a number being typed, which may not be finished): a new puzzle with it
// straight away if nothing's been done on this one, or else New puzzle in blue and a line saying what the next
// puzzle will be.
function settingsChanged(e) {
  const s = readSettings();
  const saved = loadSettings();
  for (const key of Object.keys(LIMITS)) if (s[key] === null) s[key] = saved[key];
  storage.set(SETTINGS_KEY, s);
  showCounts();
  changed(e?.target?.type === "number" ? 600 : 0);
}

// (the line and blue button only show when the puzzle won't be remade: not while a new one is waiting to be made)
let changeTimer = null;
function changed(delay = 0) {
  clearTimeout(changeTimer);
  const auto = () => untouched() && waiting().length > 0 && canMake();
  if (auto()) {
    showNext(true);
    changeTimer = setTimeout(() => (auto() && !making ? newGame({ auto: true }) : showNext()), delay);
  } else showNext();
}

// Whether a puzzle can be made with the settings and list as they are.
function canMake() {
  const s = readSettings();
  const words = valid(s) && hideable(s);
  return Boolean(words) && words.length >= s.count;
}

// What the next puzzle would differ in from this one, given the settings now, as short phrases.
function waiting() {
  const made = game?.settings;
  const s = readSettings();
  if (!made || !valid(s)) return [];
  const parts = [];
  if (s.size !== made.size) parts.push(`${s.size} × ${s.size}`);
  if (s.difficulty !== made.difficulty) parts.push(DIFFICULTY_NAMES[s.difficulty]);
  if (s.count !== made.count) parts.push(count(s.count, "word"));
  if (s.minLength !== made.minLength) parts.push(`at least ${count(s.minLength, "letter")}`);
  for (const [key, label] of [["capitals", "capitals"], ["phrases", "phrases"], ["diagonals", "diagonal words"]]) {
    if (s[key] !== made[key]) parts.push(`${s[key] ? "with" : "without"} ${label}`);
  }
  if (s.bent !== made.bent) parts.push(s.bent ? "bent words" : "straight words");
  const list = SLOTS.words.list?.name;
  if (list && list !== game.lists?.[0]) parts.push(`words from ${list}`);
  return parts;
}

// Whether nothing's been done on the puzzle: no words found (or extra ones), no hints, and not given up.
const untouched = () => game && !over() && !game.found.length && !game.hinted.length && !game.extra.length;

function showNext(hide = false) {
  const next = !making && !hide ? waiting() : [];
  $("new-game").classList.toggle("unsaved", next.length > 0);
  $("next-puzzle").textContent = next.length ? `Next puzzle: ${next.join(", ")}. Click New puzzle to start it.` : "";
}

const valid = (s) => s.size !== null && s.count !== null && s.minLength !== null;

// What each difficulty means, shown beside it.
const DIFFICULTY_NOTES = {
  easy: "Clues show the words; none backwards.",
  medium: "Clues show only first and last letters.",
  hard: "Clues show only lengths; includes near misses.",
  expert: "No clues, just a count; includes near misses.",
};

function showCounts() {
  const s = readSettings();
  $("difficulty-note").textContent = DIFFICULTY_NOTES[s.difficulty];
  $("size-echo").textContent = s.size ?? "";
  $("counts").classList.toggle("error", !valid(s));
  if (!valid(s)) {
    // (what's out of range, and the range)
    const names = { size: "The grid size", count: "The number of words", minLength: "The shortest word length" };
    $("counts").textContent = Object.entries(LIMITS).filter(([key]) => s[key] === null)
      .map(([key, [min, max]]) => `${names[key]} must be a whole number from ${min} to ${max}.`).join(" ");
    $("new-game").disabled = true;
    return;
  }
  const words = hideable(s);
  $("counts").textContent = !words ? "Load a word list to play."
    : `${count(words.length, "word")} with these settings${words.length < s.count ? ": fewer than the puzzle needs" : ""}.`;
  $("new-game").disabled = !words || words.length < s.count;
}

// ---- the game

// { puzzle: { size, difficulty, minLength, bent, diagonals, letters, words: [{ key, entry, cells }], nearMisses },
// found: [index of each word found, in order], hinted: [index of each word hinted at], extra: [other list words
// found that fitted a clue], start, end, gaveUp, lists }
let game = null;
// a line being picked out: { from, to, pointer, again } (cells), or a first tap: { from, to: from, tapped }; for bent
// words, a path: { path (cells), pointer (while dragging), grew (whether the drag added cells), again }
let picking = null;

const over = () => game !== null && game.end !== undefined;
const playing = () => game !== null && !over();

function save() {
  storage.set(GAME_KEY, game);
}

function setMessage(text, cls = "") {
  $("message").className = cls;
  $("message").textContent = text;
}

// (with auto, made because a setting changed: the page stays where it is)
let making = false;
function newGame({ auto = false } = {}) {
  const s = readSettings();
  if (making || !canMake()) return;
  const words = hideable(s);
  if (playing() && game.found.length && !confirm("Start a new puzzle? This one isn't finished.")) return;
  making = true;
  showNext();
  setMessage("Making a puzzle…");
  // (after the message is shown)
  setTimeout(() => {
    const puzzle = makePuzzle({ size: s.size, count: s.count, difficulty: s.difficulty, words, avoid: avoidTrie(), minLength: s.minLength,
      bent: s.bent, diagonals: s.diagonals, time: 3000 });
    making = false;
    if (!puzzle) {
      setMessage("Couldn't make a puzzle with these settings: try a bigger grid, fewer words or longer ones.", "error");
      showNext();
      return;
    }
    game = { puzzle, settings: s, found: [], hinted: [], extra: [], start: Date.now(), lists: [SLOTS.words.list?.name ?? null] };
    picking = null;
    setMessage(puzzle.words.length < s.count ? `Only ${count(puzzle.words.length, "word")} would fit.` : "");
    save();
    draw();
    // (settings changed while it was being made: another)
    changed();
    // on narrow screens the game is below the settings
    if (!auto && matchMedia("(max-width: 899px)").matches) $("game-section").scrollIntoView({ behavior: "smooth" });
  }, 20);
}

function giveUp() {
  if (!playing()) return;
  game.end = Date.now();
  game.gaveUp = true;
  picking = null;
  const left = game.puzzle.words.length - game.found.length;
  setMessage(`Given up, with ${count(left, "word")} still to find: they're in grey.`);
  save();
  draw();
}

function hint() {
  if (!playing()) return;
  const { words } = game.puzzle;
  const left = words.map((_, i) => i).filter((i) => !game.found.includes(i) && !game.hinted.includes(i));
  if (!left.length) {
    setMessage("Every word left has been hinted at.");
    return;
  }
  game.hinted.push(left[Math.floor(Math.random() * left.length)]);
  save();
  draw();
}

// A line (or path) of cells picked out (either way round): found if it's a hidden word; else if it's another word
// from the list that the clues left open, kept as an extra word; else wrong, which is shown unless quiet (as when a
// path is tapped out a letter at a time). Gives "found", "extra" or null.
function pick(cells, quiet = false) {
  const { words } = game.puzzle;
  const w = wordAt(words, cells);
  if (w < 0 || game.found.includes(w)) {
    const extra = w < 0 && extraWord(cells);
    if (extra) {
      if (!game.extra.includes(extra)) game.extra.push(extra);
      setMessage(`${extra} is a word, but not one hidden here.`);
      save();
      draw();
      return "extra";
    }
    if (quiet) return null;
    // (a brief grey mark where the line was)
    drawMarks(cells);
    setTimeout(() => drawMarks(), 400);
    return null;
  }
  game.found.push(w);
  if (game.found.length === words.length) {
    game.end = Date.now();
    const hints = game.hinted.length ? `, with ${count(game.hinted.length, "hint")}` : "";
    setMessage(`Found all ${count(words.length, "word")} in ${duration(game.end - game.start)}${hints}.`, "win");
  } else setMessage("");
  save();
  draw();
  return "found";
}

// The word from the list that some cells spell (either way round) if it isn't a hidden one, has at least the
// puzzle's minimum length, and could be a word still to find, given the clues; else null.
function extraWord(cells) {
  const { letters: grid, words, difficulty, minLength = 2 } = game.puzzle;
  if (!SLOTS.words.list || cells.length < minLength) return null;
  const key = cells.map((cell) => grid[cell]).join("");
  for (const k of [key, [...key].reverse().join("")]) {
    if (!words.some((w) => w.key === k) && inTrie(avoidTrie(), k) && fitsClue(k, words, game.found, difficulty)) return k;
  }
  return null;
}

// ---- drawing

function draw() {
  const shown = game !== null;
  $("play").hidden = !shown;
  $("hint").disabled = !playing();
  $("give-up").disabled = !playing();
  if (!shown) {
    $("details").textContent = "";
    return;
  }
  const { size, letters: grid, difficulty } = game.puzzle;
  $("grid-wrap").style.setProperty("--n", size);
  const gridEl = $("grid");
  gridEl.style.setProperty("--n", size);
  if (gridEl.children.length !== size * size || gridEl.dataset.letters !== grid) {
    gridEl.replaceChildren(...[...grid].map((c, cell) => {
      const el = document.createElement("div");
      el.className = "cell";
      el.dataset.cell = cell;
      el.textContent = c;
      return el;
    }));
    gridEl.dataset.letters = grid;
  }
  const hinted = new Set(game.hinted.filter((w) => !game.found.includes(w)).map((w) => game.puzzle.words[w].cells[0]));
  for (const el of gridEl.children) {
    const cell = Number(el.dataset.cell);
    el.classList.toggle("hint", playing() && hinted.has(cell));
    el.classList.toggle("start", picking?.tapped === true && picking.from === cell || (picking?.path?.includes(cell) && !picking.pointer) === true);
  }
  drawMarks();
  drawClues();
  const [words] = game.lists ?? [];
  const { bent, diagonals = true } = game.puzzle;
  $("details").textContent = [`${size} × ${size}`, DIFFICULTY_NAMES[difficulty], count(game.puzzle.words.length, "word"),
    bent && "bent", !diagonals && "no diagonals",
    ...(game.puzzle.nearMisses ? [count(game.puzzle.nearMisses, "near miss").replace("misss", "misses")] : []), words]
    .filter(Boolean).join(" · ");
}

// The marks over the grid: found words, missed ones (once given up), the line being picked out, and any wrong one.
function drawMarks(wrong = null) {
  const svg = $("marks");
  const { size, words } = game.puzzle;
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  const centre = (cell) => [(cell % size) + 0.5, Math.floor(cell / size) + 0.5];
  // (through every cell, for bent words; a word of one cell is a dot)
  const line = (cells, cls, colour = null) => {
    const points = (cells.length > 1 ? cells : [cells[0], cells[0]]).map((cell) => centre(cell).join(",")).join(" ");
    return `<polyline class="${cls}" points="${points}"${colour ? ` stroke="${colour}"` : ""}/>`;
  };
  const parts = game.found.map((w, i) => line(words[w].cells, "found", COLOURS[i % COLOURS.length]));
  if (game.gaveUp) words.forEach((w, i) => !game.found.includes(i) && parts.push(line(w.cells, "missed")));
  if (picking?.path) parts.push(line(picking.path, "picking"));
  else if (picking && !picking.tapped) parts.push(line(lineBetween(picking.from, picking.to), "picking"));
  if (wrong) parts.push(line(wrong, "wrong"));
  svg.innerHTML = parts.join("");
}

function drawClues() {
  const { words, difficulty } = game.puzzle;
  const list = $("clue-list");
  const left = words.length - game.found.length;
  $("clue-count").textContent = over() && !game.gaveUp ? `All ${count(words.length, "word")} found.`
    : `${count(game.found.length, "word")} found, ${left.toLocaleString()} to go.`;
  const items = [];
  if (difficulty === "expert") {
    // (only the words found, in the order found, and once given up, the rest)
    for (const w of game.found) items.push({ text: words[w].entry.toUpperCase(), cls: "found" });
    if (game.gaveUp) words.forEach((w, i) => !game.found.includes(i) && items.push({ text: w.entry.toUpperCase(), cls: "missed" }));
  } else {
    // (in order, by length for hard puzzles, whose clues show only that; a found word takes the place of a clue
    // like it, so a hard puzzle's found words fill the first clues of their length)
    const order = words.map((w, i) => i).sort((a, b) => {
      const [x, y] = [words[a], words[b]];
      return difficulty === "hard" ? x.key.length - y.key.length || clueText(x, "hard").localeCompare(clueText(y, "hard")) : x.key.localeCompare(y.key);
    });
    const shownAs = new Map(); // (for hard puzzles: each clue's place, to the word found there)
    if (difficulty === "hard") {
      const free = [...order];
      for (const w of game.found) {
        const at = free.findIndex((i) => clueText(words[i], "hard") === clueText(words[w], "hard"));
        shownAs.set(free[at], w);
        free.splice(at, 1);
      }
    }
    for (const i of order) {
      const w = difficulty === "hard" ? shownAs.get(i) : game.found.includes(i) ? i : undefined;
      if (w !== undefined) items.push({ text: words[w].entry.toUpperCase(), cls: "found" });
      else if (game.gaveUp) items.push({ text: words[i].entry.toUpperCase(), cls: "missed" });
      else items.push({ text: clueText(words[i], difficulty), cls: "" });
    }
  }
  list.replaceChildren(...items.map(({ text, cls }) => {
    const li = document.createElement("li");
    li.textContent = text.normalize("NFD").replace(/\p{M}/gu, "");
    if (cls) li.className = cls;
    return li;
  }));
  const extra = game.extra ?? [];
  $("extra").hidden = !extra.length;
  $("extra").textContent = `Also found, but not hidden here: ${extra.join(", ")}`;
}

// ---- picking out words with the pointer

// The cell under a point, clamped to the grid.
function cellAt(e) {
  const rect = $("grid").getBoundingClientRect();
  const { size } = game.puzzle;
  const clamp = (x) => Math.max(0, Math.min(size - 1, x));
  const c = clamp(Math.floor(((e.clientX - rect.left) / rect.width) * size));
  const r = clamp(Math.floor(((e.clientY - rect.top) / rect.height) * size));
  return r * size + c;
}

// The cell whose middle a point is near (within a little under half a cell, so that a diagonal drag between two
// cells' corners touches neither), or -1.
function cellNear(e) {
  const rect = $("grid").getBoundingClientRect();
  const { size } = game.puzzle;
  const [x, y] = [((e.clientX - rect.left) / rect.width) * size, ((e.clientY - rect.top) / rect.height) * size];
  const [c, r] = [Math.floor(x), Math.floor(y)];
  if (r < 0 || c < 0 || r >= size || c >= size || Math.hypot(x - c - 0.5, y - r - 0.5) > 0.42) return -1;
  return r * size + c;
}

// Whether two cells are a step apart (diagonally too, if the puzzle allows that).
function nextTo(a, b) {
  const { size, diagonals = true } = game.puzzle;
  const [dr, dc] = [Math.abs(Math.floor(a / size) - Math.floor(b / size)), Math.abs((a % size) - (b % size))];
  return dr <= 1 && dc <= 1 && dr + dc > 0 && (diagonals || dr + dc === 1);
}

// The cells from one cell towards another, snapped to the nearest of the eight directions (or four, without
// diagonals).
function lineBetween(from, to) {
  const { size, diagonals = true } = game.puzzle;
  const [r0, c0, r1, c1] = [Math.floor(from / size), from % size, Math.floor(to / size), to % size];
  const [dr, dc] = [r1 - r0, c1 - c0];
  if (!dr && !dc) return [from];
  const angle = diagonals ? Math.round(Math.atan2(dr, dc) / (Math.PI / 4)) : 2 * Math.round(Math.atan2(dr, dc) / (Math.PI / 2));
  const [sr, sc] = [Math.round(Math.sin((angle * Math.PI) / 4)), Math.round(Math.cos((angle * Math.PI) / 4))];
  let k = sr && sc ? Math.round((Math.abs(dr) + Math.abs(dc)) / 2) : Math.abs(sr ? dr : dc);
  // (no further than the edge)
  while (k > 0 && (r0 + sr * k < 0 || r0 + sr * k >= size || c0 + sc * k < 0 || c0 + sc * k >= size)) k--;
  return Array.from({ length: k + 1 }, (_, i) => (r0 + sr * i) * size + c0 + sc * i);
}

const straight = (from, to) => {
  const { size, diagonals = true } = game.puzzle;
  const [dr, dc] = [Math.floor(to / size) - Math.floor(from / size), (to % size) - (from % size)];
  return dr === 0 || dc === 0 || (diagonals && Math.abs(dr) === Math.abs(dc));
};

// Bent words are picked out a cell at a time: dragging through them (going back a cell takes the last off), or
// tapping each in turn (tapping the last again takes it off; tapping a cell that isn't next to it starts afresh). A
// path is checked when a drag ends, and after each tap.
function bentDown(e) {
  const cell = cellAt(e);
  const path = picking?.path;
  if (path && !picking.pointer && cell === path.at(-1)) {
    path.pop();
    picking = path.length ? { path } : null;
  } else if (path && !picking.pointer && nextTo(path.at(-1), cell) && !path.includes(cell)) {
    path.push(cell);
    picking = { path, pointer: e.pointerId, grew: false, tapped: true };
  } else picking = { path: [cell], pointer: e.pointerId, grew: false };
  $("grid").setPointerCapture(e.pointerId);
  draw();
}

function bentMove(e) {
  const cell = cellNear(e);
  const { path } = picking;
  if (cell < 0 || cell === path.at(-1)) return;
  if (cell === path.at(-2)) path.pop();
  else if (nextTo(path.at(-1), cell) && !path.includes(cell)) path.push(cell);
  else return;
  picking.grew = true;
  drawMarks();
}

function bentUp() {
  const { path, grew } = picking;
  if (grew) {
    // (a drag: checked now)
    picking = null;
    draw();
    if (path.length > 1) pick(path);
    return;
  }
  // (a tap: the path is kept for more taps, unless it now spells a hidden word)
  picking = { path };
  if (path.length > 1 && pick(path, true) === "found") picking = null;
  draw();
}

$("grid").addEventListener("pointerdown", (e) => {
  if (!playing() || e.button > 0) return;
  e.preventDefault();
  if (game.puzzle.bent) {
    bentDown(e);
    return;
  }
  const cell = cellAt(e);
  if (picking?.tapped && picking.from !== cell && straight(picking.from, cell)) {
    // (a second tap ends the line the first started)
    const cells = lineBetween(picking.from, cell);
    picking = null;
    draw();
    pick(cells);
    return;
  }
  // (again: the first letter tapped is being tapped again)
  picking = { from: cell, to: cell, pointer: e.pointerId, again: picking?.tapped === true && picking.from === cell };
  $("grid").setPointerCapture(e.pointerId);
  draw();
});

$("grid").addEventListener("pointermove", (e) => {
  if (picking?.path && picking.pointer === e.pointerId) {
    bentMove(e);
    return;
  }
  if (!picking || picking.tapped || picking.pointer !== e.pointerId) return;
  const cell = cellAt(e);
  if (cell === picking.to) return;
  picking.to = cell;
  drawMarks();
});

function release(e) {
  if (picking?.path && picking.pointer === e.pointerId) {
    bentUp();
    return;
  }
  if (!picking || picking.tapped || picking.pointer !== e.pointerId) return;
  const cells = lineBetween(picking.from, picking.to);
  if (cells.length === 1) {
    // (a tap: the first letter of a line, or, tapped again, nothing)
    picking = picking.again ? null : { from: cells[0], to: cells[0], tapped: true };
    draw();
    return;
  }
  picking = null;
  draw();
  pick(cells);
}
$("grid").addEventListener("pointerup", release);
$("grid").addEventListener("pointercancel", () => {
  picking = null;
  if (game) draw();
});

// ---- wiring

applySettings(loadSettings());
listsChanged();
const saved = storage.get(GAME_KEY);
if (saved?.puzzle?.letters && Array.isArray(saved.puzzle.words) && Array.isArray(saved.found)) {
  game = saved;
  game.hinted ??= [];
  game.extra ??= [];
  if (over()) {
    const left = game.puzzle.words.length - game.found.length;
    setMessage(game.gaveUp ? `Given up, with ${count(left, "word")} still to find: they're in grey.` : `Found all ${count(game.puzzle.words.length, "word")}.`, game.gaveUp ? "" : "win");
  }
}
draw();

for (const slot of Object.values(SLOTS)) {
  $(slot.load).addEventListener("click", () => $(slot.file).click());
  $(slot.file).addEventListener("change", () => loadListFile(slot));
  $(slot.clear).addEventListener("click", () => clearList(slot));
}
for (const el of document.querySelectorAll("#setup input:not([type=file]), #setup select")) {
  el.addEventListener(el.type === "number" ? "input" : "change", settingsChanged);
}
$("new-game").addEventListener("click", () => newGame());
$("hint").addEventListener("click", hint);
$("give-up").addEventListener("click", giveUp);

// The page works straight away, and again once any stored lists are loaded.
fetchList(SLOTS.words).then((words) => {
  if (words && SLOTS.words.list === null) SLOTS.words.list = makeList(words.name, words.text);
  listsChanged();
});
