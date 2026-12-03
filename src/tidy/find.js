// Find and replace for the Tidy page: the search as a regular expression, with options for a regular
// expression search, ignoring case and matching whole words, and a replacement that can follow the case
// of what it replaces.

const WORD = "[\\p{L}\\p{M}\\p{N}_]";

// The text without accents and other combining marks (after splitting characters into a base and
// marks), and for each of its UTF-16 offsets (and its end), the offset in the text it came from.
export function foldAccents(text) {
  let folded = "";
  const offsets = [];
  let i = 0;
  for (const ch of text) {
    const base = ch.normalize("NFD").replace(/\p{M}/gu, "");
    folded += base;
    for (let k = 0; k < base.length; k++) offsets.push(i);
    i += ch.length;
  }
  offsets.push(text.length);
  return { folded, offsets };
}

// The search as a global RegExp (with ^ and $ matching at line breaks), or null for an empty search.
// Throws a SyntaxError for an invalid regular expression. With ignoreAccents, the search is without
// accents, and is meant for text without them (see allMatches), which the RegExp's ignoreAccents says.
export function searchRegex(find, { regex = false, ignoreCase = false, wholeWord = false, ignoreAccents = false } = {}) {
  if (find === "") return null;
  if (ignoreAccents) find = foldAccents(find).folded;
  let source = regex ? find : find.replace(/[\\^$.*+?()[\]{}|/]/gu, "\\$&");
  if (wholeWord) source = `(?<!${WORD})(?:${source})(?!${WORD})`;
  return Object.assign(new RegExp(source, `dgmu${ignoreCase ? "i" : ""}`), { ignoreAccents });
}

// Every match (including empty ones), as { start, end, match }, where match is like a String.replace
// match: what was found and each group (from the text itself, even when ignoring accents), with groups.
function allMatches(text, re) {
  const { folded, offsets } = re.ignoreAccents ? foldAccents(text) : { folded: text, offsets: null };
  const at = (i) => (offsets ? offsets[i] : i);
  const part = (span) => (span ? text.slice(at(span[0]), at(span[1])) : undefined);
  return [...folded.matchAll(re)].map((m) => {
    const groups = m.indices.groups ? Object.fromEntries(Object.entries(m.indices.groups).map(([name, span]) => [name, part(span)])) : undefined;
    return { start: at(m.indices[0][0]), end: at(m.indices[0][1]), match: Object.assign(m.indices.map(part), { groups }) };
  });
}

// The [start, end) offsets of the non-empty matches.
export function matches(text, re) {
  if (re === null) return [];
  return allMatches(text, re).filter(({ start, end }) => end > start).map(({ start, end }) => [start, end]);
}

// The replacement in the case of what it replaces: all capitals, a capital first letter (as for a single
// capital letter), or all lower case. Anything else (no letters, or mixed case) leaves it as it is.
export function followCase(found, replacement) {
  const letters = found.match(/\p{L}/gu) ?? [];
  const isUpper = (c) => c !== c.toLowerCase();
  const isLower = (c) => c !== c.toUpperCase();
  if (letters.length === 0) return replacement;
  if (letters.length > 1 && letters.every(isUpper)) return replacement.toUpperCase();
  if (isUpper(letters[0]) && letters.slice(1).every((c) => !isUpper(c))) return replacement.toLowerCase().replace(/\p{L}/u, (c) => c.toUpperCase());
  if (letters.every((c) => !isUpper(c)) && letters.some(isLower)) return replacement.toLowerCase();
  return replacement;
}

// Fill in a regular expression replacement for a match: $1 (up to $99), $<name>, $& and $$, as
// String.replace does, and \n, \t and \\ for a line break, a tab and a backslash.
function expand(replacement, match) {
  return replacement.replace(/\$(\$|&|\d{1,2}|<([^>]*)>)|\\([nt\\])/gu, (all, token, name, escape) => {
    if (escape) return escape === "n" ? "\n" : escape === "t" ? "\t" : "\\";
    if (token === "$") return "$";
    if (token === "&") return match[0];
    if (name !== undefined) return match.groups?.[name] ?? (match.groups ? "" : all);
    // $12 is group 12 if there is one, otherwise group 1 followed by a 2
    for (const digits of [token, token.slice(0, 1)]) {
      const n = Number(digits);
      if (n >= 1 && n < match.length) return (match[n] ?? "") + token.slice(digits.length);
    }
    return all;
  });
}

// Replace every match (or with at, only the match starting there). With a regular expression search,
// the replacement is filled in as above; otherwise it's used as it is. With preserveCase, each
// replacement follows the case of its match.
export function replaceAll(text, re, replacement, { regex = false, preserveCase = false, at = null } = {}) {
  if (re === null) return text;
  let out = "";
  let last = 0;
  for (const { start, end, match } of allMatches(text, re)) {
    if (at !== null && start !== at) continue;
    const filled = regex ? expand(replacement, match) : replacement;
    out += text.slice(last, start) + (preserveCase ? followCase(match[0], filled) : filled);
    last = end;
  }
  return out + text.slice(last);
}

// Every non-empty match, one per line. With a replacement, each line is that instead, filled in and
// following the case as replaceAll would.
export function extract(text, re, replacement = "", { regex = false, preserveCase = false } = {}) {
  if (re === null) return "";
  return allMatches(text, re)
    .filter(({ start, end }) => end > start)
    .map(({ match }) => {
      if (replacement === "") return match[0];
      const filled = regex ? expand(replacement, match) : replacement;
      return preserveCase ? followCase(match[0], filled) : filled;
    })
    .join("\n");
}
