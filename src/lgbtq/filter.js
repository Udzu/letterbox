// Filtering the LGBTQ page's playlists: Queer Old Songs by decade (and year), language and artist, and
// LGBTQ Jazz by the decade (and year) its songwriter was born, their nationality and generation and
// whether they had co-writers, both with a text search, with counts for each choice given the other
// filters, and the selection as a URL hash. The selection's list is "jazz" for LGBTQ Jazz, or null for
// Queer Old Songs.

// the filters, in the order they appear in the URL hash
export const KEYS = ["decade", "year", "language", "artist", "nationality", "generation", "team", "q"];

export const TEAMS = { queer: "Only queer songwriters", mixed: "With other co-writers" };
export const team = (song) => (song.mixed ? "mixed" : "queer");

// the generations (from Strauss and Howe up to the Lost Generation, then Pew), by first and last year of
// birth
export const GENERATIONS = [
  ["Gilded", 1822, 1842], ["Progressive", 1843, 1859], ["Missionary", 1860, 1882], ["Lost", 1883, 1900],
  ["Greatest", 1901, 1927], ["Silent", 1928, 1945], ["Baby Boomers", 1946, 1964], ["Gen X", 1965, 1980],
  ["Millennials", 1981, 1996], ["Gen Z", 1997, 2012],
];
export const generation = (year) => GENERATIONS.find(([, from, to]) => year >= from && year <= to)?.[0] ?? null;
// as shown on the cards: "Lost Generation", but "Gen X" and "Millennials"
export const generationName = (g) => (g.startsWith("Gen ") || g.endsWith("s") ? g : `${g} Generation`);

export const decade = (year) => `${Math.floor(year / 10) * 10}s`;

// a year as shown: "~1974" for an estimate, "~1974?" for a rough one
export const yearText = (year, approx = 0) => `${approx ? "~" : ""}${year}${approx > 1 ? "?" : ""}`;
// a songwriter's years as shown: "1891–1964", or "b. ~1974" for the living
export const lifeText = (writer) => (writer.died ? `${yearText(writer.born, writer.approx)}–${writer.died}` : `b. ${yearText(writer.born, writer.approx)}`);

// lower case without accents, so "deregle" finds Déréglée
export const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// what the search covers: just what the cards show in words (a language only shows as a flag, so is left
// to its filter, and jazz cards show the songwriters rather than the performer)
const searchText = (song) => fold((song.writers
  ? [song.song, ...song.writers.flatMap((w) => [w.name, lifeText(w)]), song.note, generationName(generation(song.year))]
  : [song.song, song.artist, String(song.year)]).filter(Boolean).join("\n"));

// Whether a song passes the filters in selection, ignoring the one named skip (for facet counts). (A
// jazz song's year is the year its first songwriter was born.)
export function matches(song, selection, skip = null) {
  const { language, artist, q } = selection;
  if (selection.decade && skip !== "decade" && decade(song.year) !== selection.decade) return false;
  if (selection.year && skip !== "decade" && skip !== "year" && String(song.year) !== selection.year) return false;
  if (language && skip !== "language" && song.language !== language) return false;
  if (artist && skip !== "artist" && song.artist !== artist) return false;
  if (selection.nationality && skip !== "nationality" && !song.writers?.some((w) => w.nationality === selection.nationality)) return false;
  if (selection.generation && skip !== "generation" && generation(song.year) !== selection.generation) return false;
  if (selection.team && skip !== "team" && team(song) !== selection.team) return false;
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
  nationality: (song) => [...new Set(song.writers.map((w) => w.nationality))],
  generation: (song) => [generation(song.year)],
  team: (song) => [team(song)],
};

// The number of songs for each value of a facet ("decade", "year", "language", "artist", "nationality",
// "generation" or "team") among the songs that pass the other filters (for decades, ignoring the year too).
export function counts(songs, selection, facet) {
  const result = new Map();
  for (const song of songs) {
    if (!matches(song, selection, facet)) continue;
    for (const value of VALUES[facet](song)) result.set(value, (result.get(value) ?? 0) + 1);
  }
  return result;
}

// the selection as a URL hash (#decade=1970s&language=French, or #jazz&generation=Silent), and back
export function toHash(selection) {
  const params = new URLSearchParams();
  for (const key of KEYS) if (selection[key]) params.set(key, selection[key]);
  const s = [selection.list === "jazz" ? "jazz" : "", params.toString()].filter(Boolean).join("&");
  return s ? `#${s}` : "";
}

export function fromHash(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const selection = { list: params.has("jazz") ? "jazz" : null };
  for (const key of KEYS) selection[key] = params.get(key) || null;
  if (selection.decade && !/^\d{3}0s$/.test(selection.decade)) selection.decade = null;
  // a year needs its decade
  if (selection.year && !(/^\d{4}$/.test(selection.year) && decade(Number(selection.year)) === selection.decade)) selection.year = null;
  if (selection.team && !(selection.team in TEAMS)) selection.team = null;
  if (selection.generation && !GENERATIONS.some(([g]) => g === selection.generation)) selection.generation = null;
  return selection;
}
