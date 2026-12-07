// The puzzle box of the Squares page's Homemade and Editor tabs: the custom puzzles saved in this browser
// (localStorage "squares-custom-box", a list of { id, puzzle, anySymbols, saved (when, in ms) }), shown as a list,
// with import and export as text (see custom.js). Each tab shows the list in its own way (see show).

import { formatPuzzle, parsePuzzle, usesOtherSymbols } from "./custom.js";

const BOX_KEY = "squares-custom-box";
const $ = (id) => document.getElementById(id);
export const el = (tag, { dataset = {}, ...props } = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  Object.assign(node.dataset, dataset);
  node.append(...children.filter((c) => c !== null && c !== false && c !== undefined));
  return node;
};
export const button = (text, title, onclick, props = {}) => el("button", { type: "button", textContent: text, title, onclick, ...props });

export function loadBox() {
  try {
    const box = JSON.parse(localStorage.getItem(BOX_KEY));
    return Array.isArray(box) ? box.filter((entry) => entry?.id && entry.puzzle?.width) : [];
  } catch (e) {
    return [];
  }
}
export function storeBox(box) {
  try {
    localStorage.setItem(BOX_KEY, JSON.stringify(box));
    return true;
  } catch (e) {
    return false;
  }
}
export const nameOf = (puzzle) => puzzle.title.trim() || `Untitled ${puzzle.width} × ${puzzle.height}`;
export const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const finished = (puzzle) => puzzle.solution.every(Boolean);
// what a puzzle's solution lacks, if anything
export const lacking = (puzzle) => (finished(puzzle) ? "" : puzzle.solution.some(Boolean) ? "partial solution" : "no solution");
const when = (ms) => new Date(ms).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// A message under the box's header, perhaps with a button (like Undo), shown until the next one (or for a while).
let noteTimer = null;
export function note(text, action = null) {
  clearTimeout(noteTimer);
  $("box-status").replaceChildren(text, ...(action ? [" ", button(action.label, action.title ?? "", () => {
    note("");
    action.run();
  }, { className: "link-button" })] : []));
  if (text) noteTimer = setTimeout(() => note(""), action ? 10000 : 6000);
}

// What the tab showing the box gives it (see show).
let view = null;

// Show the box for a tab. view is { openId (the puzzle open there, if it's from the box), open (that puzzle as
// it is now, if it may have changed), changed (whether it has), openTitle (what the open row's title says),
// choose(entry) (on clicking a row), choice (what clicking does, for the row's title), action ({ label, title,
// run(entry), enabled(entry) }, a button on each row), openAction (another, { label, title, run(entry), shown(entry) },
// on the open row), exported() (the puzzle to export, or null),
// imported(puzzle, errors), removed(entry) (when the open puzzle is deleted, and undo(entry) when it's put back) }.
export function show(next = view) {
  if (next?.tab !== view?.tab) panel.hidden = true; // (import and export close as the tab changes)
  view = next;
  if (!view) return;
  const box = loadBox();
  const name = (e) => nameOf(e.id === view.openId && view.open ? view.open : e.puzzle);
  const entries = box.slice().sort((a, b) => name(a).localeCompare(name(b)) || b.saved - a.saved);
  $("box-list").replaceChildren(...entries.map((e) => {
    const open = e.id === view.openId;
    const puzzle = open && view.open ? view.open : e.puzzle;
    const details = [open ? view.openTitle : "", puzzle.author.trim(), `${puzzle.width} × ${puzzle.height}`, `saved ${when(e.saved)}`, open && view.changed ? "changed since" : ""];
    const text = el("span", { className: "text", title: open ? "" : view.choice(e) },
      el("span", { className: "name" }, name(e)), el("span", { className: "summary" }, details.filter(Boolean).join(" · "),
        // (a puzzle can be played before its solution is complete, but only checked where it has one)
        ...(finished(puzzle) ? [] : [" · ", el("span", { className: "unfinished", title: "Not every cell has a solution yet: entries there can't be checked" }, lacking(puzzle))])));
    if (!open) text.addEventListener("click", () => view.choose(e));
    const { action, openAction } = view;
    return el("li", { className: open ? "current" : "" }, text,
      open && openAction?.shown(e) && button(openAction.label, openAction.title, () => openAction.run(e), { className: "row-action" }),
      button(action.label, action.title(e), () => action.run(e), { className: "row-action", disabled: !action.enabled(e) }),
      button("×", `Delete "${name(e)}" from the puzzle box`, () => remove(e), { className: "remove", ariaLabel: `Delete ${name(e)}` }));
  }));
  $("box-empty").hidden = box.length > 0;
  $("box-export").disabled = !view.exported();
}

// Delete a puzzle from the box (which Undo, for a few seconds, puts back).
function remove(entry) {
  storeBox(loadBox().filter((e) => e.id !== entry.id));
  const wasOpen = view.openId === entry.id;
  if (wasOpen) view.removed(entry);
  show();
  note(`Deleted "${nameOf(entry.puzzle)}".`, { label: "Undo", title: "Put it back in the puzzle box", run() {
    storeBox(loadBox().concat(entry));
    if (wasOpen) view.undo(entry);
    show();
  } });
}

// ---- import and export, as text

const panel = $("box-panel");
function showPanelFor(kind) {
  panel.hidden = false;
  panel.dataset.kind = kind;
  $("box-text").readOnly = kind === "export";
  $("box-text").classList.toggle("readonly", kind === "export");
  $("box-text").value = kind === "export" ? formatPuzzle(view.exported()) : "";
  $("box-text").placeholder = kind === "import" ? "Paste a puzzle here in the text format (see below), or choose a file" : "";
  for (const item of panel.querySelectorAll("[data-for]")) item.hidden = item.dataset.for !== kind;
  // (exported text is to copy, not change: the Homemade tab says where to change the puzzle)
  $("box-message").textContent = kind === "export" && view.tab === "custom" ? "To change the puzzle, open it in the editor (✎)." : "";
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
  panel.hidden = true;
  view.imported({ puzzle, anySymbols: usesOtherSymbols(puzzle) }, errors);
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
  const name = view.exported().title.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "puzzle";
  const link = el("a", { href: URL.createObjectURL(new Blob([$("box-text").value], { type: "text/plain" })), download: `${name}.txt` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});
