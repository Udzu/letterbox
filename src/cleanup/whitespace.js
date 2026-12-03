// The markup behind the Cleanup text box that shows its whitespace: the same text, with each space,
// tab, odd space (non-breaking, thin, …) and invisible character (zero-width space, word joiner, byte
// order mark, soft hyphen) in a span the page styles with a marker, and an empty span at each line end.
// Whitespace at the end of a line is marked as trailing.

const ODD = /[  -   　]/u;
const INVISIBLE = /[​⁠﻿­]/u;
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };

function markLine(line) {
  const trailFrom = line.search(/[\s​⁠﻿]*$/u);
  let out = "";
  let i = 0;
  for (const ch of line) {
    const trail = i >= trailFrom ? " trail" : "";
    if (ch === " ") out += `<span class="sp${trail}"> </span>`;
    else if (ch === "\t") out += `<span class="tab${trail}">\t</span>`;
    else if (ODD.test(ch)) out += `<span class="odd${trail}">${ch}</span>`;
    else if (INVISIBLE.test(ch)) out += `<span class="zw${trail}">${ch}</span>`;
    else out += ESCAPES[ch] ?? ch;
    i += ch.length;
  }
  return out;
}

export function whitespaceMarkup(text) {
  // (a final space so that a final line break gets a line, as it does in the text box)
  return text.split("\n").map(markLine).join('<span class="eol"></span>\n') + " ";
}
