// The Homemade tab of the Squares page, for playing the puzzles in the puzzle box (see custom-box.js) on the page's
// board, even before their solutions are complete. The puzzle being played is kept in localStorage
// "squares-custom" ({ puzzle, anySymbols, id (in the box, if it's there as it is), from (the id of the puzzle in
// the box it's a version of) }), and what's been entered in each puzzle played in "squares-custom-progress", by
// what the puzzle holds. A new version of a puzzle (changed in the editor) of the same size starts with what was
// entered in the last.

import { emptyEntries } from "./board.js";
import { cellName, layoutCustom } from "./custom.js";
import { finished, loadBox, nameOf, newId, note, show as showList, storeBox } from "./custom-box.js";

const CURRENT_KEY = "squares-custom";
const PROGRESS_KEY = "squares-custom-progress";
const KEEP = 100; // (the most puzzles whose progress is kept)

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

// what a puzzle holds, as a short key (an FNV-1a hash of everything but its title, author and rules)
function contentKey({ puzzle, anySymbols }) {
  const { title, author, rules, extra, ...rest } = puzzle;
  const text = JSON.stringify([rest, anySymbols]);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return `${(hash >>> 0).toString(36)}-${text.length.toString(36)}`;
}

// Entries made in one version of a puzzle (with the layout from) for another (to), of the same size: by symbol,
// leaving out what goes in given cells.
function carried(entries, from, to) {
  if (!entries || from.width !== to.width || from.height !== to.height) return null;
  const map = (d) => to.symbols.indexOf(from.symbols[d - 1]) + 1;
  const marks = (list) => list.map(map).filter(Boolean).sort((a, b) => a - b);
  return {
    ...emptyEntries(to.width * to.height),
    values: entries.values.map((v, c) => (to.givens[c] || !v ? 0 : map(v))),
    corner: entries.corner.map((list, c) => (to.givens[c] ? [] : marks(list))),
    centre: entries.centre.map((list, c) => (to.givens[c] ? [] : marks(list))),
    colours: entries.colours.map((list) => list.slice()),
    hints: entries.hints ?? 0,
  };
}

// onEdit(entry, answers) opens a puzzle from the box in the editor (with answers, the symbols entered in each cell,
// filling in its solution where it has none).
export function createPlay(board, { onEdit }) {
  const saved = load(CURRENT_KEY);
  let playing = saved?.puzzle?.width ? { from: saved.id ?? null, ...saved } : null;
  let showing = false;

  const layout = () => ({ ...layoutCustom(playing.puzzle, { anySymbols: playing.anySymbols }), key: contentKey(playing) });
  function entriesFor(key, cells) {
    const e = load(PROGRESS_KEY)?.[key]?.entries;
    return e && ["values", "corner", "centre", "colours"].every((k) => Array.isArray(e[k]) && e[k].length === cells) ? e : null;
  }

  // Play a puzzle ({ puzzle, anySymbols, id, from }), where it was left off; or if it's new, but a version of the
  // one being played, with what was entered there (and say so).
  function play(next) {
    const from = next.from ?? next.id ?? null;
    let before = null;
    if (playing && from && from === playing.from) {
      const was = board.puzzle?.key === contentKey(playing) ? board.puzzle : layout();
      before = { layout: was, entries: board.puzzle === was ? board.entries : entriesFor(was.key, was.width * was.height) };
    }
    playing = { puzzle: structuredClone(next.puzzle), anySymbols: next.anySymbols, id: next.id ?? null, from };
    store(CURRENT_KEY, playing);
    const puzzle = layout();
    const own = entriesFor(puzzle.key, puzzle.width * puzzle.height);
    const kept = !own && before && before.layout.key !== puzzle.key ? carried(before.entries, before.layout, puzzle) : null;
    board.load(puzzle, own ?? kept);
    showBox();
    if (before && before.layout.key !== puzzle.key) {
      note(kept?.values.some(Boolean) ? "This puzzle has changed since you last played it: what you entered is kept, so check it." : "This puzzle has changed since you last played it, so it starts again.");
    }
  }

  // the puzzle being played as it is in the box now, if it's been changed there (by its id)
  function latest() {
    const entry = playing?.id && loadBox().find((e) => e.id === playing.id);
    if (!entry) return null;
    const next = { puzzle: entry.puzzle, anySymbols: entry.anySymbols, id: entry.id };
    return JSON.stringify(next.puzzle) === JSON.stringify(playing.puzzle) && next.anySymbols === playing.anySymbols ? null : next;
  }

  function showBox() {
    if (!showing) return;
    showList({
      tab: "custom",
      openId: playing?.id, openTitle: "playing now",
      choose: play,
      choice: (e) => (finished(e.puzzle) ? "Play this puzzle" : "Play this puzzle (only the cells with a solution can be checked)"),
      action: { label: "✎", title: (e) => `Open "${nameOf(e.puzzle)}" in the editor`, enabled: () => true, run: (e) => onEdit(e) },
      // (the puzzle being played, if its solution isn't complete, can be edited with what's been entered filling it in)
      openAction: {
        label: "✎ with answers",
        title: "Open this puzzle in the editor, with your answers filling in its solution where it has none",
        shown: (e) => board.puzzle && board.puzzle.solution.some((v, c) => !v && board.entries.values[c]),
        run(e) {
          // (answers that differ from the solution replace it there, if the player agrees)
          const { solution, givens, width } = board.puzzle;
          const values = board.entries.values;
          const differ = values.map((v, c) => (v && solution[c] && !givens[c] && v !== solution[c] ? cellName(width, c) : "")).filter(Boolean);
          if (differ.length && !confirm(`Your answers differ from the solution in ${differ.length === 1 ? "1 cell" : `${differ.length} cells`} (${differ.slice(0, 8).join(", ")}${differ.length > 8 ? "…" : ""}). Change the solution there to match them?`)) return;
          onEdit(e, values.map((v) => (v ? board.puzzle.symbols[v - 1] : "")));
        },
      },
      exported: () => playing?.puzzle ?? null,
      // (an imported puzzle goes straight in the box, and is played)
      imported(next, errors) {
        const entry = { id: newId(), ...next, saved: Date.now() };
        if (!storeBox(loadBox().concat(entry))) return note("Couldn't import it: the browser's storage is full or turned off.");
        play(entry);
        note(`Imported into the puzzle box${errors.length ? ` (with problems: ${errors.join(". ")})` : ""}.`);
      },
      removed() {
        playing.id = null;
        store(CURRENT_KEY, playing);
      },
      undo(entry) {
        playing.id = entry.id;
        store(CURRENT_KEY, playing);
      },
    });
  }

  return {
    // Show the tab, with the board as the tab left it (state, if any), unless the puzzle has changed since.
    show(state) {
      showing = true;
      const next = latest();
      if (next) {
        if (state) board.resume(state); // (so what was entered carries over)
        play(next);
      } else if (state && playing && state.puzzle.key === contentKey(playing)) {
        board.resume(state);
        showBox();
      } else if (playing) play(playing);
      else {
        board.blank();
        showBox();
      }
    },
    hide() {
      showing = false;
    },
    play,
    // Keep what's been entered.
    save() {
      if (!playing || !board.puzzle) return;
      const progress = load(PROGRESS_KEY) ?? {};
      progress[board.puzzle.key] = { entries: board.entries, at: Date.now() };
      const keys = Object.keys(progress).sort((a, b) => progress[b].at - progress[a].at);
      for (const key of keys.slice(KEEP)) delete progress[key];
      store(PROGRESS_KEY, progress);
      showBox(); // (the box's buttons may depend on what's entered)
    },
    // the rules above the board, and the puzzle's name, author and size below it
    rules: () => playing?.puzzle.rules.trim() || (playing ? "Fill in the grid. (This puzzle's author didn't give its rules.)" : ""),
    details: () => (playing ? [nameOf(playing.puzzle), playing.puzzle.author.trim() && `by ${playing.puzzle.author.trim()}`, `${playing.puzzle.width} × ${playing.puzzle.height}`].filter(Boolean).join(" · ") : ""),
  };
}
