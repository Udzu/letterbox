// The Format page's codes: Unified English Braille (uncontracted or contracted), and Morse code. Each gives a list of
// [text, ok] runs, as convert does, with ok false for the characters it has no code for.

import { BRAILLE, CAPITALS } from "./braille.js";
import { WORD_CELLS, choose } from "./contractions.js";

const LETTERS = Object.fromEntries([..."abcdefghijklmnopqrstuvwxyz"].map((ch, i) => [ch, "⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵"[i]]));
const DIGITS = "⠚⠁⠃⠉⠙⠑⠋⠛⠓⠊"; // (0–9 as j, a–i)
const NUMBER = "⠼";
const BLANK = "⠀"; // (a space, as a blank cell)
const CAPITAL = "⠠";
const CAPITAL_WORD = "⠠⠠";
const CAPITAL_PASSAGE = "⠠⠠⠠";
const CAPITAL_END = "⠠⠄";
const GRADE_1 = "⠰"; // (for a letter a–j after a number, and a lower sign between letters)
const QUESTION = "⠦";
const LOWER_SIGNS = new Set([",", ";", ":", "!"]); // (between letters, they'd read as the groupsigns ea bb cc ff)

const isLetter = (ch) => /\p{L}/u.test(ch);
const isUpper = (ch) => /\p{Lu}/u.test(ch);
const letterCells = (ch) => LETTERS[ch] ?? (isLetter(ch) ? BRAILLE[ch] : undefined);

// Runs that join up where they can.
function runs() {
  const list = [];
  const push = (text, ok) => {
    if (text === "") return;
    if (list.length > 0 && list.at(-1).length === 2 && list.at(-1)[1] === ok) list.at(-1)[0] += text;
    else list.push([text, ok]);
  };
  return { list, push };
}

// Unified English Braille, as liblouis's en-ueb-g1 table writes it: letters, digits after the number sign
// ⠼ (which lasts through . and ,; a letter a–j after it has ⠰ first), the capital sign ⠠, ⠠⠠ for two or more
// capitals (ended by ⠠⠄ if a small letter follows), ⠠⠠⠠ for three or more words in capitals (ended by ⠠⠄),
// and the symbols in BRAILLE. Spaces are blank cells ⠀, and line breaks stay as they are.
// Contracted (grade 2), the words' letters use the contractions chosen for them (see contractions.js), with
// those forced and refused by clicking (by their ids: position in the text, length and cells). Then each
// contraction is a run of its own, with a third item { braille: id, letters }, as is each letter that could
// be part of one, with { braille: null, options: [{ id, start, end, letters }] } (the contractions it could be
// part of, by position in the text, and the letters each stands for).
export function braille(text, { contracted = false, forced = new Set(), refused = new Set() } = {}) {
  const { list, push } = runs();
  const normalized = text.normalize("NFC");
  const all = [...normalized]; // (the characters, for the context of quotation marks)
  const tokens = normalized.split(/(\s+)/u);
  // the words in a passage of capitals: three or more words in capitals in a row (not counting those
  // without letters, like numbers)
  const words = tokens.map((token, i) => ({ i, chars: [...token] })).filter(({ chars }) => chars.some(isLetter));
  const capitalWord = ({ chars }) => !chars.some((ch) => isLetter(ch) && !isUpper(ch));
  const passage = new Map(); // (the index of each word in a passage → whether it's the first, last or neither)
  for (let start = 0; start < words.length; ) {
    let end = start;
    while (end < words.length && capitalWord(words[end])) end++;
    if (end - start >= 3) {
      for (let w = start; w < end; w++) passage.set(words[w].i, w === start ? "first" : w === end - 1 ? "last" : "");
    }
    start = Math.max(end, start + 1);
  }

  let offset = 0; // (the position of each token in all)
  for (const [t, token] of tokens.entries()) {
    const chars = [...token];
    offset += t > 0 ? [...tokens[t - 1]].length : 0;
    if (t % 2 === 1 || token === "") {
      push(token.replace(/[^\S\n]/gu, BLANK), true);
      continue;
    }
    // (contracted, a word with punctuation but only lower cells could be misread, so it's written without
    // its lower wordsigns, or failing that any lower contractions)
    let out = word(chars, offset, t, 0);
    if (contracted && out.lower && chars.some((ch) => !isLetter(ch)) && !out.runs.some(([text, ok]) => ok && hasTop(text))) {
      out = word(chars, offset, t, 1);
      if (out.lower && !out.runs.some(([text, ok]) => ok && hasTop(text))) out = word(chars, offset, t, 2);
    }
    for (const run of out.runs) {
      if (run.length === 3) list.push(run);
      else push(...run);
    }
  }
  return list;

  // A word's runs, and whether it uses a lower contraction (leaving out lower wordsigns at level 1, and all
  // lower contractions at level 2).
  function word(chars, offset, t, level) {
    const local = [];
    const add = (text, ok, details) => {
      if (text === "") return;
      if (details) local.push([text, ok, details]);
      else if (local.length > 0 && local.at(-1).length === 2 && local.at(-1)[1] === ok) local.at(-1)[0] += text;
      else local.push([text, ok]);
    };
    const plan = contracted ? contract(chars, offset, level) : new Map();
    const inPassage = passage.has(t);
    if (passage.get(t) === "first") add(CAPITAL_PASSAGE, true);
    let numeric = false;
    let lower = false;
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const at = offset + i;
      const before = chars[i - 1] ?? "";
      const after = chars[i + 1] ?? "";
      if (/[0-9]/.test(ch)) {
        add((numeric ? "" : NUMBER) + DIGITS[ch], true);
        numeric = true;
      } else if (numeric && (ch === "." || ch === ",")) {
        add(BRAILLE[ch], true);
      } else if (isLetter(ch)) {
        const piece = plan.get(i);
        const length = piece?.length ?? 1;
        const lowerCh = ch.toLowerCase();
        const cells = piece?.cells ?? letterCells(lowerCh.length === 1 ? lowerCh : ch);
        if (cells === undefined) {
          add(ch, false);
          numeric = false;
          continue;
        }
        let prefix = piece?.indicator ?? "";
        if (numeric && !isUpper(ch) && "⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚".includes(cells[0])) prefix += GRADE_1;
        let suffix = "";
        let body = cells;
        const end = i + length - 1; // (the last letter)
        if (isUpper(ch) && !inPassage) {
          // (the capitals in a row, in this run of letters)
          let first = i;
          while (first > 0 && isUpper(chars[first - 1])) first--;
          let last = i;
          while (last + 1 < chars.length && isUpper(chars[last + 1])) last++;
          if (first === last) body = (length === 1 && CAPITALS[ch]) || CAPITAL + cells;
          else if (i === first) prefix += CAPITAL_WORD;
        }
        if (isUpper(chars[end]) && !inPassage) {
          let first = end;
          while (first > 0 && isUpper(chars[first - 1])) first--;
          const next = chars[end + 1] ?? "";
          if (first !== end && isLetter(next) && !isUpper(next)) suffix = CAPITAL_END;
        }
        add(prefix + body + suffix, true, piece?.details);
        if (piece?.lower) lower = true;
        numeric = false;
        i = end;
      } else {
        numeric = false;
        const starts = before === "" || /[([{“‘]/u.test(before); // (at the start of a word, after any brackets)
        if (ch === "’" && isLetter(before) && isLetter(after)) add(BRAILLE["'"], true);
        // (the question mark ⠦ is also the opening quotation mark, so where it could be read as one, ⠰⠦)
        else if (ch === "?") add(starts || isLetter(after) ? GRADE_1 + QUESTION : QUESTION, true);
        // (a straight double quotation mark as an opening ⠦ or closing ⠴ one, where it's clearly one or the
        // other, else the nonspecific ⠠⠶: as liblouis's grade 2 table does, which its grade 1 table doesn't
        // quite, using ⠠⠶ inside brackets and before punctuation)
        else if (ch === '"') {
          const [previous, next] = [all[at - 1] ?? "", all[at + 1] ?? ""];
          const opening = /^$|[\s([{]/u.test(previous) && next !== "";
          const closing = /^$|[\s.,;:!?)\]}…]/u.test(next) && previous !== "";
          add(opening && !closing ? "⠦" : closing && !opening ? "⠴" : BRAILLE[ch], true);
        }
        else if (LOWER_SIGNS.has(ch) && isLetter(before) && isLetter(after)) add(GRADE_1 + BRAILLE[ch], true);
        else if (BRAILLE[ch] !== undefined) add(BRAILLE[ch], true);
        else add(ch, false);
      }
    }
    if (passage.get(t) === "last") add(CAPITAL_END, true);
    return { runs: local, lower };
  }

  // The contracted pieces of a word's runs of letters (a–z), by the position of their first letter: each a
  // contraction or a letter, with its cells, details for clicking, and any grade 1 indicator ⠰ before it.
  function contract(chars, offset, level) {
    const plan = new Map();
    const token = chars.join("");
    for (const { 0: letters, index } of token.matchAll(/[A-Za-z]+/g)) {
      const first = [...token.slice(0, index)].length; // (as a position in chars)
      const n = letters.length;
      const before = chars[first - 1] ?? "";
      const rest = chars.slice(first + n).join("");
      if (isLetter(before) || /^\p{L}/u.test(rest)) continue; // (letters with accents and the like aren't contracted)
      const alone = standsAlone(before, rest) && !(/['’]/u.test(before) && isLetter(chars[first - 2] ?? ""));
      const word = letters.toLowerCase();
      const runAt = offset + first;
      const relative = (ids) => [...ids].flatMap((id) => {
        const [position, length, cells] = id.split(":");
        return +position >= runAt && +position < runAt + n ? [`${+position - runAt}:${length}:${cells}`] : [];
      });
      const skip = (c) => !caseFits(letters.slice(c.start, c.start + c.length), letters, c.start) ||
        (level >= 1 && c.entry.lower && c.entry.kind === "word") || (level >= 2 && c.entry.lower);
      let { chosen, all: possible, id } = choose(word, alone, { forced: relative(forced), refused: new Set(relative(refused)), skip, alone: standsAlone(before, rest, true) });
      const cellsOf = (list) => {
        let text = "";
        for (let i = 0; i < n; ) {
          const c = list.find((c) => c.start === i);
          text += c ? c.entry.cells : LETTERS[word[i]];
          i += c ? c.length : 1;
        }
        return text;
      };
      // (a word standing alone mustn't look like another word's contraction: if it does, it's written in
      // letters, and if those look like one too, with the grade 1 indicator ⠰ first: b, ab)
      let indicator = "";
      if (alone) {
        if (chosen.length > 0 && WORD_CELLS.has(cellsOf(chosen)) && WORD_CELLS.get(cellsOf(chosen)) !== word) chosen = [];
        if (WORD_CELLS.has(cellsOf(chosen)) && WORD_CELLS.get(cellsOf(chosen)) !== word) indicator = GRADE_1;
      }
      const absolute = (c) => `${runAt + c.start}:${c.length}:${c.entry.cells}`;
      for (let i = 0; i < n; ) {
        const c = chosen.find((c) => c.start === i);
        if (c) {
          plan.set(first + i, { length: c.length, cells: c.entry.cells, lower: c.entry.lower, details: { braille: absolute(c), letters: letters.slice(c.start, c.start + c.length) } });
          i += c.length;
        } else {
          const options = possible.filter((o) => o.start <= i && i < o.start + o.length && !chosen.includes(o))
            .map((o) => ({ id: absolute(o), start: runAt + o.start, end: runAt + o.start + o.length, letters: letters.slice(o.start, o.start + o.length) }));
          plan.set(first + i, { length: 1, cells: LETTERS[word[i]], details: options.length > 0 ? { braille: null, options } : undefined });
          i++;
        }
      }
      if (indicator) plan.get(first).indicator = indicator;
    }
    return plan;
  }
}

// Whether a word stands alone: with nothing but certain punctuation before and after it (the endings 's 'd
// 'll 're 've 't 'm allowed after it).
function standsAlone(before, rest) {
  if (!(before === "" || /[\s([{“‘"'\-–—/]/u.test(before))) return false;
  const after = rest.replace(/^['’](s|d|ll|re|ve|t|m)(?![\p{L}\p{N}])/iu, "");
  return after === "" || (/^[\s.,;:!?)\]}”’"'\-–—…/]/u.test(after) && !/^['’]\p{L}/u.test(after));
}

// Whether a contraction's letters can be contracted, with their case: all small letters, all capitals,
// or a capital (on its own) then small letters.
function caseFits(part, letters, start) {
  if (part === part.toLowerCase() || part === part.toUpperCase()) return true;
  const capitalAlone = !isUpper(letters[start + 1] ?? "") && !isUpper(letters[start - 1] ?? "");
  return isUpper(part[0]) && part.slice(1) === part.slice(1).toLowerCase() && capitalAlone;
}

// Whether braille has a cell with a top dot (1 or 4).
const hasTop = (text) => [...text].some((c) => c >= "\u2800" && c <= "\u283f" && (c.charCodeAt(0) - 0x2800) & 0b1001);

// International Morse code (ITU-R M.1677), with the usual codes for ! & ; _ $ and for letters with
// accents, in upper case (the code has no case).
const DOT = "·";
const DASH = "−";
const MORSE = {
  A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..", J: ".---", K: "-.-",
  L: ".-..", M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-",
  W: ".--", X: "-..-", Y: "-.--", Z: "--..",
  0: "-----", 1: ".----", 2: "..---", 3: "...--", 4: "....-", 5: ".....", 6: "-....", 7: "--...", 8: "---..", 9: "----.",
  ".": ".-.-.-", ",": "--..--", ":": "---...", "?": "..--..", "'": ".----.", "’": ".----.", "-": "-....-", "/": "-..-.",
  "(": "-.--.", ")": "-.--.-", '"': ".-..-.", "“": ".-..-.", "”": ".-..-.", "=": "-...-", "+": ".-.-.", "×": "-..-",
  "@": ".--.-.", "!": "-.-.--", "&": ".-...", ";": "-.-.-.", _: "..--.-", $: "...-..-",
  À: ".--.-", Å: ".--.-", Ä: ".-.-", Æ: ".-.-", Ą: ".-.-", Ć: "-.-..", Ĉ: "-.-..", Ç: "-.-..", Đ: "..-..", É: "..-..",
  Ę: "..-..", Ð: "..--.", È: ".-..-", Ł: ".-..-", Ĝ: "--.-.", Ĥ: "----", Š: "----", Ĵ: ".---.", Ń: "--.--", Ñ: "--.--",
  Ó: "---.", Ö: "---.", Ø: "---.", Ś: "...-...", Ŝ: "...-.", Þ: ".--..", Ü: "..--", Ŭ: "..--", Ź: "--..-.", Ż: "--..-",
};
export const MORSE_CODES = Object.fromEntries(Object.entries(MORSE).map(([ch, code]) => [ch, code.replaceAll(".", DOT).replaceAll("-", DASH)]));

// Morse code: each character's code, with a space between letters and a / between words (line breaks
// staying as they are).
export function morse(text) {
  const { list, push } = runs();
  const tokens = text.normalize("NFC").split(/(\s+)/u);
  for (const [t, token] of tokens.entries()) {
    if (t % 2 === 1) {
      // (spaces at the start or end of the text stay as they are)
      const between = tokens[t - 1] !== "" && tokens[t + 1] !== "";
      push(token.includes("\n") ? token.replace(/[^\n]/g, "") : between ? " / " : token, true);
      continue;
    }
    for (const [i, ch] of [...token].entries()) {
      if (i > 0) push(" ", true);
      const code = MORSE_CODES[ch.toUpperCase()];
      push(code ?? ch, code !== undefined);
    }
  }
  return list;
}
