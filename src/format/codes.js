// The Format page's codes: uncontracted Unified English Braille, and Morse code. Each gives a list of
// [text, ok] runs, as convert does, with ok false for the characters it has no code for.

import { BRAILLE, CAPITALS } from "./braille.js";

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
    if (list.length > 0 && list.at(-1)[1] === ok) list.at(-1)[0] += text;
    else list.push([text, ok]);
  };
  return { list, push };
}

// Unified English Braille, uncontracted (grade 1), as liblouis's en-ueb-g1 table writes it: letters,
// digits after the number sign ⠼ (which lasts through . and ,; a letter a–j after it has ⠰ first), the
// capital sign ⠠, ⠠⠠ for two or more capitals (ended by ⠠⠄ if a small letter follows), ⠠⠠⠠ for three or
// more words in capitals (ended by ⠠⠄), and the symbols in BRAILLE. Spaces are blank cells ⠀, and line breaks stay as they are.
export function braille(text) {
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
    const inPassage = passage.has(t);
    if (passage.get(t) === "first") push(CAPITAL_PASSAGE, true);
    let numeric = false;
    for (const [i, ch] of chars.entries()) {
      const at = offset + i;
      const before = chars[i - 1] ?? "";
      const after = chars[i + 1] ?? "";
      if (/[0-9]/.test(ch)) {
        push((numeric ? "" : NUMBER) + DIGITS[ch], true);
        numeric = true;
      } else if (numeric && (ch === "." || ch === ",")) {
        push(BRAILLE[ch], true);
      } else if (isLetter(ch)) {
        const lower = ch.toLowerCase();
        const cells = letterCells(lower.length === 1 ? lower : ch);
        if (cells === undefined) {
          push(ch, false);
          numeric = false;
          continue;
        }
        let prefix = numeric && !isUpper(ch) && "⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚".includes(cells[0]) ? GRADE_1 : "";
        let suffix = "";
        let body = cells;
        if (isUpper(ch) && !inPassage) {
          // (the capitals in a row, in this run of letters)
          let first = i;
          while (first > 0 && isUpper(chars[first - 1])) first--;
          let last = i;
          while (last + 1 < chars.length && isUpper(chars[last + 1])) last++;
          if (first === last) body = CAPITALS[ch] ?? CAPITAL + cells;
          else if (i === first) prefix += CAPITAL_WORD;
          if (first !== last && i === last && isLetter(after) && !isUpper(after)) suffix = CAPITAL_END;
        }
        push(prefix + body + suffix, true);
        numeric = false;
      } else {
        numeric = false;
        const starts = before === "" || /[([{“‘]/u.test(before); // (at the start of a word, after any brackets)
        if (ch === "’" && isLetter(before) && isLetter(after)) push(BRAILLE["'"], true);
        // (the question mark ⠦ is also the opening quotation mark, so where it could be read as one, ⠰⠦)
        else if (ch === "?") push(starts || isLetter(after) ? GRADE_1 + QUESTION : QUESTION, true);
        // (a straight double quotation mark as an opening ⠦ or closing ⠴ one, where it's clearly one or the
        // other, else the nonspecific ⠠⠶)
        else if (ch === '"') {
          const [previous, next] = [all[at - 1] ?? "", all[at + 1] ?? ""];
          const opening = (previous === "" || /\s/u.test(previous)) && next !== "";
          const closing = (next === "" || /\s/u.test(next)) && previous !== "";
          push(opening && !closing ? "⠦" : closing && !opening ? "⠴" : BRAILLE[ch], true);
        }
        else if (LOWER_SIGNS.has(ch) && isLetter(before) && isLetter(after)) push(GRADE_1 + BRAILLE[ch], true);
        else if (BRAILLE[ch] !== undefined) push(BRAILLE[ch], true);
        else push(ch, false);
      }
    }
    if (passage.get(t) === "last") push(CAPITAL_END, true);
  }
  return list;
}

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
