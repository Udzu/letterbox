// The markup behind the Tidy text box that shows its whitespace: the same text, with each space,
// tab, odd space (non-breaking, thin, …) and invisible character (zero-width space, word joiner, byte
// order mark, soft hyphen) in a span the page styles with a marker, and an empty span at each line end.
// Whitespace at the end of a line is marked as trailing, and any text past the given width (in
// characters, as in reflow) as long.

const ODD = /[\u00a0\u2000-\u200a\u202f\u205f\u3000]/u;
const INVISIBLE = /[\u200b\u2060\ufeff\u00ad]/u;
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function markLine(line, maxWidth) {
  const trailFrom = line.search(/[\s\u200b\u2060\ufeff]*$/u);
  let out = "";
  let column = 0;
  for (const { segment: ch, index } of graphemes.segment(line)) {
    if (column++ === maxWidth) out += '<span class="long">';
    const trail = index >= trailFrom ? " trail" : "";
    if (ch === " ") out += `<span class="sp${trail}"> </span>`;
    else if (ch === "\t") out += `<span class="tab${trail}">\t</span>`;
    else if (ODD.test(ch)) out += `<span class="odd${trail}">${ch}</span>`;
    else if (INVISIBLE.test(ch)) out += `<span class="zw${trail}">${ch}</span>`;
    else out += ESCAPES[ch] ?? ch;
  }
  return column > maxWidth ? out + "</span>" : out;
}

export function whitespaceMarkup(text, maxWidth = Infinity) {
  // (a final space so that a final line break gets a line, as it does in the text box)
  return text.split("\n").map((line) => markLine(line, maxWidth)).join('<span class="eol"></span>\n') + " ";
}
