// The Tidy page's text transformations: each takes a string (lines separated by \n) and returns
// the cleaned-up string.

import { BASES } from "./bases.js";

const isBlank = (line) => /^\s*$/.test(line);
const indentOf = (line) => line.match(/^[ \t]*/)[0];
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const width = (s) => [...graphemes.segment(s)].length;

// Remove trailing whitespace from each line, and blank lines at the start and end.
export function trim(text) {
  const lines = text.split("\n").map((line) => line.replace(/\s+$/u, ""));
  while (lines.length > 1 && lines[0] === "") lines.shift();
  while (lines.length > 1 && lines.at(-1) === "") lines.pop();
  return lines.join("\n");
}

const commonPrefix = (a, b) => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.slice(0, i);
};

// Remove the indentation shared by all non-blank lines. If they share none, move the indented lines
// left by the indentation they share instead (the smallest indent, unless tabs and spaces are mixed),
// so pressing it again unindents a level at a time.
export function unindent(text) {
  const lines = text.split("\n");
  const indents = lines.filter((line) => !isBlank(line)).map(indentOf);
  if (indents.length === 0) return text;
  let shared = indents.reduce(commonPrefix);
  if (shared === "") {
    const indented = indents.filter((indent) => indent !== "");
    if (indented.length === 0) return text;
    shared = indented.reduce(commonPrefix);
  }
  if (shared === "") return text;
  return lines.map((line) => {
    if (line.startsWith(shared)) return line.slice(shared.length);
    return isBlank(line) ? "" : line;
  }).join("\n");
}

// a list item's marker: a bullet, or a number followed by . or )
const MARKER = /^([-*+•‣◦]|\d+[.)])\s+/u;

// A quote or comment prefix: any indent and runs of > or # (each # followed by a space), with one space after.
const PREFIX = /^[ \t]*(?:>|#+(?=[ \t]|$))(?:[ \t]*(?:>|#+(?=[ \t]|$)))*[ \t]?/u;
const prefixOf = (line) => line.match(PREFIX)?.[0] ?? "";
const prefixKey = (prefix) => prefix.replace(/\s/gu, "");

// Split the lines into paragraphs, separated by blank lines (after any prefix) or a change of prefix,
// or starting with a list marker. Each is { prefix, lines } (the lines without the prefix) or, for a
// blank line, { blank } (the line with only its prefix kept).
function paragraphs(lines) {
  const out = [];
  let current = null;
  for (const line of lines) {
    const prefix = prefixOf(line);
    const body = line.slice(prefix.length);
    if (isBlank(body)) {
      current = null;
      out.push({ blank: prefix.trimEnd() });
    } else if (current === null || prefixKey(prefix) !== prefixKey(current.prefix) || MARKER.test(body.slice(indentOf(body).length))) {
      current = { prefix, lines: [body] };
      out.push(current);
    } else current.lines.push(body);
  }
  return out;
}

// Join a paragraph's lines into a list of words, keeping a hyphen at a line's end attached to the next word.
function words(lines) {
  const out = [];
  lines.forEach((line, i) => {
    const ws = line.trim().split(/\s+/u);
    if (i > 0 && /\p{L}-$/u.test(out.at(-1))) out[out.length - 1] += ws.shift();
    out.push(...ws);
  });
  return out;
}

// Lay out each paragraph as lines from its words, keeping its prefix, its indent and any list marker
// on the first line, with later lines indented to the second line's indent (or to line up after the
// marker). lines(words, first, rest) returns the paragraph's lines, given the first line's start and the rest's.
function layout(text, lines) {
  const out = [];
  for (const para of paragraphs(text.split("\n"))) {
    if ("blank" in para) {
      out.push(para.blank);
      continue;
    }
    const [head, ...tail] = para.lines;
    const indent = indentOf(head);
    const marker = head.slice(indent.length).match(MARKER);
    const first = para.prefix + indent + (marker ? marker[1] + " " : "");
    const rest = para.prefix + (marker ? indent + " ".repeat(width(marker[1]) + 1) : tail.length > 0 ? indentOf(tail[0]) : indent);
    out.push(...lines(words([head.slice(indent.length + (marker ? marker[0].length : 0)), ...tail]), first, rest));
  }
  return out.join("\n");
}

// Rewrap each paragraph to the given width (in characters, counting any prefix and indent). Words
// longer than the width get a line of their own. With a width of Infinity, this joins each paragraph into one line.
export function reflow(text, maxWidth = Infinity) {
  return layout(text, (ws, first, rest) => {
    const out = [];
    let line = first;
    let empty = true;
    for (const word of ws) {
      if (!empty && width(line) + 1 + width(word) > maxWidth) {
        out.push(line);
        line = rest + word;
      } else line += (empty ? "" : " ") + word;
      empty = false;
    }
    out.push(line);
    return out;
  });
}

// a word that ends a sentence (with . ! or ?, then any closing quotes or brackets), and one that can start one
const SENTENCE_END = /[.!?]+["'”’)\]]*$/u;
const SENTENCE_START = /^["'“‘(\[]*[\p{Lu}\p{N}]/u;

// Put each sentence of each paragraph on a line of its own. A sentence ends with . ! or ? before a word
// starting with a capital or a digit (so "Mr. Smith" is split, but "e.g. this" isn't).
export function sentences(text) {
  return layout(text, (ws, first, rest) => {
    const out = [];
    let line = first;
    let empty = true;
    ws.forEach((word, i) => {
      line += (empty ? "" : " ") + word;
      empty = false;
      if (i < ws.length - 1 && SENTENCE_END.test(word) && SENTENCE_START.test(ws[i + 1])) {
        out.push(line);
        line = rest;
        empty = true;
      }
    });
    out.push(line);
    return out;
  });
}

export const unwrap = (text) => reflow(text);

// Turn runs of spaces and tabs between words into one space, and runs of blank lines into one.
export function squeeze(text) {
  const out = [];
  for (const line of text.split("\n")) {
    if (isBlank(line)) {
      if (out.length > 0 && out.at(-1) === "") continue;
      out.push("");
    } else out.push(line.replace(/(?<=\S)[ \t]{2,}(?=\S)/gu, " "));
  }
  return out.join("\n");
}

// Replace typographic punctuation with ASCII, odd spaces with ordinary ones, and drop invisible
// characters (zero-width spaces, word joiners, byte order marks and soft hyphens; joiners that
// shape emoji and scripts are kept).
export function plain(text) {
  return text
    .replace(/[‘’‚‛′]/gu, "'")
    .replace(/[“”„‟″]/gu, '"')
    .replace(/[‐‑‒–—―−]/gu, "-")
    .replace(/…/gu, "...")
    .replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/gu, " ")
    .replace(/[\u200b\u2060\ufeff\u00ad]/gu, "");
}

// Turn tabs into spaces, up to the next tab stop (every size characters), so columns stay lined up.
export function expandTabs(text, size = 4) {
  return text.split("\n").map((line) => {
    let out = "";
    for (const [i, part] of line.split("\t").entries()) {
      if (i > 0) out += " ".repeat(size - (width(out) % size));
      out += part;
    }
    return out;
  }).join("\n");
}

// Turn compatibility characters into their ordinary forms (NFKC): ligatures (ﬁ → fi), full-width
// and styled letters (Ａ, 𝐁, 𝓈 → A, B, s), superscripts and circled numbers (², ① → 2, 1) and the like.
export const compatible = (text) => text.normalize("NFKC");

// accents and other diacritics: the combining diacritical mark blocks; Hebrew points and cantillation
// (but not maqaf, paseq, sof pasuq or nun hafukha); and Arabic vowel marks, hamza and madda above and
// below, and Quranic annotation signs
const ACCENT = new RegExp("[" + [
  "\\u0300-\\u036f\\u1ab0-\\u1aff\\u1dc0-\\u1dff\\u20d0-\\u20ff\\ufe20-\\ufe2f",
  "\\u0591-\\u05bd\\u05bf\\u05c1\\u05c2\\u05c4\\u05c5\\u05c7",
  "\\u0610-\\u061a\\u064b-\\u065f\\u0670\\u06d6-\\u06dc\\u06df-\\u06e4\\u06e7\\u06e8\\u06ea-\\u06ed\\u08ca-\\u08e1\\u08e3-\\u08ff",
].join("") + "]", "gu");

// Remove accents and other diacritics from letters (é → e, й → и, אָ → א, أَ → ا), leaving marks that
// aren't accents (Indic vowel signs, Japanese voicing marks and the like) and letters that aren't
// accented ones (ø, ß).
export const removeAccents = (text) => text.normalize("NFD").replace(ACCENT, "").normalize("NFC");

// letters that aren't accented ones in Unicode, but have one in effect, and their plain forms (two
// letter capitals in title case, for before a lower case letter; otherwise they're all capitals)
const PLAIN_LETTERS = {
  ...BASES,
  "æ": "ae", "Æ": "Ae", "œ": "oe", "Œ": "Oe", "ß": "ss", "ẞ": "Ss", "þ": "th", "Þ": "Th", "ð": "d", "Ð": "D",
  "ı": "i", "ĳ": "ij", "Ĳ": "IJ", "\u0671": "\u0627",
};

// Remove accents as above, and also turn letters with strokes, hooks, descenders and the like into
// the letter without (ł → l, ø → o, ғ → г), and a few others into plain letters (æ → ae, ß → ss, ٱ → ا),
// with capitals becoming Ae before a lower case letter (Æther → Aether) and otherwise AE (ÆTHER → AETHER),
// except Ĳ, which is always IJ (as in Dutch: IJssel).
export const removeAllAccents = (text) =>
  removeAccents(removeAccents(text).replace(/\p{L}/gu, (c, at, all) => {
    const plain = PLAIN_LETTERS[c] ?? c;
    if (plain.length < 2 || !/\p{Lu}/u.test(c)) return plain;
    return /^\p{Ll}/u.test(all.slice(at + c.length)) ? plain : plain.toUpperCase();
  }));

// a word for title case: letters, marks and digits, with apostrophes inside
const WORD = /[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu;
const capitalise = (word) => {
  const [first, ...rest] = word;
  return first.toUpperCase() + rest.join("");
};

export const upper = (text) => text.toUpperCase();
export const lower = (text) => text.toLowerCase();

// Capitalise the first letter of every word and lower-case the rest.
export const title = (text) => text.replace(WORD, (word) => capitalise(word.toLowerCase()));

// Lower-case everything but the first letter of each sentence (after . ! or ? and a space, at the
// start of a line after a blank line, or at the start) and the word I.
export function sentence(text) {
  return text.toLowerCase()
    .replace(/(^|[.!?]["'”’)\]]*\s+|\n\s*\n\s*)(\P{L}*?)(\p{L})/gu, (_, before, between, letter) => before + between + letter.toUpperCase())
    .replace(/(?<![\p{L}\p{M}\p{N}])i(?=['’]|(?![\p{L}\p{M}\p{N}]|\.\p{L}))/gu, "I");
}

// Counts of characters (as displayed, so an emoji is one), words, lines and paragraphs.
export function counts(text) {
  const words = new Intl.Segmenter(undefined, { granularity: "word" });
  const lines = text === "" ? [] : text.split("\n");
  return {
    characters: width(text),
    words: [...words.segment(text)].filter((s) => s.isWordLike).length,
    lines: lines.length,
    paragraphs: lines.filter((line, i) => !isBlank(line) && (i === 0 || isBlank(lines[i - 1]))).length,
  };
}
