// The markup behind the Tidy text box: the same text (in transparent letters), with spans the page
// styles to show find matches, text past a width (in characters, as in reflow) and, when whitespace is
// shown, each space, tab, odd space (non-breaking, thin, …) and invisible character (zero-width space,
// word joiner, byte order mark, soft hyphen), the line ends and whitespace at the end of a line (trailing).

const ODD = /[  -   　]/u;
const INVISIBLE = /[​⁠﻿­]/u;
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

// whitespace: whether to show whitespace; maxWidth: the width to show text past, if any; found: the [start, end) offsets of the
// matches, in order; current: the index of the selected match, if any
export function markup(text, { whitespace = false, maxWidth = Infinity, found = [], current = -1 } = {}) {
  let next = 0; // the first match that could still cover the text
  const inMatch = (offset) => {
    while (next < found.length && found[next][1] <= offset) next++;
    return next < found.length && found[next][0] <= offset;
  };
  let lineStart = 0;
  const lines = text.split("\n").map((line) => {
    const trailFrom = line.search(/[\s​⁠﻿]*$/u);
    let out = "";
    let column = 0;
    for (const { segment: ch, index } of graphemes.segment(line)) {
      const classes = [];
      if (whitespace) {
        if (ch === " ") classes.push("sp");
        else if (ch === "\t") classes.push("tab");
        else if (ODD.test(ch)) classes.push("odd");
        else if (INVISIBLE.test(ch)) classes.push("zw");
        if (classes.length > 0 && index >= trailFrom) classes.push("trail");
      }
      if (column >= maxWidth) classes.push("long");
      if (inMatch(lineStart + index)) classes.push(next === current ? "match current" : "match");
      const escaped = ESCAPES[ch] ?? ch;
      out += classes.length > 0 ? `<span class="${classes.join(" ")}">${escaped}</span>` : escaped;
      column++;
    }
    lineStart += line.length + 1;
    return out;
  });
  // (a final space so that a final line break gets a line, as it does in the text box)
  return lines.join(whitespace ? '<span class="eol"></span>\n' : "\n") + " ";
}
