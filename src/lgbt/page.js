// The LGBT page: browse playlists of LGBT songs (so far just Queer Old Songs, from the 1920s to the 1980s)
// by decade and year, language, artist and search, and play the songs in place or on YouTube. Each
// playlist gets a tab once there's more than one.

import data from "./data.json";
import { counts, decade, filterSongs, fromHash, KEYS, toHash } from "./filter.js";
import { createPlayer, el, playLinks, plural, showCards } from "../shared/songs.js";

const $ = (id) => document.getElementById(id);
const { flags } = data;
const flagged = (name) => (flags[name] ? `${flags[name]} ${name}` : name);

let selection = fromHash(location.hash);
const songs = data.lists.queer;

function select(changes) {
  if ("decade" in changes && !("year" in changes)) changes = { ...changes, year: null }; // a year needs its decade
  selection = { ...selection, ...changes };
  history.replaceState(null, "", toHash(selection) || location.pathname + location.search);
  render();
}

// --- the timeline: every decade with songs, from the first to the last ---
const firstDecade = Math.floor(Math.min(...songs.map((s) => s.year)) / 10) * 10;
const lastDecade = Math.floor(Math.max(...songs.map((s) => s.year)) / 10) * 10;
const DECADES = [];
for (let d = firstDecade; d <= lastDecade; d += 10) DECADES.push(`${d}s`);
$("decades").append(...DECADES.map((d) => el("span", {}, d)));

function renderTimeline() {
  const n = counts(songs, selection, "decade");
  const max = Math.max(1, ...n.values());
  $("timeline").replaceChildren(...DECADES.map((d) => {
    const count = n.get(d) ?? 0;
    return el("button", {
      type: "button", className: `decade${count ? "" : " empty"}`, ariaPressed: String(d === selection.decade),
      title: `${d}: ${plural(count, "song")}`, ariaLabel: `${d}: ${plural(count, "song")}`,
      onclick: () => select({ decade: d === selection.decade ? null : d }),
    }, el("span", { className: "n" }, count ? String(count) : ""), el("span", { className: "bar", style: `height: ${(count / max) * 100}%` }));
  }));
}

// --- the filters ---
// a row of toggle buttons, one for each value with songs (or selected), with its count
function chips(container, entries, selected, onClick) {
  container.replaceChildren(...entries.filter(([value, , n]) => n || value === selected).map(([value, label, n]) =>
    el("button", { type: "button", className: "chip", ariaPressed: String(value === selected), onclick: () => onClick(value === selected ? null : value) },
      label, " ", el("span", { className: "count" }, String(n)))));
}

// the values with most songs first, with the given one (English) leading
const byCount = (map, first = null) =>
  [...map].sort((a, b) => (b[0] === first) - (a[0] === first) || b[1] - a[1] || a[0].localeCompare(b[0]));

const search = $("search");
search.value = selection.q ?? "";
search.addEventListener("input", () => select({ q: search.value.trim() || null }));
$("clear").addEventListener("click", () => { search.value = ""; select(Object.fromEntries(KEYS.map((k) => [k, null]))); });
window.addEventListener("hashchange", () => { selection = fromHash(location.hash); search.value = selection.q ?? ""; render(); });

// --- the songs ---
const { thumbnail, playRandom } = createPlayer();

// a button that sets a filter and scrolls to the results
const setFilter = (changes) => { select(changes); $("results-header").scrollIntoView({ block: "start" }); };
const filterLink = (text, changes, title) => el("button", { type: "button", className: "link", title, onclick: () => setFilter(changes) }, text);
// the song's language, as its flag (or its name, for Yiddish, which has none)
const languageLink = (language) => el("button", { type: "button", className: flags[language] ? "flag" : "link language", title: `${language}: show these songs`, ariaLabel: `${language}: show these songs`,
  onclick: () => setFilter({ language }) }, flags[language] ?? language);

const cards = new Map(); // song → card, made once and reused so playing videos survive filtering
function card(song) {
  if (cards.has(song)) return cards.get(song);
  const c = el("article", { className: "song" },
    thumbnail(song),
    el("div", { className: "info" },
      el("div", { className: "title" }, song.video ? el("a", { href: `https://youtu.be/${song.video}`, target: "_blank", rel: "noopener" }, song.song) : song.song,
        song.language !== "English" && " ", song.language !== "English" && languageLink(song.language)),
      el("div", { className: "about" },
        filterLink(song.artist, { artist: song.artist }, "Show this artist's songs"), " · ",
        filterLink(String(song.year), { decade: decade(song.year), year: String(song.year) }, `Show songs from ${song.year}`))));
  c.song = song;
  cards.set(song, c);
  return c;
}

$("random").addEventListener("click", () => playRandom(filterSongs(songs, selection).map(card)));

// --- rendering ---
function render() {
  const results = filterSongs(songs, selection);
  renderTimeline();
  const years = selection.decade ? counts(songs, selection, "year") : new Map();
  $("years-row").hidden = $("years-label").hidden = !selection.decade;
  chips($("years"), [...years].sort((a, b) => a[0] - b[0]).map(([y, n]) => [y, y, n]), selection.year, (year) => select({ year }));

  chips($("languages"), byCount(counts(songs, selection, "language"), "English").map(([l, n]) => [l, flagged(l), n]),
    selection.language, (language) => select({ language }));
  // artists with more than one song in the playlist (and the selected one), most first
  const artistCounts = counts(songs, selection, "artist");
  const all = counts(songs, {}, "artist");
  const artists = byCount(artistCounts).filter(([a]) => (all.get(a) ?? 0) > 1 || a === selection.artist);
  if (selection.artist && !artistCounts.has(selection.artist)) artists.unshift([selection.artist, 0]);
  chips($("artists"), artists.map(([a, n]) => [a, a, n]), selection.artist, (artist) => select({ artist }));

  $("summary").replaceChildren(el("b", {}, results.length === songs.length ? `All ${plural(songs.length, "song")}` : plural(results.length, "song")));
  $("clear").hidden = !KEYS.some((k) => selection[k]);
  $("random").disabled = !results.some((s) => s.video);
  $("play").replaceChildren(...playLinks(results.map((s) => s.video).filter(Boolean)));

  showCards($("songs"), results.map(card));
  $("empty").hidden = results.length > 0;
}

render();
