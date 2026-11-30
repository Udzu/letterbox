// The LGBTQ page: browse playlists of LGBTQ songs and play them in place or on YouTube, each in its own
// tab: Queer Old Songs (from the 1920s to the 1980s) by decade and year, language, artist and search, and
// LGBTQ Jazz (jazz songs by queer songwriters, in order of their birth, shown with them rather than the
// performer) by the decade and year its songwriter was born, their nationality and generation, whether
// they had co-writers, and search.

import data from "./data.json";
import { counts, decade, filterSongs, fromHash, generation, generationName, GENERATIONS, KEYS, lifeText, TEAMS, toHash, yearText } from "./filter.js";
import { createPlayer, el, playLinks, plural, showCards } from "../shared/songs.js";

const $ = (id) => document.getElementById(id);
const { flags } = data;
const flagged = (name) => (flags[name] ? `${flags[name]} ${name}` : name);

let selection = fromHash(location.hash);
let songs; // the songs in the selected list

// the tabs: the playlists, each with its own intro, filters and so on (elements with data-list: the lists
// they're shown for)
const TABS = { queer: "🏳️‍🌈 Queer Old Songs", jazz: "🎷 LGBTQ Jazz" };
const listOf = (selection) => selection.list ?? "queer";
function renderTabs() {
  const list = listOf(selection);
  $("tabs").replaceChildren(...Object.entries(TABS).map(([l, label]) => el("button", {
    type: "button", role: "tab", className: "tab", ariaSelected: String(l === list),
    onclick: () => { if (l !== list) { search.value = ""; select({ list: l === "queer" ? null : l }, true); } },
  }, label, " ", el("span", { className: "count" }, String(data.lists[l].length)))));
  for (const e of document.querySelectorAll("[data-list]")) e.hidden = !e.dataset.list.split(" ").includes(list);
  search.placeholder = list === "jazz" ? "Song, songwriter, year…" : "Song, artist, year…";
}

// change the selection (or, with fresh, start a new one: filters don't carry over between the tabs)
function select(changes, fresh = false) {
  if ("decade" in changes && !("year" in changes)) changes = { ...changes, year: null }; // a year needs its decade
  selection = fresh ? { ...fromHash(""), ...changes } : { ...selection, ...changes };
  history.replaceState(null, "", toHash(selection) || location.pathname + location.search);
  render();
}

// --- the timeline: every decade with songs in the list, from the first to the last (on phones, if
// there are many, only every fifth is labelled, without its "s") ---
function decadesOf(songs) {
  const first = Math.floor(Math.min(...songs.map((s) => s.year)) / 10) * 10;
  const last = Math.floor(Math.max(...songs.map((s) => s.year)) / 10) * 10;
  const decades = [];
  for (let d = first; d <= last; d += 10) decades.push(`${d}s`);
  return decades;
}

function renderTimeline() {
  const decades = decadesOf(songs);
  const many = decades.length > 10;
  $("decades").replaceChildren(...decades.map((d) => el("span", {},
    el("span", { className: many ? "long" : "" }, d),
    many && el("span", { className: "short" }, Number(d.slice(0, 4)) % 50 ? "" : d.slice(0, 4)))));
  const n = counts(songs, selection, "decade");
  const max = Math.max(1, ...n.values());
  $("timeline").replaceChildren(...decades.map((d) => {
    const count = n.get(d) ?? 0;
    return el("button", {
      type: "button", className: `decade${count ? "" : " empty"}`, ariaPressed: String(d === selection.decade),
      title: `${d}: ${plural(count, "song")}`, ariaLabel: `${d}: ${plural(count, "song")}`,
      onclick: () => select({ decade: d === selection.decade ? null : d }),
    }, el("span", { className: "n" }, count ? String(count) : ""), el("span", { className: "bar", style: `height: ${(count / max) * 100}%` }));
  }));
}

// --- the filters ---
// a row of toggle buttons, one for each value with songs (or selected), with its count (and a tooltip)
function chips(container, entries, selected, onClick) {
  container.replaceChildren(...entries.filter(([value, , n]) => n || value === selected).map(([value, label, n, title]) =>
    el("button", { type: "button", className: "chip", ariaPressed: String(value === selected), title: title ?? "", onclick: () => onClick(value === selected ? null : value) },
      label, " ", el("span", { className: "count" }, String(n)))));
}

// the values with most songs first, with the given one (English) leading
const byCount = (map, first = null) =>
  [...map].sort((a, b) => (b[0] === first) - (a[0] === first) || b[1] - a[1] || a[0].localeCompare(b[0]));

const search = $("search");
search.value = selection.q ?? "";
search.addEventListener("input", () => select({ q: search.value.trim() || null }));
$("clear").addEventListener("click", () => { search.value = ""; select(Object.fromEntries(KEYS.map((k) => [k, null]))); }); // keeps the tab
window.addEventListener("hashchange", () => { selection = fromHash(location.hash); search.value = selection.q ?? ""; render(); });

// --- the songs ---
const { thumbnail, playRandom } = createPlayer();

// a button that sets a filter and scrolls to the results
const setFilter = (changes) => { select(changes); $("results-header").scrollIntoView({ block: "start" }); };
const filterLink = (text, changes, title) => el("button", { type: "button", className: "link", title, onclick: () => setFilter(changes) }, text);
// the song's language, as its flag (or its name, for Yiddish, which has none)
const languageLink = (language) => el("button", { type: "button", className: flags[language] ? "flag" : "link language", title: `${language}: show these songs`, ariaLabel: `${language}: show these songs`,
  onclick: () => setFilter({ language }) }, flags[language] ?? language);

const title = (song) => el("div", { className: "title" }, song.video ? el("a", { href: `https://youtu.be/${song.video}`, target: "_blank", rel: "noopener" }, song.song) : song.song,
  song.language && song.language !== "English" && " ", song.language && song.language !== "English" && languageLink(song.language));

// a Queer Old Songs card: the title (with its language, if not English), and the artist and year
const queerInfo = (song) => [title(song),
  el("div", { className: "about" },
    filterLink(song.artist, { artist: song.artist }, "Show this artist's songs"), " · ", filterLink(String(song.year), { decade: decade(song.year), year: String(song.year) }, `Show songs from ${song.year}`))];

// an LGBTQ Jazz card: the title, then who wrote it (the songwriters with their years, and flags if not
// American, any co-writers and any note) and their generation (the performer isn't shown)
function jazzInfo(song) {
  const g = generation(song.year);
  return [title(song),
    el("div", { className: "artist" }, "by ", song.writers.map((w) => `${w.nationality === "American" ? "" : `${flags[w.nationality]} `}${w.name} (${lifeText(w)})`).join(", "),
      song.mixed && ", …", song.note && ` (${song.note})`),
    el("div", { className: "about" }, filterLink(generationName(g), { generation: g }, `${generationName(g)}: show these songs`))];
}

const cards = new Map(); // song → card, made once and reused so playing videos survive filtering
function card(song) {
  if (cards.has(song)) return cards.get(song);
  const c = el("article", { className: "song" }, thumbnail(song), el("div", { className: "info" }, ...(song.writers ? jazzInfo(song) : queerInfo(song))));
  c.song = song;
  cards.set(song, c);
  return c;
}

$("random").addEventListener("click", () => playRandom(filterSongs(songs, selection).map(card)));

// --- rendering ---
function render() {
  songs = data.lists[listOf(selection)];
  renderTabs();
  const results = filterSongs(songs, selection);
  renderTimeline();
  const years = selection.decade ? counts(songs, selection, "year") : new Map();
  $("years-row").hidden = $("years-label").hidden = !selection.decade;
  // (an estimated year is shown with its ~ if every songwriter born that year has one)
  const approx = new Map();
  for (const s of songs) approx.set(String(s.year), Math.min(approx.get(String(s.year)) ?? 2, s.approx ?? 0));
  chips($("years"), [...years].sort((a, b) => a[0] - b[0]).map(([y, n]) => [y, yearText(y, approx.get(y)), n]), selection.year, (year) => select({ year }));

  if (listOf(selection) === "jazz") {
    chips($("nationalities"), byCount(counts(songs, selection, "nationality"), "American").map(([c, n]) => [c, flagged(c), n]),
      selection.nationality, (nationality) => select({ nationality }));
    const generations = counts(songs, selection, "generation");
    chips($("generations"), GENERATIONS.map(([g, from, to]) => [g, g, generations.get(g) ?? 0, `Born ${from}–${to}`]), selection.generation, (generation) => select({ generation }));
    const teams = counts(songs, selection, "team");
    chips($("teams"), Object.entries(TEAMS).map(([t, label]) => [t, label, teams.get(t) ?? 0]), selection.team, (team) => select({ team }));
  } else {
    chips($("languages"), byCount(counts(songs, selection, "language"), "English").map(([l, n]) => [l, flagged(l), n]),
      selection.language, (language) => select({ language }));
    // artists with more than one song in the playlist (and the selected one), most first
    const artistCounts = counts(songs, selection, "artist");
    const all = counts(songs, {}, "artist");
    const artists = byCount(artistCounts).filter(([a]) => (all.get(a) ?? 0) > 1 || a === selection.artist);
    if (selection.artist && !artistCounts.has(selection.artist)) artists.unshift([selection.artist, 0]);
    chips($("artists"), artists.map(([a, n]) => [a, a, n]), selection.artist, (artist) => select({ artist }));
  }

  $("summary").replaceChildren(el("b", {}, results.length === songs.length ? `All ${plural(songs.length, "song")}` : plural(results.length, "song")));
  $("clear").hidden = !KEYS.some((k) => selection[k]);
  $("random").disabled = !results.some((s) => s.video);
  $("play").replaceChildren(...playLinks(results.map((s) => s.video).filter(Boolean)));

  showCards($("songs"), results.map(card));
  $("empty").hidden = results.length > 0;
}

render();
