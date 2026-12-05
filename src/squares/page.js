// The Squares page, Sudoku tab: picks the size and difficulty, generates puzzles, checks the player's numbers, and keeps the
// puzzle and what's been entered between visits (in localStorage "squares-sudoku").

import { DIFFICULTIES, SUDOKU_BOXES, generate, sudokuBoxes, sudokuGroups } from "./latin.js";
import { createBoard } from "./board.js";

const STORAGE = "squares-sudoku";
const $ = (id) => document.getElementById(id);
const sizeEl = $("size");
const difficultyEl = $("difficulty");
const messageEl = $("message");
const describeEl = $("puzzle-description");
const errorsEl = $("show-errors");
const clashesEl = $("show-clashes");
const highlightEl = $("highlight");
const multiEl = $("multi");
const options = () => ({ errors: errorsEl.checked, clashes: clashesEl.checked, highlight: highlightEl.checked });

for (const n of Object.keys(SUDOKU_BOXES)) sizeEl.add(new Option(`${n} × ${n}`, n));
for (const d of DIFFICULTIES) difficultyEl.add(new Option(d[0].toUpperCase() + d.slice(1), d));

// A puzzle as stored ({ n, difficulty, givens, solution }) with what the board needs to show it.
function withLayout(stored) {
  const regions = new Array(stored.n * stored.n);
  sudokuBoxes(stored.n).forEach((box, i) => box.forEach((cell) => (regions[cell] = i)));
  return { ...stored, groups: sudokuGroups(stored.n), regions };
}

let checked = null; // the message from the last Check, shown until the next change

const board = createBoard($("board"), {
  modesEl: $("modes"),
  padEl: $("pad"),
  onChange() {
    checked = null;
    update();
    save();
  },
});

function update() {
  const { n, difficulty, givens } = board.puzzle;
  const [w, h] = SUDOKU_BOXES[n];
  describeEl.textContent = `${n} × ${n}, ${difficulty}, ${givens.filter(Boolean).length} numbers given. `
    + `Fill the grid so that every row, column and ${w} × ${h} box holds each number from 1 to ${n} once.`;
  const { solved, revealed } = board.progress();
  messageEl.className = solved && !revealed ? "message solved" : "message";
  messageEl.textContent = solved && revealed
    ? `Here's the solution. The ${revealed === 1 ? "number" : `${revealed} numbers`} in orange ${revealed === 1 ? "was" : "were"} missing or wrong.`
    : solved ? "Solved!" : checked || "";
  $("give-up").disabled = solved;
  $("check").disabled = solved;
  $("undo").disabled = !board.canUndo();
  $("redo").disabled = !board.canRedo();
}

function save() {
  const { n, difficulty, givens, solution } = board.puzzle;
  try {
    localStorage.setItem(STORAGE, JSON.stringify({
      puzzle: { n, difficulty, givens, solution },
      entries: board.entries,
      options: options(),
      settings: { n: Number(sizeEl.value), difficulty: difficultyEl.value },
    }));
  } catch (e) {}
}

function newPuzzle() {
  const n = Number(sizeEl.value);
  const difficulty = difficultyEl.value;
  const { givens, solution } = generate(n, sudokuGroups(n), difficulty);
  board.load(withLayout({ n, difficulty, givens, solution }), null, { record: true });
}

$("new").addEventListener("click", newPuzzle);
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
multiEl.addEventListener("click", () => {
  multiEl.ariaPressed = String(multiEl.ariaPressed !== "true");
  board.setOptions({ multi: multiEl.ariaPressed === "true" });
});
for (const el of [errorsEl, clashesEl, highlightEl]) {
  el.addEventListener("change", () => {
    board.setOptions(options());
    save();
  });
}
sizeEl.addEventListener("change", save);
difficultyEl.addEventListener("change", save);

// ---- start: the saved puzzle, or a new one

let saved = null;
try {
  saved = JSON.parse(localStorage.getItem(STORAGE));
} catch (e) {}
sizeEl.value = String(saved?.settings?.n ?? 9);
difficultyEl.value = saved?.settings?.difficulty ?? "medium";
errorsEl.checked = saved?.options?.errors ?? false;
clashesEl.checked = saved?.options?.clashes ?? true;
highlightEl.checked = saved?.options?.highlight ?? true;
board.setOptions(options());
const valid = (p) => p && SUDOKU_BOXES[p.n] && Array.isArray(p.givens) && p.givens.length === p.n * p.n
  && Array.isArray(p.solution) && p.solution.length === p.n * p.n;
if (valid(saved?.puzzle)) {
  const cells = saved.puzzle.n ** 2;
  const e = saved.entries;
  const ok = e && ["values", "corner", "centre", "colours"].every((k) => Array.isArray(e[k]) && e[k].length === cells);
  board.load(withLayout(saved.puzzle), ok ? e : null);
} else newPuzzle();
