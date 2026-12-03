// The Cleanup page's text transformations: each takes a string (lines separated by \n) and returns
// the cleaned-up string.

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

// Split the lines into paragraphs, separated by blank lines or starting with a list marker.
function paragraphs(lines) {
  const out = []; // each a list of lines, or null for a blank line
  let current = null;
  for (const line of lines) {
    if (isBlank(line)) {
      current = null;
      out.push(null);
    } else if (current === null || MARKER.test(line.slice(indentOf(line).length))) {
      current = [line];
      out.push(current);
    } else current.push(line);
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

// Rewrap each paragraph to the given width (in characters), keeping its indent and any list marker,
// with later lines indented to the second line's indent (or to line up after the marker). Words longer
// than the width get a line of their own. With a width of Infinity, this joins each paragraph into one line.
export function reflow(text, maxWidth = Infinity) {
  const out = [];
  for (const para of paragraphs(text.split("\n"))) {
    if (para === null) {
      out.push("");
      continue;
    }
    const indent = indentOf(para[0]);
    const marker = para[0].slice(indent.length).match(MARKER);
    const first = indent + (marker ? marker[1] + " " : "");
    const rest = marker ? indent + " ".repeat(width(marker[1]) + 1) : para.length > 1 ? indentOf(para[1]) : indent;
    const ws = words([para[0].slice(indent.length + (marker ? marker[0].length : 0)), ...para.slice(1)]);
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
  }
  return out.join("\n");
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
    .replace(/[  -   　]/gu, " ")
    .replace(/[​⁠﻿­]/gu, "");
}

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
