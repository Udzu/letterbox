// The Editor tab of the Squares page, for designing custom puzzles (see custom.js): a puzzle being designed (the
// "draft", kept between visits in localStorage "squares-custom-draft"), shown on the page's board, with tools to
// change it and undo, and buttons to add it to the puzzle box (see custom-box.js) or update it there.

import { PALE_COLOURS, emptyEntries, outsideSlots } from "./board.js";
import { MAX_SIZE, blankPuzzle, cellName, checkPuzzle, hasOutside, latinCount, latinFill, latinOf, layoutCustom, outsideName, outsideOf, resizePuzzle, symbolsOf, usesOtherSymbols } from "./custom.js";
import { button, el, loadBox, nameOf, newId, note, show as showList, storeBox } from "./custom-box.js";

const DRAFT_KEY = "squares-custom-draft";
const $ = (id) => document.getElementById(id);

export const TOOLS = [
  ["solution", "Solution", "Type the solution into the selected cells"],
  ["given", "Given", "Choose the cells shown at the start"],
  ["label", "Label", "Put text in the top left corner of a cell, such as a cage's total, or outside the grid"],
  ["colour", "Colour", "Colour cells"],
  ["lines", "Lines", "Draw thick lines between cells"],
  ["edges", "Edges", "Put text on the edges between cells, such as < or >"],
  ["cages", "Cages", "Draw dashed cages round cells"],
];
// what each tool's Clear button takes away
const CLEARS = { solution: "solution", given: "givens", label: "labels", colour: "colours", lines: "lines", edges: "edges", cages: "cages" };
const FILL_TITLE = "Fill in the rest of the solution with a random Latin square (it doesn't take the other clues into account)";
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const SIDES = [["↑", "top", 0, -1], ["→", "right", 1, 0], ["↓", "bottom", 0, 1], ["←", "left", -1, 0]];

// The editor, on the board given; onPlay({ puzzle, anySymbols, id }) plays a puzzle (id, if it's in the box as it is).
export function createEditor(board, { onPlay }) {
  let draft = loadDraft();
  let tool = "solution";
  let undoStack = [];
  let redoStack = [];
  let painting = null; // while dragging with the given tool: whether cells are being made given, and the draft before

  // The draft is { puzzle, anySymbols, id, outside }, with id that of the puzzle in the box it was opened from or
  // saved as (or none), and outside whether the ring for clues outside the grid is shown (as it is, while there are any).
  function loadDraft() {
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT_KEY));
      if (saved?.puzzle?.width) return { anySymbols: false, ...saved };
    } catch (e) {}
    return { puzzle: blankPuzzle(6, 6), anySymbols: false };
  }
  const saveDraft = () => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch (e) {}
  };

  // ---- changes, with undo

  // Change the draft's puzzle with f (which edits it in place); a change that makes no difference isn't recorded.
  // Typing a label is one change while the same cells are selected (merge names such a run of changes).
  let lastMerge = null;
  function edit(f, merge = null) {
    const before = JSON.stringify(draft);
    f(draft.puzzle);
    if (JSON.stringify(draft) === before) return;
    const run = merge && `${merge} ${cells().join(",")}`;
    if (!run || run !== lastMerge) undoStack.push(before);
    lastMerge = run;
    redoStack = [];
    changed();
  }
  function undo() {
    lastMerge = null;
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify(draft));
    replace(JSON.parse(undoStack.pop()));
  }
  function redo() {
    lastMerge = null;
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify(draft));
    replace(JSON.parse(redoStack.pop()));
  }
  // Show another draft (perhaps of another size: the selected cells stay where they were, if they're still in it).
  function replace(next, { keep = true } = {}) {
    const old = draft.puzzle.width;
    const { width, height } = next.puzzle;
    const oldCells = old * draft.puzzle.height;
    const kept = !keep ? [] : board.selected.filter((c) => c < oldCells).map((c) => [Math.floor(c / old), c % old]).filter(([r, c]) => r < height && c < width);
    draft = next;
    board.select([]);
    changed(true);
    board.select(kept.map(([r, c]) => r * width + c));
  }
  function changed(fields = false) {
    $("save-status").textContent = ""; // (a note like "Updated" is out of date)
    saveDraft();
    draw();
    if (fields) showFields();
    showBox();
  }
  // Start on another puzzle (which undo can go back from).
  function open(next) {
    undoStack.push(JSON.stringify(draft));
    redoStack = [];
    lastMerge = null;
    replace(next, { keep: false });
  }

  // ---- the board

  function draw() {
    const { puzzle, anySymbols } = draft;
    const layout = layoutCustom(puzzle, { editing: true, anySymbols, showOutside: ringShown() });
    // (the solution shows as entries, but the givens as givens)
    const entries = emptyEntries(puzzle.width * puzzle.height);
    entries.values = layout.solution.map((v, c) => (puzzle.given[c] ? 0 : v));
    board.refresh(layout, entries);
    // (the panel first, as the status enables its Fill button)
    showPanel();
    showStatus();
  }

  const editor = {
    key(e) {
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (ctrl && key === "z") (e.shiftKey ? redo : undo)();
      else if (ctrl && key === "y") redo();
      else if (ctrl || e.altKey) return false;
      else if (tool === "label" && e.key === "Backspace") typeLabel((text) => text.slice(0, -1));
      else if (e.key === "Delete" || e.key === "Backspace") clear();
      else if (tool === "label" && [...e.key].length === 1) typeLabel((text) => text + e.key);
      else if (tool === "solution" && [...e.key].length === 1 && e.key !== " ") {
        if (!draft.anySymbols && !/^[1-9]$/.test(e.key)) return false;
        setSolution(e.key);
      } else if (tool === "given" && (e.key === " " || e.key === "Enter")) toggleGiven();
      else if (tool === "colour" && /^[1-9]$/.test(e.key)) toggleColour(Number(e.key));
      else return false;
      return true;
    },
    // (the panel follows the selection, e.g. a label's text)
    selectionShown() {
      if (tool === "label") showPanel();
    },
    // With the given tool, a press makes a cell given or not, and a drag does the same to the cells it crosses.
    paint(cell, first) {
      if (tool !== "given") return false;
      const p = draft.puzzle;
      if (first) painting = { on: !p.given[cell], before: JSON.stringify(draft), recorded: false };
      const on = painting.on && Boolean(p.solution[cell]);
      if (p.given[cell] === on) return true;
      p.given[cell] = on;
      // (one undo for the whole drag)
      if (!painting.recorded) {
        undoStack.push(painting.before);
        redoStack = [];
        painting.recorded = true;
      }
      changed();
      return true;
    },
    edge(a, b) {
      if (tool !== "lines") return false;
      edit((p) => toggleLine(p, a, b));
      return true;
    },
    // (the places outside the grid can be selected with the label tool)
    outside: () => tool === "label" && ringShown(),
  };
  const ringShown = () => Boolean(draft.outside) || hasOutside(draft.puzzle);

  // ---- what the tools do to the selected cells

  // the selected cells, and the selected places outside the grid (as [side, index])
  const cellTotal = () => draft.puzzle.width * draft.puzzle.height;
  const cells = () => board.selected.filter((c) => c < cellTotal());
  const slots = () => board.selected.filter((c) => c >= cellTotal()).map((c) => outsideSlots(draft.puzzle.width, draft.puzzle.height)[c - cellTotal()]);
  function setSolution(symbol) {
    edit((p) => {
      for (const c of cells()) {
        p.solution[c] = symbol;
      }
    });
  }
  function toggleGiven() {
    edit((p) => {
      const chosen = cells().filter((c) => p.solution[c]);
      const on = !chosen.every((c) => p.given[c]);
      for (const c of chosen) p.given[c] = on;
    });
  }
  function toggleColour(colour) {
    edit((p) => {
      const on = !cells().every((c) => p.colours[c].includes(colour));
      for (const c of cells()) {
        p.colours[c] = on ? [...new Set([...p.colours[c], colour])].sort((a, b) => a - b) : p.colours[c].filter((x) => x !== colour);
      }
    });
  }
  const key = (a, b) => `${Math.min(a, b)}-${Math.max(a, b)}`;
  function toggleLine(p, a, b) {
    const i = p.lines.findIndex(([x, y]) => key(x, y) === key(a, b));
    if (i >= 0) p.lines.splice(i, 1);
    else p.lines.push([Math.min(a, b), Math.max(a, b)]);
  }
  // the cell on a side of a cell (or -1 at the grid's edge)
  function beside(p, cell, dx, dy) {
    const [r, c] = [Math.floor(cell / p.width) + dy, (cell % p.width) + dx];
    return r >= 0 && r < p.height && c >= 0 && c < p.width ? r * p.width + c : -1;
  }
  // Thick lines round the selected cells (or, if they're all there, taken away).
  function outline() {
    edit((p) => {
      const chosen = new Set(cells());
      const pairs = [...chosen].flatMap((c) => SIDES.map(([, , dx, dy]) => [c, beside(p, c, dx, dy)]))
        .filter(([, b]) => b >= 0 && !chosen.has(b));
      const have = new Set(p.lines.map(([a, b]) => key(a, b)));
      const on = !pairs.every(([a, b]) => have.has(key(a, b)));
      for (const [a, b] of pairs) if (have.has(key(a, b)) !== on) toggleLine(p, a, b);
    });
  }
  // a side of each selected cell: a thick line toggled, or (with the edges tool) the edge's text set
  function side(dx, dy) {
    const text = $("edge-text")?.value.trim() ?? "";
    edit((p) => {
      const pairs = cells().map((c) => [c, beside(p, c, dx, dy)]).filter(([, b]) => b >= 0);
      if (tool === "lines") {
        const have = new Set(p.lines.map(([a, b]) => key(a, b)));
        const on = !pairs.every(([a, b]) => have.has(key(a, b)));
        for (const [a, b] of pairs) if (have.has(key(a, b)) !== on) toggleLine(p, a, b);
        return;
      }
      // (the text goes on those sides, or comes off if they all have it already)
      const has = (a, b) => p.edges.some((e) => key(e.a, e.b) === key(a, b) && e.text === text);
      const on = text && !pairs.every(([a, b]) => has(a, b));
      for (const [a, b] of pairs) {
        p.edges = p.edges.filter((e) => key(e.a, e.b) !== key(a, b));
        if (on) p.edges.push({ a: Math.min(a, b), b: Math.max(a, b), text });
      }
    });
  }
  function makeCage() {
    edit((p) => {
      const chosen = cells();
      if (!chosen.length) return;
      // (a cage of just the selected cells is taken away)
      const same = (cage) => cage.length === chosen.length && cage.every((c) => chosen.includes(c));
      const existing = p.cages.some(same);
      p.cages = p.cages.map((cage) => cage.filter((c) => !chosen.includes(c))).filter((cage) => cage.length);
      if (!existing) p.cages.push(chosen.slice().sort((a, b) => a - b));
    });
  }
  // the selected cells' labels and the text in the selected places outside the grid
  const labelsShown = () => [...cells().map((c) => draft.puzzle.labels[c] ?? ""), ...slots().map(([side, i]) => outsideOf(draft.puzzle)[side][i])];
  // Change each selected cell's label (and each selected place outside the grid) with f (as one change with the
  // typing before it on the same cells, unless merge is null).
  function typeLabel(f, merge = "label") {
    const [chosen, places] = [cells(), slots()];
    if (!chosen.length && !places.length) return;
    edit((p) => {
      for (const c of chosen) {
        const text = f(p.labels[c] ?? "");
        if (text.trim()) p.labels[c] = text;
        else delete p.labels[c];
      }
      if (places.length) p.outside = outsideOf(p);
      for (const [side, i] of places) {
        const text = f(p.outside[side][i]);
        p.outside[side][i] = text.trim() ? text : "";
      }
    }, merge);
    const shared = new Set(labelsShown());
    if ($("label-text") && document.activeElement?.id !== "label-text") $("label-text").value = shared.size === 1 ? [...shared][0] : "";
  }
  // Delete: what the tool puts in the selected cells
  // (or, with all, what it put anywhere)
  function clear(all = false) {
    edit((p) => {
      const chosen = new Set(all ? p.solution.keys() : cells());
      const touches = (a, b) => chosen.has(a) || chosen.has(b);
      if (tool === "solution") for (const c of chosen) [p.solution[c], p.given[c]] = ["", false];
      else if (tool === "given") for (const c of chosen) p.given[c] = false;
      else if (tool === "label") {
        for (const c of chosen) delete p.labels[c];
        p.outside = outsideOf(p);
        for (const [side, i] of all ? outsideSlots(p.width, p.height) : slots()) p.outside[side][i] = "";
      }
      else if (tool === "colour") for (const c of chosen) p.colours[c] = [];
      else if (tool === "lines") p.lines = p.lines.filter(([a, b]) => !touches(a, b));
      else if (tool === "edges") p.edges = p.edges.filter(({ a, b }) => !touches(a, b));
      else if (tool === "cages") p.cages = p.cages.map((cage) => cage.filter((c) => !chosen.has(c))).filter((cage) => cage.length);
    });
  }

  // ---- the panel of tools

  function showPanel() {
    const panel = $("editor-panel");
    const { puzzle } = draft;
    const sideButtons = () => el("div", { className: "sides" }, ...SIDES.map(([arrow, name, dx, dy]) =>
      button(arrow, `The ${name} side of the selected cells`, () => side(dx, dy))));
    const parts = {
      solution: () => {
        // (for a Latin square, a button to fill in the rest)
        const fill = puzzle.latin && el("div", { className: "row" }, button("Fill", FILL_TITLE, fillLatin, { id: "latin-fill" }));
        // (1 to 9, or for a square Latin square 1 to its size)
        const digits = puzzle.latin && puzzle.width === puzzle.height ? Math.min(9, puzzle.width) : 9;
        const symbols = draft.anySymbols ? symbolsOf(puzzle, true) : [..."123456789"].slice(0, digits);
        // (with any symbols, those added to the pad that the solution doesn't use yet are dashed)
        const unused = draft.anySymbols ? symbols.filter((x) => !puzzle.solution.includes(x)) : [];
        const pad = el("div", { className: "editor-pad" }, ...symbols.map((x) => button(x, `Put ${x} in the selected cells${unused.includes(x) ? " (the solution doesn't use it yet)" : ""}`, () => setSolution(x), { className: unused.includes(x) ? "unused" : "" })));
        if (!draft.anySymbols) return [pad, fill, el("p", { className: "editor-note" }, `Type 1 to ${symbols.length} into the selected cells.`)].filter(Boolean);
        // (a box for a symbol not yet on the pad, for phones; one character, or the first of several)
        const input = el("input", { type: "text", id: "symbol-text", size: 4, placeholder: "e.g. A" });
        const take = (f) => {
          const symbol = [...input.value.trim()][0];
          if (symbol) f(symbol);
          input.value = "";
          input.blur();
        };
        const put = () => take(setSolution);
        // (symbols added to the pad are offered to players too, before the solution uses them)
        const add = () => take((symbol) => edit((p) => (p.symbols = [...new Set([...(p.symbols ?? []), symbol])])));
        input.addEventListener("keydown", (e) => e.key === "Enter" && put());
        return [
          pad,
          fill,
          el("div", { className: "row" }, el("label", {}, "Symbol ", input), button("Put", "Put this symbol in the selected cells (Enter)", put),
            button("Add to pad", "Add this symbol to the pad, for players too, before the solution uses it", add),
            unused.length > 0 && button("Take off unused", "Take the symbols the solution doesn't use off the pad", () => edit((p) => (p.symbols = (p.symbols ?? []).filter((x) => p.solution.includes(x)))))),
          el("p", { className: "editor-note" }, "Type any character into the selected cells, or put one in the box. The pad shows the symbols the solution uses, and any added to it (dashed, until the solution uses them)."),
        ].filter(Boolean);
      },
      given: () => [
        el("p", { className: "editor-note" }, "Click or tap a cell to show its solution at the start (or not), or drag across several. Given cells are in black; the rest are faded."),
      ],
      label: () => {
        // (the selected cells' label, if they share one)
        const shared = new Set(labelsShown());
        const input = el("input", { type: "text", id: "label-text", placeholder: "e.g. 12+", value: shared.size === 1 ? [...shared][0] : "" });
        // (the box's text replaces the selected cells' labels on Enter: an empty box clears them)
        const set = () => {
          typeLabel(() => input.value, null);
          input.blur();
        };
        input.addEventListener("keydown", (e) => e.key === "Enter" && set());
        return [
          el("div", { className: "row" }, el("label", {}, "Label ", input), button("Set", "Replace the selected cells' labels with this (Enter); with nothing here, clear them", set)),
          el("p", { className: "editor-note" }, "Select cells and type to add to their labels (the text in the top left corner, such as a cage's total), or put a label in the box and click Set to replace them."),
          el("label", { className: "row", title: "Show places for clues outside the grid, by each row and column: select them and type, as with labels" },
            el("input", { type: "checkbox", id: "outside-shown", checked: ringShown(), onchange: (e) => {
              // (the places stay while there are clues in them)
              if (!e.target.checked && hasOutside(puzzle)) {
                e.target.checked = true;
                $("editor-status").textContent = "There are clues outside the grid: clear them first (Clear labels clears them too).";
                return;
              }
              draft.outside = e.target.checked;
              if (!draft.outside) board.select(cells());
              saveDraft();
              draw();
            } }), " Clues outside the grid"),
        ];
      },
      colour: () => [el("div", { className: "editor-pad colours" }, ...PALE_COLOURS.map((colour, i) =>
        button(String(i + 1), `Colour ${i + 1} (${i + 1})`, () => toggleColour(i + 1), { style: `background: ${colour}` })))],
      lines: () => [
        el("div", { className: "row" }, button("Outline selection", "Draw thick lines round the selected cells, or take them away if they're all there", outline)),
        el("div", { className: "row" }, el("span", { className: "editor-note" }, "Sides:"), sideButtons()),
        el("p", { className: "editor-note" }, "Click near the edge between two cells to draw or take away a line there."),
      ],
      edges: () => {
        const input = el("input", { type: "text", id: "edge-text", placeholder: "e.g. <", size: 6 });
        return [
          el("div", { className: "row" }, el("label", {}, "Text ", input), sideButtons()),
          el("p", { className: "editor-note" }, "Put the text on a side of the selected cells, or take it away if it's there already (with no text, take away whatever is there)."),
        ];
      },
      cages: () => [
        el("div", { className: "row" }, button("Make cage", "Put the selected cells in a cage of their own, or take the cage away if they're one already", makeCage)),
        el("p", { className: "editor-note" }, "Use Label for a cage's total, in its first cell."),
      ],
    };
    for (const b of $("editor-tools").querySelectorAll("button")) b.ariaPressed = String(b.dataset.tool === tool);
    $("editor-undo").disabled = !undoStack.length;
    $("editor-redo").disabled = !redoStack.length;
    const things = CLEARS[tool];
    $("editor-clear").textContent = `Clear ${things}`;
    $("editor-clear").title = `Take away all the ${things} (you can undo this)`;
    // (keeping what's being typed in a text box)
    const focused = document.activeElement?.id;
    if (panel.dataset.tool === tool && (["edge-text", "label-text", "symbol-text"].includes(focused))) return;
    const typed = $("edge-text")?.value;
    panel.dataset.tool = tool;
    $("board").classList.toggle("choosing-givens", tool === "given");
    panel.replaceChildren(...parts[tool]());
    if (typed && $("edge-text")) $("edge-text").value = typed;
  }

  $("editor-tools").replaceChildren(...TOOLS.map(([name, label, title]) => button(label, title, () => {
    tool = name;
    // (places outside the grid can only be selected with the label tool)
    board.select(tool === "label" ? board.selected : cells());
    showPanel();
  }, { dataset: { tool: name } })));
  $("editor-undo").onclick = undo;
  $("editor-redo").onclick = redo;
  $("editor-delete").onclick = () => clear();
  $("editor-clear").onclick = () => clear(true);

  // the ways to finish a Latin square solution, counted a moment after the last change (as it can take a while),
  // for the solution and symbols counted (see latinCount)
  let counted = { key: null, result: null };
  let countTimer = null;
  const countKey = () => JSON.stringify([draft.puzzle.solution, draft.puzzle.symbols, draft.anySymbols]);
  function waysText({ count, gaveUp }) {
    const ways = (k) => `${k.toLocaleString()} ${k === 1 ? "way" : "ways"}`;
    if (count > 100) return "over 100 ways to finish it as a Latin square";
    if (gaveUp) return count ? `at least ${ways(count)} to finish it as a Latin square` : "couldn't tell whether it can be finished as a Latin square";
    return count ? `${ways(count)} to finish it as a Latin square` : "no way to finish it as a Latin square";
  }

  // (with note, something to say first, such as what Fill did)
  function showStatus(note = "") {
    const { puzzle } = draft;
    const { missing, repeats } = checkPuzzle(puzzle);
    const total = puzzle.width * puzzle.height;
    const parts = [missing ? `Solution: ${(total - missing).toLocaleString()} of ${total.toLocaleString()} cells` : "Solution complete"];
    const { width, height } = puzzle;
    const clipped = board.clippedLabels.map((c) => (c < width * height ? cellName(width, c) : outsideName(...outsideSlots(width, height)[c - width * height])));
    if (clipped.length) parts.push(`the label${clipped.length > 1 ? "s" : ""} in ${clipped.join(", ")} ${clipped.length > 1 ? "are" : "is"} too long to show in full`);
    if (repeats.length) parts.push(repeats.slice(0, 3).join(", ") + (repeats.length > 3 ? `, and ${repeats.length - 3} more` : ""));
    // (a Latin square: what rules it out, else how many ways there are to finish it, once counted)
    clearTimeout(countTimer);
    // (why Fill can't be used, if it can't)
    let unfillable = null;
    if (puzzle.latin) {
      const { problems, short } = latinOf(puzzle, draft.anySymbols);
      parts.push(...problems);
      if (problems.length) unfillable = capital(problems[0]);
      else if (repeats.length) unfillable = `The solution repeats a symbol (${repeats[0]})`;
      else if (!missing) {
        parts[0] = "Solution complete: a Latin square";
        unfillable = "The solution is already complete";
      } else {
        if (counted.key === countKey()) {
          parts.push(waysText(counted.result));
          if (!counted.result.count && !counted.result.gaveUp) unfillable = "There's no way to finish it as a Latin square";
        } else {
          countTimer = setTimeout(() => {
            counted = { key: countKey(), result: latinCount(puzzle, draft.anySymbols) };
            showStatus(note);
          }, 300);
        }
        if (short) {
          parts.push(`Fill needs ${puzzle.width} symbols: add ${short} more to the pad`);
          unfillable = `Fill needs ${puzzle.width} symbols: add ${short} more to the pad first`;
        }
      }
    }
    const fillEl = $("latin-fill");
    if (fillEl) {
      fillEl.disabled = Boolean(unfillable);
      fillEl.title = unfillable ? `${unfillable}.` : FILL_TITLE;
    }
    $("editor-status").textContent = [note, ...parts].filter(Boolean).join(" · ");
  }

  // Fill in the rest of a Latin square solution at random.
  function fillLatin() {
    const result = counted.key === countKey() ? counted.result : null;
    const filled = latinFill(draft.puzzle, draft.anySymbols);
    if (!filled) return showStatus("Couldn't find a way to finish it as a Latin square");
    const before = draft.puzzle.solution.filter((s) => !s).length;
    edit((p) => (p.solution = filled));
    const ways = result && (result.count > 100 ? "of over 100 ways" : result.gaveUp ? "" : `of ${result.count.toLocaleString()} ${result.count === 1 ? "way" : "ways"}`);
    showStatus(`Filled in ${before.toLocaleString()} ${before === 1 ? "cell" : "cells"}${ways ? ` (one ${ways})` : ""}`);
  }

  // ---- the fields above the board

  function showFields() {
    const { puzzle } = draft;
    $("custom-title").value = puzzle.title;
    $("custom-author").value = puzzle.author;
    $("custom-rules").value = puzzle.rules;
    $("custom-width").value = puzzle.width;
    $("custom-height").value = puzzle.height;
    $("custom-any").checked = draft.anySymbols;
    $("custom-latin").checked = Boolean(puzzle.latin);
  }
  for (const field of ["title", "author", "rules"]) {
    // (text is saved as it's typed, without undo)
    $(`custom-${field}`).addEventListener("input", (e) => {
      draft.puzzle[field] = e.target.value;
      saveDraft();
      showBox();
    });
  }
  for (const dimension of ["width", "height"]) {
    $(`custom-${dimension}`).addEventListener("change", (e) => {
      const value = Math.max(1, Math.min(MAX_SIZE, Math.round(Number(e.target.value)) || draft.puzzle[dimension]));
      e.target.value = value;
      if (value === draft.puzzle[dimension]) return;
      const [width, height] = dimension === "width" ? [value, draft.puzzle.height] : [draft.puzzle.width, value];
      undoStack.push(JSON.stringify(draft));
      redoStack = [];
      lastMerge = null;
      replace({ ...draft, puzzle: resizePuzzle(draft.puzzle, width, height) });
    });
  }
  $("custom-latin").addEventListener("change", (e) => {
    edit((p) => {
      if (e.target.checked) p.latin = true;
      else delete p.latin;
    });
  });
  $("custom-any").addEventListener("change", (e) => {
    // (symbols other than 1 to 9 can only be turned off once the solution has none)
    if (!e.target.checked && usesOtherSymbols(draft.puzzle)) {
      e.target.checked = true;
      $("editor-status").textContent = "The solution or pad uses symbols other than 1 to 9: change or take them off first.";
      return;
    }
    draft.anySymbols = e.target.checked;
    saveDraft();
    draw();
    showBox();
  });

  // ---- the puzzle box (see custom-box.js), where the open puzzle can be added or updated

  const sameAs = (entry) => entry && JSON.stringify([entry.puzzle, entry.anySymbols]) === JSON.stringify([draft.puzzle, draft.anySymbols]);
  // the open puzzle, to play: with its id if it's in the box as it is, and the id of the one it's a version of
  const current = () => ({ puzzle: structuredClone(draft.puzzle), anySymbols: draft.anySymbols, id: sameAs(loadBox().find((e) => e.id === draft.id)) ? draft.id : null, from: draft.id ?? null });

  // a message by the Add and Update buttons, shown for a while
  let noteTimer = null;
  function saveNote(text) {
    clearTimeout(noteTimer);
    $("save-status").textContent = text;
    noteTimer = setTimeout(() => ($("save-status").textContent = ""), 4000);
  }

  let showing = false; // (whether the tab is open)
  function showBox() {
    const entry = loadBox().find((e) => e.id === draft.id);
    $("custom-update").disabled = !entry;
    // (a cue to save: changes to a puzzle in the box, or a puzzle with something in it that isn't there)
    const changed = Boolean(entry) && !sameAs(entry);
    const p = draft.puzzle;
    const blank = !p.solution.some(Boolean) && !p.colours.some((c) => c.length) && !Object.keys(p.labels).length && !hasOutside(p)
      && !p.lines.length && !p.edges.length && !p.cages.length && !(p.symbols ?? []).length && !(p.title + p.author + p.rules).trim();
    const unsaved = !entry && !blank;
    $("custom-update").classList.toggle("unsaved", changed);
    $("custom-save").classList.toggle("unsaved", unsaved);
    $("save-cue").textContent = changed ? "Unsaved changes" : unsaved ? "Not saved yet" : "";
    if (!showing) return;
    showList({
      tab: "editor",
      openId: draft.id, open: draft.puzzle, changed: Boolean(entry) && !sameAs(entry), openTitle: "open now",
      choose: openEntry,
      choice: () => "Open this puzzle to change it (you can undo this)",
      action: {
        label: "▶",
        title: (e) => `Play "${nameOf(e.id === draft.id ? draft.puzzle : e.puzzle)}" in the Custom tab`,
        enabled: () => true,
        run: (e) => onPlay(e.id === draft.id ? current() : { puzzle: e.puzzle, anySymbols: e.anySymbols, id: e.id }),
      },
      exported: () => draft.puzzle,
      imported(next, errors) {
        open(next);
        note(errors.length ? `Imported, with problems: ${errors.join(". ")}` : "Imported: Add it to keep it in the puzzle box.");
      },
      removed() {
        delete draft.id;
        saveDraft();
        showBox();
      },
      undo(entry) {
        if (draft.id) return;
        draft.id = entry.id;
        saveDraft();
        showBox();
      },
    });
  }
  const openEntry = (e) => open({ puzzle: structuredClone(e.puzzle), anySymbols: e.anySymbols, id: e.id });

  // Save the puzzle over the one in the box it came from (update), or add it as a new one.
  function save(update) {
    const box = loadBox();
    const label = (puzzle) => `${nameOf(puzzle)}\n${puzzle.author.trim()}`;
    if (!update && box.some((e) => label(e.puzzle) === label(draft.puzzle))
      && !confirm(`There's already a puzzle called "${nameOf(draft.puzzle)}"${draft.puzzle.author.trim() ? ` by ${draft.puzzle.author.trim()}` : ""}. Add another with the same name?\n\n(To change that one instead, use Update.)`)) return;
    const id = update ? draft.id : newId();
    const entry = { id, puzzle: structuredClone(draft.puzzle), anySymbols: draft.anySymbols, saved: Date.now() };
    if (!storeBox(box.filter((e) => e.id !== id).concat(entry))) return saveNote("Couldn't save: the browser's storage is full or turned off.");
    draft.id = id;
    saveDraft();
    showBox();
    saveNote(update ? "Updated." : "Added to the puzzle box.");
  }
  $("custom-update").addEventListener("click", () => save(true));
  $("custom-save").addEventListener("click", () => save(false));
  $("box-new").addEventListener("click", () => open({ puzzle: blankPuzzle(draft.puzzle.width, draft.puzzle.height), anySymbols: false }));
  $("custom-play").addEventListener("click", () => onPlay(current()));

  return {
    // Start designing (as the tab opens).
    show() {
      showing = true;
      board.setEditor(editor);
      // (while designing, only repeats are picked out)
      board.setOptions({ errors: false, clashes: true, highlight: false });
      showFields();
      draw();
      showBox();
    },
    hide() {
      showing = false;
      board.setEditor(null);
      $("board").classList.remove("choosing-givens");
    },
    get draft() { return draft; },
    // Open a puzzle from the box (from the Custom tab).
    // (with answers, the symbols a player entered in each cell, put in the solution)
    edit(entry, answers = null) {
      if (!answers) {
        if (entry.id !== draft.id || !sameAs(entry)) openEntry(entry);
        return;
      }
      const puzzle = structuredClone(entry.puzzle);
      let filled = 0;
      let changed = 0;
      answers.forEach((symbol, c) => {
        if (!symbol || puzzle.given[c] || puzzle.solution[c] === symbol) return;
        if (puzzle.solution[c]) changed++;
        else filled++;
        puzzle.solution[c] = symbol;
      });
      open({ puzzle, anySymbols: entry.anySymbols || usesOtherSymbols(puzzle), id: entry.id });
      const cellsText = (k) => `${k} ${k === 1 ? "cell" : "cells"}`;
      note(`Your answers filled in ${cellsText(filled)} of the solution${changed ? ` and changed ${cellsText(changed)}` : ""}. Update to keep this.`);
    },
  };
}
