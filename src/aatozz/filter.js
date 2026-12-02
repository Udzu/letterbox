// The Aa to Zz page's three playlists. Aa to Zz: a song with a one-word title for each pair of first and
// last letters (Aa, Ab, … Zz), shown as a 26 × 26 grid of first letter by last letter. Count Up: songs
// whose titles have more and more words, shown as a 10 × 6 grid of numbers of words (0 to 59). One: songs
// with one-character titles in Unicode order, shown as a grid of printable ASCII and a row of the rest. A
// selection is a list (null for Aa to Zz, "countup" or "one"), and in Aa to Zz a first letter (a row), a
// last letter (a column), both (a square), the diagonal (first letter = last letter) or none of these
// (every song), in Count Up a number of words (a square), a tens (a row: 1 for 10 to 19 words) or
// neither, and in One a character, a group of characters (see GROUPS) or neither; it's kept as a URL hash.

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

// a One title's character: the title itself, or without quotes around it or a full stop or question mark
// after it ("A" would count as A, H. counts as H, and Y? as Y), or null if that still isn't one character
export function charOf(title) {
  const bare = [...title].length > 1 ? title.replace(/^(["'“‘])(.*)["'”’]$/u, "$2").replace(/[.?]$/, "") : title;
  return [...bare].length === 1 ? bare : null;
}

// a character's code point as it's usually written: "U+00A5"
export const codePoint = (c) => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`;

// the groups of One characters: by Unicode category (so Á is a letter and ‽ punctuation), with Letters split
// into Uppercase, Lowercase and Unicase (letters of scripts without case, like 花, and modifier letters; the
// rare titlecase ones, like ǅ, are only Letters), and those non-ASCII, which overlaps the others
export const GROUPS = { letters: "Letters", upper: "Uppercase", lower: "Lowercase", unicase: "Unicase", numbers: "Numbers", punctuation: "Punctuation", symbols: "Symbols", beyond: "Non-ASCII" };
const IN_GROUP = { punctuation: /\p{P}/u, numbers: /\p{N}/u, letters: /\p{L}/u, upper: /\p{Lu}/u, lower: /\p{Ll}/u, unicase: /[\p{Lo}\p{Lm}]/u, symbols: /\p{S}/u, beyond: /[^\x00-\x7f]/u };
export const inGroup = (c, group) => IN_GROUP[group].test(c);

// whether a One song is in the selection ({ char, group }, null for any)
export const matchesChar = (song, { char, group }) => (!char || song.char === char) && (!group || inGroup(song.char, group));

// whether a Count Up song is in the selection ({ words, tens }, null for any)
export const matchesWords = (song, { words: n, tens }) => (n == null || song.words === n) && (tens == null || Math.floor(song.words / 10) === tens);

// whether a song is in the selection ({ first, last, diagonal }, first or last null for any letter)
export const matches = (song, { first, last, diagonal }) => (!first || song.pair[0] === first) && (!last || song.pair[1] === last) && (!diagonal || song.pair[0] === song.pair[1]);

// the selection as a URL hash (#first=a&last=b or #diagonal, #countup&words=12 or #countup&words=10-19, or
// #one&char=%3F or #one&group=numbers), and back
export function toHash({ list, first, last, diagonal, words: n, tens, char, group }) {
  const params = new URLSearchParams();
  if (list === "one") {
    if (char) params.set("char", char);
    else if (group) params.set("group", group);
  } else if (list === "countup") {
    if (n != null) params.set("words", n);
    else if (tens != null) params.set("words", `${tens * 10}-${tens * 10 + 9}`);
  } else {
    if (first) params.set("first", first);
    if (last) params.set("last", last);
  }
  const s = [list === "one" || list === "countup" ? list : diagonal ? "diagonal" : "", params.toString()].filter(Boolean).join("&");
  return s ? `#${s}` : "";
}

const NONE = { list: null, first: null, last: null, diagonal: false, words: null, tens: null, char: null, group: null };
export function fromHash(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (params.has("one")) {
    const c = params.get("char") ?? "", g = params.get("group");
    return { ...NONE, list: "one", char: [...c].length === 1 ? c : null, group: Object.hasOwn(GROUPS, g ?? "") ? g : null };
  }
  if (params.has("countup")) {
    const w = params.get("words") ?? "";
    const range = w.match(/^([1-5]?)0-\1?9$/);
    return { ...NONE, list: "countup", words: /^[1-5]?\d$/.test(w) ? Number(w) : null, tens: range ? Number(range[1] || 0) : null };
  }
  const letter = (key) => (LETTERS.includes(params.get(key)) ? params.get(key) : null);
  if (params.has("diagonal")) return { ...NONE, diagonal: true };
  return { ...NONE, first: letter("first"), last: letter("last") };
}
