// The Format page's conversions: text in a Unicode style (superscript, small capitals and so on).

import { FORMS as STYLE_FORMS, NUMBERS } from "./forms.js";
import { TRANSFORM_ACCENTS, TRANSFORM_FORMS } from "./transforms.js";
import { braille, morse } from "./codes.js";

// Plain: each form in the styles (not the transformations) back to its character, and the numbers back to
// their digits; where a form stands for more than one character (⁻ for - and −, ㉠ for ᄀ and ㄱ), the one
// people type (ASCII first, then the Hangul compatibility jamo).
const typed = (ch) => (ch < "\x80" ? 0 : ch >= "\u3131" && ch <= "\u318e" ? 1 : 2);
const PLAIN = {};
for (const forms of [...Object.values(STYLE_FORMS), ...Object.values(NUMBERS)]) {
  for (const [ch, form] of Object.entries(forms)) {
    if (form !== ch && (PLAIN[form] === undefined || typed(ch) < typed(PLAIN[form]))) PLAIN[form] = ch;
  }
}

export const FORMS = { ...STYLE_FORMS, ...TRANSFORM_FORMS, plain: PLAIN };

// what each style converts (the rest stay as they are without counting as missing), and what those are called
const ALL = { needs: /\S/u, unit: "character" };
const ALPHANUMERIC = { needs: /[\p{L}\p{Nd}]/u, unit: "letter or digit" };

// the letter forms, each with a key (its forms in FORMS), a name and what a character in it is called
export const LETTER_FORMS = [
  { key: "superscript", name: "Superscript", noun: "superscript", ...ALL },
  { key: "subscript", name: "Subscript", noun: "subscript", ...ALL },
  // (as in typeset small capitals, capitals, digits and punctuation stay as they are)
  { key: "smallCapitals", name: "Small capitals", noun: "small capital", needs: /\p{Ll}/u, unit: "lower-case letter" },
];

// the other styles: full-width, Braille (uncontracted Unified English Braille), Morse code, and plain, which turns the other styles' forms back into ordinary characters
// (so nothing is missing in it)
export const OTHER = [
  { key: "fullWidth", name: "Full-width", noun: "full-width", ...ALL },
  { key: "braille", name: "Braille", noun: "Braille", ...ALL },
  { key: "morse", name: "Morse code", noun: "Morse code", ...ALL },
  { key: "plain", name: "Plain", noun: "plain", needs: /(?!)/u, unit: "character",
    title: "Turn text in the other styles back into ordinary characters (𝐛𝐨𝐥𝐝 → bold, ⑫ → 12), though not transformed text, Braille or Morse code" },
];

// the mathematical fonts, and whether each comes in bold and italic (and plain: serif doesn't, being
// ordinary text); each style's key is the font's, with Bold and Italic added (sansBoldItalic)
export const MATHS = [
  { key: "serif", name: "Serif", bold: true, italic: true, plain: false },
  { key: "sans", name: "Sans-serif", bold: true, italic: true },
  { key: "script", name: "Script", bold: true },
  { key: "fraktur", name: "Fraktur", bold: true },
  { key: "doubleStruck", name: "Double-struck" },
  { key: "monospace", name: "Monospace" },
];
const FONT = Object.fromEntries(MATHS.map((font) => [font.key, font]));

// The key of a mathematical style: the font, bold and/or italic if it has them (and bold for plain
// serif, which it doesn't have).
export function mathsKey(font, bold, italic) {
  const { bold: hasBold = false, italic: hasItalic = false, plain = true } = FONT[font];
  bold &&= hasBold;
  italic &&= hasItalic;
  if (!plain && !bold && !italic) bold = true;
  return `${font}${bold ? "Bold" : ""}${italic ? "Italic" : ""}`;
}

// the enclosed shapes, and whether each comes in negative (white on black), and has numbers
export const ENCLOSED = [
  { key: "circled", name: "Circled", negative: true },
  { key: "squared", name: "Squared", negative: true },
  { key: "parenthesized", name: "Parenthesized" },
];
const SHAPE = Object.fromEntries(ENCLOSED.map((shape) => [shape.key, shape]));

// The key of an enclosed style: the shape, negative if it has it (circledNegative).
export const enclosedKey = (shape, negative) => `${shape}${negative && SHAPE[shape].negative ? "Negative" : ""}`;

// whether an enclosed style has numbers of more than one digit
export const hasNumbers = (key) => Object.keys(NUMBERS[key] ?? {}).length > 0;

// the transformations, which change the layout as well as the characters: upside down (the lines and the
// characters in them in reverse order), mirrored (the characters in reverse order), and rotated (each line
// a column)
export const TRANSFORMS = [
  { key: "upsideDown", name: "Upside down", noun: "upside-down" },
  { key: "mirrored", name: "Mirrored", noun: "mirrored" },
  { key: "rotatedLeft", name: "Rotated left", noun: "rotated" },
  { key: "rotatedRight", name: "Rotated right", noun: "rotated" },
];

// The key of a transformation: with Supported added for its better-supported characters (upsideDownSupported).
export const transformKey = (key, supported) => `${key}${supported ? "Supported" : ""}`;
const untransformed = (key) => key.replace(/Supported$/, "");

export const STYLE = Object.fromEntries([...LETTER_FORMS, ...OTHER].map((style) => [style.key, style]));
for (const style of TRANSFORMS) {
  for (const key of [style.key, transformKey(style.key, true)]) STYLE[key] = { ...style, key, ...ALL };
}
for (const { key: shape, name, negative } of ENCLOSED) {
  for (const key of negative ? [shape, enclosedKey(shape, true)] : [shape]) {
    STYLE[key] = { key, noun: `${key.endsWith("Negative") ? "negative " : ""}${name.toLowerCase()}`, ...ALPHANUMERIC };
  }
}
for (const { key: font, name, bold: hasBold, italic: hasItalic } of MATHS) {
  for (const bold of hasBold ? [false, true] : [false]) {
    for (const italic of hasItalic ? [false, true] : [false]) {
      const key = mathsKey(font, bold, italic);
      STYLE[key] ??= { key, noun: `${name.toLowerCase()}${key.includes("Bold") ? " bold" : ""}${italic ? " italic" : ""}`, ...ALPHANUMERIC };
    }
  }
}

// The basic letters and digits (A–Z, a–z, 0–9) that a style should convert but has no form for, as a
// string; and those characters described: a range missing all but one or two as the range "apart from"
// those ("a–z (apart from d)"), and other runs as ranges ("A–Z, b–d, f or q").
const BLOCKS = ["ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz", "0123456789"];
// (Braille and Morse code have all of them)
export const gaps = (key) => [...BLOCKS.join("")].filter((ch) => STYLE[key].needs.test(ch) && FORMS[key] && FORMS[key][ch] === undefined).join("");
export function describeGaps(chars) {
  const list = [];
  for (const block of BLOCKS) {
    const missing = [...block].filter((ch) => chars.includes(ch)).join("");
    const kept = [...block].filter((ch) => !chars.includes(ch));
    if (missing.length > 2 && kept.length <= 2) {
      list.push(`${block[0]}–${block.at(-1)}${kept.length ? ` (apart from ${kept.join(" and ")})` : ""}`);
      continue;
    }
    for (let i = 0; i < missing.length; ) {
      let j = i + 1;
      while (j < missing.length && missing.charCodeAt(j) === missing.charCodeAt(j - 1) + 1) j++;
      if (j - i >= 3) list.push(`${missing[i]}–${missing[j - 1]}`);
      else list.push(...missing.slice(i, j));
      i = j;
    }
  }
  return list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} or ${list.at(-1)}`;
}

// The text in a style, as a list of [text, ok] runs: each character becomes its form in the style, and
// those that have none stay as they are, in runs with ok false if the style should convert them.
// In the styles with numbers of their own (⑫), each number (a run of digits) is split into pieces, each a
// digit or a number with a form, given by pieces (from the number's id, its position and digits, to the
// pieces' lengths); and by default, with wholeNumbers, the whole number if it has a form (12 → ⑫), else
// its digits (2027 → ②⓪②⑦). Each piece is a run of its own, with a third item: { id, digits, pieces, at
// (the piece's index), left, right (whether a lone digit can join the digit on that side) }.
export function convert(text, key, { wholeNumbers = true, pieces = new Map(), braille: brailleOptions } = {}) {
  if (key === "braille") return braille(text, brailleOptions);
  if (key === "morse") return morse(text);
  const forms = FORMS[key];
  const numbers = NUMBERS[key] ?? {};
  const { needs } = STYLE[key];
  const runs = [];
  const push = (out, ok) => {
    if (runs.length > 0 && runs.at(-1)[1] === ok && runs.at(-1).length === 2) runs.at(-1)[0] += out;
    else runs.push([out, ok]);
  };
  for (const { 0: part, index } of text.matchAll(/[0-9]+|[\s\S]/gu)) {
    if (/[0-9]/.test(part) && hasNumbers(key)) {
      const id = `${index}:${part}`;
      const lengths = pieces.get(id) ?? (wholeNumbers && numbers[part] !== undefined ? [part.length] : [...part].map(() => 1));
      const joins = (from, to) => from >= 0 && to < part.length && numbers[part.slice(from, to + 1)] !== undefined;
      let from = 0;
      for (const [at, length] of lengths.entries()) {
        const digits = part.slice(from, from + length);
        const lone = length === 1;
        runs.push([lone ? forms[digits] : numbers[digits], true, { id, digits: part, pieces: lengths, at, left: lone && joins(from - 1, from), right: lone && joins(from, from + 1) }]);
        from += length;
      }
      continue;
    }
    for (const ch of part) {
      const form = forms[ch];
      push(form ?? ch, form !== undefined || !needs.test(ch));
    }
  }
  return runs;
}

// The pieces of a number with one split into its digits, or a lone digit joined to the one on its left
// or right (splitting the piece that one was in).
export function splitPiece(lengths, at) {
  return lengths.flatMap((length, i) => (i === at ? Array(length).fill(1) : [length]));
}
export function joinPiece(lengths, at, side) {
  const start = lengths.slice(0, at).reduce((a, b) => a + b, 0); // (the digit's position)
  const other = side === "left" ? start - 1 : start + 1;
  const singles = [];
  let position = 0;
  for (const length of lengths) {
    // (split the piece with the other digit in it)
    if (position <= other && other < position + length) singles.push(...Array(length).fill(1));
    else singles.push(length);
    position += length;
  }
  // (then join the two digits, now lone pieces)
  const first = Math.min(start, other);
  const result = [];
  position = 0;
  for (let i = 0; i < singles.length; i++) {
    if (position === first) {
      result.push(2);
      position += 2;
      i++;
    } else {
      result.push(singles[i]);
      position += singles[i];
    }
  }
  return result;
}

// A transformation of the text, as a list of lines, each a list of [form, ok] cells, one for each
// character (grapheme) of the line, with ok false for letters and digits that have no form: upside down,
// the lines and their cells in reverse order; mirrored, the cells in reverse order; rotated, as they are
// (each line a column, from the left reading upwards when rotated left, from the right reading downwards
// when rotated right).
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
export function transform(text, key) {
  const forms = FORMS[key];
  const { needs } = STYLE[key];
  const lines = text.split("\n").map((line) => [...graphemes.segment(line)].map(({ segment }) => {
    const form = forms[segment] ?? accented(segment, key);
    return [form ?? segment, form !== undefined || !needs.test(segment)];
  }));
  if (untransformed(key) === "upsideDown") return lines.reverse().map((cells) => markRightToLeft(cells.reverse()));
  if (untransformed(key) === "mirrored") return lines.map((cells) => markRightToLeft(cells.reverse()));
  return lines;
}

// An accented letter with no form of its own, upside down or mirrored: its letter's form with each accent's
// form (é → ǝ̗), composed where there's a character for that (ò → ó mirrored); none if either has no form.
// An accented i or j loses its dot first (ï → ı̤ upside down, not ᴉ̤), and turns back from its dotless form.
const DOTLESS = { upsideDown: { i: "ı", j: "ſ", ı: "i", ſ: "j" }, mirrored: { j: "ɩ", ɩ: "j" } };
function accented(segment, key) {
  const accents = TRANSFORM_ACCENTS[key];
  if (!accents) return undefined;
  const [letter, ...marks] = segment.normalize("NFD");
  const form = DOTLESS[untransformed(key)][letter] ?? FORMS[key][letter];
  if (marks.length === 0 || form === undefined || !marks.every((mark) => accents[mark])) return undefined;
  return (form + marks.map((mark) => accents[mark]).join("")).normalize("NFC");
}

// A left-to-right mark after each right-to-left character (ߖ ר ح, which some forms are) that would
// otherwise be shown in the wrong place: where the next character with a direction (skipping spaces and
// punctuation) is right-to-left too, or a digit, as they'd be reordered as a right-to-left run.
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;
const directional = (ch) => /[\p{L}\p{N}]/u.test(ch) || RIGHT_TO_LEFT.test(ch);
function markRightToLeft(cells) {
  const ends = cells.map(([form]) => [...form].filter(directional));
  for (const [i, chars] of ends.entries()) {
    if (!RIGHT_TO_LEFT.test(chars.at(-1) ?? "")) continue;
    const next = ends.slice(i + 1).find((later) => later.length > 0)?.[0];
    if (next && (RIGHT_TO_LEFT.test(next) || /\p{N}/u.test(next))) cells[i][0] += "\u200e";
  }
  return cells;
}

// Rotated text as plain text, one cell to a line, the way it reads (upwards when rotated left, so last
// first), with an empty line between the text's lines.
export function rotatedText(lines, key) {
  const cells = lines.flatMap((line, i) => [...(i > 0 ? [[""]] : []), ...line]).map(([form]) => (/^\s*$/u.test(form) ? "" : form));
  return (untransformed(key) === "rotatedLeft" ? cells.reverse() : cells).join("\n");
}
