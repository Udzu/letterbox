// The Aa to Zz playlist: a song with a one-word title for each pair of first and last letters (Aa,
// Ab, … Zz), shown as a 26 × 26 grid of first letter by last letter. A selection is a first letter (a
// row), a last letter (a column), both (a square) or neither (every song), and is kept as a URL hash.

export const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

// lower case without accents or anything but letters, so "G. O. V." is "gov" and "Bar-B-Q" is "barbq"
export const letters = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z]/g, "");

// a title's first and last letters, as "gv" for "G. O. V."
export function pairOf(title) {
  const l = letters(title);
  return l ? l[0] + l.at(-1) : null;
}

// the pair as it's written on the page: "Gv"
export const label = (pair) => pair[0].toUpperCase() + pair[1];

// whether a song is in the selection ({ first, last }, either of them null for any letter)
export const matches = (song, { first, last }) => (!first || song.pair[0] === first) && (!last || song.pair[1] === last);

// the selection as a URL hash (#first=a&last=b), and back
export function toHash({ first, last }) {
  const params = new URLSearchParams();
  if (first) params.set("first", first);
  if (last) params.set("last", last);
  const s = params.toString();
  return s ? `#${s}` : "";
}

export function fromHash(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const letter = (key) => (LETTERS.includes(params.get(key)) ? params.get(key) : null);
  return { first: letter("first"), last: letter("last") };
}
