// The Aa to Zz page, with three playlists in tabs. Aa to Zz: a 26 × 26 grid of songs by first letter
// (rows) and last letter (columns), where picking a square, a row or a column shows those songs as cards
// below. Count Up: a 10 × 6 grid of numbers of words (0 to 59), where picking a square with a song, or a
// row of them, shows those songs. One: a 16 × 6 grid of printable ASCII and a row of the other characters
// with songs, where picking a character with a song, or a group of characters, shows those songs. The
// cards play in place or on YouTube.

import data from "./data.json";
import { codePoint, fromHash, GROUPS, inGroup, label, LETTERS, letters, matches, matchesChar, matchesWords, toHash } from "./filter.js";
import { createPlayer, el, playLinks, plural, showCards } from "../shared/songs.js";

const $ = (id) => document.getElementById(id);
const { songs, countup, one } = data;
const byPair = new Map(songs.map((s) => [s.pair, s]));

let selection = fromHash(location.hash);

// change the selection (or, with fresh, start a new one: picks don't carry over between the tabs)
function select(changes, fresh = false) {
  selection = fresh ? { ...fromHash(""), ...changes } : { ...selection, ...changes };
  history.replaceState(null, "", toHash(selection) || location.pathname + location.search);
  render();
}
window.addEventListener("hashchange", () => { selection = fromHash(location.hash); render(); });

// --- the tabs, each with its own intro and picker (elements with data-list) ---
const TABS = { aatozz: ["Aa to Zz", songs], one: ["One", one], countup: ["Count Up", countup] };
const listOf = (selection) => selection.list ?? "aatozz";
function renderTabs() {
  const list = listOf(selection);
  $("tabs").replaceChildren(...Object.entries(TABS).map(([l, [name, listSongs]]) => el("button", {
    type: "button", role: "tab", className: "tab", ariaSelected: String(l === list),
    onclick: () => { if (l !== list) select({ list: l === "aatozz" ? null : l }, true); },
  }, name, " ", el("span", { className: "count" }, String(listSongs.length)))));
  for (const e of document.querySelectorAll("[data-list]")) e.hidden = e.dataset.list !== list;
}

// --- Aa to Zz: clicking a row or column picks it (or unpicks it if it's already picked on its own), and
// clicking a square or the corner (the diagonal) picks it (or unpicks it) ---
const pickRow = (first) => select(selection.first === first && !selection.last ? { first: null } : { first, last: null, diagonal: false });
const pickColumn = (last) => select(selection.last === last && !selection.first ? { last: null } : { first: null, last, diagonal: false });
const pickSquare = (first, last) => select(selection.first === first && selection.last === last ? { first: null, last: null } : { first, last, diagonal: false });
const pickDiagonal = () => select({ first: null, last: null, diagonal: !selection.diagonal });

// the grid: a corner (the diagonal), a header row of last letters, and a row for each first letter
const header = (text, title, onclick) => el("button", { type: "button", className: "head", title, onclick }, text);
const squares = new Map(); // pair → its square
const rowHeads = new Map(), columnHeads = new Map();
const grid = $("grid");
const diagonalHead = header("↘\uFE0E", "Songs starting and ending with the same letter", pickDiagonal);
grid.append(diagonalHead);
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

// --- Count Up: a grid of numbers of words, tens down the side and units along the top (only the rows can
// be picked), with a square for each number (only those with a song can be picked) ---
const byWords = new Map(countup.map((s) => [s.words, s]));
const pickNumber = (n) => select(selection.words === n ? { words: null, tens: null } : { words: n, tens: null });
const pickTens = (tens) => select(selection.tens === tens ? { tens: null } : { words: null, tens });
const numbers = new Map(); // number of words → its square, for those with a song
const tensHeads = new Map();
const lengths = $("lengths");
lengths.append(header("", "All songs", () => select({ words: null, tens: null })));
for (let u = 0; u < 10; u++) lengths.append(el("span", { className: "head units" }, String(u)));
for (let t = 0; t < 6; t++) {
  const has = countup.some((s) => Math.floor(s.words / 10) === t);
  const h = has ? header(`${t * 10}s`, `Songs with ${t * 10} to ${t * 10 + 9} words`, () => pickTens(t)) : el("span", { className: "head units" }, `${t * 10}s`);
  if (has) tensHeads.set(t, h);
  lengths.append(h);
  for (let u = 0; u < 10; u++) {
    const n = t * 10 + u, song = byWords.get(n);
    if (!song) { lengths.append(el("span", { className: "square empty", title: `No song with ${plural(n, "word")}` }, String(n))); continue; }
    const square = el("button", { type: "button", className: "square", title: `${song.song} by ${song.artist}`, ariaLabel: `${plural(n, "word")}: ${song.song} by ${song.artist}`, onclick: () => pickNumber(n) }, String(n));
    numbers.set(n, square);
    lengths.append(square);
  }
}

// --- One: a grid of printable ASCII, the second hex digit along the top and the first down the side,
// then a row of the other characters with songs, in order, and buttons for the groups of characters
// (only characters with a song can be picked) ---
const byChar = new Map(one.map((s) => [s.char, s]));
const pickChar = (c) => select(selection.char === c ? { char: null } : { char: c, group: null });
const pickGroup = (g) => select(selection.group === g ? { group: null } : { char: null, group: g });
const charSquares = new Map(); // character → its square, for those with a song
const charSquare = (c, shown = c) => {
  const song = byChar.get(c);
  if (!song) return el("span", { className: "square empty", title: `${codePoint(c)}: no song yet` }, shown);
  const square = el("button", { type: "button", className: "square", title: `${codePoint(c)}: ${song.song} by ${song.artist}`, ariaLabel: `${codePoint(c)}: ${song.song} by ${song.artist}`, onclick: () => pickChar(c) }, shown);
  charSquares.set(c, square);
  return square;
};
const chars = $("chars");
chars.append(header("", "All songs", () => select({ char: null, group: null })));
for (let u = 0; u < 16; u++) chars.append(el("span", { className: "head units" }, u.toString(16).toUpperCase()));
for (let t = 2; t < 8; t++) {
  chars.append(el("span", { className: "head units" }, `${t}x`));
  for (let u = 0; u < 16; u++) {
    const n = t * 16 + u;
    chars.append(n === 0x7f ? el("span", { className: "square empty", title: "U+007F: delete, not printable" }) : charSquare(String.fromCharCode(n), n === 0x20 ? "␣" : undefined));
  }
}
const beyond = $("beyond");
beyond.append(...one.filter((s) => s.char.codePointAt(0) > 0x7f).map((s) => charSquare(s.char)));
// the group buttons: Letters joined to Upper, Lower and Unicase (which narrow it down), then the other categories,
// then (set apart, as it overlaps them) Non-ASCII
const groupButtons = new Map();
const groupButton = (g, name = GROUPS[g]) => {
  const n = one.filter((s) => inGroup(s.char, g)).length;
  const b = el("button", { type: "button", className: "chip", title: `${GROUPS[g]}: ${plural(n, "song")}`, onclick: () => pickGroup(g) }, name, " ", el("span", { className: "count" }, String(n)));
  groupButtons.set(g, b);
  return b;
};
$("groups").append(
  el("span", { className: "chips" }, groupButton("letters"), groupButton("upper", "Upper"), groupButton("lower", "Lower"), groupButton("unicase")),
  groupButton("numbers"), groupButton("punctuation"), groupButton("symbols"),
  el("span", { className: "divider", ariaHidden: "true" }), groupButton("beyond"));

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
function makeCard(song, title, about) {
  if (cards.has(song)) return cards.get(song);
  const c = el("article", { className: "song" },
    thumbnail(song),
    el("div", { className: "info" },
      el("div", { className: "title" }, song.video ? el("a", { href: `https://youtu.be/${song.video}`, target: "_blank", rel: "noopener" }, ...title) : el("span", {}, ...title)),
      el("div", { className: "about" }, ...about)));
  c.song = song;
  cards.set(song, c);
  return c;
}
const pickLink = (text, title, onclick, picker) => el("button", { type: "button", className: "link", title, onclick: () => { onclick(); picker.scrollIntoView({ block: "nearest" }); } }, text);
// the title with its character picked out: "<b>H</b>."
function charHighlighted(song) {
  const i = song.song.indexOf(song.char);
  return [song.song.slice(0, i), el("b", { className: "edge" }, song.char), song.song.slice(i + song.char.length)];
}
const card = (song) => (song.char
  ? makeCard(song, charHighlighted(song), [pickLink(codePoint(song.char), `Show only ${codePoint(song.char)}`, () => pickChar(song.char), chars), " · ", song.artist])
  : song.pair
  ? makeCard(song, highlighted(song.song), [pickLink(label(song.pair), `Show only ${label(song.pair)}`, () => pickSquare(...song.pair), grid), " · ", song.artist])
  : makeCard(song, [song.song], [pickLink(plural(song.words, "word"), `Show only ${plural(song.words, "word")}`, () => pickNumber(song.words), lengths), " · ", song.artist]));

const results = () => (selection.list === "one" ? one.filter((s) => matchesChar(s, selection))
  : selection.list === "countup" ? countup.filter((s) => matchesWords(s, selection)) : songs.filter((s) => matches(s, selection)));
$("random").addEventListener("click", () => playRandom(results().map(card)));

// --- rendering ---
function summary(n) {
  const { list, first, last, diagonal, words: w, tens, char, group } = selection;
  if (list === "one") return char ? `${codePoint(char)} ${char}` : group ? `${GROUPS[group]}: ${plural(n, "song")}` : `All ${plural(n, "song")}`;
  if (list === "countup") return w != null ? plural(w, "word") : tens != null ? `${plural(n, "song")} with ${tens * 10} to ${tens * 10 + 9} words` : `All ${plural(n, "song")}`;
  if (first && last) return label(first + last);
  if (first) return `${plural(n, "song")} starting with ${first.toUpperCase()}`;
  if (last) return `${plural(n, "song")} ending in ${last}`;
  if (diagonal) return `${plural(n, "song")} starting and ending with the same letter`;
  return `All ${plural(n, "song")}`;
}

function render() {
  renderTabs();
  const { first, last, diagonal, words: w, tens, char, group } = selection;
  const any = Boolean(first || last || diagonal || char || group) || w != null || tens != null;
  for (const [pair, square] of squares) square.ariaPressed = String(Boolean(first || last || diagonal) && matches({ pair }, selection));
  diagonalHead.ariaPressed = String(Boolean(diagonal));
  for (const [a, h] of rowHeads) h.ariaPressed = String(a === first);
  for (const [b, h] of columnHeads) h.ariaPressed = String(b === last);
  for (const [n, square] of numbers) square.ariaPressed = String((w != null || tens != null) && matchesWords({ words: n }, selection));
  for (const [t, h] of tensHeads) h.ariaPressed = String(t === tens);
  for (const [c, square] of charSquares) square.ariaPressed = String(Boolean(char || group) && matchesChar({ char: c }, selection));
  for (const [g, b] of groupButtons) b.ariaPressed = String(g === group);

  const shown = results();
  $("summary").replaceChildren(el("b", {}, summary(shown.length)));
  $("clear").hidden = !any;
  $("random").disabled = !shown.some((s) => s.video);
  $("play").replaceChildren(...playLinks(shown.map((s) => s.video).filter(Boolean)));
  showCards($("songs"), shown.map(card));
}

$("clear").addEventListener("click", () => select({ first: null, last: null, diagonal: false, words: null, tens: null, char: null, group: null }));
render();
