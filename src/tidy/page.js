// The Tidy page: a text box with buttons that tidy its text (see tidy.js), undoable with Ctrl+Z.

import { compatible, counts, expandTabs, lower, plain, reflow, removeAccents, removeAllAccents, sentence, sentences, squeeze, title, trim, unindent, unwrap, upper } from "./tidy.js";
import { decodeEntities, decodeUrl, rot13, stripHtml, unescapeBackslashes } from "./decode.js";
import { extract, matches, replaceAll, searchRegex } from "./find.js";
import { markup } from "./marks.js";

const TEXT_KEY = "tidy-text";
const WIDTH_KEY = "tidy-width";
const WHITESPACE_KEY = "tidy-whitespace";
const LONG_LINES_KEY = "tidy-long-lines";
const FIND_KEY = "tidy-find-options";
const box = document.getElementById("text");
const widthBox = document.getElementById("width");
const caseMenu = document.getElementById("case");
const decodeMenu = document.getElementById("decode");
const normaliseMenu = document.getElementById("normalise");
const countsLine = document.getElementById("counts");
const marks = document.getElementById("marks");
const showWhitespace = document.getElementById("show-whitespace");
const showLongLines = document.getElementById("show-long-lines");
const findBox = document.getElementById("find");
const replaceBox = document.getElementById("replace");
const findInfo = document.getElementById("find-info");
const regexBox = document.getElementById("regex");
const caseMode = document.getElementById("case-mode");
const wholeWordBox = document.getElementById("whole-word");
const accentsBox = document.getElementById("ignore-accents");
const findOptions = () => ({ regex: regexBox.checked, caseMode: caseMode.value, wholeWord: wholeWordBox.checked, ignoreAccents: accentsBox.checked });

const width = () => Math.max(1, parseInt(widthBox.value, 10) || 80);

// each operation, and whether it acts on whole lines (expanding the selection to them)
const OPS = {
  trim: [trim, true],
  unindent: [unindent, true],
  unwrap: [unwrap, true],
  reflow: [(text) => reflow(text, width()), true],
  sentences: [sentences, true],
  squeeze: [squeeze, true],
  plain: [plain, false],
  compatible: [compatible, false],
  accents: [removeAccents, false],
  allAccents: [removeAllAccents, false],
  tabs: [expandTabs, true],
  upper: [upper, false],
  lower: [lower, false],
  title: [title, false],
  sentence: [sentence, false],
  entities: [(text) => decodeEntities(text, entity), false],
  html: [(text) => stripHtml(text, entity), false],
  rot13: [rot13, false],
  url: [decodeUrl, false],
  escapes: [unescapeBackslashes, false],
};

// a named HTML entity's text (asking the browser, which knows them all), or null if there's no such entity
const entities = new Map();
function entity(name) {
  if (!entities.has(name)) {
    const text = new DOMParser().parseFromString(`&${name};`, "text/html").body.textContent;
    // (an unknown name is left as it is, or if it starts with an old entity without a semicolon, like
    // &notit;, only that part is decoded, leaving the semicolon)
    entities.set(name, text.endsWith(";") && name !== "semi" ? null : text);
  }
  return entities.get(name);
}

// Replace the selection (or everything) with op applied to it, via an editing command so Ctrl+Z undoes it,
// leaving the result selected if there was a selection.
function apply(name) {
  const [op, byLine] = OPS[name];
  const text = box.value;
  let start = box.selectionStart;
  let end = box.selectionEnd;
  const selected = start !== end;
  if (!selected) {
    start = 0;
    end = text.length;
  } else if (byLine) {
    start = text.lastIndexOf("\n", start - 1) + 1;
    if (end > start && text[end - 1] === "\n") end--;
    const next = text.indexOf("\n", end);
    end = next === -1 ? text.length : next;
  }
  replaceText(start, end, op(text.slice(start, end)), selected);
}

// Replace the text from start to end with after, via an editing command so Ctrl+Z undoes it, leaving
// the result selected if select is true.
function replaceText(start, end, after, select) {
  const text = box.value;
  box.focus();
  if (after === text.slice(start, end)) return;
  box.setSelectionRange(start, end);
  const ok = after === "" ? document.execCommand("delete") : document.execCommand("insertText", false, after);
  if (!ok || box.value !== text.slice(0, start) + after + text.slice(end)) box.setRangeText(after, start, end);
  if (select) box.setSelectionRange(start, start + after.length);
  else box.setSelectionRange(0, 0);
  box.scrollTop = 0;
  changed();
}

for (const button of document.querySelectorAll("[data-op]")) button.addEventListener("click", () => apply(button.dataset.op));
for (const menu of [normaliseMenu, caseMenu, decodeMenu]) {
  menu.addEventListener("change", () => {
    apply(menu.value);
    menu.value = "";
  });
}

document.getElementById("undo").addEventListener("click", () => {
  box.focus();
  document.execCommand("undo");
  changed();
});
document.getElementById("redo").addEventListener("click", () => {
  box.focus();
  document.execCommand("redo");
  changed();
});
document.getElementById("clear").addEventListener("click", () => {
  box.focus();
  box.select();
  document.execCommand("delete");
  if (box.value !== "") box.value = "";
  changed();
});
const copyButton = document.getElementById("copy");
copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(box.value);
    copyButton.textContent = "Copied";
  } catch {
    copyButton.textContent = "Couldn't copy";
  }
  setTimeout(() => (copyButton.textContent = "Copy"), 1500);
});

const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

function showCounts() {
  const selected = box.selectionStart !== box.selectionEnd;
  const c = counts(selected ? box.value.slice(box.selectionStart, box.selectionEnd) : box.value);
  countsLine.innerHTML = [plural(c.characters, "character"), plural(c.words, "word"), plural(c.lines, "line"), plural(c.paragraphs, "paragraph")].join(" · ")
    + (selected ? ' <span class="which">(selection)</span>' : "");
}

// Keep the whitespace markers (a copy of the text behind the box) lined up with the box's text area,
// which excludes its border and scroll bar.
function alignMarks() {
  if (marks.hidden) return;
  Object.assign(marks.style, {
    left: `${box.offsetLeft + box.clientLeft}px`,
    top: `${box.offsetTop + box.clientTop}px`,
    width: `${box.clientWidth}px`,
    height: `${box.clientHeight}px`,
  });
  marks.scrollTop = box.scrollTop;
  marks.scrollLeft = box.scrollLeft;
}

// The search, as a RegExp (or null for none), or a string saying why it's invalid.
function search() {
  const { regex, caseMode, wholeWord, ignoreAccents } = findOptions();
  try {
    return searchRegex(findBox.value, { regex, ignoreCase: caseMode !== "match", wholeWord, ignoreAccents });
  } catch (e) {
    return e.message.replace(/^Invalid regular expression: \/.*\/[a-z]*: /su, "");
  }
}

let found = []; // the matches' [start, end) offsets
let current = -1; // the index of the match that is selected, if any

// the index of the match that is selected, or -1
const selectedMatch = () => found.findIndex(([start, end]) => start === box.selectionStart && end === box.selectionEnd);

// Show the matches (the selected one in a stronger colour) and (if turned on) the whitespace behind
// the text, and the number of matches.
function showMarks() {
  const re = search();
  found = re instanceof RegExp ? matches(box.value, re) : [];
  current = selectedMatch();
  showFindInfo(re);
  marks.hidden = !showWhitespace.checked && !showLongLines.checked && found.length === 0;
  const maxWidth = showLongLines.checked ? width() : Infinity;
  marks.innerHTML = marks.hidden ? "" : markup(box.value, { whitespace: showWhitespace.checked, maxWidth, found, current });
  alignMarks();
}

function showFindInfo(re = search()) {
  findInfo.classList.toggle("error", typeof re === "string");
  const n = found.length.toLocaleString();
  findInfo.textContent = typeof re === "string" ? re : re === null ? "" : found.length === 0 ? "No matches"
    : current >= 0 ? `${(current + 1).toLocaleString()} of ${n}` : found.length === 1 ? "1 match" : `${n} matches`;
}

// Show which match is selected when the selection moves onto or off one.
function selectionMoved() {
  if (found.length > 0 && selectedMatch() !== current) showMarks();
}

// Select the next match after the selection (or with back, the one before it), going round at the
// end, and scroll it into view. The focus stays where it is.
function goToMatch(back = false) {
  if (found.length === 0) return;
  const i = back ? found.findLastIndex(([start]) => start < box.selectionStart) : found.findIndex(([start]) => start >= box.selectionEnd);
  const [start, end] = found[i >= 0 ? i : back ? found.length - 1 : 0];
  box.setSelectionRange(start, end);
  showMarks();
  const mark = marks.querySelector(".current");
  if (mark && (mark.offsetTop < box.scrollTop || mark.offsetTop + mark.offsetHeight > box.scrollTop + box.clientHeight)) {
    box.scrollTop = mark.offsetTop - box.clientHeight / 3;
    alignMarks();
  }
}

const replaceOptions = () => ({ regex: regexBox.checked, preserveCase: caseMode.value === "preserve" });

// Replace the selected match and go to the next one (or with back, the one before), or if no match is
// selected, just go there.
function replaceOne(back = false) {
  const re = search();
  const i = selectedMatch();
  if (!(re instanceof RegExp) || i < 0) return goToMatch(back);
  const [start, end] = found[i];
  const replaced = replaceAll(box.value, re, replaceBox.value, { ...replaceOptions(), at: start });
  const after = replaced.slice(start, replaced.length - (box.value.length - end));
  const focus = document.activeElement;
  replaceText(start, end, after, false);
  const caret = back ? start : start + after.length;
  box.setSelectionRange(caret, caret);
  focus?.focus();
  goToMatch(back);
}

function replaceEverything() {
  const re = search();
  if (!(re instanceof RegExp)) return;
  replaceText(0, box.value.length, replaceAll(box.value, re, replaceBox.value, replaceOptions()), false);
}

// Replace the text with every match, one per line (or the replacement for each, if there is one).
function extractEverything() {
  const re = search();
  if (!(re instanceof RegExp)) return;
  replaceText(0, box.value.length, extract(box.value, re, replaceBox.value, replaceOptions()), false);
}

findBox.addEventListener("input", showMarks);
findBox.addEventListener("keydown", (e) => {
  if (e.key === "Enter") goToMatch(e.shiftKey);
});
document.getElementById("next").addEventListener("click", (e) => goToMatch(e.shiftKey));
document.getElementById("replace-one").addEventListener("click", (e) => replaceOne(e.shiftKey));
document.getElementById("replace-all").addEventListener("click", replaceEverything);
document.getElementById("extract-all").addEventListener("click", extractEverything);
replaceBox.addEventListener("keydown", (e) => {
  if (e.key === "Enter") replaceOne(e.shiftKey);
});
document.addEventListener("selectionchange", selectionMoved);
const regexHint = document.getElementById("regex-hint");
for (const option of [regexBox, caseMode, wholeWordBox, accentsBox]) {
  option.addEventListener("change", () => {
    regexHint.hidden = !regexBox.checked;
    showMarks();
    try {
      localStorage.setItem(FIND_KEY, JSON.stringify(findOptions()));
    } catch {}
  });
}

for (const [checkbox, key] of [[showWhitespace, WHITESPACE_KEY], [showLongLines, LONG_LINES_KEY]]) {
  checkbox.addEventListener("change", () => {
    showMarks();
    try {
      localStorage.setItem(key, checkbox.checked ? "1" : "");
    } catch {}
  });
}
box.addEventListener("scroll", alignMarks);
new ResizeObserver(alignMarks).observe(box);

let saveTimer = null;
function changed() {
  showCounts();
  showMarks();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(TEXT_KEY, box.value);
    } catch {}
  }, 300);
}

box.addEventListener("input", changed);
document.addEventListener("selectionchange", showCounts);
box.addEventListener("select", showCounts);
widthBox.addEventListener("input", showMarks);
widthBox.addEventListener("change", () => {
  try {
    localStorage.setItem(WIDTH_KEY, String(width()));
  } catch {}
});

try {
  box.value = localStorage.getItem(TEXT_KEY) ?? "";
  const saved = localStorage.getItem(WIDTH_KEY);
  if (saved) widthBox.value = saved;
  showWhitespace.checked = localStorage.getItem(WHITESPACE_KEY) === "1";
  showLongLines.checked = localStorage.getItem(LONG_LINES_KEY) === "1";
  const options = JSON.parse(localStorage.getItem(FIND_KEY) ?? "{}");
  regexBox.checked = options.regex === true;
  wholeWordBox.checked = options.wholeWord === true;
  accentsBox.checked = options.ignoreAccents === true;
  regexHint.hidden = !regexBox.checked;
  if (["match", "ignore", "preserve"].includes(options.caseMode)) caseMode.value = options.caseMode;
} catch {}
showCounts();
showMarks();
