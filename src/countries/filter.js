// Filtering a Countries playlist by continent, country and a text search, with counts for each choice
// given the other filters, and the selection as a URL hash. A song can map to several modern countries
// (Prussia: Germany and Poland), and matches any of them. The selection's list is "jazz" for the
// Jazz Countries playlist, "solar" for Solar System, or null for Independent Nations.
//
// Solar System songs are named after objects in the solar system instead, and are filtered by region
// (where the object is, by its furthest distance from the Sun: a planet with its moons, a belt, or
// beyond), object (one object, with any moons), type (planets, moons, comets and so on) and search.

export const CONTINENTS = {
  AF: "Africa",
  AS: "Asia",
  EU: "Europe",
  NA: "North America",
  OC: "Oceania",
  SA: "South America",
};

// the Solar System's regions, from the Sun outwards, and the types of object
export const REGIONS = {
  sun: "Sun", mercury: "Mercury", venus: "Venus", earth: "Earth", mars: "Mars", asteroids: "Asteroid belt",
  jupiter: "Jupiter", saturn: "Saturn", uranus: "Uranus", neptune: "Neptune", kuiper: "Kuiper belt", beyond: "Beyond",
};
export const TYPES = {
  star: ["Star", "Star"], planet: ["Planet", "Planets"], dwarf: ["Dwarf planet", "Dwarf planets"], moon: ["Moon", "Moons"],
  asteroid: ["Asteroid", "Asteroids"], comet: ["Comet", "Comets"], spacecraft: ["Spacecraft", "Spacecraft"],
};

// the filters, in the order they appear in the URL hash
export const KEYS = ["continent", "country", "region", "object", "type", "q"];

// lower case without accents, so "sao tome" finds São Tomé
export const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// what the search covers: just what the cards show (not the album)
const searchText = (song) => fold((song.object
  ? [song.object, TYPES[song.type][0], song.parent, REGIONS[song.region], song.song, song.artist]
  : [song.name, ...song.countries, song.song, song.artist]).filter(Boolean).join("\n"));

// Whether a song passes the filters in selection, ignoring the one named skip (for facet counts).
export function matches(song, selection, skip = null) {
  const { continent, country, region, object, type, q } = selection;
  if (continent && skip !== "continent" && !song.continents.includes(continent)) return false;
  if (country && skip !== "country" && !song.countries.includes(country)) return false;
  if (region && skip !== "region" && song.region !== region) return false;
  if (object && skip !== "object" && song.object !== object && song.parent !== object) return false;
  if (type && skip !== "type" && song.type !== type) return false;
  if (q && skip !== "q") {
    const text = searchText(song);
    if (!fold(q).split(/\s+/).filter(Boolean).every((word) => text.includes(word))) return false;
  }
  return true;
}

export const filterSongs = (songs, selection) => songs.filter((song) => matches(song, selection));

// The number of songs for each value of a facet ("continent", "country" or "type") among the songs that
// pass the other filters, counting a song for each of its values.
export function counts(songs, selection, facet) {
  const result = new Map();
  for (const song of songs) {
    if (!matches(song, selection, facet)) continue;
    for (const value of facet === "country" ? song.countries : facet === "type" ? [song.type] : song.continents) result.set(value, (result.get(value) ?? 0) + 1);
  }
  return result;
}

// the selection as a URL hash (#continent=EU&q=love, #jazz&continent=EU or #solar&region=saturn), and back
export function toHash(selection) {
  const params = new URLSearchParams();
  for (const key of KEYS) if (selection[key]) params.set(key, selection[key]);
  const s = [["jazz", "solar"].includes(selection.list) ? selection.list : "", params.toString()].filter(Boolean).join("&");
  return s ? `#${s}` : "";
}

export function fromHash(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const selection = { list: params.has("jazz") ? "jazz" : params.has("solar") ? "solar" : null };
  for (const key of KEYS) selection[key] = params.get(key) || null;
  if (selection.continent && !(selection.continent in CONTINENTS)) selection.continent = null;
  if (selection.region && !(selection.region in REGIONS)) selection.region = null;
  if (selection.type && !(selection.type in TYPES)) selection.type = null;
  return selection;
}
