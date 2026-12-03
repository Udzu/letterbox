// The Tidy page: a text box with buttons that tidy its text (see tidy.js), undoable with Ctrl+Z.

import { counts, lower, plain, reflow, sentence, sentences, squeeze, title, trim, unindent, unwrap, upper } from "./tidy.js";
import { whitespaceMarkup } from "./whitespace.js";

const TEXT_KEY = "tidy-text";
const WIDTH_KEY = "tidy-width";
const WHITESPACE_KEY = "tidy-whitespace";
const box = document.getElementById("text");
const widthBox = document.getElementById("width");
const caseMenu = document.getElementById("case");
const countsLine = document.getElementById("counts");
const marks = document.getElementById("marks");
const showWhitespace = document.getElementById("show-whitespace");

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
  upper: [upper, false],
  lower: [lower, false],
  title: [title, false],
  sentence: [sentence, false],
};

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
  const before = text.slice(start, end);
  const after = op(before);
  box.focus();
  if (after === before) return;
  box.setSelectionRange(start, end);
  const ok = after === "" ? document.execCommand("delete") : document.execCommand("insertText", false, after);
  if (!ok || box.value !== text.slice(0, start) + after + text.slice(end)) box.setRangeText(after, start, end);
  if (selected) box.setSelectionRange(start, start + after.length);
  else box.setSelectionRange(0, 0);
  box.scrollTop = 0;
  changed();
}

for (const button of document.querySelectorAll("[data-op]")) button.addEventListener("click", () => apply(button.dataset.op));
caseMenu.addEventListener("change", () => {
  apply(caseMenu.value);
  caseMenu.value = "";
});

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

function showMarks() {
  marks.hidden = !showWhitespace.checked;
  marks.innerHTML = marks.hidden ? "" : whitespaceMarkup(box.value, width());
  alignMarks();
}

showWhitespace.addEventListener("change", () => {
  showMarks();
  try {
    localStorage.setItem(WHITESPACE_KEY, showWhitespace.checked ? "1" : "");
  } catch {}
});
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
} catch {}
showCounts();
showMarks();
