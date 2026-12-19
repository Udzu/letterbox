// The puzzle board: draws a puzzle and what the player has entered, and handles selecting cells and entering
// numbers, pencil marks and colours, with undo. It doesn't know the rules of any one puzzle: the puzzle gives its
// size, givens, solution, groups (cells that can't repeat a number, for showing clashes) and regions (a region
// number for each cell; thick lines are drawn between regions). It may also give labels (text to show small in the
// top left of some cells, such as cage clues: an object from cell to text; labelSize, their size as a share of a
// cell, if not 0.2), marks (SVG drawn over the grid lines,
// in units of a cell, such as Futoshiki's signs), under (SVG drawn under the cells, the same way), round (true to
// show each cell as a circle, with no grid lines, as in Chain Sudoku), shaded (cells to shade lightly, as X Sudoku's
// diagonals; colours entered show in their place), and broken(values), which gives the cells breaking any rules of its
// own (shown as clashes), with values the numbers in every cell (0 for none), and done(values), the cells whose
// labels are clues that are done (greyed out with the clashes shown).
//
// A puzzle may also be a rectangle, with width and height in place of n; show symbols other than its numbers
// (symbols, the text for each number from 1); give thick lines of its own (lines, pairs of neighbouring cells
// [a, b]) and fixed colours for cells (fills, like the colours entered, which show over them).
//
// A puzzle may also give clues outside the grid (outside: { top, bottom, left, right }, text for each column or
// row, "" for none), drawn in a ring round it; the ring is also shown, empty, with showOutside.
//
// For a puzzle being designed, an editor ({ key(event), edge(a, b) }, see setEditor) takes the keys the board
// doesn't use for moving round, and clicks near the edges between cells (if it has edge). If its outside() is
// true, the places in the ring can be selected too: they're numbered on from the cells (see outsideSlots).
//
// What the player has entered (the "entries") is { values, corner, centre, colours }: a number for each cell (0 for
// none), and for each cell a sorted array of corner marks, of centre marks, and of colours (1 to COLOURS.length);
// revealed, the cells whose numbers were filled in by giving up; hinted, the cells whose numbers were filled in by a
// hint; and hints, how many hints have filled in a number.
//
// While trying (see startTrial), what's entered is a guess on top of the entries as they were (the trial's base):
// shown in green, with its first cell outlined, then kept (as one change) or discarded. Numbers already entered
// can't change meanwhile, and undo goes back no further than the start of the guess.

import { clashes } from "./latin.js";

export const COLOURS = ["#f6a3a3", "#fbc78b", "#f8e68a", "#b5e2a0", "#9bdcd3", "#a7c6f4", "#cbb3ef", "#f3b4da", "#c9c9c9"];
// the same colours, paler, for the colours a puzzle comes with (so they look different from those entered)
export const PALE_COLOURS = COLOURS.map((colour) => {
  const mix = (i) => Math.round((parseInt(colour.slice(i, i + 2), 16) + 255) / 2).toString(16).padStart(2, "0");
  return `#${mix(1)}${mix(3)}${mix(5)}`;
});
export const MODES = [
  ["number", "Number", "Z"],
  ["corner", "Corner", "X"],
  ["centre", "Centre", "C"],
  ["colour", "Colour", "V"],
];
// how soon a second tap counts as a double-tap (ms)
const DOUBLE_TAP = 400;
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
const escape = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Text as HTML, with a character followed by a combining long slash (U+0338, as in ⊥̸) drawn slashed by the page, as
// many fonts can't put the two together.
export const slashed = (text) => escape(text).replace(/(\P{M})\u0338/gu, '<span class="slashed">$1</span>');

// a puzzle's width and height, number of cells, and number of symbols
const widthOf = (p) => p.width ?? p.n;
const heightOf = (p) => p.height ?? p.n;
const cellCount = (p) => widthOf(p) * heightOf(p);
const symbolCount = (p) => p.symbols?.length ?? p.n;

// The places for clues outside a width × height grid, as [side, index] (a column for top and bottom, a row for left
// and right), in the order they're numbered after the cells: the top, the bottom, the left and the right.
export const SIDES = ["top", "bottom", "left", "right"];
export const outsideSlots = (width, height) => SIDES.flatMap((side) => Array.from({ length: side === "top" || side === "bottom" ? width : height }, (_, i) => [side, i]));
// whether a puzzle shows the ring of clues outside its grid
const hasRing = (p) => Boolean(p.showOutside || (p.outside && SIDES.some((side) => p.outside[side]?.some(Boolean))));
// the ring's depth on each side, in cells: enough for its longest clue (wrapped at spaces across a column, on one
// line beside a row), from RING up to RING_MOST
const RING = 0.8;
const RING_MOST = 3;
const CLUE_SIZE = 0.45; // (the clues' font size, in cells)

// Corner marks fill the corners first, then the middles of the edges, then the centre (as positions in a 3 × 3 grid).
const CORNER_PLACES = [[0, 0], [2, 0], [0, 2], [2, 2], [1, 0], [1, 2], [0, 1], [2, 1], [1, 1]];
// in a puzzle with labels: the same, but from the bottom left (so the first two marks are side by side), keeping
// clear of the top left, where labels go, until the end (top right, then top centre and top left, under any label)
const LABEL_PLACES = [[0, 2], [2, 2], [1, 2], [0, 1], [2, 1], [1, 1], [2, 0], [1, 0], [0, 0]];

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
  let hint = null; // { cell, area, marked }: a hint being shown, while its cell is the one selected
  let editor = null; // while a puzzle is being designed (see setEditor)
  let undoStack = [];
  let redoStack = [];
  let trial = null; // while trying: { base, depth, start }, the entries before the guess, the undo stack's depth
  // then, and the guess's first cell (-1 until there is one)

  root.classList.add("board");
  const cellsEl = document.createElement("div");
  cellsEl.className = "cells";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("lines");
  const underSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  underSvg.classList.add("lines", "under");
  const outsideEl = document.createElement("div");
  outsideEl.className = "outside";
  root.append(underSvg, cellsEl, svg, outsideEl);
  let cellEls = [];
  let slotEls = []; // the places in the ring of clues outside the grid (if it's shown)
  let across = 9; // the board's width, in cells (with the ring, if it's shown)
  let depths = null; // the ring's depth on each side, in cells (null with no ring)
  let unmeasured = false; // whether the ring was sized while the board wasn't shown (so its clues couldn't be measured)

  new ResizeObserver(() => {
    if (!puzzle) return;
    if (unmeasured && root.offsetParent !== null) {
      build();
      render();
      return;
    }
    root.style.setProperty("--cell", `${root.clientWidth / across}px`);
    fitLabels();
  }).observe(root);

  // The ring's depth on each side, in cells, for the puzzle's clues outside the grid.
  function ringDepths() {
    const depth = { top: RING, bottom: RING, left: RING, right: RING };
    if (root.offsetParent === null) {
      unmeasured = true;
      return depth;
    }
    unmeasured = false;
    // (measured at a cell of 100px)
    const probe = document.createElement("span");
    probe.className = "clue probe";
    probe.style.fontSize = `${CLUE_SIZE * 100}px`;
    outsideEl.append(probe);
    for (const side of SIDES) {
      const horizontal = side === "top" || side === "bottom";
      probe.style.width = horizontal ? "95px" : "";
      probe.style.whiteSpace = horizontal ? "normal" : "nowrap";
      for (const text of puzzle.outside?.[side] ?? []) {
        if (!text) continue;
        probe.textContent = text;
        const { width, height } = probe.getBoundingClientRect();
        const need = horizontal ? height / 100 + 0.2 : width / 100 + 0.25;
        depth[side] = Math.min(RING_MOST, Math.max(depth[side], need));
      }
    }
    probe.remove();
    return depth;
  }

  // a number as shown: its symbol
  const symbol = (d) => escape(puzzle.symbols?.[d - 1] ?? d);

  // ---- drawing

  function build() {
    const [w, h] = [widthOf(puzzle), heightOf(puzzle)];
    root.style.setProperty("--cols", w);
    root.style.setProperty("--rows", h);
    // (with clues outside the grid, a ring round it holds them)
    depths = hasRing(puzzle) ? ringDepths() : null;
    const ring = depths ?? { top: 0, bottom: 0, left: 0, right: 0 };
    const [W, H] = [w + ring.left + ring.right, h + ring.top + ring.bottom];
    across = W;
    // (the grid inside the ring: its place and size as shares of the board's)
    const place = depths ? { left: `${(ring.left / W) * 100}%`, top: `${(ring.top / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%` } : { left: "", top: "", width: "", height: "" };
    for (const el of [cellsEl, svg, underSvg]) Object.assign(el.style, place);
    // (a board that isn't square fits in the same square space as the others)
    const plain = W === H;
    root.style.aspectRatio = plain ? "" : `${W} / ${H}`;
    root.style.width = plain ? "" : `calc(min(100%, 560px, 100svh - 70px) * ${W / Math.max(W, H)})`;
    root.style.minWidth = plain ? "" : "0";
    root.style.setProperty("--cell", `${root.clientWidth / W}px`);
    slotEls = !depths ? [] : outsideSlots(w, h).map(([side, i], k) => {
      const el = document.createElement("div");
      el.className = `slot ${side}`;
      el.dataset.slot = w * h + k;
      const horizontal = side === "top" || side === "bottom";
      const [x, y] = horizontal ? [ring.left + i, side === "top" ? 0 : ring.top + h] : [side === "left" ? 0 : ring.left + w, ring.top + i];
      const [sw, sh] = horizontal ? [1, ring[side]] : [ring[side], 1];
      Object.assign(el.style, { left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(sw / W) * 100}%`, height: `${(sh / H) * 100}%` });
      return el;
    });
    outsideEl.replaceChildren(...slotEls);
    cellsEl.replaceChildren();
    cellEls = [];
    peers = Array.from({ length: w * h }, () => new Set());
    for (const group of puzzle.groups) for (const a of group) for (const b of group) if (a !== b) peers[a].add(b);
    peers = peers.map((set) => [...set]);
    for (let cell = 0; cell < w * h; cell++) {
      const el = document.createElement("div");
      el.className = puzzle.round ? "cell round" : "cell";
      if (puzzle.shaded?.includes(cell)) el.classList.add("shaded");
      el.dataset.cell = cell;
      cellsEl.append(el);
      cellEls.push(el);
    }
    selected = new Set([...selected].filter((c) => c < w * h + slotEls.length));
    // thin lines between all cells, thick ones between regions (and any others given) and round the edge
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    underSvg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    underSvg.innerHTML = puzzle.under || "";
    cellsEl.style.setProperty("--label", puzzle.labelSize ?? 0.2);
    if (puzzle.round) {
      svg.innerHTML = puzzle.marks || "";
      buildPad();
      return;
    }
    const thin = [];
    const thick = [];
    const lines = new Set((puzzle.lines || []).map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`));
    const heavy = (a, b) => puzzle.regions[a] !== puzzle.regions[b] || lines.has(`${a}-${b}`);
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const cell = r * w + c;
        if (c < w - 1) (heavy(cell, cell + 1) ? thick : thin).push(`M${c + 1} ${r}v1`);
        if (r < h - 1) (heavy(cell, cell + w) ? thick : thin).push(`M${c} ${r + 1}h1`);
      }
    }
    svg.innerHTML = `<path class="thin" d="${thin.join("")}"/><path class="thick" d="${thick.join("")}"/>`
      + `<rect class="thick" x="0" y="0" width="${w}" height="${h}"/>${puzzle.marks || ""}`;
    buildPad();
  }

  function render() {
    if (!puzzle) return;
    const labelled = Object.values(puzzle.labels ?? {}).some(Boolean);
    const all = puzzle.givens.map((g, cell) => g || entries.values[cell]);
    const revealed = new Set(entries.revealed);
    const clashing = options.clashes ? clashes(all, puzzle.groups) : new Set();
    if (options.clashes && puzzle.broken) for (const cell of puzzle.broken(all)) clashing.add(cell);
    const done = new Set(options.clashes && puzzle.done ? puzzle.done(all) : []);
    // highlighting: with one cell selected, the cells sharing a group with it; and when the selected cells all hold
    // the same number, the other cells holding it, and the marks for it
    const hinting = hint && selected.size === 1 && selected.has(hint.cell);
    const related = new Set(hinting ? hint.area : options.highlight && selected.size === 1 ? peers[[...selected][0]] : []);
    const hinted = new Set(entries.hinted);
    const chosen = new Set([...selected].map((c) => all[c]));
    const number = options.highlight && chosen.size === 1 ? [...chosen][0] : 0;
    const mark = (d) => (d === number ? ' class="hit"' : "");
    for (let cell = 0; cell < all.length; cell++) {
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
      el.classList.toggle("hint-mark", hinting && (hint.marked || []).includes(cell));
      el.classList.toggle("guess", trial !== null && guessed(cell));
      el.classList.toggle("try-start", trial?.start === cell);
      el.classList.toggle("wrong", options.errors && !given && value !== 0 && puzzle.solution[cell] !== 0 && value !== puzzle.solution[cell]);
      el.style.background = colourFill(colours) || colourFill(puzzle.fills?.[cell] ?? [], PALE_COLOURS);
      const label = puzzle.labels?.[cell];
      let html = label ? `<span class="label${done.has(cell) ? " done" : ""}">${slashed(label)}</span>` : "";
      if (value) {
        el.innerHTML = html + `<span class="value${given ? " given" : ""}">${symbol(value)}</span>`;
        continue;
      }
      // (in a puzzle with labels, every cell's marks go in the same order, so neighbours' marks line up)
      const places = labelled ? LABEL_PLACES : CORNER_PLACES;
      // (in a round cell, the places are drawn in from its edge, to stay inside the circle)
      const [step, inset] = puzzle.round ? [26, 11] : [33.3, 0];
      entries.corner[cell].forEach((d, i) => {
        const [x, y] = places[Math.min(i, places.length - 1)];
        html += `<span class="corner" style="left: ${inset + x * step}%; top: ${inset + y * step}%; width: ${step}%; height: ${step}%"><span${mark(d)}>${symbol(d)}</span></span>`;
      });
      const centre = entries.centre[cell];
      if (centre.length) html += `<span class="centre" data-count="${Math.min(centre.length, 9)}">${centre.map((d) => `<span${mark(d)}>${symbol(d)}</span>`).join("")}</span>`;
      el.innerHTML = html;
    }
    const editing = Boolean(editor?.outside?.());
    slotEls.forEach((el, k) => {
      const [side, i] = outsideSlots(widthOf(puzzle), heightOf(puzzle))[k];
      const text = puzzle.outside?.[side]?.[i] ?? "";
      el.innerHTML = text ? `<span class="clue">${escape(text)}</span>` : "";
      el.classList.toggle("selected", selected.has(Number(el.dataset.slot)));
      el.classList.toggle("open", editing);
    });
    fitLabels();
    for (const button of modesEl.querySelectorAll("button")) button.ariaPressed = String(button.dataset.mode === mode);
    padEl.classList.toggle("colours", mode === "colour");
    padEl.dataset.mode = mode;
    editor?.selectionShown?.();
  }

  // Labels (and clues outside the grid) too long for their place shrink to fit, down to two thirds of their size
  // (clues, a half), past which they're cut off (and listed in clipped, by cell or place).
  let clipped = [];
  function fitLabels() {
    clipped = [];
    const cell = cellsEl.clientWidth / widthOf(puzzle);
    if (!cell) return; // (while the board isn't shown)
    const fit = (el, room, size, place, tall = Infinity, least = 2 / 3) => {
      el.style.fontSize = "";
      const [wide, high] = [el.scrollWidth, el.scrollHeight];
      // (allowing for widths rounded to whole pixels)
      if (wide <= room + 1.5 && high <= tall + 1.5) return;
      const scale = Math.max(least, Math.min(room / wide, tall / high));
      el.style.fontSize = `calc(var(--cell) * ${(size * scale).toFixed(4)})`;
      if (el.scrollWidth > room + 1.5 || el.scrollHeight > tall + 1.5) clipped.push(place);
    };
    for (const el of cellsEl.querySelectorAll(".label")) fit(el, cell * 0.92, puzzle.labelSize ?? 0.2, Number(el.parentElement.dataset.cell));
    // (clues outside the grid wrap at spaces, within their place)
    for (const el of outsideEl.querySelectorAll(".clue:not(.probe)")) {
      const slot = el.parentElement;
      const across = slot.matches(".top, .bottom");
      // (the room inside the padding: see the CSS for .slot)
      const [room, tall] = across ? [cell * 0.95, slot.clientHeight - cell * 0.08] : [slot.clientWidth - cell * 0.1, cell];
      fit(el, room, CLUE_SIZE, Number(slot.dataset.slot), tall, 1 / 2);
    }
  }

  // A background showing a cell's colours: one, or several as slices.
  function colourFill(colours, palette = COLOURS) {
    if (!colours.length) return "";
    if (colours.length === 1) return palette[colours[0] - 1];
    const step = 360 / colours.length;
    const stops = colours.map((c, i) => `${palette[c - 1]} ${i * step}deg ${(i + 1) * step}deg`);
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
    const symbols = symbolCount(puzzle);
    const count = Math.max(symbols, COLOURS.length);
    for (let d = 1; d <= count; d++) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "digit";
      button.dataset.digit = d;
      button.innerHTML = `<span class="label">${d <= symbols ? symbol(d) : d}</span>`;
      if (d <= COLOURS.length) button.style.setProperty("--swatch", COLOURS[d - 1]);
      if (d > symbols) button.classList.add("colour-only");
      if (d > COLOURS.length) button.classList.add("symbol-only");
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

  // whether a cell's entries differ from the trial's base (what's been guessed there)
  const guessed = (c) => ["values", "corner", "centre", "colours"].some((k) => JSON.stringify(entries[k][c]) !== JSON.stringify(trial.base[k][c]));

  // Change the entries with f (which edits them in place); a change that makes no difference isn't recorded.
  function change(f) {
    if (!puzzle) return;
    const before = { puzzle, entries: copyEntries(entries) };
    f(entries);
    // (while trying, numbers entered before the guess stay as they were)
    if (trial) {
      trial.base.values.forEach((v, c) => {
        if (!v) return;
        entries.values[c] = v;
        for (const k of ["corner", "centre"]) entries[k][c] = trial.base[k][c].slice();
      });
    }
    // a revealed or hinted number stays marked as such only while it's there
    entries.revealed = entries.revealed.filter((c) => entries.values[c] === puzzle.solution[c]);
    entries.hinted = entries.hinted.filter((c) => entries.values[c] === puzzle.solution[c]);
    hint = null;
    if (sameEntries(before.entries, entries)) return;
    undoStack.push(before);
    redoStack = [];
    if (trial && trial.start < 0) trial.start = puzzle.givens.findIndex((_, c) => guessed(c));
    render();
    onChange();
  }

  // Enter d in the selected cells as a number, corner or centre mark, or colour. If every cell it applies to
  // already has it, it's taken away instead. Numbers and marks don't go in given cells, and marks don't go in
  // cells with a number.
  function enter(kind, d) {
    if (!puzzle) return;
    if (kind !== "colour" && d > symbolCount(puzzle)) return;
    if (kind === "colour" && d > COLOURS.length) return;
    let cells = [...selected].filter((c) => c < cellCount(puzzle));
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
    const cells = [...selected].filter((c) => c < cellCount(puzzle));
    const free = cells.filter((c) => !puzzle.givens[c]);
    change((e) => {
      if (mode === "colour") for (const c of cells) e.colours[c] = [];
      else if ((mode === "corner" || mode === "centre") && free.some((c) => e[mode][c].length)) for (const c of free) e[mode][c] = [];
      else if (free.some((c) => e.values[c])) for (const c of free) e.values[c] = 0;
      else if (free.some((c) => e.corner[c].length || e.centre[c].length)) for (const c of free) e.corner[c] = e.centre[c] = [];
      else for (const c of cells) e.colours[c] = [];
    });
  }

  // (while trying, not past the start of the guess)
  const canUndo = () => undoStack.length > (trial?.depth ?? 0);
  function undo() {
    if (!canUndo()) return;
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

  // Keep the guess: what's entered stays, as one change (to undo all at once).
  function keepTrial() {
    if (!trial) return;
    const { base, depth } = trial;
    trial = null;
    undoStack.length = depth;
    redoStack = [];
    if (!sameEntries(base, entries)) undoStack.push({ puzzle, entries: base });
    render();
    onChange();
  }
  // Discard the guess, going back to the entries before it.
  function discardTrial() {
    if (!trial) return;
    entries = trial.base;
    undoStack.length = trial.depth;
    redoStack = [];
    trial = null;
    hint = null;
    render();
    onChange();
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
  let lastTap = null; // the last touch on a cell ({ cell, time }), for double-taps
  // the cell under a pointer (or -1), and where in it, from 0 to 1 across and down
  // (or, when an editor lets them be selected, the place in the ring of clues outside the grid)
  const pointAt = (e) => {
    const rect = cellsEl.getBoundingClientRect();
    const [w, h] = [widthOf(puzzle), heightOf(puzzle)];
    const x = ((e.clientX - rect.left) / rect.width) * w;
    const y = ((e.clientY - rect.top) / rect.height) * h;
    const [c, r] = [Math.floor(x), Math.floor(y)];
    if (c >= 0 && r >= 0 && c < w && r < h) return { cell: r * w + c, x: x - c, y: y - r };
    let cell = -1;
    if (slotEls.length && editor?.outside?.()) {
      const inside = (v, n) => v >= 0 && v < n;
      const [top, bottom, left, right] = [y < 0 && y >= -depths.top && inside(c, w), y >= h && y < h + depths.bottom && inside(c, w), x < 0 && x >= -depths.left && inside(r, h), x >= w && x < w + depths.right && inside(r, h)];
      const k = top ? c : bottom ? w + c : left ? 2 * w + r : right ? 2 * w + h + r : -1;
      if (k >= 0) cell = w * h + k;
    }
    return { cell, x: 0, y: 0 };
  };
  const cellAt = (e) => pointAt(e).cell;

  // the edge between two cells that a pointer is close to, as [a, b], or null
  const NEAR = 0.2;
  function edgeAt(e) {
    const { cell, x, y } = pointAt(e);
    if (cell < 0 || cell >= cellCount(puzzle)) return null;
    const w = widthOf(puzzle);
    const [r, c] = [Math.floor(cell / w), cell % w];
    const sides = [[x, c > 0 && cell - 1], [1 - x, c < w - 1 && cell + 1], [y, r > 0 && cell - w], [1 - y, r < heightOf(puzzle) - 1 && cell + w]];
    const [distance, other] = sides.reduce((best, side) => (side[0] < best[0] ? side : best));
    return distance < NEAR && other !== false ? [Math.min(cell, other), Math.max(cell, other)] : null;
  }

  root.addEventListener("pointerdown", (e) => {
    if (!puzzle || e.button > 0) return;
    const cell = cellAt(e);
    if (cell < 0) return;
    e.preventDefault();
    // (a second tap on the same cell soon after the first is a double-tap, as phones don't send a double-click: see
    // touchend below)
    const tap = e.pointerType === "touch" ? { cell, time: e.timeStamp } : null;
    const double = tap && lastTap && lastTap.cell === cell && tap.time - lastTap.time < DOUBLE_TAP;
    lastTap = double ? null : tap;
    if (double && !editor && selectSame(cell)) return;
    // (preventing the default keeps the focus where it was, so a text box loses it here, letting keys reach the board)
    const focused = document.activeElement;
    if (focused && focused !== document.body && !focused.contains(cellsEl)) focused.blur();
    // (an editor may take clicks near edges)
    const edge = editor?.edge && edgeAt(e);
    if (edge) {
      editor.edge(...edge);
      return;
    }
    // (an editor may paint cells instead, as with givens: a press and a drag change each cell in turn)
    if (cell < cellCount(puzzle) && editor?.paint?.(cell, true)) {
      selected = new Set([cell]);
      cursor = cell;
      dragging = { paint: true, last: cell };
      root.setPointerCapture(e.pointerId);
      render();
      return;
    }
    const adding = e.shiftKey || e.ctrlKey || e.metaKey || options.multi;
    const add = adding ? !selected.has(cell) : true;
    // (tapping the only selected cell again, without dragging, deselects it: see pointerup)
    const again = !adding && selected.size === 1 && selected.has(cell);
    if (!adding) selected = new Set();
    if (add) selected.add(cell);
    else selected.delete(cell);
    cursor = cell;
    dragging = { add, last: cell, again };
    root.setPointerCapture(e.pointerId);
    render();
  });
  root.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const cell = cellAt(e);
    if (cell < 0 || cell === dragging.last) return;
    dragging.last = cell;
    dragging.again = false;
    if (dragging.paint) {
      if (cell < cellCount(puzzle)) editor?.paint?.(cell, false);
      return;
    }
    if (dragging.add) selected.add(cell);
    else selected.delete(cell);
    cursor = cell;
    render();
  });
  const stop = () => (dragging = null);
  root.addEventListener("pointerup", () => {
    const again = dragging?.again;
    stop();
    if (again) {
      selected = new Set();
      render();
    }
  });
  root.addEventListener("pointercancel", stop);
  // A tap or click outside the board deselects (as Esc does), unless it's on a control or in an area marked data-keep-selection.
  document.addEventListener("pointerdown", (e) => {
    if (!puzzle || !selected.size || e.button > 0 || !root.isConnected || root.offsetParent === null) return;
    // (by the event's path, as the board may have redrawn the cell's contents, taking the target out of the page)
    if (e.composedPath().includes(root) || e.target.closest?.("button, input, select, textarea, a, label, summary, dialog, [contenteditable], [data-keep-selection]")) return;
    selected = new Set();
    render();
  });
  // Double-click (or double-tap) a number to select every cell with it. (On the board, not its cells: the pointer is
  // captured by the board on each press, so the double-click lands there.) Whether there was a number to select.
  function selectSame(cell) {
    const value = cell >= 0 && (puzzle.givens[cell] || entries.values[cell]);
    if (!value) return false;
    selected = new Set(puzzle.givens.map((g, c) => (g || entries.values[c]) === value ? c : -1).filter((c) => c >= 0));
    dragging = null;
    render();
    return true;
  }
  root.addEventListener("dblclick", (e) => puzzle && selectSame(cellAt(e)));
  // (no double-tap zoom: iOS zooms on a quick second tap even with touch-action, unless its touchend is cancelled)
  let lastTouchEnd = -Infinity;
  root.addEventListener("touchend", (e) => {
    if (e.timeStamp - lastTouchEnd < DOUBLE_TAP) e.preventDefault();
    lastTouchEnd = e.timeStamp;
  }, { passive: false });

  // ---- the keyboard

  function move(dx, dy, extend) {
    const [w, h] = [widthOf(puzzle), heightOf(puzzle)];
    const cells = [...selected].filter((c) => c < w * h); // (not places outside the grid)
    if (cursor < 0 || cursor >= w * h) cursor = cells.length ? cells.at(-1) : 0;
    else cursor = ((Math.floor(cursor / w) + dy + h) % h) * w + ((cursor % w) + dx + w) % w;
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
    // (an editor takes every key but those for moving round and selecting)
    if (editor && !ARROWS[e.key] && e.key !== "Escape" && !(ctrl && key === "a")) {
      if (editor.key(e)) e.preventDefault();
      return;
    }
    let handled = true;
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    // the number a key enters: a digit, or with symbols of its own, the symbol on the key (any case)
    let number = digit && Number(digit[1]) > 0 && !e.metaKey ? Number(digit[1]) : 0;
    if (puzzle.symbols && !e.metaKey) {
      const char = digit ? digit[1] : e.key;
      const exact = puzzle.symbols.indexOf(char);
      const loose = puzzle.symbols.findIndex((s) => s.toLowerCase() === char.toLowerCase());
      number = exact >= 0 ? exact + 1 : loose >= 0 ? loose + 1 : mode === "colour" && digit ? number : 0;
      if (digit && (mode === "colour" || (e.shiftKey && (e.ctrlKey || e.altKey)))) number = Number(digit[1]);
    }
    if (number) {
      // whatever the mode: Shift with Ctrl or Alt for a colour, Shift for a corner mark, and Ctrl or Alt for a
      // centre mark (except in colour mode, where every digit is a colour)
      const other = e.ctrlKey || e.altKey;
      const kind = mode === "colour" || (e.shiftKey && other) ? "colour" : e.shiftKey && (digit || e.key.length !== 1 || e.key.toLowerCase() === e.key.toUpperCase() || !puzzle.symbols?.includes(e.key)) ? "corner" : other ? "centre" : mode;
      enter(kind, number);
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
    // Show a new puzzle, with the entries given (or none). With record, it can be undone; without, the undo history
    // starts afresh (it may be another tab's).
    load(newPuzzle, newEntries = null, { record = false } = {}) {
      if (record && puzzle) undoStack.push({ puzzle, entries: copyEntries(entries) });
      else undoStack = [];
      redoStack = [];
      puzzle = newPuzzle;
      hint = null;
      trial = null;
      entries = newEntries ? copyEntries(newEntries) : emptyEntries(cellCount(puzzle));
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
        if (puzzle.givens[c] || !v || e.values[c] === v) return;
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
    // Fill in a hint's number (which can be undone), counting the hint. With shown ({ area, marked }), it goes on
    // shading the area and picks out the marked cells (those whose numbers ruled the rest out), as showHint does.
    fillHint(cell, value, shown = null) {
      change((e) => {
        e.values[cell] = value;
        e.corner[cell] = [];
        e.centre[cell] = [];
        e.hinted.push(cell);
        e.hints++;
      });
      if (!shown) return;
      hint = { cell, area: shown.area, marked: shown.marked };
      render();
    },
    // Take away everything entered (which can be undone).
    restart: () => change((e) => Object.assign(e, emptyEntries(cellCount(puzzle)))),
    // Show a puzzle again as it changes while being designed, with the entries given, keeping the selection (and
    // with no undo).
    refresh(newPuzzle, newEntries) {
      puzzle = newPuzzle;
      entries = copyEntries(newEntries);
      hint = null;
      trial = null;
      undoStack = [];
      redoStack = [];
      build();
      render();
    },
    // Set or clear (with null) the editor for a puzzle being designed.
    setEditor(next) {
      editor = next;
    },
    get selected() { return [...selected]; },
    // the cells whose labels are too long to show in full
    get clippedLabels() { return clipped.slice(); },
    select(cells) {
      selected = new Set(cells);
      render();
    },
    setOptions(next) {
      options = { ...options, ...next };
      render();
    },
    // Show no puzzle (as while one is being made).
    blank() {
      puzzle = entries = null;
      trial = null;
      undoStack = [];
      redoStack = [];
      selected = new Set();
      cellsEl.replaceChildren();
      outsideEl.replaceChildren();
      slotEls = [];
      svg.innerHTML = underSvg.innerHTML = "";
      onChange();
    },
    // Everything about the board's puzzle, to resume it later (as when switching tabs).
    state: () => ({ puzzle, entries: copyEntries(entries), undoStack, redoStack, trial }),
    resume(state) {
      ({ undoStack, redoStack } = state);
      trial = state.trial ?? null;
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
    // Start a guess (see trial above).
    startTrial() {
      if (!puzzle || trial) return;
      trial = { base: copyEntries(entries), depth: undoStack.length, start: -1 };
      redoStack = [];
      hint = null;
      render();
      onChange();
    },
    keepTrial,
    discardTrial,
    get trying() { return trial !== null; },
    // the entries to keep (as when saving): while trying, those before the guess
    get kept() { return copyEntries(trial ? trial.base : entries); },
    canUndo,
    canRedo: () => redoStack.length > 0,
    get puzzle() { return puzzle; },
    get entries() { return copyEntries(entries); },
    get mode() { return mode; },
    // How the numbers entered compare with the solution.
    // (unchecked counts the numbers entered in cells with no solution, 0, which a custom puzzle may have)
    progress() {
      if (!puzzle) return { filled: 0, wrong: 0, empty: 0, unchecked: 0, solved: false, revealed: 0 };
      let filled = 0;
      let wrong = 0;
      let empty = 0;
      let unchecked = 0;
      puzzle.givens.forEach((g, c) => {
        if (g) return;
        const v = entries.values[c];
        if (!v) empty++;
        else {
          filled++;
          if (!puzzle.solution[c]) unchecked++;
          else if (v !== puzzle.solution[c]) wrong++;
        }
      });
      return { filled, wrong, empty, unchecked, solved: empty === 0 && wrong === 0, revealed: entries.revealed.length, hints: entries.hints };
    },
  };
}
