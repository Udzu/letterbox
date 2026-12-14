// The Calendar page: a grid of months (rows) by days (columns), with a square for each date. Dates with a
// song stand out (those whose titles name a year in another colour), and dates that don't exist but have
// a song (30 February) sit past their month's end, apart from it like islands. Picking a square, a row or
// a column shows those songs as cards below, which play in place or on YouTube. The key's song kinds are
// buttons too, narrowing down the songs (with or without a month or day).

import data from "./data.json";
import { dateLabel, fromHash, isReal, KINDS, kindOf, matches, MONTHS, toHash } from "./filter.js";
import { createPlayer, el, playLinks, plural, showCards } from "../shared/songs.js";

const $ = (id) => document.getElementById(id);
const { songs } = data;
const key = (month, day) => `${month}-${day}`;
const byDate = new Map(songs.map((s) => [key(s.month, s.day), s]));
const DAYS = Math.max(31, ...songs.map((s) => s.day));

let selection = fromHash(location.hash);
function select(changes) {
  selection = { ...selection, ...changes };
  history.replaceState(null, "", toHash(selection) || location.pathname + location.search);
  render();
}
window.addEventListener("hashchange", () => { selection = fromHash(location.hash); render(); });

// clicking a row or column picks it (or unpicks it if it's already picked on its own), and clicking a
// square picks it (or unpicks it)
const pickMonth = (month) => select(selection.month === month && !selection.day ? { month: null } : { month, day: null });
const pickDay = (day) => select(selection.day === day && !selection.month ? { day: null } : { month: null, day });
const pickDate = (month, day) => select(selection.month === month && selection.day === day ? { month: null, day: null } : { month, day });

// the grid: a corner (everything), a header row of days, and a row for each month; a square for each real
// date (blank if it has no song) and for each song on a date that doesn't exist, and nothing elsewhere
const header = (text, title, onclick) => el("button", { type: "button", className: "head", title, onclick }, text);
const squares = new Map(); // song → its square
const monthHeads = new Map(), dayHeads = new Map();
const grid = $("grid");
grid.style.setProperty("--days", DAYS);
grid.append(header("", "All songs", () => select({ month: null, day: null, kind: null })));
for (let d = 1; d <= DAYS; d++) {
  const has = songs.some((s) => s.day === d);
  const h = has ? header(String(d), `Songs on day ${d} of the month`, () => pickDay(d)) : el("span", { className: "head" }, d > 31 ? "" : String(d)); // no label on an unused 32
  if (has) dayHeads.set(d, h);
  grid.append(h);
}
const today = new Date();
for (let m = 1; m <= 12; m++) {
  const h = header(MONTHS[m - 1].slice(0, 3), `Songs in ${MONTHS[m - 1]}`, () => pickMonth(m));
  h.classList.add("month");
  monthHeads.set(m, h);
  grid.append(h);
  for (let d = 1; d <= DAYS; d++) {
    const song = byDate.get(key(m, d));
    const date = dateLabel({ month: m, day: d });
    if (!song) { grid.append(isReal(m, d) ? el("span", { className: "square empty", title: `${date}: no song yet` }, String(d)) : el("span")); continue; }
    const square = el("button", {
      type: "button", className: `square ${kindOf(song)}`,
      title: `${dateLabel(song)}: ${song.song} by ${song.artist}`, ariaLabel: `${dateLabel(song)}: ${song.song} by ${song.artist}`,
      onclick: () => pickDate(m, d),
    }, String(d));
    squares.set(song, square);
    grid.append(square);
  }
}
// today's date, outlined (whether or not it has a song)
grid.children[(today.getMonth() + 1) * (DAYS + 1) + today.getDate()]?.classList.add("today");

// the key: a button for each kind of song (picking it again unpicks it), then what the other marks mean
const pickKind = (kind) => select({ kind: selection.kind === kind ? null : kind });
const kindButtons = new Map();
for (const [kind, text] of [["no-year", "a song"], ["year", "a song naming the year too"], ["unreal", "a date that doesn't exist"]]) {
  const n = songs.filter((s) => kindOf(s) === kind).length;
  const b = el("button", { type: "button", className: `k-${kind}`, title: `Songs ${KINDS[kind]}: ${n}`, onclick: () => pickKind(kind) }, text, " ", el("span", { className: "count" }, String(n)));
  kindButtons.set(kind, b);
}
$("key").prepend(...kindButtons.values());

// --- the songs ---
const { thumbnail, playRandom } = createPlayer();
const cards = new Map(); // song → card, made once and reused so playing videos survive filtering
function card(song) {
  if (cards.has(song)) return cards.get(song);
  const c = el("article", { className: "song" },
    thumbnail(song),
    el("div", { className: "info" },
      el("div", { className: "title" }, song.video ? el("a", { href: `https://youtu.be/${song.video}`, target: "_blank", rel: "noopener" }, song.song) : el("span", {}, song.song)),
      el("div", { className: "about" },
        dateLabel(song),
        isReal(song.month, song.day) ? "" : " (no such date)", " · ", song.artist)));
  c.song = song;
  cards.set(song, c);
  return c;
}

const results = () => songs.filter((s) => matches(s, selection));
$("random").addEventListener("click", () => playRandom(results().map(card)));

// --- rendering ---
function summary(n) {
  const { month, day, kind } = selection;
  if (month && day) return n ? dateLabel({ month, day }) : `No song on ${dateLabel({ month, day })} ${KINDS[kind]}`;
  const songsKind = `${plural(n, "song")}${kind ? ` ${KINDS[kind]}` : ""}`;
  if (month) return `${songsKind} in ${MONTHS[month - 1]}`;
  if (day) return `${songsKind} on day ${day} of the month`;
  return kind ? songsKind[0].toUpperCase() + songsKind.slice(1) : `All ${songsKind}`;
}

function render() {
  const { month, day, kind } = selection;
  for (const [song, square] of squares) square.ariaPressed = String(Boolean(month || day || kind) && matches(song, selection));
  for (const [k, b] of kindButtons) b.ariaPressed = String(k === kind);
  for (const [m, h] of monthHeads) h.ariaPressed = String(m === month);
  for (const [d, h] of dayHeads) h.ariaPressed = String(d === day);
  const shown = results();
  $("summary").replaceChildren(el("b", {}, summary(shown.length)));
  $("clear").hidden = !(month || day || kind);
  $("random").disabled = !shown.some((s) => s.video);
  $("play").replaceChildren(...playLinks(shown.map((s) => s.video).filter(Boolean)));
  showCards($("songs"), shown.map(card));
}

$("clear").addEventListener("click", () => select({ month: null, day: null, kind: null }));
render();
