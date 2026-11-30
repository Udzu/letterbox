// The Women page: browse the 100 Women Challenge playlist (songs named after historical women, in order of
// their birth) by when the women were born (a period on a timeline, then a decade), their occupation and
// search, in order of birth or by name, and play the songs in place or on YouTube.

import data from "./data.json";
import { counts, filterSongs, fromHash, KEYS, lifeText, OCCUPATIONS, PERIODS, sortSongs, toHash } from "./filter.js";
import { createPlayer, el, playLinks, plural, showCards } from "../shared/songs.js";

const $ = (id) => document.getElementById(id);
const { songs } = data;

let selection = fromHash(location.hash);

function select(changes) {
  if ("period" in changes && !("decade" in changes)) changes = { ...changes, decade: null }; // a decade needs its century
  selection = { ...selection, ...changes };
  history.replaceState(null, "", toHash(selection) || location.pathname + location.search);
  render();
}

// --- the timeline: a bar for each period ---
$("decades").append(...PERIODS.map((p) => el("span", {}, p === "1–1399" ? "AD 1–1399" : p)));

function renderTimeline() {
  const n = counts(songs, selection, "period");
  const max = Math.max(1, ...n.values());
  $("timeline").replaceChildren(...PERIODS.map((p) => {
    const count = n.get(p) ?? 0;
    const label = `${p === "1–1399" ? "AD 1–1399" : p}: ${plural(count, "song")}`;
    return el("button", {
      type: "button", className: `decade${count ? "" : " empty"}`, ariaPressed: String(p === selection.period), title: label, ariaLabel: label,
      onclick: () => select({ period: p === selection.period ? null : p }),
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

// the order: by birth (the default) or by name
const SORTS = { birth: "By birth", name: "By name" };
function renderSorts() {
  const current = selection.sort ?? "birth";
  $("sorts").replaceChildren(...Object.entries(SORTS).map(([sort, label]) => el("button", {
    type: "button", className: "chip", ariaPressed: String(sort === current), onclick: () => select({ sort: sort === "birth" ? null : sort }),
  }, label)));
}

const search = $("search");
search.value = selection.q ?? "";
search.addEventListener("input", () => select({ q: search.value.trim() || null }));
$("clear").addEventListener("click", () => { search.value = ""; select(Object.fromEntries(KEYS.map((k) => [k, null]))); });
window.addEventListener("hashchange", () => { selection = fromHash(location.hash); search.value = selection.q ?? ""; render(); });

// --- the songs ---
const { thumbnail, playRandom } = createPlayer();

// a button that sets a filter and scrolls to the results
const filterLink = (text, changes, title) => el("button", { type: "button", className: "link", title, onclick: () => { select(changes); $("results-header").scrollIntoView({ block: "start" }); } }, text);

const cards = new Map(); // song → card, made once and reused so playing videos survive filtering
// a card: the song and artist, then the women (with their years) and their occupations
function card(song) {
  if (cards.has(song)) return cards.get(song);
  const c = el("article", { className: "song" },
    thumbnail(song),
    el("div", { className: "info" },
      el("div", { className: "title" }, song.video ? el("a", { href: `https://youtu.be/${song.video}`, target: "_blank", rel: "noopener" }, song.song) : song.song),
      el("div", { className: "artist" }, song.artist),
      el("div", { className: "about" }, song.women.map((w) => `${w.name} (${lifeText(w)})`).join(", "), " · ",
        ...song.occupations.flatMap((o, i) => [i ? ", " : "", filterLink(o, { occupation: o }, `${o}: show these songs`)]))));
  c.song = song;
  cards.set(song, c);
  return c;
}

$("random").addEventListener("click", () => playRandom(filterSongs(songs, selection).map(card)));

// --- rendering ---
function render() {
  const results = sortSongs(filterSongs(songs, selection), selection.sort);
  renderTimeline();
  renderSorts();
  // the decades of the chosen century (from the 1400s)
  const century = /^\d{4}s$/.test(selection.period ?? "");
  const decades = century ? counts(songs, selection, "decade") : new Map();
  $("decades-row").hidden = $("decades-label").hidden = !century;
  chips($("decade-chips"), [...decades].sort((a, b) => a[0].localeCompare(b[0])).map(([d, n]) => [d, d, n]), selection.decade, (d) => select({ decade: d }));
  const occupations = counts(songs, selection, "occupation");
  chips($("occupations"), OCCUPATIONS.map((o) => [o, o, occupations.get(o) ?? 0]), selection.occupation, (occupation) => select({ occupation }));

  $("summary").replaceChildren(el("b", {}, results.length === songs.length ? `All ${plural(songs.length, "song")}` : plural(results.length, "song")));
  $("clear").hidden = !KEYS.some((k) => selection[k]);
  $("random").disabled = !results.some((s) => s.video);
  $("play").replaceChildren(...playLinks(results.map((s) => s.video).filter(Boolean)));

  showCards($("songs"), results.map(card));
  $("empty").hidden = results.length > 0;
}

render();
