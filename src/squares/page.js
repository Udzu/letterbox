// The Squares page: a tab for each kind of puzzle (see variants.js), sharing one board. Each tab has its own
// settings, puzzle, entries and undo history; its puzzle, entries and settings are kept between visits in
// localStorage "squares-<kind>" (e.g. "squares-sudoku"), and the display options for all tabs in "squares-options".
// #calcudoku in the address opens that tab (and Sudoku is the tab with none). The Custom tab, for designing puzzles,
// is in custom-page.js. Puzzles are made in a Web Worker
// where there is one.

import { DIFFICULTIES } from "./latin.js";
import { VARIANTS } from "./variants.js";
import { createBoard } from "./board.js";
import { findHint } from "./hints.js";
import { createCustom } from "./custom-page.js";

const $ = (id) => document.getElementById(id);
const sizeEl = $("size");
const difficultyEl = $("difficulty");
const optionsEl = $("options");
const messageEl = $("message");
const rulesEl = $("puzzle-rules");
const detailsEl = $("puzzle-details");
const errorsEl = $("show-errors");
const clashesEl = $("show-clashes");
const highlightEl = $("highlight");
const multiEl = $("multi");
const newEl = $("new");
const tabEls = [...document.querySelectorAll("#tabs .tab")];
const options = () => ({ errors: errorsEl.checked, clashes: clashesEl.checked, highlight: highlightEl.checked });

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

// each tab's state while the page is open: its settings and, once shown, its board (puzzle, entries, undo history)
// (the sizes offered by a kind of puzzle with the given settings)
const sizesFor = (variant, settings) => variant.sizesFor?.(settings) ?? variant.sizes;
const tabs = Object.fromEntries(Object.entries(VARIANTS).map(([kind, variant]) => {
  const saved = load(`squares-${kind}`);
  const settings = {
    difficulty: DIFFICULTIES.includes(saved?.settings?.difficulty) ? saved.settings.difficulty : "medium",
  };
  for (const { key } of variant.options || []) settings[key] = saved?.settings?.[key] === true;
  settings.n = sizesFor(variant, settings).includes(saved?.settings?.n) ? saved.settings.n : variant.size;
  return [kind, { variant, settings, board: null }];
}));
let active = null; // the kind of puzzle shown
let checked = null; // the message from the last Check, shown until the next change
let making = null; // { id, kind } while a puzzle is being made
let pending = null; // a hint shown but not yet filled in (see hint below)

const board = createBoard($("board"), {
  modesEl: $("modes"),
  padEl: $("pad"),
  onChange() {
    if (active === "custom") return;
    checked = null;
    pending = null;
    update();
    save();
  },
});

const custom = createCustom(board);

// the stored form of a puzzle the board shows (without what the layout added)
const stored = (puzzle) => {
  const { groups, groupNames, regions, labels, broken, marks, under, round, shaded, ...rest } = puzzle;
  return rest;
};

function update() {
  const tab = tabs[active];
  newEl.disabled = making !== null;
  if (!board.puzzle) {
    rulesEl.textContent = detailsEl.textContent = "";
    messageEl.className = "message";
    messageEl.textContent = making ? "Making a puzzle…" : "";
    return;
  }
  rulesEl.textContent = tab.variant.rules(board.puzzle);
  detailsEl.textContent = tab.variant.details(board.puzzle);
  const { solved, revealed, hints } = board.progress();
  messageEl.className = solved && !revealed ? "message solved" : "message";
  messageEl.textContent = making ? "Making a puzzle…"
    : solved && revealed ? `Here's the solution. The ${revealed === 1 ? "number" : `${revealed} numbers`} in orange ${revealed === 1 ? "was" : "were"} missing or wrong.`
    : solved && hints ? `Solved, with ${hints === 1 ? "1 hint" : `${hints} hints`}.`
    : solved ? "Solved!" : checked || "";
  $("give-up").disabled = solved;
  $("hint").disabled = solved;
  $("check").disabled = solved;
  $("undo").disabled = !board.canUndo();
  $("redo").disabled = !board.canRedo();
}

function save() {
  const tab = tabs[active];
  if (!board.puzzle) return;
  store(`squares-${active}`, { puzzle: stored(board.puzzle), entries: board.entries, settings: tab.settings });
}

// ---- making puzzles (in a worker if possible)

let worker = null;
let nextId = 0;
function make(kind, settings) {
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
        worker.postMessage({ id, variant: kind, settings });
        return;
      } catch (e) {
        worker = false; // (e.g. some browsers over file://)
      }
    }
    setTimeout(() => resolve(VARIANTS[kind].generate(settings)), 20); // (after the message is shown)
  });
}

async function newPuzzle({ record = true } = {}) {
  if (making) return;
  const kind = active;
  const tab = tabs[kind];
  making = { kind };
  update();
  const puzzle = await make(kind, { ...tab.settings });
  making = null;
  if (active === kind) board.load(tab.variant.layout(puzzle), null, { record });
  else {
    // (the tab was left while the puzzle was made: it shows the new puzzle when it's next opened)
    tab.board = null;
    store(`squares-${kind}`, { puzzle, entries: null, settings: tab.settings });
    update();
  }
}

// ---- tabs

function showSettings(tab) {
  sizeEl.replaceChildren(...sizesFor(tab.variant, tab.settings).map((n) => new Option(`${n} × ${n}`, n)));
  sizeEl.value = String(tab.settings.n);
  difficultyEl.value = tab.settings.difficulty;
  // a checkbox for each of the kind of puzzle's options
  optionsEl.replaceChildren(...(tab.variant.options || []).map(({ key, label, title }) => {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = tab.settings[key];
    input.addEventListener("change", () => {
      tab.settings[key] = input.checked;
      // (the sizes offered may change: a size no longer offered goes back to the default)
      if (!sizesFor(tab.variant, tab.settings).includes(tab.settings.n)) tab.settings.n = tab.variant.size;
      showSettings(tab);
      save();
    });
    const el = document.createElement("label");
    el.title = title;
    el.append(input, ` ${label}`);
    return el;
  }));
}

function show(kind) {
  if (kind === active) return;
  if (active && active !== "custom" && board.puzzle) tabs[active].board = board.state();
  if (active === "custom") {
    custom.hide();
    board.setOptions(options());
  }
  active = kind;
  for (const el of tabEls) el.ariaSelected = String(el.dataset.tab === kind);
  history.replaceState(null, "", kind === "sudoku" ? location.pathname + location.search : `#${kind}`);
  const designing = kind === "custom";
  for (const id of ["setup", "play-tools"]) $(id).hidden = designing;
  for (const id of ["custom-setup", "editor"]) $(id).hidden = !designing;
  rulesEl.hidden = detailsEl.hidden = messageEl.hidden = designing;
  if (designing) {
    document.title = "Custom · Squares";
    return custom.show();
  }
  document.title = `${VARIANTS[kind].name} · Squares`;
  const tab = tabs[kind];
  showSettings(tab);
  checked = null;
  if (tab.board) return board.resume(tab.board);
  const saved = load(`squares-${kind}`);
  if (tab.variant.valid(saved?.puzzle)) {
    const cells = saved.puzzle.n ** 2;
    const e = saved.entries;
    const ok = e && ["values", "corner", "centre", "colours"].every((k) => Array.isArray(e[k]) && e[k].length === cells);
    board.load(tab.variant.layout(saved.puzzle), ok ? e : null);
  } else {
    // (a tab not yet visited: a new puzzle, with the board empty meanwhile)
    board.blank();
    newPuzzle({ record: false });
  }
}

const fromAddress = () => {
  const kind = location.hash.slice(1);
  return kind in VARIANTS || kind === "custom" ? kind : "sudoku";
};
for (const el of tabEls) el.addEventListener("click", () => show(el.dataset.tab));
window.addEventListener("hashchange", () => show(fromAddress()));

// ---- controls

sizeEl.addEventListener("change", () => {
  tabs[active].settings.n = Number(sizeEl.value);
  save();
});
difficultyEl.addEventListener("change", () => {
  tabs[active].settings.difficulty = difficultyEl.value;
  save();
});
newEl.addEventListener("click", () => newPuzzle());
$("give-up").addEventListener("click", () => board.giveUp());
$("restart").addEventListener("click", () => board.restart());
$("undo").addEventListener("click", () => board.undo());
$("redo").addEventListener("click", () => board.redo());
$("check").addEventListener("click", () => {
  const { filled, wrong, empty, solved } = board.progress();
  if (solved) return;
  const cells = (k) => `${k.toLocaleString()} ${k === 1 ? "number" : "numbers"}`;
  checked = !filled ? "You haven't entered any numbers yet."
    : wrong ? `${wrong === 1 ? "1 error" : `${wrong} errors`} in the ${cells(filled)} you've entered.`
    : `No errors so far: ${cells(filled)} entered, ${empty.toLocaleString()} to go.`;
  messageEl.textContent = checked;
});
$("delete").addEventListener("click", () => board.clear());

// ---- hints: the first click on Hint selects a cell and shows why its number can be worked out, and the next fills
// it in (see hints.js)

// what a hint says: [before it's filled in, once it is]
function hintText({ rule, value, group }, puzzle) {
  const n = puzzle.n;
  const name = group === undefined ? "" : puzzle.groupNames[group];
  const kinds = [...new Set(puzzle.groupNames)];
  const groups = kinds.length > 1 ? `${kinds.slice(0, -1).join(", ")} or ${kinds.at(-1)}` : kinds[0];
  return {
    place: [`Look at this ${name}: one of the numbers it still needs can only go in the selected cell.`, `${value} can only go here in this ${name}.`],
    single: [`Look at the selected cell: only one number isn't already in its ${groups}.`, `${value} is the only number not already in its ${groups}.`],
    cage: ["Look at this cage: only one number in the selected cell lets it make its number.", `Only ${value} here lets the cage make its number.`],
    signs: ["Look at the signs by the selected cell: with what the cells next to it can hold, they leave only one number.", `The signs leave only ${value} here.`],
    steps: ["Only one number fits the selected cell, though it takes a few steps of ruling numbers out to see it.", `${value} is the only number that fits here.`],
    none: ["There's no simple step from here, so this hint will just fill in the selected cell.", `Here's a number to help: ${value}.`],
  }[rule];
}

$("hint").addEventListener("click", () => {
  const puzzle = board.puzzle;
  if (!puzzle || board.progress().solved) return;
  if (pending) {
    const { cell, value, text } = pending;
    board.fillHint(cell, value);
    checked = text;
    update();
    return;
  }
  const { values } = board.entries;
  const wrong = values.findIndex((v, c) => v && !puzzle.givens[c] && v !== puzzle.solution[c]);
  if (wrong >= 0) {
    board.showHint(wrong, []);
    checked = messageEl.textContent = "The selected number is wrong: fix it first.";
    return;
  }
  const grid = puzzle.givens.map((g, c) => g || values[c]);
  const hint = findHint({ ...puzzle, ...tabs[active].variant.logic?.(puzzle) }, grid);
  const [before, after] = hintText(hint, puzzle);
  board.showHint(hint.cell, hint.area);
  pending = { cell: hint.cell, value: hint.value, text: after };
  checked = messageEl.textContent = `${before} Click Hint again to fill it in.`;
});
multiEl.addEventListener("click", () => {
  multiEl.ariaPressed = String(multiEl.ariaPressed !== "true");
  board.setOptions({ multi: multiEl.ariaPressed === "true" });
});
for (const el of [errorsEl, clashesEl, highlightEl]) {
  el.addEventListener("change", () => {
    board.setOptions(options());
    store("squares-options", options());
  });
}

// ---- start

const savedOptions = load("squares-options");
errorsEl.checked = savedOptions?.errors ?? false;
clashesEl.checked = savedOptions?.clashes ?? true;
highlightEl.checked = savedOptions?.highlight ?? true;
board.setOptions(options());
show(fromAddress());
