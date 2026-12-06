// The Custom tab of the Squares page, for designing puzzles (see custom.js): a puzzle being designed (the
// "draft", kept between visits in localStorage "squares-custom-draft"), shown on the page's board, with tools to
// change it and undo; and the puzzle box, the puzzles saved (in "squares-custom-box"), with import and export as
// text.

import { PALE_COLOURS, emptyEntries } from "./board.js";
import { MAX_SIZE, blankPuzzle, cellName, checkPuzzle, formatPuzzle, layoutCustom, parsePuzzle, resizePuzzle, usesOtherSymbols } from "./custom.js";

const DRAFT_KEY = "squares-custom-draft";
const BOX_KEY = "squares-custom-box";
const $ = (id) => document.getElementById(id);
const el = (tag, { dataset = {}, ...props } = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  Object.assign(node.dataset, dataset);
  node.append(...children.filter((c) => c !== null && c !== false && c !== undefined));
  return node;
};
const button = (text, title, onclick, props = {}) => el("button", { type: "button", textContent: text, title, onclick, ...props });

export const TOOLS = [
  ["solution", "Solution", "Type the solution into the selected cells"],
  ["given", "Given", "Choose the cells shown at the start"],
  ["label", "Label", "Put text in the top left corner of a cell, such as a cage's total"],
  ["colour", "Colour", "Colour cells"],
  ["lines", "Lines", "Draw thick lines between cells"],
  ["edges", "Edges", "Put text on the edges between cells, such as < or >"],
  ["cages", "Cages", "Draw dashed cages round cells"],
];
// what each tool's Clear button takes away
const CLEARS = { solution: "solution", given: "givens", label: "labels", colour: "colours", lines: "lines", edges: "edges", cages: "cages" };
const SIDES = [["↑", "top", 0, -1], ["→", "right", 1, 0], ["↓", "bottom", 0, 1], ["←", "left", -1, 0]];

export function createCustom(board, { onChange = () => {} } = {}) {
  let draft = loadDraft();
  let tool = "solution";
  let undoStack = [];
  let redoStack = [];
  let painting = null; // while dragging with the given tool: whether cells are being made given, and the draft before

  // The draft is { puzzle, anySymbols, id }, with id that of the puzzle in the box it was opened from or saved
  // as (or none).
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
    const kept = !keep ? [] : board.selected.map((c) => [Math.floor(c / old), c % old]).filter(([r, c]) => r < height && c < width);
    draft = next;
    board.select([]);
    changed(true);
    board.select(kept.map(([r, c]) => r * width + c));
  }
  function changed(fields = false) {
    saveDraft();
    draw();
    if (fields) showFields();
    showBox();
    onChange();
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
    const layout = layoutCustom(puzzle, { editing: true, anySymbols });
    // (the solution shows as entries, but the givens as givens)
    const entries = emptyEntries(puzzle.width * puzzle.height);
    entries.values = layout.solution.map((v, c) => (puzzle.given[c] ? 0 : v));
    board.refresh(layout, entries);
    showStatus();
    showPanel();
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
  };

  // ---- what the tools do to the selected cells

  const cells = () => board.selected;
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
  // Change each selected cell's label with f (as one change with the typing before it on the same cells, unless merge is null).
  function typeLabel(f, merge = "label") {
    const chosen = cells();
    if (!chosen.length) return;
    edit((p) => {
      for (const c of chosen) {
        const text = f(p.labels[c] ?? "");
        if (text.trim()) p.labels[c] = text;
        else delete p.labels[c];
      }
    }, merge);
    const shared = new Set(chosen.map((c) => draft.puzzle.labels[c] ?? ""));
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
      else if (tool === "label") for (const c of chosen) delete p.labels[c];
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
        const symbols = draft.anySymbols ? [...new Set(puzzle.solution.filter(Boolean))].sort() : [..."123456789"];
        const pad = el("div", { className: "editor-pad" }, ...symbols.map((s) => button(s, `Put ${s} in the selected cells`, () => setSolution(s))));
        if (!draft.anySymbols) return [pad, el("p", { className: "editor-note" }, "Type 1 to 9 into the selected cells.")];
        // (a box for a symbol not yet on the pad, for phones; one character, or the first of several)
        const input = el("input", { type: "text", id: "symbol-text", size: 4, placeholder: "e.g. A" });
        const put = () => {
          const symbol = [...input.value.trim()][0];
          if (symbol) setSolution(symbol);
          input.value = "";
          input.blur();
        };
        input.addEventListener("keydown", (e) => e.key === "Enter" && put());
        return [
          pad,
          el("div", { className: "row" }, el("label", {}, "Symbol ", input), button("Put", "Put this symbol in the selected cells (Enter)", put)),
          el("p", { className: "editor-note" }, "Type any character into the selected cells, or put one in the box. The pad shows the symbols the solution uses."),
        ];
      },
      given: () => [
        el("p", { className: "editor-note" }, "Click or tap a cell to show its solution at the start (or not), or drag across several. Given cells are in black; the rest are faded."),
      ],
      label: () => {
        // (the selected cells' label, if they share one)
        const shared = new Set(cells().map((c) => puzzle.labels[c] ?? ""));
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
    showPanel();
  }, { dataset: { tool: name } })));
  $("editor-undo").onclick = undo;
  $("editor-redo").onclick = redo;
  $("editor-delete").onclick = () => clear();
  $("editor-clear").onclick = () => clear(true);

  function showStatus() {
    const { missing, repeats } = checkPuzzle(draft.puzzle);
    const total = draft.puzzle.width * draft.puzzle.height;
    const parts = [missing ? `Solution: ${(total - missing).toLocaleString()} of ${total.toLocaleString()} cells` : "Solution complete"];
    const clipped = board.clippedLabels.map((c) => cellName(draft.puzzle.width, c));
    if (clipped.length) parts.push(`the label${clipped.length > 1 ? "s" : ""} in ${clipped.join(", ")} ${clipped.length > 1 ? "are" : "is"} too long to show in full`);
    if (repeats.length) parts.push(repeats.slice(0, 3).join(", ") + (repeats.length > 3 ? `, and ${repeats.length - 3} more` : ""));
    $("editor-status").textContent = parts.join(" · ");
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
  $("custom-any").addEventListener("change", (e) => {
    // (symbols other than 1 to 9 can only be turned off once the solution has none)
    if (!e.target.checked && usesOtherSymbols(draft.puzzle)) {
      e.target.checked = true;
      $("editor-status").textContent = "The solution uses symbols other than 1 to 9: change them first.";
      return;
    }
    draft.anySymbols = e.target.checked;
    saveDraft();
    draw();
    showBox();
  });

  // ---- the puzzle box: [{ id, puzzle, anySymbols, saved (when, in ms) }]

  const loadBox = () => {
    try {
      const box = JSON.parse(localStorage.getItem(BOX_KEY));
      return Array.isArray(box) ? box.filter((entry) => entry?.id && entry.puzzle?.width) : [];
    } catch (e) {
      return [];
    }
  };
  const storeBox = (box) => {
    try {
      localStorage.setItem(BOX_KEY, JSON.stringify(box));
      return true;
    } catch (e) {
      return false;
    }
  };
  const nameOf = (puzzle) => puzzle.title.trim() || `Untitled ${puzzle.width} × ${puzzle.height}`;
  const sameAs = (entry) => entry && JSON.stringify([entry.puzzle, entry.anySymbols]) === JSON.stringify([draft.puzzle, draft.anySymbols]);
  const when = (ms) => new Date(ms).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  // a message by the Add and Update buttons, perhaps with a button (like Undo), shown until the next one (or for a while)
  let noteTimer = null;
  function note(text, action = null) {
    clearTimeout(noteTimer);
    $("save-status").replaceChildren(text, ...(action ? [" ", button(action.label, action.title ?? "", () => {
      note("");
      action.run();
    }, { className: "link-button" })] : []));
    if (text) noteTimer = setTimeout(() => note(""), action ? 10000 : 4000);
  }

  // The box as a list, in order of name: each puzzle with its author, size and when it was saved, and a button to
  // delete it; clicking one opens it. The open puzzle is picked out, with the name it has now.
  function showBox() {
    const box = loadBox();
    const entry = box.find((e) => e.id === draft.id);
    $("custom-update").disabled = !entry;
    const list = $("box-list");
    const name = (e) => nameOf(e.id === draft.id ? draft.puzzle : e.puzzle);
    const entries = box.slice().sort((a, b) => name(a).localeCompare(name(b)) || b.saved - a.saved);
    list.replaceChildren(...entries.map((e) => {
      const open = e.id === draft.id;
      const puzzle = open ? draft.puzzle : e.puzzle;
      const details = [open ? "open now" : "", puzzle.author.trim(), `${puzzle.width} × ${puzzle.height}`, `saved ${when(e.saved)}`, open && !sameAs(e) ? "changed since" : ""];
      const text = el("span", { className: "text", title: open ? "The puzzle open now, which Update saves over" : "Open this puzzle (you can undo this)" },
        el("span", { className: "name" }, name(e)), el("span", { className: "summary" }, details.filter(Boolean).join(" · "),
          // (a puzzle can only be played once its solution is complete)
          ...(puzzle.solution.every(Boolean) ? [] : [" · ", el("span", { className: "unfinished", title: "Not every cell has a solution yet, so it can't be played" }, "unfinished")])));
      if (!open) text.addEventListener("click", () => openEntry(e));
      return el("li", { className: open ? "current" : "" }, text,
        button("×", `Delete "${name(e)}" from the puzzle box`, () => remove(e), { className: "remove", ariaLabel: `Delete ${name(e)}` }));
    }));
    $("box-empty").hidden = box.length > 0;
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
    if (!storeBox(box.filter((e) => e.id !== id).concat(entry))) return note("Couldn't save: the browser's storage is full or turned off.");
    draft.id = id;
    saveDraft();
    showBox();
    note(update ? "Updated." : "Added to the puzzle box.");
  }
  $("custom-update").addEventListener("click", () => save(true));
  $("custom-save").addEventListener("click", () => save(false));
  $("box-new").addEventListener("click", () => open({ puzzle: blankPuzzle(draft.puzzle.width, draft.puzzle.height), anySymbols: false }));

  // Delete a puzzle from the box (which Undo, for a few seconds, puts back). The open puzzle stays open, unsaved.
  function remove(entry) {
    storeBox(loadBox().filter((e) => e.id !== entry.id));
    const wasOpen = draft.id === entry.id;
    if (wasOpen) {
      delete draft.id;
      saveDraft();
    }
    showBox();
    note(`Deleted "${nameOf(entry.puzzle)}".`, { label: "Undo", title: "Put it back in the puzzle box", run() {
      storeBox(loadBox().concat(entry));
      if (wasOpen && !draft.id) {
        draft.id = entry.id;
        saveDraft();
      }
      showBox();
    } });
  }

  // ---- import and export, as text

  const panel = $("box-panel");
  function showPanelFor(kind) {
    panel.hidden = false;
    panel.dataset.kind = kind;
    $("box-text").readOnly = kind === "export";
    $("box-text").value = kind === "export" ? formatPuzzle(draft.puzzle) : "";
    $("box-text").placeholder = kind === "import" ? "Paste a puzzle here, or choose a file" : "";
    for (const el of panel.querySelectorAll("[data-for]")) el.hidden = el.dataset.for !== kind;
    $("box-message").textContent = "";
    if (kind === "import") $("box-text").focus();
  }
  $("box-import").addEventListener("click", () => showPanelFor("import"));
  $("box-export").addEventListener("click", () => showPanelFor("export"));
  $("box-close").addEventListener("click", () => (panel.hidden = true));
  $("box-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (file) $("box-text").value = await file.text();
    e.target.value = "";
  });
  $("box-load").addEventListener("click", () => {
    const { puzzle, errors } = parsePuzzle($("box-text").value);
    if (!puzzle) {
      $("box-message").textContent = errors.join(". ") || "That isn't a puzzle: it needs at least a size line, like size: 6x6.";
      return;
    }
    open({ puzzle, anySymbols: usesOtherSymbols(puzzle) });
    panel.hidden = true;
    note(errors.length ? `Imported, with problems: ${errors.join(". ")}` : "Imported: Add it to keep it in the puzzle box.");
  });
  $("box-copy-text").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("box-text").value);
      $("box-message").textContent = "Copied.";
    } catch (e) {
      $("box-text").select();
      $("box-message").textContent = "Couldn't copy: select the text and copy it yourself.";
    }
  });
  $("box-download").addEventListener("click", () => {
    const name = draft.puzzle.title.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "puzzle";
    const link = el("a", { href: URL.createObjectURL(new Blob([$("box-text").value], { type: "text/plain" })), download: `${name}.txt` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  return {
    // Start designing (as the tab opens).
    show() {
      board.setEditor(editor);
      // (while designing, only repeats are picked out)
      board.setOptions({ errors: false, clashes: true, highlight: false });
      showFields();
      draw();
      showBox();
    },
    hide() {
      board.setEditor(null);
      $("board").classList.remove("choosing-givens");
    },
    get draft() { return draft; },
  };
}
