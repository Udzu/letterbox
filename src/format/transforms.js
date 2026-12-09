// The Format page's transformations: for each, the character that looks like each character upside

import { MIRRORS } from "./forms.js";
// down, mirrored, or turned a quarter left (anticlockwise) or right (clockwise). Some are sequences of
// characters, for those with no single one (sideways f as ⌙⌙).

// the forms, from the Letter games section of the Compose key collection at https://github.com/Udzu/xcompose
// (but the turned and reversed capitals Ɐ Ɔ Ǝ Ⅎ ⅁ Ʌ rather than their Lisu lookalikes), plus ꩜ for @ (rotated left, @ stays @) ⌐ ⌙ for ¬, ヲ for £, ᖹ for µ, and some quotes and ∓
const BASE = {
  upsideDown: {"A": "Ɐ", "B": "ꓭ", "C": "Ɔ", "D": "ꓷ", "E": "Ǝ", "F": "Ⅎ", "G": "⅁", "H": "H", "I": "I", "J": "ꓩ", "K": "ꓘ", "L": "ꓶ", "M": "ꟽ", "N": "N", "O": "O", "P": "Ԁ", "Q": "Ꝺ", "R": "ꓤ", "S": "S", "T": "ꓕ", "U": "ꓵ", "V": "Ʌ", "W": "𐤵", "X": "X", "Y": "⅄", "Z": "Z", "a": "ɐ", "b": "q", "c": "ɔ", "d": "p", "e": "ǝ", "f": "ɟ", "g": "ᵷ", "h": "ɥ", "i": "ᴉ", "j": "ſ̣", "k": "ʞ", "l": "ꞁ", "m": "ɯ", "n": "u", "o": "o", "p": "d", "q": "b", "r": "ɹ", "s": "s", "t": "ʇ", "u": "n", "v": "ʌ", "w": "ʍ", "x": "x", "y": "ʎ", "z": "z", "æ": "ᴂ", "œ": "ᴔ", "0": "0", "1": "⇂", "2": "↊", "3": "↋", "4": "߈", "5": "5", "6": "9", "7": "𝘓", "8": "8", "9": "6", ".": "˙", ",": "‘", "!": "¡", "?": "¿", "'": ",", "\"": "„", "&": "⅋", "_": "‾", ";": "⸵", "†": "⸸", "°": "₀", "^": "˯", "@": "꩜", "¬": "⌙", "£": "ヲ", "„": "“", "⹂": "”", "∓": "±", "µ": "ᖹ"},
  mirrored: {"A": "A", "B": "ꓭ", "C": "Ɔ", "D": "ꓷ", "E": "Ǝ", "F": "ᖷ", "G": "ᘐ", "H": "H", "I": "I", "J": "ᒐ", "K": "ꓘ", "L": "⅃", "M": "M", "N": "И", "O": "O", "P": "ꟼ", "Q": "⌕", "R": "Я", "S": "Ƨ", "T": "T", "U": "U", "V": "V", "W": "W", "X": "X", "Y": "Y", "Z": "S", "a": "ɒ", "b": "d", "c": "ↄ", "d": "b", "e": "ɘ", "f": "ʇ", "g": "ϱ", "h": "ᖹ", "i": "i", "j": "ɩ̇", "k": "ʞ", "l": "l", "m": "m", "n": "n", "o": "o", "p": "q", "q": "p", "r": "ר", "s": "ƨ", "t": "ɟ", "u": "u", "v": "v", "w": "w", "x": "x", "y": "ჸ", "z": "s", "0": "0", "1": "⨡", "2": "Ϛ̲", "3": "Ɛ", "4": "𖺃", "5": "ट", "6": "∂", "7": "ߖ", "8": "8", "9": "የ", ",": "⹁", ";": "⁏", "~": "∽", "?": "⸮", "%": "ₒ\\ᵒ", "@": "꩜", "¬": "⌐", "”": "“", "⹂": "„"},
  rotatedLeft: {"A": "ᗉ", "B": "ߘ", "C": "𝈱", "D": "ᗝ", "E": "⧢", "F": "𝈯", "G": "ᘎ", "H": "ェ", "I": "ꟷ", "J": "ᓓ", "K": "𝈎", "L": "ᒧ", "M": "ᓬ", "N": "Z", "O": "⬭", "P": "𝈟", "Q": "℺", "R": "∝", "S": "ഗ", "T": "⊢", "U": "⊃", "V": "𝈷", "W": "ᕒ", "X": "⋊", "Y": "𝈠", "Z": "N", "a": "σ", "b": "ᓄ", "c": "ߎ", "d": "ᓀ", "e": "ω", "f": "⌙⌙", "g": "თ", "h": "𝈦", "i": "·–", "j": "·¬", "k": " ͟⌵͟", "l": "ᓗ", "m": "ε", "n": "c", "o": "ᴑ", "p": "؎", "q": "ᓂ", "r": "ட", "s": "ᔥ", "t": "⟝", "u": "ᴝ", "v": ">", "w": "ᴟ", "x": "×", "y": "⋋", "z": "ɴ", "ø": "ᴓ", "ü": "ᴞ", "0": "⬭", "1": "⥞", "2": "വ", "3": "ന", "4": "⇃̶", "5": "।ᕄ", "6": "ᓄ", "7": "⌐", "8": "∞", "9": "ᓂ", "-": "।", "=": "॥", "~": "≀", ":": "‥", "\"": "꞊", "'": "˗", "]": "﹇", "[": "﹈", ")": "︵", "(": "︶", "}": "︷", "{": "︸", "^": "‹", "<": "∨", ">": "∧", "!": "– ·", "–": "।", ",": "︑", ".": " .", "|": "—", "?": "ᕆ."},
  rotatedRight: {"A": "ᗆ", "B": "ϖ", "C": "೧", "D": "ᗜ", "E": "𐊿", "F": "╖", "G": "ᘏ", "H": "ェ", "I": "ꟷ", "J": "ᓚ", "K": "⚻", "L": "⌐", "M": "ᕒ", "N": "Z", "O": "⬭", "P": "ᓀ", "Q": "Ю", "R": "フᗜ", "S": "ഗ", "T": "⊣", "U": "⊂", "V": "𝈶", "W": "ᓬ", "X": "⋉", "Y": "𝈄", "Z": "N", "a": "o̗", "b": "ᓂ", "c": "ᴒ", "d": "ᓇ", "e": "ന", "f": "¬¬", "g": "ڡ", "h": "ፓ", "i": "–·", "j": "⌙·", "k": "⌤", "l": "ᓕ", "m": "ᴟ", "n": "ᴝ", "o": "ᴑ", "p": "ᓀ", "q": "ᓄ", "r": "ﬧ", "s": "ᔥ", "t": "⟞", "u": "c", "v": "<", "w": "ɛ", "x": "×", "y": "ﻋـ", "z": "ɴ", "0": "⬭", "1": "⥛", "2": "ᘚ", "3": "ω", "4": "𝈦", "5": "Ⴐ", "6": "თ", "7": "⨼", "8": "∞", "9": "ம", "-": "।", "=": "॥", "~": "≀", ":": "‥", "\"": "꞊", "'": "˗", "[": "﹇", "]": "﹈", "(": "︵", ")": "︶", "{": "︷", "}": "︸", "^": "›", ">": "∨", "<": "∧", "!": "· –", "–": "।", ".": ". ", "|": "—", "?": "·ᕃ", "@": "꩜"},
};

// characters that look the same transformed (some only roughly), and pairs of characters that swap
const SAME = {
  upsideDown: " +-–—=×÷#%~|/\\*:$·•‡øØÞþ§ı",
  mirrored: " +-–—=×÷*#^_|:.!'\"·•†‡…°¥±∓",
  rotatedLeft: " +×*#·•@",
  rotatedRight: " +×*#·•",
};
const BRACKETS = "()[]{}<>«»‹›⟨⟩⁅⁆";
const SWAPS = {
  upsideDown: BRACKETS,
  mirrored: BRACKETS + "/\\",
  rotatedLeft: "/\\",
  rotatedRight: "/\\",
};

// better-supported alternatives (from the same collection's comments), for the forms that many fonts lack
// (iPhones among them), though they're less accurate; each is a style of its own (upsideDownSupported)
const SUPPORTED = {
  upsideDown: { M: "W", l: "|", 2: "ح", 3: "Ɛ", Q: "Ό", ";": "؛" },
  mirrored: { P: "ᑫ", 4: "ⵤ̶" },
  rotatedLeft: { C: "◡", I: "—", K: "⚺", P: "ᓇ", V: "ᐳ", Y: "⤚", h: "ک" },
  rotatedRight: { I: "—", V: "ᐸ", Y: "🝑", 4: "ⵤ̶" },
};

// For each transformation, each character (or grapheme) and its form: the forms above; then, where there
// isn't one already, the characters that look the same and the swaps; then each form turned back, so that
// transforming twice gives the original where it can (¡ → ! upside down, and ᗉ → A rotated right, as A → ᗉ
// rotated left); and for mirrored, every other character with a mirror image of its own.
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
const single = (text) => [...graphemes.segment(text)].length === 1;
const INVERSE = { upsideDown: "upsideDown", mirrored: "mirrored", rotatedLeft: "rotatedRight", rotatedRight: "rotatedLeft" };
function build(base) {
  const all = Object.fromEntries(Object.entries(base).map(([key, forms]) => [key, { ...forms }]));
  for (const [key, forms] of Object.entries(all)) {
    for (const ch of SAME[key]) forms[ch] ??= ch;
    for (let i = 0; i < SWAPS[key].length; i += 2) {
      forms[SWAPS[key][i]] ??= SWAPS[key][i + 1];
      forms[SWAPS[key][i + 1]] ??= SWAPS[key][i];
    }
  }
  for (const [key, inverse] of Object.entries(INVERSE)) {
    // (letters first, as integer-like keys like "0" come first in an object: ⬭ turns back to O, not 0)
    const entries = Object.entries(base[key]).sort(([a], [b]) => /[0-9]/.test(a) - /[0-9]/.test(b));
    for (const [ch, form] of entries) {
      if (single(form)) all[inverse][form] ??= ch;
    }
  }
  // (Unicode's mirror images last, so that the forms above turn back as they came: ∽ → ~, not ∼)
  for (const [ch, mirror] of Object.entries(MIRRORS)) all.mirrored[ch] ??= mirror;
  return all;
}
const supported = build(Object.fromEntries(Object.entries(BASE).map(([key, forms]) => [key, { ...forms, ...SUPPORTED[key] }])));
// Accented letters, upside down and mirrored: the letter's form with each of its accents' forms (é → ǝ̗
// upside down, ò → ó mirrored), as transformed accents above, each with its form, and turned back: those above
// go below upside down (the cedilla becomes a small s above, and the comma below a turned comma); acute and grave swap when mirrored, and the others there look the same.
const ACCENT_PAIRS = {
  upsideDown: "\u0301\u0317\u0300\u0316\u0302\u032c\u0304\u0331\u0308\u0324\u0303\u0330\u030c\u032d\u030a\u0325\u0307\u0323\u0306\u032f\u0327\u1de4\u0326\u0312",
  mirrored: "\u0301\u0300\u0317\u0316",
};
const ACCENT_SAME = { upsideDown: "", mirrored: "\u0302\u0304\u0308\u030c\u030a\u0307\u0306\u032c\u0331\u0324\u032d\u0325\u0323\u032f" };
const ACCENTS = Object.fromEntries(Object.entries(ACCENT_PAIRS).map(([key, pairs]) => {
  const forms = Object.fromEntries([...ACCENT_SAME[key]].map((mark) => [mark, mark]));
  for (let i = 0; i < pairs.length; i += 2) [forms[pairs[i]], forms[pairs[i + 1]]] = [pairs[i + 1], pairs[i]];
  return [key, forms];
}));
export const TRANSFORM_ACCENTS = { ...ACCENTS, ...Object.fromEntries(Object.entries(ACCENTS).map(([key, forms]) => [`${key}Supported`, forms])) };

export const TRANSFORM_FORMS = {
  ...build(BASE),
  ...Object.fromEntries(Object.entries(supported).map(([key, forms]) => [`${key}Supported`, forms])),
};
