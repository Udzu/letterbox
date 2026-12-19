// The Squares page: a tab for each kind of puzzle (see variants.js), sharing one board. Each tab has its own
// settings, puzzle, entries and undo history; its puzzle, entries and settings are kept between visits in
// localStorage "squares-<kind>" (e.g. "squares-sudoku"), and the display options for all tabs in "squares-options".
// #calcudoku in the address opens that tab (and Sudoku is the tab with none). Puzzles are made in a Web Worker
// where there is one. The Custom tab, for playing puzzles people design, is in custom-play.js, and the Editor tab,
// for designing them, in editor.js; they share the puzzle box (custom-box.js).

import { DIFFICULTIES, rowsAndColumns } from "./latin.js";
import { VARIANTS } from "./variants.js";
import { createBoard, slashed } from "./board.js";
import { findHint } from "./hints.js";
import { explainHint } from "./hint-text.js";
import { createEditor } from "./editor.js";
import { createPlay } from "./custom-play.js";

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
const nextEl = $("next-puzzle");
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
  for (const { key, choices } of variant.options || []) {
    const value = saved?.settings?.[key];
    settings[key] = choices ? (choices.some(([v]) => v === value) ? value : choices[0][0]) : value === true;
  }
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
    if (active === "editor") return;
    checked = null;
    pending = null;
    update();
    save();
  },
});

const editor = createEditor(board, {
  onPlay(puzzle) {
    show("custom");
    custom.play(puzzle);
    update();
  },
});
const custom = createPlay(board, {
  onEdit(entry, answers) {
    show("editor");
    editor.edit(entry, answers);
  },
});
let customState = null; // the Custom tab's board while another tab is shown

// the stored form of a puzzle the board shows (without what the layout added)
const stored = (puzzle) => {
  const { groups, groupNames, regions, labels, labelSize, broken, done, marks, under, round, shaded, outside, ...rest } = puzzle;
  return rest;
};

function update() {
  if (active === "editor") return; // (a puzzle made for another tab may finish while the editor is open)
  const tab = tabs[active];
  newEl.disabled = making !== null;
  // (settings changed since this puzzle was made: New puzzle in blue, and a line saying what the next one will be)
  const next = tab && board.puzzle && !making ? waiting(tab, board.puzzle) : [];
  newEl.classList.toggle("unsaved", next.length > 0);
  nextEl.textContent = next.length ? `Next puzzle: ${next.join(", ")}. Click New puzzle to start it.` : "";
  if (!board.puzzle) {
    trialEl.hidden = true;
    tryEl.disabled = true;
    rulesEl.textContent = detailsEl.textContent = "";
    messageEl.className = "message";
    messageEl.textContent = making ? "Making a puzzle…" : active === "custom" ? "Choose a puzzle from the puzzle box to play it." : "";
    return;
  }
  rulesEl.innerHTML = slashed(active === "custom" ? custom.rules() : tab.variant.rules(board.puzzle));
  detailsEl.textContent = active === "custom" ? custom.details() : tab.variant.details(board.puzzle);
  const { solved, revealed, hints, unchecked } = board.progress();
  messageEl.className = solved && !revealed && !unchecked ? "message solved" : "message";
  messageEl.textContent = making ? "Making a puzzle…"
    // (a custom puzzle whose solution isn't complete)
    : solved && unchecked ? `Every cell is filled, and matches the solution where there is one (${unchecked === 1 ? "1 cell has" : `${unchecked} cells have`} none yet).`
    : solved && revealed ? `Here's the solution. The ${revealed === 1 ? "number" : `${revealed} numbers`} in orange ${revealed === 1 ? "was" : "were"} missing or wrong.`
    : solved && hints ? `Solved, with ${hints === 1 ? "1 hint" : `${hints} hints`}.`
    : solved ? "Solved!" : checked || "";
  const trying = board.trying;
  for (const id of ["give-up", "hint", "check"]) $(id).disabled = solved || trying;
  $("restart").disabled = trying;
  tryEl.disabled = solved || trying;
  tryEl.ariaPressed = String(trying);
  $("undo").disabled = !board.canUndo();
  $("redo").disabled = !board.canRedo();
  showTrying();
}

function save() {
  if (active === "custom") return custom.save();
  const tab = tabs[active];
  if (!board.puzzle) return;
  store(`squares-${active}`, { puzzle: stored(board.puzzle), entries: board.kept, settings: tab.settings });
}

// ---- settings that apply to the next puzzle

// How a tab's settings differ from those its puzzle was made with, as words for the next puzzle (none if the same).
function waiting(tab, puzzle) {
  const { settings, variant } = tab;
  const parts = [];
  if (puzzle.n !== settings.n) parts.push(`${settings.n} × ${settings.n}`);
  if (puzzle.difficulty !== settings.difficulty) parts.push(settings.difficulty);
  for (const { key, label, choices, summary, of } of variant.options || []) {
    const made = of ? of(puzzle) : (puzzle[key] ?? (choices ? choices[0][0] : false));
    if (made === settings[key]) continue;
    if (!choices) parts.push(`${settings[key] ? "with" : "without"} ${label}`);
    else {
      const text = choices.find(([v]) => v === settings[key])[1];
      parts.push(summary?.[settings[key]] ? `${text} (${summary[settings[key]]})` : text);
    }
  }
  return parts;
}

// Whether nothing has been entered on the board (no numbers, marks or colours, and no hints).
function untouched() {
  const e = board.entries;
  return e.values.every((v) => !v) && [e.corner, e.centre, e.colours].every((marks) => marks.every((m) => !m.length)) && !e.hints;
}

// After a setting changes: a new puzzle with it straight away if nothing's been entered on this one (so nothing is
// lost), or else New puzzle and a line saying what the next puzzle will be (see update).
function settingsChanged() {
  save();
  const tab = tabs[active];
  if (tab && board.puzzle && !making && untouched() && waiting(tab, board.puzzle).length) newPuzzle();
  else update();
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
  const asked = { ...tab.settings };
  const puzzle = await make(kind, asked);
  making = null;
  if (active === kind) {
    board.load(tab.variant.layout(puzzle), null, { record });
    // (settings changed while it was being made: another, as the board is still empty)
    if (JSON.stringify(asked) !== JSON.stringify(tab.settings)) newPuzzle();
  } else {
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
  // a checkbox (or a menu, for one with choices) for each of the kind of puzzle's options
  optionsEl.replaceChildren(...(tab.variant.options || []).map(({ key, label, title, choices }) => {
    const input = document.createElement(choices ? "select" : "input");
    if (choices) {
      for (const [value, text] of choices) input.add(new Option(text, value));
      input.value = tab.settings[key];
    } else {
      input.type = "checkbox";
      input.checked = tab.settings[key];
    }
    input.addEventListener("change", () => {
      tab.settings[key] = choices ? input.value : input.checked;
      // (the sizes offered may change: a size no longer offered goes back to the default)
      if (!sizesFor(tab.variant, tab.settings).includes(tab.settings.n)) tab.settings.n = tab.variant.size;
      showSettings(tab);
      settingsChanged();
    });
    const el = document.createElement("label");
    el.title = title;
    if (choices) el.append(`${label} `, input);
    else el.append(input, ` ${label}`);
    return el;
  }));
}

function show(kind) {
  if (kind === active) return;
  if (active in VARIANTS && board.puzzle) tabs[active].board = board.state();
  if (active === "custom") {
    customState = board.puzzle ? board.state() : null;
    custom.hide();
  }
  if (active === "editor") {
    editor.hide();
    board.setOptions(options());
  }
  active = kind;
  for (const el of tabEls) el.ariaSelected = String(el.dataset.tab === kind);
  history.replaceState(null, "", kind === "sudoku" ? location.pathname + location.search : `#${kind}`);
  const designing = kind === "editor";
  $("setup").hidden = !(kind in VARIANTS);
  $("play-setup").hidden = kind !== "custom";
  $("play-tools").hidden = designing;
  for (const id of ["custom-setup", "editor"]) $(id).hidden = !designing;
  $("box-section").hidden = kind in VARIANTS;
  rulesEl.hidden = detailsEl.hidden = messageEl.hidden = designing;
  checked = null;
  pending = null;
  if (designing) {
    document.title = "Editor · Squares";
    return editor.show();
  }
  if (kind === "custom") {
    document.title = "Custom · Squares";
    custom.show(customState);
    return update();
  }
  document.title = `${VARIANTS[kind].name} · Squares`;
  const tab = tabs[kind];
  showSettings(tab);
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
  return kind in VARIANTS || kind === "custom" || kind === "editor" ? kind : "sudoku";
};
for (const el of tabEls) el.addEventListener("click", () => show(el.dataset.tab));
window.addEventListener("hashchange", () => show(fromAddress()));

// ---- controls

sizeEl.addEventListener("change", () => {
  tabs[active].settings.n = Number(sizeEl.value);
  settingsChanged();
});
difficultyEl.addEventListener("change", () => {
  tabs[active].settings.difficulty = difficultyEl.value;
  settingsChanged();
});
newEl.addEventListener("click", () => newPuzzle());
$("give-up").addEventListener("click", () => {
  board.giveUp();
  // (a custom puzzle whose solution isn't complete shows what it has)
  const missing = board.puzzle?.solution.filter((v, c) => !v && !board.puzzle.givens[c]).length;
  if (missing) {
    checked = messageEl.textContent = `Here's the solution, where there is one: ${missing === 1 ? "1 cell has" : `${missing} cells have`} none yet.`;
  }
});
$("restart").addEventListener("click", () => board.restart());
$("undo").addEventListener("click", () => board.undo());
$("redo").addEventListener("click", () => board.redo());
$("check").addEventListener("click", () => {
  const { filled, wrong, empty, unchecked, solved } = board.progress();
  if (solved) return;
  const cells = (k) => `${k.toLocaleString()} ${k === 1 ? "number" : "numbers"}`;
  // (in a custom puzzle, numbers in cells with no solution yet can't be checked)
  const can = unchecked ? `the ${cells(filled - unchecked)} that can be checked (${unchecked.toLocaleString()} can't: their cells have no solution yet)` : `the ${cells(filled)} you've entered`;
  checked = !filled ? "You haven't entered any numbers yet."
    : wrong ? `${wrong === 1 ? "1 error" : `${wrong} errors`} in ${can}.`
    : unchecked ? `No errors in ${can}; ${empty.toLocaleString()} to go.`
    : `No errors so far: ${cells(filled)} entered, ${empty.toLocaleString()} to go.`;
  messageEl.textContent = checked;
});
$("delete").addEventListener("click", () => board.clear());

// ---- hints: the first click on Hint selects a cell and shows why its number can be worked out, and the next fills
// it in (see hints.js)

// what a hint says: [before it's filled in, once it is]
function hintText({ rule, value, group, area }, puzzle) {
  const n = puzzle.n;
  const line = area.length > 1 && Math.floor(area[0] / n) === Math.floor(area[1] / n) ? "row" : "column";
  const name = group === undefined ? "" : puzzle.groupNames[group];
  // (Chesudoku's pieces other than bishops are groups of two, a piece and a cell it attacks, named "piece")
  const kinds = [...new Set(puzzle.groupNames)].filter((k) => k !== "piece");
  const groups = (kinds.length > 1 ? `${kinds.slice(0, -1).join(", ")} or ${kinds.at(-1)}` : kinds[0])
    + (puzzle.groupNames.includes("piece") ? ", or ruled out by a piece" : "");
  return {
    place: [`Look at this ${name}: one of the numbers it still needs can only go in the selected cell.`, `${value} can only go here in this ${name}.`],
    single: [`Look at the selected cell: only one number isn't already in its ${groups}.`, `${value} is the only number not already in its ${groups}.`],
    cage: puzzle.cages?.some((c) => c.rel)
      ? ["Look at this cage: with what its cells can hold, only one number in the selected cell lets every two of its numbers have its relation.", `Only ${value} here fits the cage's relation.`]
      : ["Look at this cage: only one number in the selected cell lets it make its number.", `Only ${value} here lets the cage make its number.`],
    clue: [`Look at the clues for this ${line}: with what its cells can hold, only one number in the selected cell fits them.`, `Only ${value} here fits the clues for this ${line}.`],
    arithmetic: ["Look at the clue by the selected cell: with what the cell on its other side can hold, it leaves only one number.", `The clue leaves only ${value} here.`],
    signs: ["Look at the signs by the selected cell: with what the cells next to it can hold, they leave only one number.", `The signs leave only ${value} here.`],
    chains: ["Look at the chains of signs from the selected cell: with what the cells at their far ends can hold, they leave only one number.", `The chains of signs leave only ${value} here.`],
    dots: ["Look at the dots by the selected cell, and where there are none: with what the cells next to it can hold, they leave only one number.", `The dots, and the missing dots, leave only ${value} here.`],
    relation: ["Look at this clue: with what the cells around it can hold, only one number in the selected cell gives it the right count.", `Only ${value} here gives the clue the right count.`],
    capture: ["Look at this piece: with what the cells it attacks can hold, only one number in the selected cell gives it the right count.", `Only ${value} here gives the piece the right count.`],
    steps: ["Only one number fits the selected cell, though it takes a few steps of ruling numbers out to see it.", `${value} is the only number that fits here.`],
    none: ["There's no simple step from here, so this hint will just fill in the selected cell.", `Here's a number to help: ${value}.`],
  }[rule];
}

$("hint").addEventListener("click", () => {
  const puzzle = board.puzzle;
  if (!puzzle || board.progress().solved) return;
  if (pending) {
    const { cell, value, text, area, marked } = pending;
    // (still shading what the hint was about, and picking out the cells that rule the rest out)
    board.fillHint(cell, value, { area, marked });
    checked = text;
    update();
    return;
  }
  const { values } = board.entries;
  const wrong = values.findIndex((v, c) => v && !puzzle.givens[c] && puzzle.solution[c] && v !== puzzle.solution[c]);
  if (wrong >= 0) {
    board.showHint(wrong, []);
    checked = messageEl.textContent = "The selected number is wrong: fix it first.";
    return;
  }
  // (custom puzzles: the selected cell's number, if it's empty, or else a random empty cell's; unless it's a Latin
  // square, worked out as the other tabs are, from its rows and columns)
  if (active === "custom" && !puzzle.latin) {
    // (only cells with a solution)
    const empty = puzzle.givens.map((g, c) => (g || values[c] || !puzzle.solution[c] ? -1 : c)).filter((c) => c >= 0);
    const chosen = board.selected.length === 1 && empty.includes(board.selected[0]) ? board.selected[0] : empty[Math.floor(Math.random() * empty.length)];
    if (chosen === undefined) {
      checked = messageEl.textContent = "No hint: the empty cells have no solution yet.";
      return;
    }
    board.showHint(chosen, []);
    board.fillHint(chosen, puzzle.solution[chosen]);
    checked = "Here's a number to help.";
    update();
    return;
  }
  const grid = puzzle.givens.map((g, c) => g || values[c]);
  const n = puzzle.n;
  const rules = active === "custom"
    ? { groups: rowsAndColumns(n), groupNames: [...new Array(n).fill("row"), ...new Array(n).fill("column")] }
    : tabs[active].variant.logic?.(puzzle);
  const hint = findHint({ ...puzzle, ...rules }, grid);
  const [before, after] = hintText(hint, { ...puzzle, ...rules });
  board.showHint(hint.cell, hint.area);
  // (once it's filled in, why the rest is ruled out, where the hint can say)
  pending = { cell: hint.cell, value: hint.value, text: explainHint(hint, { ...puzzle, ...rules }) ?? after, area: hint.area, marked: hint.marked ?? [] };
  checked = messageEl.textContent = `${before} Click Hint again to fill it in.`;
});
// ---- Try: a guess in green on top of what's entered, to see where it leads, then kept (as one change) or
// discarded.

const tryEl = $("try");
const trialEl = $("trial");
tryEl.addEventListener("click", () => {
  pending = null;
  board.startTrial();
});
function showTrying() {
  trialEl.hidden = !board.trying;
  if (trialEl.hidden) return;
  const button = (text, title, action) => {
    const el = Object.assign(document.createElement("button"), { type: "button", textContent: text, title });
    el.addEventListener("click", action);
    return el;
  };
  trialEl.replaceChildren("Trying: your guesses are in green. ",
    button("Keep", "Make the guesses ordinary entries", () => board.keepTrial()),
    button("Discard", "Take the guesses away", () => board.discardTrial()));
}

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
