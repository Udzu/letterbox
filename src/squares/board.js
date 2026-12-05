// The puzzle board: draws a puzzle and what the player has entered, and handles selecting cells and entering
// numbers, pencil marks and colours, with undo. It doesn't know the rules of any one puzzle: the puzzle gives its
// size, givens, solution, groups (cells that can't repeat a number, for showing clashes) and regions (a region
// number for each cell; thick lines are drawn between regions). It may also give labels (text to show small in the
// top left of some cells, such as cage clues: an object from cell to text), marks (SVG drawn over the grid lines,
// in units of a cell, such as Futoshiki's signs), under (SVG drawn under the cells, the same way), round (true to
// show each cell as a circle, with no grid lines, as in Chain Sudoku), shaded (cells to shade lightly, as X Sudoku's
// diagonals; colours entered show in their place), and broken(values), which gives the cells breaking any rules of its
// own (shown as clashes), with values the numbers in every cell (0 for none).
//
// What the player has entered (the "entries") is { values, corner, centre, colours }: a number for each cell (0 for
// none), and for each cell a sorted array of corner marks, of centre marks, and of colours (1 to COLOURS.length);
// revealed, the cells whose numbers were filled in by giving up; hinted, the cells whose numbers were filled in by a
// hint; and hints, how many hints have filled in a number.

import { clashes, peersOf } from "./latin.js";

export const COLOURS = ["#f6a3a3", "#fbc78b", "#f8e68a", "#b5e2a0", "#9bdcd3", "#a7c6f4", "#cbb3ef", "#f3b4da", "#c9c9c9"];
export const MODES = [
  ["number", "Number", "Z"],
  ["corner", "Corner", "X"],
  ["centre", "Centre", "C"],
  ["colour", "Colour", "V"],
];
const KINDS = ["values", "corner", "centre", "colours", "revealed", "hinted", "hints"];

export const emptyEntries = (cells) => ({
  values: new Array(cells).fill(0),
  corner: Array.from({ length: cells }, () => []),
  centre: Array.from({ length: cells }, () => []),
  colours: Array.from({ length: cells }, () => []),
  revealed: [],
  hinted: [],
  hints: 0,
});
const copyEntries = (e) => ({ values: e.values.slice(), corner: e.corner.map((m) => m.slice()), centre: e.centre.map((m) => m.slice()), colours: e.colours.map((m) => m.slice()), revealed: (e.revealed || []).slice(), hinted: (e.hinted || []).slice(), hints: e.hints || 0 });
const sameEntries = (a, b) => KINDS.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));

// Corner marks fill the corners first, then the middles of the edges, then the centre (as positions in a 3 × 3 grid).
const CORNER_PLACES = [[0, 0], [2, 0], [0, 2], [2, 2], [1, 0], [1, 2], [0, 1], [2, 1], [1, 1]];

// The board in root (an element to fill), with its mode buttons in modesEl and its number pad in padEl. onChange()
// is called after every change to the puzzle or the entries, and after a change of mode.
export function createBoard(root, { modesEl, padEl, onChange = () => {} }) {
  let puzzle = null;
  let entries = null;
  let selected = new Set();
  let cursor = -1; // the cell the arrow keys move from
  let mode = "number";
  let options = { errors: false, clashes: true, highlight: true, multi: false };
  let peers = []; // for each cell, the cells sharing a group with it
  let hint = null; // { cell, area }: a hint being shown, while its cell is the one selected
  let undoStack = [];
  let redoStack = [];

  root.classList.add("board");
  const cellsEl = document.createElement("div");
  cellsEl.className = "cells";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("lines");
  const underSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  underSvg.classList.add("lines", "under");
  root.append(underSvg, cellsEl, svg);
  let cellEls = [];

  new ResizeObserver(() => root.style.setProperty("--cell", `${root.clientWidth / (puzzle?.n || 9)}px`)).observe(root);

  // ---- drawing

  function build() {
    const n = puzzle.n;
    root.style.setProperty("--n", n);
    root.style.setProperty("--cell", `${root.clientWidth / n}px`);
    cellsEl.replaceChildren();
    cellEls = [];
    peers = peersOf(n, puzzle.groups);
    for (let cell = 0; cell < n * n; cell++) {
      const el = document.createElement("div");
      el.className = puzzle.round ? "cell round" : "cell";
      if (puzzle.shaded?.includes(cell)) el.classList.add("shaded");
      el.dataset.cell = cell;
      cellsEl.append(el);
      cellEls.push(el);
    }
    // thin lines between all cells, thick ones between regions and round the edge
    svg.setAttribute("viewBox", `0 0 ${n} ${n}`);
    underSvg.setAttribute("viewBox", `0 0 ${n} ${n}`);
    underSvg.innerHTML = puzzle.under || "";
    if (puzzle.round) {
      svg.innerHTML = puzzle.marks || "";
      buildPad();
      return;
    }
    const thin = [];
    const thick = [];
    const region = (r, c) => puzzle.regions[r * n + c];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (c < n - 1) (region(r, c) !== region(r, c + 1) ? thick : thin).push(`M${c + 1} ${r}v1`);
        if (r < n - 1) (region(r, c) !== region(r + 1, c) ? thick : thin).push(`M${c} ${r + 1}h1`);
      }
    }
    svg.innerHTML = `<path class="thin" d="${thin.join("")}"/><path class="thick" d="${thick.join("")}"/>`
      + `<rect class="thick" x="0" y="0" width="${n}" height="${n}"/>${puzzle.marks || ""}`;
    buildPad();
  }

  function render() {
    if (!puzzle) return;
    const n = puzzle.n;
    const all = puzzle.givens.map((g, cell) => g || entries.values[cell]);
    const revealed = new Set(entries.revealed);
    const clashing = options.clashes ? clashes(all, puzzle.groups) : new Set();
    if (options.clashes && puzzle.broken) for (const cell of puzzle.broken(all)) clashing.add(cell);
    // highlighting: with one cell selected, the cells sharing a group with it; and when the selected cells all hold
    // the same number, the other cells holding it, and the marks for it
    const hinting = hint && selected.size === 1 && selected.has(hint.cell);
    const related = new Set(hinting ? hint.area : options.highlight && selected.size === 1 ? peers[[...selected][0]] : []);
    const hinted = new Set(entries.hinted);
    const chosen = new Set([...selected].map((c) => all[c]));
    const number = options.highlight && chosen.size === 1 ? [...chosen][0] : 0;
    const mark = (d) => (d === number ? ' class="hit"' : "");
    for (let cell = 0; cell < n * n; cell++) {
      const el = cellEls[cell];
      const given = puzzle.givens[cell];
      const value = given || entries.values[cell];
      const colours = entries.colours[cell];
      el.classList.toggle("selected", selected.has(cell));
      el.classList.toggle("related", related.has(cell));
      el.classList.toggle("same", number !== 0 && value === number);
      el.classList.toggle("clash", clashing.has(cell));
      el.classList.toggle("revealed", revealed.has(cell));
      el.classList.toggle("hinted", hinted.has(cell));
      el.classList.toggle("hint", hinting && hint.area.includes(cell));
      el.classList.toggle("wrong", options.errors && !given && value !== 0 && value !== puzzle.solution[cell]);
      el.style.background = colourFill(colours);
      const label = puzzle.labels?.[cell];
      let html = label ? `<span class="label">${label}</span>` : "";
      if (value) {
        el.innerHTML = html + `<span class="value${given ? " given" : ""}">${value}</span>`;
        continue;
      }
      const places = label ? CORNER_PLACES.filter(([x, y]) => y > 0 || x === 2) : CORNER_PLACES; // (clear of the label)
      // (in a round cell, the places are drawn in from its edge, to stay inside the circle)
      const [step, inset] = puzzle.round ? [26, 11] : [33.3, 0];
      entries.corner[cell].forEach((d, i) => {
        const [x, y] = places[Math.min(i, places.length - 1)];
        html += `<span class="corner" style="left: ${inset + x * step}%; top: ${inset + y * step}%; width: ${step}%; height: ${step}%"><span${mark(d)}>${d}</span></span>`;
      });
      const centre = entries.centre[cell];
      if (centre.length) html += `<span class="centre" data-count="${Math.min(centre.length, 9)}">${centre.map((d) => `<span${mark(d)}>${d}</span>`).join("")}</span>`;
      el.innerHTML = html;
    }
    for (const button of modesEl.querySelectorAll("button")) button.ariaPressed = String(button.dataset.mode === mode);
    padEl.classList.toggle("colours", mode === "colour");
    padEl.dataset.mode = mode;
  }

  // A background showing a cell's colours: one, or several as slices.
  function colourFill(colours) {
    if (!colours.length) return "";
    if (colours.length === 1) return COLOURS[colours[0] - 1];
    const step = 360 / colours.length;
    const stops = colours.map((c, i) => `${COLOURS[c - 1]} ${i * step}deg ${(i + 1) * step}deg`);
    return `conic-gradient(from 45deg, ${stops.join(", ")})`;
  }

  // ---- the mode buttons and the number pad

  modesEl.replaceChildren(...MODES.map(([name, label, key]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.mode = name;
    button.textContent = label;
    button.title = `${label} mode (${key})`;
    button.addEventListener("click", () => setMode(name));
    return button;
  }));

  function buildPad() {
    padEl.replaceChildren();
    const count = Math.max(puzzle.n, COLOURS.length);
    for (let d = 1; d <= count; d++) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "digit";
      button.dataset.digit = d;
      button.innerHTML = `<span class="label">${d}</span>`;
      if (d <= COLOURS.length) button.style.setProperty("--swatch", COLOURS[d - 1]);
      if (d > puzzle.n) button.classList.add("colour-only");
      button.addEventListener("click", () => enter(mode, d));
      padEl.append(button);
    }
  }

  function setMode(name) {
    mode = name;
    render();
    onChange();
  }

  // ---- changes, with undo

  // Change the entries with f (which edits them in place); a change that makes no difference isn't recorded.
  function change(f) {
    if (!puzzle) return;
    const before = { puzzle, entries: copyEntries(entries) };
    f(entries);
    // a revealed or hinted number stays marked as such only while it's there
    entries.revealed = entries.revealed.filter((c) => entries.values[c] === puzzle.solution[c]);
    entries.hinted = entries.hinted.filter((c) => entries.values[c] === puzzle.solution[c]);
    hint = null;
    if (sameEntries(before.entries, entries)) return;
    undoStack.push(before);
    redoStack = [];
    render();
    onChange();
  }

  // Enter d in the selected cells as a number, corner or centre mark, or colour. If every cell it applies to
  // already has it, it's taken away instead. Numbers and marks don't go in given cells, and marks don't go in
  // cells with a number.
  function enter(kind, d) {
    if (!puzzle) return;
    if (kind !== "colour" && d > puzzle.n) return;
    if (kind === "colour" && d > COLOURS.length) return;
    let cells = [...selected];
    if (kind !== "colour") cells = cells.filter((c) => !puzzle.givens[c]);
    if (kind === "corner" || kind === "centre") cells = cells.filter((c) => !entries.values[c]);
    if (!cells.length) return;
    change((e) => {
      if (kind === "number") {
        const off = cells.every((c) => e.values[c] === d);
        for (const c of cells) e.values[c] = off ? 0 : d;
        return;
      }
      const list = e[kind === "colour" ? "colours" : kind];
      const off = cells.every((c) => list[c].includes(d));
      for (const c of cells) {
        list[c] = off ? list[c].filter((x) => x !== d) : [...new Set([...list[c], d])].sort((a, b) => a - b);
      }
    });
  }

  // Clear the selected cells, deciding for the whole selection at once. In colour mode, only their colours. In
  // corner or centre mode, that kind of mark if any of them have some. Otherwise their numbers if any have one,
  // else their marks if any have some, else their colours.
  function clearSelected() {
    const cells = [...selected];
    const free = cells.filter((c) => !puzzle.givens[c]);
    change((e) => {
      if (mode === "colour") for (const c of cells) e.colours[c] = [];
      else if ((mode === "corner" || mode === "centre") && free.some((c) => e[mode][c].length)) for (const c of free) e[mode][c] = [];
      else if (free.some((c) => e.values[c])) for (const c of free) e.values[c] = 0;
      else if (free.some((c) => e.corner[c].length || e.centre[c].length)) for (const c of free) e.corner[c] = e.centre[c] = [];
      else for (const c of cells) e.colours[c] = [];
    });
  }

  function undo() {
    const last = undoStack.pop();
    if (!last) return;
    redoStack.push({ puzzle, entries: copyEntries(entries) });
    restore(last);
  }

  function redo() {
    const next = redoStack.pop();
    if (!next) return;
    undoStack.push({ puzzle, entries: copyEntries(entries) });
    restore(next);
  }

  function restore(state) {
    hint = null;
    const rebuild = state.puzzle !== puzzle;
    puzzle = state.puzzle;
    entries = state.entries;
    if (rebuild) {
      selected = new Set();
      cursor = -1;
      build();
    }
    render();
    onChange();
  }

  // ---- selecting with the mouse or a finger: press to select a cell, drag to add more; with Shift, Ctrl or ⌘
  // (or with the multi option, for touch screens), a press adds to the selection (or, on a selected cell, drags to take cells away); a double click selects every
  // cell with the same number

  let dragging = null; // while dragging: whether cells are being added (or taken away), and the last cell
  const cellAt = (e) => {
    const rect = cellsEl.getBoundingClientRect();
    const c = Math.floor(((e.clientX - rect.left) / rect.width) * puzzle.n);
    const r = Math.floor(((e.clientY - rect.top) / rect.height) * puzzle.n);
    return c >= 0 && r >= 0 && c < puzzle.n && r < puzzle.n ? r * puzzle.n + c : -1;
  };

  cellsEl.addEventListener("pointerdown", (e) => {
    if (!puzzle || e.button > 0) return;
    const cell = cellAt(e);
    if (cell < 0) return;
    e.preventDefault();
    const adding = e.shiftKey || e.ctrlKey || e.metaKey || options.multi;
    const add = adding ? !selected.has(cell) : true;
    if (!adding) selected = new Set();
    if (add) selected.add(cell);
    else selected.delete(cell);
    cursor = cell;
    dragging = { add, last: cell };
    cellsEl.setPointerCapture(e.pointerId);
    render();
  });
  cellsEl.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const cell = cellAt(e);
    if (cell < 0 || cell === dragging.last) return;
    dragging.last = cell;
    if (dragging.add) selected.add(cell);
    else selected.delete(cell);
    cursor = cell;
    render();
  });
  const stop = () => (dragging = null);
  cellsEl.addEventListener("pointerup", stop);
  cellsEl.addEventListener("pointercancel", stop);
  cellsEl.addEventListener("dblclick", (e) => {
    if (!puzzle) return;
    const cell = cellAt(e);
    const value = cell >= 0 && (puzzle.givens[cell] || entries.values[cell]);
    if (!value) return;
    selected = new Set(puzzle.givens.map((g, c) => (g || entries.values[c]) === value ? c : -1).filter((c) => c >= 0));
    render();
  });

  // ---- the keyboard

  function move(dx, dy, extend) {
    const n = puzzle.n;
    if (cursor < 0) cursor = selected.size ? [...selected].at(-1) : 0;
    else cursor = ((Math.floor(cursor / n) + dy + n) % n) * n + ((cursor % n) + dx + n) % n;
    if (!extend) selected = new Set();
    selected.add(cursor);
    render();
  }

  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const MODE_KEYS = Object.fromEntries(MODES.map(([name, , key]) => [key.toLowerCase(), name]));

  document.addEventListener("keydown", (e) => {
    if (!puzzle || !root.isConnected || root.offsetParent === null) return;
    const t = e.target;
    if (t.isContentEditable || t.tagName === "TEXTAREA" || t.tagName === "SELECT"
      || (t.tagName === "INPUT" && !["checkbox", "radio", "button"].includes(t.type))) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    let handled = true;
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (digit && Number(digit[1]) > 0 && !e.metaKey) {
      // whatever the mode: Shift with Ctrl or Alt for a colour, Shift for a corner mark, and Ctrl or Alt for a
      // centre mark (except in colour mode, where every digit is a colour)
      const other = e.ctrlKey || e.altKey;
      const kind = mode === "colour" || (e.shiftKey && other) ? "colour" : e.shiftKey ? "corner" : other ? "centre" : mode;
      enter(kind, Number(digit[1]));
    } else if (ctrl && key === "z") (e.shiftKey ? redo : undo)();
    else if (ctrl && key === "y") redo();
    else if (ctrl && key === "a") {
      selected = new Set(puzzle.givens.keys());
      render();
    } else if (ctrl || e.altKey) handled = false;
    else if (ARROWS[e.key]) move(...ARROWS[e.key], e.shiftKey);
    else if (e.key === "Delete" || e.key === "Backspace") clearSelected();
    else if (e.key === "Escape") {
      selected = new Set();
      render();
    } else if (MODE_KEYS[key] && !e.shiftKey) setMode(MODE_KEYS[key]);
    else handled = false;
    if (handled) e.preventDefault();
  });

  // ---- the outside view

  return {
    // Show a new puzzle, with the entries given (or none). With record, it can be undone.
    load(newPuzzle, newEntries = null, { record = false } = {}) {
      if (record && puzzle) {
        undoStack.push({ puzzle, entries: copyEntries(entries) });
        redoStack = [];
      }
      puzzle = newPuzzle;
      hint = null;
      entries = newEntries ? copyEntries(newEntries) : emptyEntries(puzzle.n * puzzle.n);
      selected = new Set();
      cursor = -1;
      build();
      render();
      onChange();
    },
    // Fill in the solution, marking the numbers that were missing or wrong as revealed (which can be undone).
    clear: () => clearSelected(),
    giveUp: () => change((e) => {
      puzzle.solution.forEach((v, c) => {
        if (puzzle.givens[c] || e.values[c] === v) return;
        e.values[c] = v;
        e.revealed.push(c);
      });
    }),
    // Show a hint: select its cell, and shade the cells its reasoning is about (area) in place of the related cells,
    // until another cell is selected or the entries change.
    showHint(cell, area) {
      hint = { cell, area };
      selected = new Set([cell]);
      cursor = cell;
      render();
    },
    // Fill in a hint's number (which can be undone), counting the hint.
    fillHint: (cell, value) => change((e) => {
      e.values[cell] = value;
      e.corner[cell] = [];
      e.centre[cell] = [];
      e.hinted.push(cell);
      e.hints++;
    }),
    // Take away everything entered (which can be undone).
    restart: () => change((e) => Object.assign(e, emptyEntries(puzzle.n * puzzle.n))),
    setOptions(next) {
      options = { ...options, ...next };
      render();
    },
    // Show no puzzle (as while one is being made).
    blank() {
      puzzle = entries = null;
      undoStack = [];
      redoStack = [];
      selected = new Set();
      cellsEl.replaceChildren();
      svg.innerHTML = underSvg.innerHTML = "";
      onChange();
    },
    // Everything about the board's puzzle, to resume it later (as when switching tabs).
    state: () => ({ puzzle, entries: copyEntries(entries), undoStack, redoStack }),
    resume(state) {
      ({ undoStack, redoStack } = state);
      puzzle = state.puzzle;
      hint = null;
      entries = copyEntries(state.entries);
      selected = new Set();
      cursor = -1;
      build();
      render();
      onChange();
    },
    undo,
    redo,
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    get puzzle() { return puzzle; },
    get entries() { return copyEntries(entries); },
    get mode() { return mode; },
    // How the numbers entered compare with the solution.
    progress() {
      if (!puzzle) return { filled: 0, wrong: 0, empty: 0, solved: false, revealed: 0 };
      let filled = 0;
      let wrong = 0;
      let empty = 0;
      puzzle.givens.forEach((g, c) => {
        if (g) return;
        const v = entries.values[c];
        if (!v) empty++;
        else {
          filled++;
          if (v !== puzzle.solution[c]) wrong++;
        }
      });
      return { filled, wrong, empty, solved: empty === 0 && wrong === 0, revealed: entries.revealed.length, hints: entries.hints };
    },
  };
}
