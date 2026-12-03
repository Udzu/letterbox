// The Tidy page's decoders, which turn encoded text (HTML, URLs, escaped strings) into readable text.
// Each leaves anything it can't decode as it is.

// the named entities that decodeEntities knows without help
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

const fromCodePoint = (n) => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : null);

// Decode HTML character references: &#233; and &#xE9; (with or without the semicolon), and named
// ones like &eacute; (with it). named(name) gives a named entity's text, or null if there's no such entity
// (the page passes one that asks the browser, which knows them all).
export function decodeEntities(text, named = (name) => ENTITIES[name] ?? null) {
  return text.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([a-zA-Z][a-zA-Z0-9]*)(?=;));?/gu, (all, dec, hex, name) => {
    if (name !== undefined) return named(name) ?? all;
    return fromCodePoint(dec !== undefined ? parseInt(dec, 10) : parseInt(hex, 16)) ?? all;
  });
}

// elements whose tags (start or end) break a paragraph, or a line
const PARAGRAPH = "p|h[1-6]|blockquote|pre|table|ul|ol|dl|hr|figure|section|article|header|footer|aside|nav|form|fieldset|address";
const LINE = "br|div|li|tr|dt|dd|caption|figcaption|option|main|details|summary";

// Turn HTML into its text: drop comments, scripts, styles and tags, end paragraphs with a blank line
// and lines (br, div, li, …) with a line break, put a bullet before list items and a tab between table
// cells, collapse whitespace as a browser would (except inside pre), and decode character references.
export function stripHtml(text, named) {
  // (breaks are marked first, as \u0001 for a line and \u0002 for a paragraph, so that runs of them can merge,
  // and \u0003 marks the start of a pre's text, whose spaces stay)
  const parts = text
    .replace(/[\u0001-\u0003]/gu, "")
    .replace(/<!--[\s\S]*?-->/gu, "")
    .replace(/<(script|style|template|head|title)\b[\s\S]*?<\/\1\s*>/giu, "")
    .split(/(<pre\b[\s\S]*?<\/pre\s*>)/iu);
  const marked = parts.map((part, i) => {
    if (i % 2 === 0) part = part.replace(/\s+/gu, " ");
    else part = part.replace(/^<pre\b[^>]*>/iu, "\u0002\u0003");
    return part
      .replace(new RegExp(`</?(?:${PARAGRAPH})\\b[^>]*>`, "giu"), "\u0002")
      .replace(new RegExp(`</?(?:${LINE})\\b[^>]*>`, "giu"), (tag) => (/^<li\b/iu.test(tag) ? "\u0001• " : "\u0001"))
      .replace(/<\/t[dh]\s*>\s*(?=<t[dh]\b)/giu, "\t")
      .replace(/<\/?[a-zA-Z][^>]*>/gu, "");
  }).join("");
  const broken = marked
    .replace(/ *[\u0001\u0002][ \u0001\u0002]*/gu, (run) => (run.includes("\u0002") ? "\n\n" : "\n"))
    .replace(/\u0003/gu, "")
    .replace(/^\n+|\s+$/gu, "");
  return decodeEntities(broken, named);
}

// Decode %-escapes (%20, %C3%A9), and with plus, + as a space (as in query strings and forms).
// A run of escapes that isn't valid UTF-8 is left as it is.
export function decodeUrl(text, { plus = false } = {}) {
  if (plus) text = text.replace(/\+/gu, " ");
  return text.replace(/(?:%[0-9a-fA-F]{2})+/gu, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run;
    }
  });
}

const SIMPLE = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", 0: "\0", '"': '"', "'": "'", "\\": "\\", "/": "/", "`": "`" };

// Decode backslash escapes, as in JSON, JavaScript and Python strings: \n, \t, \", \\ and the like,
// \xE9, é (including surrogate pairs), \u{1F600} and \U0001F600. Others are left as they are.
export function unescapeBackslashes(text) {
  return text.replace(/\\(?:x([0-9a-fA-F]{2})|u\{([0-9a-fA-F]{1,6})\}|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8})|(0(?![0-9])|[ntrbfv"'\\/`]))/gu,
    (all, x, braced, u, big, simple) => {
      if (simple !== undefined) return SIMPLE[simple];
      if (u !== undefined) return String.fromCharCode(parseInt(u, 16));
      return fromCodePoint(parseInt(x ?? braced ?? big, 16)) ?? all;
    });
}

// Decode ROT13: rotate each letter A–Z (in either case) 13 places, leaving everything else.
export const rot13 = (text) =>
  text.replace(/[A-Za-z]/gu, (c) => {
    const a = c <= "Z" ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - a + 13) % 26) + a);
  });
