// The Format page: a text box, a choice of style, and the text in that style (see format.js).

import { ENCLOSED, LETTER_FORMS, MATHS, OTHER, STYLE, TRANSFORMS, convert, describeGaps, enclosedKey, gaps, hasNumbers, joinPiece, mathsKey, rotatedText, splitPiece, transform, transformKey } from "./format.js";

const TEXT_KEY = "format-text";
const STYLE_KEY = "format-style";
const MATHS_KEY = "format-maths";
const ENCLOSED_KEY = "format-enclosed";
const TRANSFORM_KEY = "format-transform";
const BRAILLE_KEY = "format-braille";
const HIGHLIGHT_KEY = "format-highlight";
const box = document.getElementById("text");
const stylesBox = document.getElementById("styles");
const output = document.getElementById("output");
const info = document.getElementById("info");
const highlightBox = document.getElementById("highlight");

// A row of the styles: its name, then a radio button for each style (and any extra controls).
function row(group, styles, ...extras) {
  const name = document.createElement("span");
  name.className = "name";
  name.textContent = group;
  const choices = document.createElement("span");
  choices.className = "choices";
  for (const { key, name: label, title } of styles) {
    const option = document.createElement("label");
    if (title) option.title = title;
    option.append(Object.assign(document.createElement("input"), { type: "radio", name: "style", value: key }), ` ${label}`);
    choices.append(option);
  }
  choices.append(...extras);
  stylesBox.append(name, choices);
}
const checkbox = (label, title) => {
  const option = Object.assign(document.createElement("label"), { title });
  const input = Object.assign(document.createElement("input"), { type: "checkbox" });
  option.append(input, ` ${label}`);
  return [option, input];
};
const variants = (...options) => {
  const span = document.createElement("span");
  span.className = "variants";
  span.append(...options);
  return span;
};
const [boldOption, boldBox] = checkbox("Bold", "Serif, Sans-serif, Script and Fraktur come in bold");
const [italicOption, italicBox] = checkbox("Italic", "Serif and Sans-serif come in italic");
const [negativeOption, negativeBox] = checkbox("Negative", "White on black: Circled and Squared come in negative");
const [wholeOption, wholeBox] = checkbox("Whole numbers", "Numbers with a form of their own become that (12 → ⑫); otherwise numbers go digit by digit (①②). Click a number in the output to split it, or a digit to join it to the next");
wholeBox.checked = true;
const [supportedOption, supportedBox] = checkbox("Better supported", "Characters that more fonts have, though some are less accurate: W for upside-down M");
row("Letter forms", LETTER_FORMS);
row("Maths", MATHS, variants(boldOption, italicOption));
row("Enclosed", ENCLOSED, variants(negativeOption, wholeOption));
row("Transform", TRANSFORMS, variants(supportedOption));
const [contractedOption, contractedBox] = checkbox("Contracted", "Contracted (grade 2) Braille, with contractions like ⠹ for th. Click a contraction in the output to write it in letters, or a letter to use a contraction");
row("Other", OTHER, variants(contractedOption));

const FONTS = new Map(MATHS.map((font) => [font.key, font]));
const SHAPES = new Map(ENCLOSED.map((shape) => [shape.key, shape]));
const TRANSFORMED = new Set(TRANSFORMS.map(({ key }) => key));
const ROTATED = new Set(["rotatedLeft", "rotatedRight"]);
const chosen = () => stylesBox.querySelector("input[type=radio]:checked")?.value ?? LETTER_FORMS[0].key;
function style() {
  const key = chosen();
  if (FONTS.has(key)) return mathsKey(key, boldBox.checked, italicBox.checked);
  if (SHAPES.has(key)) return enclosedKey(key, negativeBox.checked);
  if (TRANSFORMED.has(key)) return transformKey(key, supportedBox.checked);
  return key;
}

// The checkboxes only apply to the styles that have them (and serif has to be bold or italic or both).
function updateVariants() {
  const font = FONTS.get(chosen());
  boldBox.disabled = !font?.bold;
  italicBox.disabled = !font?.italic;
  if (font?.plain === false && !boldBox.checked && !italicBox.checked) boldBox.checked = true;
  const shape = SHAPES.get(chosen());
  negativeBox.disabled = !shape?.negative;
  wholeBox.disabled = !shape || !hasNumbers(style());
  supportedBox.disabled = !TRANSFORMED.has(chosen());
  contractedBox.disabled = chosen() !== "braille";
}

const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

// the numbers split or joined by clicking (see convert), and each piece's span's details
const pieces = new Map();
const pieceDetails = new WeakMap();
// (and the Braille contractions used and refused by clicking, by their ids)
const contractions = { forced: new Set(), refused: new Set() };
function pieceSpan(text, details) {
  const span = Object.assign(document.createElement("span"), { className: "piece", textContent: text });
  pieceDetails.set(span, details);
  if (details.braille !== undefined) {
    span.classList.add(details.braille ? "joined" : "joinable");
    // (naming the contraction a click would undo or use: for a letter in more than one, the one for each half)
    if (details.braille) span.title = `Click to write “${details.letters}” in letters`;
    else {
      const [left, right] = [true, false].map((half) => pickContraction(details.options, half).letters);
      span.title = left === right ? `Click to contract “${left}”` : `Click the left half to contract “${left}”, or the right half to contract “${right}”`;
    }
    return span;
  }
  const { digits, pieces: lengths, at, left, right } = details;
  // (naming the digits a click would split or join)
  const start = lengths.slice(0, at).reduce((a, b) => a + b, 0);
  if (lengths[at] > 1) {
    span.classList.add("joined");
    span.title = `Click to split “${digits.slice(start, start + lengths[at])}” into digits`;
  } else if (left || right) {
    span.classList.add("joinable");
    const [before, after] = [digits.slice(start - 1, start + 1), digits.slice(start, start + 2)];
    span.title = left && right ? `Click the left half to join “${before}”, or the right half to join “${after}”` : `Click to join “${left ? before : after}”`;
  }
  return span;
}
// the contraction a click on a letter uses: the one starting earliest for its left half, or ending latest for its
// right half, the longest if there's a tie
const pickContraction = (options, leftHalf) =>
  [...options].sort((a, b) => (leftHalf ? a.start - b.start : b.end - a.end) || b.end - b.start - (a.end - a.start))[0];
function clearChoices() {
  pieces.clear();
  contractions.forced.clear();
  contractions.refused.clear();
}
const missingSpan = (text) => Object.assign(document.createElement("span"), { className: "missing", textContent: text });
let copyText = "";

// The text in the chosen style: rotated, a column for each line, with a cell for each character; otherwise
// as text, with the characters with no form highlighted (and upside down and mirrored, right-aligned).
function show() {
  const key = style();
  let missing = 0;
  if (ROTATED.has(chosen())) {
    const lines = transform(box.value, key);
    output.className = chosen();
    output.replaceChildren(...lines.map((cells) => {
      const column = Object.assign(document.createElement("div"), { className: "column" });
      column.append(...cells.map(([form, ok]) => (ok ? Object.assign(document.createElement("span"), { textContent: form }) : missingSpan(form))));
      return column;
    }));
    missing = lines.flat().filter(([, ok]) => !ok).length;
    copyText = rotatedText(lines, key);
  } else {
    let runs;
    if (TRANSFORMED.has(chosen())) {
      // (the lines' cells as runs, as convert gives them)
      runs = transform(box.value, key).flatMap((cells, i) => [...(i > 0 ? [["\n", true]] : []), ...cells]);
      missing = runs.filter(([, ok]) => !ok).length;
    } else {
      runs = convert(box.value, key, { wholeNumbers: wholeBox.checked, pieces, braille: { contracted: contractedBox.checked, ...contractions } });
      missing = runs.filter(([, ok]) => !ok).reduce((n, [text]) => n + [...text].length, 0);
    }
    output.className = TRANSFORMED.has(chosen()) ? "flipped" : key === "braille" ? "braille" : "";
    output.replaceChildren(...runs.map(([text, ok, details]) => (details ? pieceSpan(text, details) : ok ? text : missingSpan(text))));
    // (Braille's blank cells aren't spaces, so lines can break after them, as between words)
    if (key === "braille") {
      for (const node of [...output.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE)) {
        node.replaceWith(...node.textContent.split("⠀").flatMap((part, i) => (i === 0 ? [part] : ["⠀", document.createElement("wbr"), part])));
      }
    }
    output.normalize();
    copyText = output.textContent;
  }
  const { unit, noun } = STYLE[key];
  // and if the text has a basic letter or digit with no form, which of those the style lacks
  const lacking = gaps(key);
  const lacks = [...box.value].some((ch) => lacking.includes(ch))
    ? ` ${noun[0].toUpperCase()}${noun.slice(1)} has no ${describeGaps(lacking)}.` : "";
  info.textContent = missing === 0 ? "" : `${plural(missing, unit)} with no ${noun} form${highlightBox.checked ? " (highlighted)" : ""}.${lacks}`;
}

let saveTimer = null;
box.addEventListener("input", () => {
  clearChoices();
  show();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(TEXT_KEY, box.value);
    } catch {}
  }, 300);
});
stylesBox.addEventListener("change", () => {
  clearChoices();
  updateVariants();
  show();
  try {
    localStorage.setItem(STYLE_KEY, chosen());
    localStorage.setItem(MATHS_KEY, JSON.stringify({ bold: boldBox.checked, italic: italicBox.checked }));
    localStorage.setItem(ENCLOSED_KEY, JSON.stringify({ negative: negativeBox.checked, wholeNumbers: wholeBox.checked }));
    localStorage.setItem(TRANSFORM_KEY, JSON.stringify({ supported: supportedBox.checked }));
    localStorage.setItem(BRAILLE_KEY, JSON.stringify({ contracted: contractedBox.checked }));
  } catch {}
});

// Highlighting the characters with no form can be turned off.
const updateHighlight = () => (output.dataset.highlight = highlightBox.checked ? "on" : "off");
highlightBox.addEventListener("change", () => {
  updateHighlight();
  show();
  try {
    localStorage.setItem(HIGHLIGHT_KEY, String(highlightBox.checked));
  } catch {}
});

// Clicking a number splits it, and clicking a digit joins it to the one beside it (on the side clicked);
// and likewise for Braille's contractions.
output.addEventListener("click", (event) => {
  const span = event.target.closest?.(".piece");
  const details = span && pieceDetails.get(span);
  if (!details) return;
  const { left: x, width } = span.getBoundingClientRect();
  const leftHalf = event.clientX < x + width / 2;
  if (details.braille !== undefined) {
    // (a contraction is refused; a letter uses the contraction starting earliest or ending latest, by the
    // half clicked, and no longer one it overlaps)
    const { forced, refused } = contractions;
    if (details.braille) {
      refused.add(details.braille);
      forced.delete(details.braille);
    } else {
      const { id, start, end } = pickContraction(details.options, leftHalf);
      for (const other of forced) {
        const [position, length] = other.split(":").map(Number);
        if (position < end && start < position + length) forced.delete(other);
      }
      forced.add(id);
      refused.delete(id);
    }
    show();
    return;
  }
  const { id, pieces: lengths, at, left, right } = details;
  if (lengths[at] > 1) pieces.set(id, splitPiece(lengths, at));
  else if (left || right) {
    const side = left && right ? (leftHalf ? "left" : "right") : left ? "left" : "right";
    pieces.set(id, joinPiece(lengths, at, side));
  } else return;
  show();
});

const copyButton = document.getElementById("copy");
copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(copyText);
    copyButton.textContent = "Copied";
  } catch {
    copyButton.textContent = "Couldn't copy";
  }
  setTimeout(() => (copyButton.textContent = "Copy"), 1500);
});

let saved = null;
try {
  box.value = localStorage.getItem(TEXT_KEY) ?? "";
  saved = localStorage.getItem(STYLE_KEY);
  const { bold = false, italic = false } = JSON.parse(localStorage.getItem(MATHS_KEY) ?? "{}");
  boldBox.checked = bold === true;
  italicBox.checked = italic === true;
  const { negative = false, wholeNumbers = true } = JSON.parse(localStorage.getItem(ENCLOSED_KEY) ?? "{}");
  negativeBox.checked = negative === true;
  wholeBox.checked = wholeNumbers !== false;
  supportedBox.checked = JSON.parse(localStorage.getItem(TRANSFORM_KEY) ?? "{}").supported === true;
  contractedBox.checked = JSON.parse(localStorage.getItem(BRAILLE_KEY) ?? "{}").contracted === true;
  highlightBox.checked = localStorage.getItem(HIGHLIGHT_KEY) !== "false";
} catch {}
updateHighlight();
(stylesBox.querySelector(`input[type=radio][value="${CSS.escape(saved ?? "")}"]`) ?? stylesBox.querySelector("input")).checked = true;
updateVariants();
show();
