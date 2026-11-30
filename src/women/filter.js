// Filtering the Women page's playlist (songs named after historical women) by when the women were born
// (a period, and a decade within a century from the 1400s), their occupation and a text search, with
// counts for each choice given the other filters, sorting by birth or name, and the selection as a URL
// hash.

// the filters, in the order they appear in the URL hash
export const KEYS = ["period", "decade", "occupation", "q"];

// the occupations, in the order shown
export const OCCUPATIONS = ["Royalty", "Religion", "Politics & law", "Activism", "Science & exploration", "Literature", "Art & fashion", "Music", "Stage & screen"];

// the periods on the timeline: BC, AD 1 to 1399, then each century
export const PERIODS = ["BC", "1–1399", "1400s", "1500s", "1600s", "1700s", "1800s", "1900s"];
export const period = (year) => (year < 0 ? "BC" : year < 1400 ? "1–1399" : `${Math.floor(year / 100) * 100}s`);
// a decade, within a century (none for earlier periods)
export const decade = (year) => (year < 1400 ? null : `${Math.floor(year / 10) * 10}s`);

// a year as shown: "1412", "69 BC", "~1412" for an estimate and "~870? BC" for a rough one
export const yearText = (year, approx = 0, bc = year < 0) => `${approx ? "~" : ""}${Math.abs(year)}${approx > 1 ? "?" : ""}${bc ? " BC" : ""}`;

// a woman's years as shown: "1533–1603", "69–30 BC" (BC once, if both are), "~18? BC–?" (unknown death)
export function lifeText(woman) {
  const { born, approx, died, diedApprox } = woman;
  if (died === null) return `${yearText(born, approx)}–?`;
  if (born < 0 && died < 0) return `${yearText(born, approx, false)}–${yearText(died, diedApprox)}`;
  return `${yearText(born, approx)}–${yearText(died, diedApprox)}`;
}

// lower case without accents, so "avila" finds Ávila
export const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// what the search covers: just what the cards show in words
const searchText = (song) => fold([song.song, song.artist, ...song.women.flatMap((w) => [w.name, lifeText(w)]), ...song.occupations].join("\n"));

// Whether a song passes the filters in selection, ignoring the one named skip (for facet counts).
export function matches(song, selection, skip = null) {
  if (selection.period && skip !== "period" && period(song.year) !== selection.period) return false;
  if (selection.decade && skip !== "period" && skip !== "decade" && decade(song.year) !== selection.decade) return false;
  if (selection.occupation && skip !== "occupation" && !song.occupations.includes(selection.occupation)) return false;
  if (selection.q && skip !== "q") {
    const text = searchText(song);
    if (!fold(selection.q).split(/\s+/).filter(Boolean).every((word) => text.includes(word))) return false;
  }
  return true;
}

export const filterSongs = (songs, selection) => songs.filter((song) => matches(song, selection));

// in order of the women's birth (as they are), or by name (as the Apple Music playlist is)
export const sortSongs = (songs, sort) => (sort === "name" ? [...songs].sort((a, b) => a.nameOrder - b.nameOrder) : songs);

const VALUES = {
  period: (song) => [period(song.year)],
  decade: (song) => [decade(song.year)].filter(Boolean),
  occupation: (song) => song.occupations,
};

// The number of songs for each value of a facet ("period", "decade" or "occupation") among the songs that
// pass the other filters (for periods, ignoring the decade too).
export function counts(songs, selection, facet) {
  const result = new Map();
  for (const song of songs) {
    if (!matches(song, selection, facet)) continue;
    for (const value of VALUES[facet](song)) result.set(value, (result.get(value) ?? 0) + 1);
  }
  return result;
}

// the selection as a URL hash (#period=1900s&decade=1920s&occupation=Music&sort=name), and back
export function toHash(selection) {
  const params = new URLSearchParams();
  for (const key of KEYS) if (selection[key]) params.set(key, selection[key]);
  if (selection.sort) params.set("sort", selection.sort);
  const s = params.toString();
  return s ? `#${s}` : "";
}

export function fromHash(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const selection = {};
  for (const key of KEYS) selection[key] = params.get(key) || null;
  selection.sort = params.get("sort") === "name" ? "name" : null;
  if (selection.period && !PERIODS.includes(selection.period)) selection.period = null;
  // a decade needs its century
  if (selection.decade && !(/^\d{3}0s$/.test(selection.decade) && period(Number(selection.decade.slice(0, 4))) === selection.period && Number(selection.decade.slice(0, 4)) >= 1400)) selection.decade = null;
  if (selection.occupation && !OCCUPATIONS.includes(selection.occupation)) selection.occupation = null;
  return selection;
}
