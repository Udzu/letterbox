// The contractions of contracted (grade 2) Unified English Braille, and the choice of which to use in a
// word. Each contraction has its letters, its cells, and where it can be used:
// - word: only as a whole word standing alone (b for but, ⠌ for still, ⠔ for in, ab for about)
// - any: anywhere in a word (⠹ for th, ⠯ for and, ⠐⠕ for one)
// - begin: at the start of a word, with more letters after it (⠆ for be, ⠒ for con, ⠲ for dis)
// - middle: with letters before and after it (⠂ for ea, ⠆ for bb)
// - after: not at the start of a word (⠬ for ing, ⠰⠎ for ness)
// Shortforms (ab for about) are words, but can also be chosen (by clicking) at the start of longer words.
// Lower contractions (⠆ ⠢ ⠶ ⠦ ⠔ ⠴ ⠂ …, without the top dots 1 and 4) are marked lower.

const LETTER_CELLS = Object.fromEntries([..."abcdefghijklmnopqrstuvwxyz"].map((ch, i) => [ch, "⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵"[i]]));
// (cells written as dot numbers, and letters for themselves: "5 d" is dot 5 then d)
const cell = (dots) => String.fromCharCode(0x2800 + [...dots].reduce((n, d) => n | (1 << (d - 1)), 0));
const cells = (spec) => spec.split(" ").map((part) => (/^[1-6]+$/.test(part) ? cell(part) : [...part].map((ch) => LETTER_CELLS[ch]).join(""))).join("");

const LIST = [];
const add = (kind, entries, extra = {}) => {
  for (const [letters, spec] of Object.entries(entries)) LIST.push({ letters, cells: cells(spec), kind, ...extra });
};

// strong contractions (words, and parts of words)
add("any", { and: "12346", for: "123456", of: "12356", the: "2346", with: "23456" });
// strong groupsigns
add("any", { ch: "16", gh: "126", sh: "146", th: "1456", wh: "156", ed: "1246", er: "12456", ou: "1256", ow: "246", st: "34", ar: "345" });
add("after", { ing: "346" });
// strong wordsigns
add("word", { child: "16", shall: "146", this: "1456", which: "156", out: "1256", still: "34" });
// lower groupsigns
add("begin", { be: "23", con: "25", dis: "256" }, { lower: true });
add("middle", { ea: "2", bb: "23", cc: "25", ff: "235", gg: "2356" }, { lower: true });
add("any", { en: "26", in: "35" }, { lower: true });
// lower wordsigns
add("word", { be: "23", enough: "26", were: "2356", his: "236", in: "35", was: "356" }, { lower: true });
// alphabetic wordsigns
add("word", {
  but: "b", can: "c", do: "d", every: "e", from: "f", go: "g", have: "h", just: "j", knowledge: "k", like: "l", more: "m",
  not: "n", people: "p", quite: "q", rather: "r", so: "s", that: "t", us: "u", very: "v", will: "w", it: "x", you: "y", as: "z",
});
// initial-letter contractions
add("any", {
  day: "5 d", ever: "5 e", father: "5 f", here: "5 h", know: "5 k", lord: "5 l", mother: "5 m", name: "5 n", one: "5 o",
  part: "5 p", question: "5 q", right: "5 r", some: "5 s", time: "5 t", under: "5 u", work: "5 w", young: "5 y",
  there: "5 2346", character: "5 16", through: "5 1456", where: "5 156", ought: "5 1256",
  upon: "45 u", word: "45 w", these: "45 2346", those: "45 1456", whose: "45 156",
  cannot: "456 c", had: "456 h", many: "456 m", spirit: "456 s", world: "456 w", their: "456 2346",
});
// final-letter groupsigns
add("after", {
  ound: "46 d", ance: "46 e", sion: "46 n", less: "46 s", ount: "46 t",
  ence: "56 e", ong: "56 g", ful: "56 l", tion: "56 n", ness: "56 s", ment: "56 t", ity: "56 y",
});
// shortforms
add("short", {
  about: "ab", above: "abv", according: "ac", across: "acr", after: "af", afternoon: "afn", afterward: "afw", again: "ag",
  against: "ag 34", almost: "alm", already: "alr", also: "al", although: "al 1456", altogether: "alt", always: "alw",
  because: "23 c", before: "23 f", behind: "23 h", below: "23 l", beneath: "23 n", beside: "23 s", between: "23 t",
  beyond: "23 y", blind: "bl", braille: "brl", children: "16 n", conceive: "25 cv", conceiving: "25 cvg", could: "cd",
  deceive: "dcv", deceiving: "dcvg", declare: "dcl", declaring: "dclg", either: "ei", first: "f 34", friend: "fr",
  good: "gd", great: "grt", herself: "h 12456 f", him: "hm", himself: "hmf", immediate: "imm", its: "xs", itself: "xf",
  letter: "lr", little: "ll", much: "m 16", must: "m 34", myself: "myf", necessary: "nec", neither: "nei",
  oneself: "5 o f", ourselves: "1256 rvs", paid: "pd", perceive: "p 12456 cv", perceiving: "p 12456 cvg",
  perhaps: "p 12456 h", quick: "qk", receive: "rcv", receiving: "rcvg", rejoice: "rjc", rejoicing: "rjcg", said: "sd",
  should: "146 d", such: "s 16", themselves: "2346 mvs", thyself: "1456 yf", today: "td", together: "tgr",
  tomorrow: "tm", tonight: "tn", would: "wd", your: "yr", yourself: "yrf", yourselves: "yrvs",
});

export const CONTRACTIONS = LIST;
const WHOLE = new Set(["word", "short"]);
// the cells of the words with contractions of their own (b, ⠌, ab, ⠐⠕ …), which a word standing alone in
// letters mustn't look like
export const WORD_CELLS = new Map();
for (const { kind, letters, cells: c } of LIST) {
  if ((WHOLE.has(kind) || (kind === "any" && letters.length >= 3)) && !WORD_CELLS.has(c)) WORD_CELLS.set(c, letters);
}

// The contractions that could be used in a word (in lower case), as { start, length, entry, usual }, with
// usual true for those used by default: whole words only standing alone, and the rest where they're allowed.
// (be is only usual where it's a syllable of its own: at the start of these, found with liblouis; con
// and dis before at least three letters, and dis not before h or k: dish, disk)
const BE = ("beatif beatit beb beca beco beda bede bedra bef bega bege begi bego begr begu beh being bela bele beli " +
  "belo bely bem beneficen benev beni benu beq bera berea beref bese besi besm beso besp bestir besto bestr beta " +
  "bethi betho beti beto betr betw bew").split(" ");
const begins = (letters, word) =>
  letters === "be" ? BE.some((stem) => word.startsWith(stem)) : word.length >= letters.length + 3 && !(letters === "dis" && /^dis[hk]/.test(word));

// (shortforms are also usual at the start of a word standing alone, before these endings: quickly, friends)
const SHORT_ENDINGS = new Set(["s", "ly", "er", "ers", "est", "ness", "d", "ed", "n"]);
export function candidates(word, alone) {
  const list = [];
  for (const entry of LIST) {
    const { letters, kind } = entry;
    for (let start = word.indexOf(letters); start >= 0; start = word.indexOf(letters, start + 1)) {
      const end = start + letters.length;
      const whole = start === 0 && end === word.length;
      let usual;
      if (kind === "short") usual = alone && (whole || (start === 0 && SHORT_ENDINGS.has(word.slice(end))));
      else if (kind === "word") usual = whole && alone;
      else if (kind === "any") usual = true;
      else if (kind === "begin") usual = start === 0 && end < word.length && begins(letters, word);
      else if (kind === "middle") usual = start > 0 && end < word.length;
      else usual = start > 0; // (after)
      // (shortforms can also be chosen at the start of longer words)
      const possible = usual || (kind === "short" && start === 0);
      if (possible) list.push({ start, length: letters.length, entry, usual });
    }
  }
  return list;
}

// The contractions used in a word: those forced (by clicking), and of the usual ones not refused (by
// clicking) or overlapping them, a whole word standing alone if there is one, else those making the
// fewest cells (then the fewest lower contractions, then the longest earliest).
export function choose(word, alone, { forced = [], refused = new Set(), skip = () => false } = {}) {
  const all = candidates(word, alone).filter((c) => !skip(c));
  const id = (c) => `${c.start}:${c.length}:${c.entry.cells}`;
  const fixed = all.filter((c) => forced.includes(id(c)));
  const taken = new Set(fixed.flatMap((c) => Array.from({ length: c.length }, (_, i) => c.start + i)));
  const overlaps = (c) => Array.from({ length: c.length }, (_, k) => c.start + k).some((k) => taken.has(k));
  const usual = all.filter((c) => c.usual && !refused.has(id(c)) && !fixed.includes(c) && !overlaps(c));
  const whole = usual.find((c) => c.length === word.length && WHOLE.has(c.entry.kind));
  if (whole && taken.size === 0) return { chosen: [whole], all, id };
  // (the best from each letter to the end: [cells, lower contractions, contractions from here, the length
  // of the first piece])
  const best = Array(word.length + 1).fill(null);
  best[word.length] = [0, 0, [], 0];
  const better = (a, b) => a[0] - b[0] || a[1] - b[1] || b[3] - a[3];
  for (let i = word.length - 1; i >= 0; i--) {
    const fix = fixed.find((c) => c.start === i);
    const options = fix ? [fix] : taken.has(i) ? [] : [null, ...usual.filter((c) => c.start === i)];
    for (const c of options) {
      const next = best[i + (c ? c.length : 1)];
      if (!next) continue;
      const option = [next[0] + (c ? c.entry.cells.length : 1), next[1] + (c?.entry.lower ? 1 : 0), c ? [c, ...next[2]] : next[2], c ? c.length : 1];
      if (!best[i] || better(option, best[i]) < 0) best[i] = option;
    }
    if (!best[i] && taken.has(i)) best[i] = best[i + 1]; // (inside a forced contraction)
  }
  return { chosen: best[0][2], all, id };
}
