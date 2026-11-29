// Filtering the LGBT page's playlists (so far just Queer Old Songs) by decade (and year), language,
// artist and a text search, with counts for each choice given the other filters, and the selection as a
// URL hash.

// the filters, in the order they appear in the URL hash
export const KEYS = ["decade", "year", "language", "artist", "q"];

export const decade = (year) => `${Math.floor(year / 10) * 10}s`;

// lower case without accents, so "deregle" finds Déréglée
export const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// what the search covers: just what the cards show in words (the language only shows as a flag, so is
// left to its filter)
const searchText = (song) => fold([song.song, song.artist, String(song.year)].join("\n"));

// Whether a song passes the filters in selection, ignoring the one named skip (for facet counts).
export function matches(song, selection, skip = null) {
  const { language, artist, q } = selection;
  if (selection.decade && skip !== "decade" && decade(song.year) !== selection.decade) return false;
  if (selection.year && skip !== "decade" && skip !== "year" && String(song.year) !== selection.year) return false;
  if (language && skip !== "language" && song.language !== language) return false;
  if (artist && skip !== "artist" && song.artist !== artist) return false;
  if (q && skip !== "q") {
    const text = searchText(song);
    if (!fold(q).split(/\s+/).filter(Boolean).every((word) => text.includes(word))) return false;
  }
  return true;
}

export const filterSongs = (songs, selection) => songs.filter((song) => matches(song, selection));

const VALUES = {
  decade: (song) => [decade(song.year)],
  year: (song) => [String(song.year)],
  language: (song) => [song.language],
  artist: (song) => [song.artist],
};

// The number of songs for each value of a facet ("decade", "year", "language" or "artist") among the
// songs that pass the other filters (for decades, ignoring the year too).
export function counts(songs, selection, facet) {
  const result = new Map();
  for (const song of songs) {
    if (!matches(song, selection, facet)) continue;
    for (const value of VALUES[facet](song)) result.set(value, (result.get(value) ?? 0) + 1);
  }
  return result;
}

// the selection as a URL hash (#decade=1970s&language=French), and back
export function toHash(selection) {
  const params = new URLSearchParams();
  for (const key of KEYS) if (selection[key]) params.set(key, selection[key]);
  const s = params.toString();
  return s ? `#${s}` : "";
}

export function fromHash(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const selection = {};
  for (const key of KEYS) selection[key] = params.get(key) || null;
  if (selection.decade && !/^\d{3}0s$/.test(selection.decade)) selection.decade = null;
  // a year needs its decade
  if (selection.year && !(/^\d{4}$/.test(selection.year) && decade(Number(selection.year)) === selection.decade)) selection.year = null;
  return selection;
}
