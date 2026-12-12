// The Shading page: a tab for each kind of puzzle (see kinds.js). Each tab has its own settings, puzzle, entries
// and undo history; its puzzle, entries and settings are kept between visits in localStorage "shading-<kind>", and
// the display options (Show errors, Show clashes) for both tabs in "shading-options".
// #duplicates in the address opens that tab (Islands is the tab with none). Puzzles are made in a Web Worker where
// there is one.

import { DIFFICULTIES, KINDS, SIZES } from "./kinds.js";
import { SHADED, UNKNOWN, UNSHADED, explain, nextStep } from "./grid.js";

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
const optionEl = $("option");
const optionBoxEl = $("option-box");
const optionLabelEl = $("option-label");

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
// [cells, before, after]). While trying (see Try below), tab.trial is a guess on top of the marks, in blue:
// { marks, undo, redo, start }, marks being the guess's own (on blank cells only), and start its first cell.
const tabs = Object.fromEntries(Object.entries(KINDS).map(([kind, k]) => {
  const saved = load(`shading-${kind}`);
  const settings = {
    n: SIZES.includes(saved?.settings?.n) ? saved.settings.n : 10,
    difficulty: DIFFICULTIES.includes(saved?.settings?.difficulty) ? saved.settings.difficulty : "easy",
  };
  // (a kind's own checkbox, such as Lookout's chess pieces)
  if (k.option) settings[k.option.key] = saved?.settings?.[k.option.key] === true;
  const tab = { kind, settings, puzzle: null, marks: null, hints: 0, revealed: false, undo: [], redo: [], trial: null };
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
let ghosts = []; // after a probe hint, what would have followed from the other answer: { cell, value } each
let abouts = []; // after a hint, the cells it followed from (such as a number), outlined

// ---- the puzzle's state

const kindOf = () => KINDS[tab.kind];
// the marks shown: the player's, and a guess's on top while trying
const shown = () => (tab.trial ? tab.marks.map((m, c) => m || tab.trial.marks[c]) : tab.marks);
// the solver's state for the player's marks (numbered cells being unshaded), or for those shown
function solverState(marks = tab.marks) {
  const k = kindOf();
  return marks.map((m, c) => (k.fixed(tab.puzzle, c) || m === DOT ? UNSHADED : m === SHADE ? SHADED : UNKNOWN));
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
    // (a chess piece, above its number)
    const piece = k.piece?.(tab.puzzle, c);
    if (piece) {
      el.classList.add("chess");
      el.append(Object.assign(document.createElement("span"), { className: "piece", textContent: piece }));
      el.append(Object.assign(document.createElement("span"), { textContent: label }));
      el.classList.add("number");
    } else if (label) {
      // (several numbers, as for a clue that lists runs, each in a span)
      const parts = String(label).split(" ");
      if (parts.length > 1) {
        el.classList.add("many");
        for (const part of parts) el.append(Object.assign(document.createElement("span"), { textContent: part }));
      } else el.textContent = label;
      el.classList.add("number");
    }
    if (k.fixed(tab.puzzle, c)) el.classList.add("clue");
    return el;
  });
  // (thick lines between rooms, for a kind with them)
  const walls = k.walls?.(tab.puzzle);
  const extra = [];
  if (walls) {
    const path = [];
    for (let r = 0; r < n; r++) {
      for (let x = 0; x < n; x++) {
        const c = r * n + x;
        if (x < n - 1 && walls[c] !== walls[c + 1]) path.push(`M${x + 1} ${r}v1`);
        if (r < n - 1 && walls[c] !== walls[c + n]) path.push(`M${x} ${r + 1}h1`);
      }
    }
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.classList.add("walls");
    svg.setAttribute("viewBox", `0 0 ${n} ${n}`);
    svg.setAttribute("preserveAspectRatio", "none");
    // (a light edge either side of each line, so it shows between shaded cells too)
    svg.innerHTML = `<path class="casing" d="${path.join("")}"/><path d="${path.join("")}"/>`;
    extra.push(svg);
  }
  boardEl.replaceChildren(...cellEls, ...extra);
  sizeCells();
}
// (the numbers' size follows the cells')
function sizeCells() {
  if (tab?.puzzle) boardEl.style.setProperty("--cell", `${boardEl.clientWidth / tab.puzzle.n}px`);
}
new ResizeObserver(sizeCells).observe(boardEl);

function draw() {
  if (!tab.puzzle) return;
  const { clashes, done } = clashesEl.checked ? kindOf().clashes(tab.puzzle, solverState(shown())) : { clashes: new Set(), done: new Set() };
  const guess = tab.trial?.marks;
  const errors = new Set(errorsEl.checked ? wrongCells() : []);
  for (const [c, el] of cellEls.entries()) {
    el.classList.toggle("clash", clashes.has(c));
    el.classList.toggle("done", done.has(c));
    el.classList.toggle("error", errors.has(c));
    const ghost = ghosts.find((g) => g.cell === c);
    el.classList.toggle("ghost-shaded", ghost?.value === SHADED);
    el.classList.toggle("ghost-unshaded", ghost?.value === UNSHADED);
    el.classList.toggle("shaded", tab.marks[c] === SHADE);
    el.classList.toggle("dot", tab.marks[c] === DOT);
    el.classList.toggle("try-shaded", guess?.[c] === SHADE);
    el.classList.toggle("try-dot", guess?.[c] === DOT);
    el.classList.toggle("try-start", tab.trial?.start === c);
    el.classList.toggle("hint", pending?.cell === c);
    // (a single cell, such as a number, outlined; several, such as a room, picked out in purple)
    const about = pending?.about ?? abouts;
    el.classList.toggle("about", about.length === 1 && about[0] === c);
    el.classList.toggle("about-area", about.length > 1 && about.includes(c));
    el.classList.toggle("wrong", wrongShown === c);
  }
}

// How the tab's settings differ from those its puzzle was made with, as words for the next puzzle (none if the same).
function waiting() {
  if (!tab.puzzle) return [];
  const parts = [];
  if (tab.puzzle.n !== tab.settings.n) parts.push(`${tab.settings.n} × ${tab.settings.n}`);
  if (tab.puzzle.difficulty !== tab.settings.difficulty) parts.push(tab.settings.difficulty);
  const option = kindOf().option;
  if (option && option.has(tab.puzzle) !== tab.settings[option.key]) parts.push(option.words[tab.settings[option.key] ? 0 : 1]);
  return parts;
}

function update() {
  const k = kindOf();
  newEl.disabled = making !== null;
  const next = making ? [] : waiting();
  newEl.classList.toggle("unsaved", next.length > 0);
  nextEl.textContent = next.length ? `Next puzzle: ${next.join(", ")}. Click New puzzle to start it.` : "";
  // (with chess pieces, as Lookout can have, its own rules)
  rulesEl.textContent = tab.puzzle?.pieces && making !== tab.kind ? k.chessRules : k.rules;
  if (!tab.puzzle || making === tab.kind) {
    detailsEl.textContent = "";
    messageEl.className = "message";
    messageEl.textContent = making ? "Making a puzzle…" : "";
    boardEl.classList.remove("solved");
    if (!tab.puzzle) boardEl.replaceChildren();
    for (const id of ["hint", "check", "give-up", "undo", "redo", "restart", "try"]) $(id).disabled = true;
    trialEl.hidden = true;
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
  const trying = tab.trial !== null;
  for (const id of ["hint", "check", "give-up"]) $(id).disabled = solved || trying;
  $("undo").disabled = !layer().undo.length;
  $("redo").disabled = !layer().redo.length;
  $("restart").disabled = !touched() || trying;
  tryEl.disabled = solved || trying;
  tryEl.ariaPressed = String(trying);
  showTrying();
  draw();
}

// ---- changes (each one undoable)

// (what clicks, undo and redo change: the guess while trying, else the player's marks)
const layer = () => tab.trial ?? tab;
function apply(cells, after) {
  const L = layer();
  const before = cells.map((c) => L.marks[c]);
  const changed = cells.filter((c, i) => before[i] !== after[i]);
  if (!changed.length) return false;
  L.undo.push([cells, before, after]);
  L.redo = [];
  cells.forEach((c, i) => (L.marks[c] = after[i]));
  if (tab.trial && tab.trial.start < 0) tab.trial.start = changed[0];
  changedNow();
  return true;
}
function changedNow() {
  checked = null;
  pending = null;
  wrongShown = -1;
  ghosts = [];
  abouts = [];
  save();
  update();
}
function undo() {
  const L = layer();
  const change = L.undo.pop();
  if (!change) return;
  const [cells, before] = change;
  cells.forEach((c, i) => (L.marks[c] = before[i]));
  L.redo.push(change);
  if (tab.trial && !tab.trial.undo.length) tab.trial.start = -1;
  changedNow();
}
function redo() {
  const L = layer();
  const change = L.redo.pop();
  if (!change) return;
  const [cells, , after] = change;
  cells.forEach((c, i) => (L.marks[c] = after[i]));
  L.undo.push(change);
  if (tab.trial && tab.trial.start < 0) tab.trial.start = cells[0];
  changedNow();
}

// ---- clicking, tapping and dragging: the first cell's new mark goes to every cell dragged over, as one change

let drag = null; // { mark, cells, before }
// (while trying, only blank cells)
const playable = (c) => tab.puzzle && !kindOf().fixed(tab.puzzle, c) && !isSolved() && !(tab.trial && tab.marks[c]);
const cellAt = (x, y) => {
  const el = document.elementFromPoint(x, y)?.closest?.(".cell");
  return el && boardEl.contains(el) ? Number(el.dataset.cell) : -1;
};
function paint(c) {
  if (c < 0 || !playable(c) || drag.cells.includes(c)) return;
  drag.cells.push(c);
  drag.before.push(layer().marks[c]);
  layer().marks[c] = drag.mark;
  pending = null;
  wrongShown = -1;
  ghosts = [];
  abouts = [];
  draw();
}
boardEl.addEventListener("pointerdown", (event) => {
  const c = cellAt(event.clientX, event.clientY);
  if (c < 0 || !playable(c) || drag) return;
  event.preventDefault();
  const back = event.button === 2;
  const m = layer().marks[c];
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
  cells.forEach((c, i) => (layer().marks[c] = before[i]));
  apply(cells, cells.map(() => mark));
};
boardEl.addEventListener("pointerup", endDrag);
boardEl.addEventListener("pointercancel", endDrag);
boardEl.addEventListener("contextmenu", (event) => event.preventDefault());
// (no double-tap zoom: iOS zooms on a quick second tap even with touch-action, unless its touchend is cancelled)
let lastTouchEnd = -Infinity;
boardEl.addEventListener("touchend", (event) => {
  if (event.timeStamp - lastTouchEnd < 400) event.preventDefault();
  lastTouchEnd = event.timeStamp;
}, { passive: false });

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
function make(kind, n, difficulty, options) {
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
        worker.postMessage({ id, kind, n, difficulty, options });
        return;
      } catch (e) {
        worker = false; // (e.g. some browsers over file://)
      }
    }
    setTimeout(() => resolve(KINDS[kind].generate(n, difficulty, options)), 20); // (after the message is shown)
  });
}

async function newPuzzle() {
  if (making) return;
  const t = tab;
  making = t.kind;
  update();
  const asked = { ...t.settings };
  const puzzle = await make(t.kind, asked.n, asked.difficulty, asked);
  making = null;
  Object.assign(t, { puzzle, marks: new Array(puzzle.n ** 2).fill(EMPTY), hints: 0, revealed: false, undo: [], redo: [], trial: null });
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
  const option = KINDS[kind].option;
  optionBoxEl.hidden = !option;
  if (option) {
    optionLabelEl.textContent = option.label;
    optionBoxEl.title = option.ours ? `${option.title} (made for this site)` : option.title;
    optionBoxEl.classList.toggle("ours", Boolean(option.ours));
    optionEl.checked = tab.settings[option.key];
  }
  checked = null;
  pending = null;
  wrongShown = -1;
  ghosts = [];
  abouts = [];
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
optionEl.addEventListener("change", () => {
  tab.settings[kindOf().option.key] = optionEl.checked;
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

// (the most steps shown for why a cell is wrong)
const WRONG_STEPS = 10;

// The first click on Hint picks out a cell and says why it's shaded or not; the next fills it in. A wrong cell is
// picked out first.
$("hint").addEventListener("click", () => {
  if (!tab.puzzle || isSolved()) return;
  if (pending) {
    const { cell, value, text, chain, after } = pending;
    tab.hints++;
    apply([cell], [value === SHADED ? SHADE : DOT]);
    checked = text;
    // (for a probe, what would have followed from the other answer, until the next change)
    ghosts = chain ?? [];
    // (and what it follows from, such as a number, still outlined)
    abouts = after;
    update();
    return;
  }
  const wrong = wrongCells();
  if (wrong.length) {
    // (where it can, why it's wrong: from the other marks, which are right, what would follow from it until a rule
    // is broken, as for a probe; of the wrong cells, the one with the fewest steps to that, if there are few enough
    // to help)
    const k = kindOf();
    const puzzle = k.puzzle(tab.puzzle);
    const right = solverState(tab.marks.map((m, c) => (wrong.includes(c) ? EMPTY : m)));
    let best = { cell: wrong[0], why: null };
    for (const c of wrong) {
      const why = explain(puzzle, right, c, tab.marks[c] === SHADE ? SHADED : UNSHADED);
      if (why && why.chain.length <= WRONG_STEPS && (!best.why || why.chain.length < best.why.chain.length)) best = { cell: c, why };
    }
    wrongShown = best.cell;
    const was = `The cell outlined in red is ${tab.marks[best.cell] === SHADE ? "shaded" : "marked unshaded"}`;
    if (!best.why) checked = `${was}, but shouldn't be: fix it first.`;
    else {
      const { chain, broken } = best.why;
      const follow = !chain.length ? "" : chain.length === 1 ? "the cell outlined in blue would follow, and " : `the ${chain.length} cells outlined in blue would follow (as shown), and `;
      checked = `${was}, but it can't be: ${follow}then ${k.broken[broken] ?? "the rules would be broken"}. Fix it first.`;
      ghosts = chain;
    }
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
  const text = step.why ? k.why[step.why](shaded, step, k.broken, tab.puzzle) : `Here's a cell to help: it's ${shaded ? "shaded" : "unshaded"}.`;
  // (what it follows from is picked out from the first click, unless that would give the answer away)
  const late = k.late?.includes(step.why);
  pending = { cell: step.cell, value: step.value, text, chain: step.chain, about: late ? [] : step.about ?? [], after: step.about ?? [] };
  checked = `Look at the cell outlined in purple. ${step.why ? "Click Hint again to see why and fill it in." : "There's no simple step from here, so the next click on Hint will just fill it in."}`;
  update();
});

// ---- Try: a guess in blue on top of the marks, to see where it leads, then kept (as one change) or thrown away.

const tryEl = $("try");
const trialEl = $("trial");
tryEl.addEventListener("click", () => {
  if (!tab.puzzle || tab.trial || isSolved()) return;
  tab.trial = { marks: new Array(tab.marks.length).fill(EMPTY), undo: [], redo: [], start: -1 };
  changedNow();
});
function keep() {
  const { marks } = tab.trial;
  tab.trial = null;
  const cells = marks.flatMap((m, c) => (m ? [c] : []));
  if (!apply(cells, cells.map((c) => marks[c]))) changedNow();
}
function discard() {
  tab.trial = null;
  changedNow();
}
// the line above the board while trying, with Keep and Discard
function showTrying() {
  trialEl.hidden = !tab.trial;
  if (trialEl.hidden) return;
  const button = (text, title, action) => {
    const el = Object.assign(document.createElement("button"), { type: "button", textContent: text, title });
    el.addEventListener("click", action);
    return el;
  };
  trialEl.replaceChildren("Trying: your guesses are in blue. ",
    button("Keep", "Make the blue marks ordinary ones", keep),
    button("Discard", "Take the blue marks away", discard));
}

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
