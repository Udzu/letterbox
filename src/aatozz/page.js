// The Aa to Zz page: a 26 × 26 grid of songs by first letter (rows) and last letter (columns), where
// picking a square, a row or a column shows those songs as cards below, to play in place or on YouTube.

import data from "./data.json";
import { fromHash, label, LETTERS, letters, matches, toHash } from "./filter.js";
import { createPlayer, el, playLinks, plural, showCards } from "../shared/songs.js";

const $ = (id) => document.getElementById(id);
const { songs } = data;
const byPair = new Map(songs.map((s) => [s.pair, s]));

let selection = fromHash(location.hash);

function select(changes) {
  selection = { ...selection, ...changes };
  history.replaceState(null, "", toHash(selection) || location.pathname + location.search);
  render();
}
window.addEventListener("hashchange", () => { selection = fromHash(location.hash); render(); });

// clicking a row or column picks it (or unpicks it if it's already picked on its own), and clicking a
// square picks it (or unpicks it)
const pickRow = (first) => select(selection.first === first && !selection.last ? { first: null } : { first, last: null });
const pickColumn = (last) => select(selection.last === last && !selection.first ? { last: null } : { first: null, last });
const pickSquare = (first, last) => select(selection.first === first && selection.last === last ? { first: null, last: null } : { first, last });

// --- the grid: a corner (everything), a header row of last letters, and a row for each first letter ---
const header = (text, title, onclick) => el("button", { type: "button", className: "head", title, onclick }, text);
const squares = new Map(); // pair → its square
const rowHeads = new Map(), columnHeads = new Map();
const grid = $("grid");
grid.append(header("", "All songs", () => select({ first: null, last: null })));
for (const b of LETTERS) {
  const h = header(b, `Songs ending in ${b}`, () => pickColumn(b));
  columnHeads.set(b, h);
  grid.append(h);
}
for (const a of LETTERS) {
  const h = header(a.toUpperCase(), `Songs starting with ${a.toUpperCase()}`, () => pickRow(a));
  rowHeads.set(a, h);
  grid.append(h);
  for (const b of LETTERS) {
    const song = byPair.get(a + b);
    const square = el("button", { type: "button", className: "square", title: `${song.song} by ${song.artist}`, ariaLabel: `${label(song.pair)}: ${song.song} by ${song.artist}`, onclick: () => pickSquare(a, b) }, label(song.pair));
    squares.set(song.pair, square);
    grid.append(square);
  }
}

// --- the songs ---
const { thumbnail, playRandom } = createPlayer();

// the title with its first and last letters picked out: "<b>A</b>baca<b>b</b>"
function highlighted(title) {
  const chars = [...title];
  const isLetter = chars.map((c) => letters(c) !== "");
  const first = isLetter.indexOf(true), last = isLetter.lastIndexOf(true);
  return chars.map((c, i) => (i === first || i === last ? el("b", { className: "edge" }, c) : c));
}

const cards = new Map(); // song → card, made once and reused so playing videos survive filtering
function card(song) {
  if (cards.has(song)) return cards.get(song);
  const [a, b] = song.pair;
  const c = el("article", { className: "song" },
    thumbnail(song),
    el("div", { className: "info" },
      el("div", { className: "title" }, song.video ? el("a", { href: `https://youtu.be/${song.video}`, target: "_blank", rel: "noopener" }, ...highlighted(song.song)) : el("span", {}, ...highlighted(song.song))),
      el("div", { className: "about" },
        el("button", { type: "button", className: "link", title: `Show only ${label(song.pair)}`, onclick: () => { pickSquare(a, b); grid.scrollIntoView({ block: "nearest" }); } }, label(song.pair)),
        " · ", song.artist)));
  c.song = song;
  cards.set(song, c);
  return c;
}

$("random").addEventListener("click", () => playRandom(songs.filter((s) => matches(s, selection)).map(card)));

// --- rendering ---
function summary({ first, last }, n) {
  if (first && last) return label(first + last);
  if (first) return `${plural(n, "song")} starting with ${first.toUpperCase()}`;
  if (last) return `${plural(n, "song")} ending in ${last}`;
  return `All ${plural(n, "song")}`;
}

function render() {
  const { first, last } = selection;
  const any = Boolean(first || last);
  for (const [pair, square] of squares) square.ariaPressed = String(any && matches({ pair }, selection));
  for (const [a, h] of rowHeads) h.ariaPressed = String(a === first);
  for (const [b, h] of columnHeads) h.ariaPressed = String(b === last);

  const results = songs.filter((s) => matches(s, selection));
  $("summary").replaceChildren(el("b", {}, summary(selection, results.length)));
  $("clear").hidden = !any;
  $("random").disabled = !results.some((s) => s.video);
  $("play").replaceChildren(...playLinks(results.map((s) => s.video).filter(Boolean)));
  showCards($("songs"), results.map(card));
}

$("clear").addEventListener("click", () => select({ first: null, last: null }));
render();
