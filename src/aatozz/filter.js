// The Aa to Zz page's two playlists. Aa to Zz: a song with a one-word title for each pair of first and
// last letters (Aa, Ab, … Zz), shown as a 26 × 26 grid of first letter by last letter. Count Up: songs
// whose titles have more and more words, shown as a 10 × 6 grid of numbers of words (0 to 59). A selection
// is a list (null for Aa to Zz or "countup"), and in Aa to Zz a first letter (a row), a last letter (a
// column), both (a square), the diagonal (first letter = last letter) or none of these (every song), or in Count Up a number of words (a square), a tens
// (a row: 1 for 10 to 19 words) or neither; it's kept as a URL hash.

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

// a title's words: anything between spaces with a letter, digit, & or + in it ("Me & You" is three words,
// the dash in "to have - but" isn't one, and "★" has none)
export const words = (title) => title.split(/\s+/).filter((w) => /[\p{L}\p{N}&+]/u.test(w));

// whether a Count Up song is in the selection ({ words, tens }, null for any)
export const matchesWords = (song, { words: n, tens }) => (n == null || song.words === n) && (tens == null || Math.floor(song.words / 10) === tens);

// whether a song is in the selection ({ first, last, diagonal }, first or last null for any letter)
export const matches = (song, { first, last, diagonal }) => (!first || song.pair[0] === first) && (!last || song.pair[1] === last) && (!diagonal || song.pair[0] === song.pair[1]);

// the selection as a URL hash (#first=a&last=b or #diagonal, or #countup&words=12 or #countup&words=10-19), and back
export function toHash({ list, first, last, diagonal, words: n, tens }) {
  const params = new URLSearchParams();
  if (list === "countup") {
    if (n != null) params.set("words", n);
    else if (tens != null) params.set("words", `${tens * 10}-${tens * 10 + 9}`);
  } else {
    if (first) params.set("first", first);
    if (last) params.set("last", last);
  }
  const s = [list === "countup" ? "countup" : diagonal ? "diagonal" : "", params.toString()].filter(Boolean).join("&");
  return s ? `#${s}` : "";
}

export function fromHash(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (params.has("countup")) {
    const w = params.get("words") ?? "";
    const range = w.match(/^([1-5]?)0-\1?9$/);
    return { list: "countup", first: null, last: null, diagonal: false, words: /^[1-5]?\d$/.test(w) ? Number(w) : null, tens: range ? Number(range[1] || 0) : null };
  }
  const letter = (key) => (LETTERS.includes(params.get(key)) ? params.get(key) : null);
  if (params.has("diagonal")) return { list: null, first: null, last: null, diagonal: true, words: null, tens: null };
  return { list: null, first: letter("first"), last: letter("last"), diagonal: false, words: null, tens: null };
}
