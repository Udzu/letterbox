// The Search page: find words hidden in a grid of letters, with the words taken from the word list
// shared with the other pages (see game.js).

import { parseWords } from "../patterns/wordlist.js";
import { DIFFICULTIES, DIFFICULTY_NAMES, clueText, letters, makePuzzle, puzzleWords, trieOf, wordAt } from "./game.js";

const SETTINGS_KEY = "search-settings";
const GAME_KEY = "search-game";
const DEFAULTS = { difficulty: "easy", size: 12, count: 10, minLength: 4, capitals: false, phrases: false };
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
}

function settingsChanged() {
  const s = readSettings();
  const saved = loadSettings();
  for (const key of Object.keys(LIMITS)) if (s[key] === null) s[key] = saved[key];
  storage.set(SETTINGS_KEY, s);
  showCounts();
}

const valid = (s) => s.size !== null && s.count !== null && s.minLength !== null;

function showCounts() {
  const s = readSettings();
  $("size-echo").textContent = s.size ?? "";
  if (!valid(s)) {
    $("counts").textContent = "";
    $("new-game").disabled = true;
    return;
  }
  const words = hideable(s);
  $("counts").textContent = !words ? "Load a word list to play."
    : `${count(words.length, "word")} with these settings${words.length < s.count ? ": fewer than the puzzle needs" : ""}.`;
  $("new-game").disabled = !words || words.length < s.count;
}

// ---- the game

// { puzzle: { size, difficulty, letters, words: [{ key, entry, cells }], nearMisses }, found: [index of each word
// found, in order], hinted: [index of each word hinted at], start, end, gaveUp, lists }
let game = null;
let picking = null; // a line being picked out: { from, to, pointer, again } (cells), or a first tap: { from, to: from, tapped }

const over = () => game !== null && game.end !== undefined;
const playing = () => game !== null && !over();

function save() {
  storage.set(GAME_KEY, game);
}

function setMessage(text, cls = "") {
  $("message").className = cls;
  $("message").textContent = text;
}

function newGame() {
  const s = readSettings();
  const words = hideable(s);
  if (!valid(s) || !words || words.length < s.count) return;
  if (playing() && game.found.length && !confirm("Start a new puzzle? This one isn't finished.")) return;
  setMessage("Making a puzzle…");
  // (after the message is shown)
  setTimeout(() => {
    const puzzle = makePuzzle({ size: s.size, count: s.count, difficulty: s.difficulty, words, avoid: avoidTrie(), minLength: s.minLength, time: 3000 });
    if (!puzzle) {
      setMessage("Couldn't make a puzzle with these settings: try a bigger grid, fewer words or longer ones.", "error");
      return;
    }
    game = { puzzle, found: [], hinted: [], start: Date.now(), lists: [SLOTS.words.list?.name ?? null] };
    picking = null;
    setMessage(puzzle.words.length < s.count ? `Only ${count(puzzle.words.length, "word")} would fit.` : "");
    save();
    draw();
    // on narrow screens the game is below the settings
    if (matchMedia("(max-width: 899px)").matches) $("game-section").scrollIntoView({ behavior: "smooth" });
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

// A line of cells picked out (either way round): found if it's a hidden word.
function pick(cells) {
  const { words } = game.puzzle;
  const w = wordAt(words, cells);
  if (w < 0 || game.found.includes(w)) {
    // (a brief red mark where the line was)
    drawMarks(cells);
    setTimeout(() => drawMarks(), 400);
    return;
  }
  game.found.push(w);
  if (game.found.length === words.length) {
    game.end = Date.now();
    const hints = game.hinted.length ? `, with ${count(game.hinted.length, "hint")}` : "";
    setMessage(`Found all ${count(words.length, "word")} in ${duration(game.end - game.start)}${hints}.`, "win");
  } else setMessage("");
  save();
  draw();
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
    el.classList.toggle("start", picking?.tapped === true && picking.from === cell);
  }
  drawMarks();
  drawClues();
  const [words] = game.lists ?? [];
  $("details").textContent = [`${size} × ${size}`, DIFFICULTY_NAMES[difficulty], count(game.puzzle.words.length, "word"),
    ...(game.puzzle.nearMisses ? [count(game.puzzle.nearMisses, "near miss").replace("misss", "misses")] : []), words]
    .filter(Boolean).join(" · ");
}

// The marks over the grid: found words, missed ones (once given up), the line being picked out, and any wrong one.
function drawMarks(wrong = null) {
  const svg = $("marks");
  const { size, words } = game.puzzle;
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  const centre = (cell) => [(cell % size) + 0.5, Math.floor(cell / size) + 0.5];
  const line = (cells, cls, colour = null) => {
    const [[x1, y1], [x2, y2]] = [centre(cells[0]), centre(cells.at(-1))];
    return `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${colour ? ` stroke="${colour}"` : ""}/>`;
  };
  const parts = game.found.map((w, i) => line(words[w].cells, "found", COLOURS[i % COLOURS.length]));
  if (game.gaveUp) words.forEach((w, i) => !game.found.includes(i) && parts.push(line(w.cells, "missed")));
  if (picking && !picking.tapped) parts.push(line(lineBetween(picking.from, picking.to), "picking"));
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

// The cells from one cell towards another, snapped to the nearest of the eight directions.
function lineBetween(from, to) {
  const { size } = game.puzzle;
  const [r0, c0, r1, c1] = [Math.floor(from / size), from % size, Math.floor(to / size), to % size];
  const [dr, dc] = [r1 - r0, c1 - c0];
  if (!dr && !dc) return [from];
  const angle = Math.round(Math.atan2(dr, dc) / (Math.PI / 4));
  const [sr, sc] = [Math.round(Math.sin((angle * Math.PI) / 4)), Math.round(Math.cos((angle * Math.PI) / 4))];
  let k = sr && sc ? Math.round((Math.abs(dr) + Math.abs(dc)) / 2) : Math.abs(sr ? dr : dc);
  // (no further than the edge)
  while (k > 0 && (r0 + sr * k < 0 || r0 + sr * k >= size || c0 + sc * k < 0 || c0 + sc * k >= size)) k--;
  return Array.from({ length: k + 1 }, (_, i) => (r0 + sr * i) * size + c0 + sc * i);
}

const straight = (from, to) => {
  const { size } = game.puzzle;
  const [dr, dc] = [Math.floor(to / size) - Math.floor(from / size), (to % size) - (from % size)];
  return dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc);
};

$("grid").addEventListener("pointerdown", (e) => {
  if (!playing() || e.button > 0) return;
  e.preventDefault();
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
  if (!picking || picking.tapped || picking.pointer !== e.pointerId) return;
  const cell = cellAt(e);
  if (cell === picking.to) return;
  picking.to = cell;
  drawMarks();
});

function release(e) {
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
$("new-game").addEventListener("click", newGame);
$("hint").addEventListener("click", hint);
$("give-up").addEventListener("click", giveUp);

// The page works straight away, and again once any stored lists are loaded.
fetchList(SLOTS.words).then((words) => {
  if (words && SLOTS.words.list === null) SLOTS.words.list = makeList(words.name, words.text);
  listsChanged();
});
