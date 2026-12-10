// The Shading page: a tab for each kind of puzzle (see kinds.js). Each tab has its own settings, puzzle, entries
// and undo history; its puzzle, entries and settings are kept between visits in localStorage "shading-<kind>", and
// the display options (Show errors, Show clashes) for both tabs in "shading-options".
// #duplicates in the address opens that tab (Islands is the tab with none). Puzzles are made in a Web Worker where
// there is one.

import { DIFFICULTIES, KINDS, SIZES } from "./kinds.js";
import { SHADED, UNKNOWN, UNSHADED, nextStep } from "./grid.js";

const $ = (id) => document.getElementById(id);
const boardEl = $("board");
const sizeEl = $("size");
const difficultyEl = $("difficulty");
const newEl = $("new");
const nextEl = $("next-puzzle");
const messageEl = $("message");
const rulesEl = $("puzzle-rules");
const detailsEl = $("puzzle-details");
const tabEls = [...document.querySelectorAll("#tabs .tab")];
const errorsEl = $("show-errors");
const clashesEl = $("show-clashes");

// a cell's mark: nothing, shaded, or marked unshaded (a dot)
const EMPTY = 0;
const SHADE = 1;
const DOT = 2;

for (const n of SIZES) sizeEl.add(new Option(`${n} × ${n}`, n));
for (const d of DIFFICULTIES) difficultyEl.add(new Option(d[0].toUpperCase() + d.slice(1), d));

const load = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch (e) {
    return null;
  }
};
const store = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {}
};

// each tab: { kind, settings, puzzle, marks, hints, revealed, undo, redo } (undo and redo: lists of changes, each
// [cells, before, after])
const tabs = Object.fromEntries(Object.entries(KINDS).map(([kind, k]) => {
  const saved = load(`shading-${kind}`);
  const settings = {
    n: SIZES.includes(saved?.settings?.n) ? saved.settings.n : 10,
    difficulty: DIFFICULTIES.includes(saved?.settings?.difficulty) ? saved.settings.difficulty : "easy",
  };
  const tab = { kind, settings, puzzle: null, marks: null, hints: 0, revealed: false, undo: [], redo: [] };
  if (k.valid(saved?.puzzle)) {
    tab.puzzle = saved.puzzle;
    const cells = saved.puzzle.n ** 2;
    tab.marks = Array.isArray(saved.marks) && saved.marks.length === cells ? saved.marks.map((m) => ([SHADE, DOT].includes(m) ? m : EMPTY)) : new Array(cells).fill(EMPTY);
    tab.hints = Number(saved.hints) || 0;
    tab.revealed = saved.revealed === true;
  }
  return [kind, tab];
}));
let tab = null; // the tab shown
let making = null; // the kind of puzzle being made
let checked = null; // the message from the last Check or hint, shown until the next change
let pending = null; // a hint shown but not yet filled in: { cell, value, text }
let wrongShown = -1; // a wrong cell a hint picked out

// ---- the puzzle's state

const kindOf = () => KINDS[tab.kind];
// the solver's state for the player's marks (numbered cells being unshaded)
function solverState() {
  const k = kindOf();
  return tab.marks.map((m, c) => (k.fixed(tab.puzzle, c) || m === DOT ? UNSHADED : m === SHADE ? SHADED : UNKNOWN));
}
// cells marked against the solution
function wrongCells() {
  const { solution } = tab.puzzle;
  return tab.marks.flatMap((m, c) => ((m === SHADE && solution[c] !== SHADED) || (m === DOT && solution[c] === SHADED) ? [c] : []));
}
// solved: every cell shaded or marked unshaded (numbered cells in Islands being unshaded already), as in the solution
const isSolved = () => solverState().every((v, c) => v === tab.puzzle.solution[c]);
const touched = () => tab.marks.some((m) => m !== EMPTY) || tab.hints > 0;

function save() {
  if (!tab.puzzle) return;
  store(`shading-${tab.kind}`, { puzzle: tab.puzzle, marks: tab.marks, hints: tab.hints, revealed: tab.revealed, settings: tab.settings });
}

// ---- drawing

let cellEls = [];
function build() {
  const { n } = tab.puzzle;
  const k = kindOf();
  boardEl.style.setProperty("--n", n);
  cellEls = tab.puzzle.solution.map((_, c) => {
    const el = document.createElement("div");
    el.className = "cell";
    el.dataset.cell = c;
    const label = k.label(tab.puzzle, c);
    if (label) {
      el.textContent = label;
      el.classList.add("number");
    }
    if (k.fixed(tab.puzzle, c)) el.classList.add("clue");
    return el;
  });
  boardEl.replaceChildren(...cellEls);
  sizeCells();
}
// (the numbers' size follows the cells')
function sizeCells() {
  if (tab?.puzzle) boardEl.style.setProperty("--cell", `${boardEl.clientWidth / tab.puzzle.n}px`);
}
new ResizeObserver(sizeCells).observe(boardEl);

function draw() {
  if (!tab.puzzle) return;
  const { clashes, done } = clashesEl.checked ? kindOf().clashes(tab.puzzle, solverState()) : { clashes: new Set(), done: new Set() };
  const errors = new Set(errorsEl.checked ? wrongCells() : []);
  for (const [c, el] of cellEls.entries()) {
    el.classList.toggle("clash", clashes.has(c));
    el.classList.toggle("done", done.has(c));
    el.classList.toggle("error", errors.has(c));
    el.classList.toggle("shaded", tab.marks[c] === SHADE);
    el.classList.toggle("dot", tab.marks[c] === DOT);
    el.classList.toggle("hint", pending?.cell === c);
    el.classList.toggle("wrong", wrongShown === c);
  }
}

// How the tab's settings differ from those its puzzle was made with, as words for the next puzzle (none if the same).
function waiting() {
  if (!tab.puzzle) return [];
  const parts = [];
  if (tab.puzzle.n !== tab.settings.n) parts.push(`${tab.settings.n} × ${tab.settings.n}`);
  if (tab.puzzle.difficulty !== tab.settings.difficulty) parts.push(tab.settings.difficulty);
  return parts;
}

function update() {
  const k = kindOf();
  newEl.disabled = making !== null;
  const next = making ? [] : waiting();
  newEl.classList.toggle("unsaved", next.length > 0);
  nextEl.textContent = next.length ? `Next puzzle: ${next.join(", ")}. Click New puzzle to start it.` : "";
  rulesEl.textContent = k.rules;
  if (!tab.puzzle || making === tab.kind) {
    detailsEl.textContent = "";
    messageEl.className = "message";
    messageEl.textContent = making ? "Making a puzzle…" : "";
    boardEl.classList.remove("solved");
    if (!tab.puzzle) boardEl.replaceChildren();
    for (const id of ["hint", "check", "give-up", "undo", "redo", "restart"]) $(id).disabled = true;
    return;
  }
  const { n, level, difficulty } = tab.puzzle;
  // (the difficulty it has, where it couldn't be made as hard or easy as asked in the time allowed)
  detailsEl.textContent = `${n} × ${n}, ${level}${level !== difficulty ? ` (the closest to ${difficulty} found)` : ""}, ${k.details(tab.puzzle)}`;
  const solved = isSolved();
  boardEl.classList.toggle("solved", solved);
  messageEl.className = solved && !tab.revealed ? "message solved" : "message";
  messageEl.textContent = solved && tab.revealed ? "Here's the solution."
    : solved && tab.hints ? `Solved, with ${tab.hints === 1 ? "1 hint" : `${tab.hints} hints`}.`
    : solved ? "Solved!" : checked || "";
  for (const id of ["hint", "check", "give-up"]) $(id).disabled = solved;
  $("undo").disabled = !tab.undo.length;
  $("redo").disabled = !tab.redo.length;
  $("restart").disabled = !touched();
  draw();
}

// ---- changes (each one undoable)

function apply(cells, after) {
  const before = cells.map((c) => tab.marks[c]);
  const changed = cells.filter((c, i) => before[i] !== after[i]);
  if (!changed.length) return false;
  tab.undo.push([cells, before, after]);
  tab.redo = [];
  cells.forEach((c, i) => (tab.marks[c] = after[i]));
  changedNow();
  return true;
}
function changedNow() {
  checked = null;
  pending = null;
  wrongShown = -1;
  save();
  update();
}
function undo() {
  const change = tab.undo.pop();
  if (!change) return;
  const [cells, before] = change;
  cells.forEach((c, i) => (tab.marks[c] = before[i]));
  tab.redo.push(change);
  changedNow();
}
function redo() {
  const change = tab.redo.pop();
  if (!change) return;
  const [cells, , after] = change;
  cells.forEach((c, i) => (tab.marks[c] = after[i]));
  tab.undo.push(change);
  changedNow();
}

// ---- clicking, tapping and dragging: the first cell's new mark goes to every cell dragged over, as one change

let drag = null; // { mark, cells, before }
const playable = (c) => tab.puzzle && !kindOf().fixed(tab.puzzle, c) && !isSolved();
const cellAt = (x, y) => {
  const el = document.elementFromPoint(x, y)?.closest?.(".cell");
  return el && boardEl.contains(el) ? Number(el.dataset.cell) : -1;
};
function paint(c) {
  if (c < 0 || !playable(c) || drag.cells.includes(c)) return;
  drag.cells.push(c);
  drag.before.push(tab.marks[c]);
  tab.marks[c] = drag.mark;
  pending = null;
  wrongShown = -1;
  draw();
}
boardEl.addEventListener("pointerdown", (event) => {
  const c = cellAt(event.clientX, event.clientY);
  if (c < 0 || !playable(c) || drag) return;
  event.preventDefault();
  const back = event.button === 2;
  const m = tab.marks[c];
  drag = { mark: back ? (m + 2) % 3 : (m + 1) % 3, cells: [], before: [] };
  boardEl.setPointerCapture(event.pointerId);
  paint(c);
});
boardEl.addEventListener("pointermove", (event) => {
  if (drag) paint(cellAt(event.clientX, event.clientY));
});
const endDrag = () => {
  if (!drag) return;
  const { cells, before, mark } = drag;
  drag = null;
  cells.forEach((c, i) => (tab.marks[c] = before[i]));
  apply(cells, cells.map(() => mark));
};
boardEl.addEventListener("pointerup", endDrag);
boardEl.addEventListener("pointercancel", endDrag);
boardEl.addEventListener("contextmenu", (event) => event.preventDefault());

document.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || !tab?.puzzle) return;
  const key = event.key.toLowerCase();
  if (key === "z" && !event.shiftKey) undo();
  else if (key === "y" || (key === "z" && event.shiftKey)) redo();
  else return;
  event.preventDefault();
});

// ---- making puzzles (in a worker if possible)

let worker = null;
let nextId = 0;
function make(kind, n, difficulty) {
  return new Promise((resolve) => {
    if (worker !== false) {
      try {
        worker ??= new Worker(URL.createObjectURL(new Blob([$("maker").textContent], { type: "text/javascript" })));
        const id = ++nextId;
        const listen = ({ data }) => {
          if (data.id !== id) return;
          worker.removeEventListener("message", listen);
          resolve(data.puzzle);
        };
        worker.addEventListener("message", listen);
        worker.postMessage({ id, kind, n, difficulty });
        return;
      } catch (e) {
        worker = false; // (e.g. some browsers over file://)
      }
    }
    setTimeout(() => resolve(KINDS[kind].generate(n, difficulty)), 20); // (after the message is shown)
  });
}

async function newPuzzle() {
  if (making) return;
  const t = tab;
  making = t.kind;
  update();
  const asked = { ...t.settings };
  const puzzle = await make(t.kind, asked.n, asked.difficulty);
  making = null;
  Object.assign(t, { puzzle, marks: new Array(puzzle.n ** 2).fill(EMPTY), hints: 0, revealed: false, undo: [], redo: [] });
  if (t !== tab) {
    // (the tab was left while its puzzle was made: it's kept for when it's next shown, and this tab gets one)
    store(`shading-${t.kind}`, { puzzle, marks: t.marks, hints: 0, revealed: false, settings: t.settings });
    return tab.puzzle ? update() : newPuzzle();
  }
  build();
  changedNow();
  // (settings changed while it was being made: another, as the board is still empty)
  if (JSON.stringify(asked) !== JSON.stringify(t.settings)) newPuzzle();
}

// After a setting changes: a new puzzle with it straight away if nothing's been done on this one, or else New puzzle
// in blue and a line saying what the next puzzle will be.
function settingsChanged() {
  save();
  if (tab.puzzle && !making && !touched() && waiting().length) newPuzzle();
  else update();
}

// ---- tabs

function show(kind) {
  if (tab?.kind === kind) return;
  tab = tabs[kind];
  for (const el of tabEls) el.ariaSelected = String(el.dataset.tab === kind);
  history.replaceState(null, "", kind === "islands" ? location.pathname + location.search : `#${kind}`);
  document.title = `${KINDS[kind].name} · Shading`;
  sizeEl.value = String(tab.settings.n);
  difficultyEl.value = tab.settings.difficulty;
  checked = null;
  pending = null;
  wrongShown = -1;
  if (tab.puzzle) {
    build();
    update();
  } else if (making) update();
  else newPuzzle();
}
const fromAddress = () => (location.hash.slice(1) in KINDS ? location.hash.slice(1) : "islands");
for (const el of tabEls) el.addEventListener("click", () => show(el.dataset.tab));
window.addEventListener("hashchange", () => show(fromAddress()));

// ---- controls

sizeEl.addEventListener("change", () => {
  tab.settings.n = Number(sizeEl.value);
  settingsChanged();
});
difficultyEl.addEventListener("change", () => {
  tab.settings.difficulty = difficultyEl.value;
  settingsChanged();
});
newEl.addEventListener("click", () => newPuzzle());
$("undo").addEventListener("click", undo);
$("redo").addEventListener("click", redo);
$("restart").addEventListener("click", () => {
  const cells = tab.marks.map((_, c) => c);
  if (!apply(cells, cells.map(() => EMPTY))) return;
  tab.hints = 0;
  tab.revealed = false;
  save();
  update();
});
$("give-up").addEventListener("click", () => {
  const k = kindOf();
  const cells = tab.marks.map((_, c) => c);
  tab.revealed = true;
  apply(cells, tab.puzzle.solution.map((v, c) => (v === SHADED ? SHADE : k.fixed(tab.puzzle, c) ? EMPTY : DOT)));
  save();
  update();
});
$("check").addEventListener("click", () => {
  const wrong = wrongCells().length;
  const left = tab.marks.filter((m, c) => m === EMPTY && !kindOf().fixed(tab.puzzle, c)).length;
  const entered = tab.marks.filter((m) => m !== EMPTY).length;
  checked = !entered ? "You haven't shaded or marked any cells yet."
    : wrong ? `${wrong === 1 ? "1 cell is" : `${wrong} cells are`} wrong.`
    : `No mistakes so far: ${left.toLocaleString()} ${left === 1 ? "cell" : "cells"} to go.`;
  update();
});

// The first click on Hint picks out a cell and says why it's shaded or not; the next fills it in. A wrong cell is
// picked out first.
$("hint").addEventListener("click", () => {
  if (!tab.puzzle || isSolved()) return;
  if (pending) {
    const { cell, value, text } = pending;
    tab.hints++;
    apply([cell], [value === SHADED ? SHADE : DOT]);
    checked = text;
    update();
    return;
  }
  const wrong = wrongCells();
  if (wrong.length) {
    wrongShown = wrong[0];
    checked = `The cell outlined in red is ${tab.marks[wrong[0]] === SHADE ? "shaded" : "marked unshaded"}, but shouldn't be: fix it first.`;
    return update();
  }
  const k = kindOf();
  const state = solverState();
  // (a cell the solution shades that's left blank, or unshaded cells not yet marked, could be what's left)
  let step = nextStep(k.puzzle(tab.puzzle), state);
  if (!step || !k.why[step.why]) {
    const cell = state.findIndex((v, c) => v === UNKNOWN);
    step = { cell, value: tab.puzzle.solution[cell], why: null };
  }
  const shaded = step.value === SHADED;
  const text = step.why ? k.why[step.why](shaded) : `Here's a cell to help: it's ${shaded ? "shaded" : "unshaded"}.`;
  pending = { cell: step.cell, value: step.value, text };
  checked = `Look at the cell outlined in purple. ${step.why ? "Click Hint again to see why and fill it in." : "There's no simple step from here, so the next click on Hint will just fill it in."}`;
  update();
});

for (const el of [errorsEl, clashesEl]) {
  el.addEventListener("change", () => {
    store("shading-options", { errors: errorsEl.checked, clashes: clashesEl.checked });
    draw();
  });
}

// ---- start

const savedOptions = load("shading-options");
errorsEl.checked = savedOptions?.errors ?? false;
clashesEl.checked = savedOptions?.clashes ?? true;

show(fromAddress());
