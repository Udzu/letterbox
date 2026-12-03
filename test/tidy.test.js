import { test } from "node:test";
import assert from "node:assert/strict";
import { compatible, counts, expandTabs, lower, plain, reflow, removeAccents, removeAllAccents, sentence, sentences, squeeze, title, trim, unindent, unwrap, upper } from "../src/tidy/tidy.js";
import { decodeEntities, decodeUrl, rot13, stripHtml, unescapeBackslashes } from "../src/tidy/decode.js";
import { markup } from "../src/tidy/marks.js";
import { extract, foldAccents, followCase, matches, replaceAll, searchRegex } from "../src/tidy/find.js";

test("trim removes trailing whitespace and blank lines at either end", () => {
  assert.equal(trim("\n  \n  a  \t\nb \n\n \n"), "  a\nb");
  assert.equal(trim(""), "");
});

test("unindent removes the shared indent, then a level at a time", () => {
  assert.equal(unindent("    a\n      b\n\n    c"), "a\n  b\n\nc");
  assert.equal(unindent("a\n    b\n        c"), "a\nb\n    c");
  assert.equal(unindent("a\nb\n    c"), "a\nb\nc");
  assert.equal(unindent("a\nb"), "a\nb");
  assert.equal(unindent("\ta\n  b"), "\ta\n  b");
  assert.equal(unindent("a\n\tb\n  c"), "a\n\tb\n  c");
});

test("unwrap joins each paragraph's lines", () => {
  assert.equal(unwrap("one\ntwo  three\n\nfour\n  five"), "one two three\n\nfour five");
  assert.equal(unwrap("a well-\nknown word"), "a well-known word");
  assert.equal(unwrap("- one\n  two\n- three\n1. four\n   five"), "- one two\n- three\n1. four five");
});

test("reflow rewraps paragraphs to a width, keeping indents and markers", () => {
  assert.equal(reflow("aaa bbb ccc ddd", 7), "aaa bbb\nccc ddd");
  assert.equal(reflow("aaa bbb ccc\n\n  dd ee ff gg", 8), "aaa bbb\nccc\n\n  dd ee\n  ff gg");
  assert.equal(reflow("- aaa bbb ccc", 9), "- aaa bbb\n  ccc");
  assert.equal(reflow("averylongword x", 5), "averylongword\nx");
  assert.equal(reflow("    first line\nrest of it", 10), "    first\nline rest\nof it");
  assert.equal(reflow("😀😀 😀😀", 5), "😀😀 😀😀");
});

test("squeeze collapses spaces between words and runs of blank lines", () => {
  assert.equal(squeeze("  a   b\t\tc\n\n \n\nd  "), "  a b c\n\nd  ");
});

test("plain replaces typographic punctuation", () => {
  assert.equal(plain("“It’s—well…” a​b­c"), "\"It's-well...\" abc");
  assert.equal(plain("👨‍👩"), "👨‍👩");
});

test("case changes", () => {
  assert.equal(upper("straße"), "STRASSE");
  assert.equal(lower("ABC"), "abc");
  assert.equal(title("the CAT's o'neill-smith"), "The Cat's O'neill-Smith");
  assert.equal(sentence("HELLO THERE. i'm here! \"WHAT?\" i.e.\n\nnEW"), "Hello there. I'm here! \"What?\" I.e.\n\nNew");
  assert.equal(sentence("SO i.e, THIS"), "So i.e, this");
});

test("counts", () => {
  assert.deepEqual(counts(""), { characters: 0, words: 0, lines: 0, paragraphs: 0 });
  assert.deepEqual(counts("Hi 👨‍👩‍👧 there\n\nnext one\nline"), { characters: 25, words: 5, lines: 4, paragraphs: 2 });
});

test("unwrap and reflow keep quote and comment prefixes", () => {
  assert.equal(unwrap("> one\n> two\n>\n> > three\n> > four\nfive"), "> one two\n>\n> > three four\nfive");
  assert.equal(unwrap("# a\n# b\n#!/bin/sh\n#tag"), "# a b\n#!/bin/sh #tag");
  assert.equal(reflow("> aaa bbb ccc", 9), "> aaa bbb\n> ccc");
  assert.equal(reflow(">> - aaa bbb ccc", 12), ">> - aaa bbb\n>>   ccc");
});

test("sentences puts each sentence on its own line", () => {
  assert.equal(sentences("One. Two! \"Three?\" e.g. four\nfive. 6 is next.\n\n  - Item. Next"),
    "One.\nTwo!\n\"Three?\" e.g. four five.\n6 is next.\n\n  - Item.\n    Next");
  assert.equal(sentences("> A. B."), "> A.\n> B.");
});

test("markup marks whitespace, line ends, trailing whitespace and text past the width", () => {
  const ws = { whitespace: true };
  assert.equal(markup("a b\t\n< ​> ", ws),
    'a<span class="sp"> </span>b<span class="tab trail">\t</span><span class="eol"></span>\n'
    + '&lt;<span class="odd"> </span><span class="zw">​</span>&gt;<span class="sp trail"> </span> ');
  assert.equal(markup("abc\nab", { whitespace: true, maxWidth: 2 }), 'ab<span class="long">c</span><span class="eol"></span>\nab ');
  assert.equal(markup("😀😀😀", { whitespace: true, maxWidth: 2 }), '😀😀<span class="long">😀</span> ');
  assert.equal(markup("a bc\nab", { maxWidth: 2 }), 'a <span class="long">b</span><span class="long">c</span>\nab ');
  assert.equal(markup("a b"), "a b ");
});

test("markup marks matches, across lines", () => {
  assert.equal(markup("ab c\nde", { found: [[1, 2], [3, 6]] }), 'a<span class="match">b</span> <span class="match">c</span>\n<span class="match">d</span>e ');
});

test("search options: plain text, regex, case and whole words", () => {
  const find = (text, search, options) => matches(text, searchRegex(search, options)).map(([s, e]) => text.slice(s, e));
  assert.deepEqual(find("a.b axb A.B", "a.b"), ["a.b"]);
  assert.deepEqual(find("a.b axb A.B", "a.b", { regex: true }), ["a.b", "axb"]);
  assert.deepEqual(find("a.b axb A.B", "a.b", { ignoreCase: true }), ["a.b", "A.B"]);
  assert.deepEqual(find("cat cats café concat", "cat", { wholeWord: true }), ["cat"]);
  assert.deepEqual(find("café cafés", "café", { wholeWord: true }), ["café"]);
  assert.deepEqual(find("cat dog cats", "cat|dog", { regex: true, wholeWord: true }), ["cat", "dog"]);
  assert.deepEqual(find("one\ntwo", "^\\w", { regex: true }), ["o", "t"]);
  assert.deepEqual(find("abc", ""), []);
  assert.throws(() => searchRegex("(", { regex: true }), SyntaxError);
});

test("replace all", () => {
  assert.equal(replaceAll("a.b axb", searchRegex("a.b"), "$&!"), "$&! axb");
  assert.equal(replaceAll("John Smith", searchRegex("(\\w+) (\\w+)", { regex: true }), "$2, $1", { regex: true }), "Smith, John");
  assert.equal(replaceAll("a, b", searchRegex(", ", { regex: true }), "\\n", { regex: true }), "a\nb");
  assert.equal(replaceAll("one\ntwo", searchRegex("^", { regex: true }), "> ", { regex: true }), "> one\n> two");
});

test("replacements: $ tokens and preserving case", () => {
  const re = (find, options) => searchRegex(find, { regex: true, ...options });
  assert.equal(replaceAll("ab", re("(?<x>a)(b)"), "[$<x>|$2|$$|$&|$3|$12]", { regex: true }), "[a|b|$|ab|$3|a2]");
  const preserve = (text, find, replacement) => replaceAll(text, searchRegex(find, { ignoreCase: true }), replacement, { preserveCase: true });
  assert.equal(preserve("cat Cat CAT cAt", "cat", "dog"), "dog Dog DOG dog");
  assert.equal(preserve("a A", "a", "the"), "the The");
  assert.equal(preserve("iPhone", "iphone", "android"), "android");
  assert.equal(followCase("Cat", "big dog"), "Big dog");
  assert.equal(followCase("123", "x"), "x");
});

test("replacing one match, and marking the current one", () => {
  assert.equal(replaceAll("cat Cat cat", searchRegex("cat", { ignoreCase: true }), "dog", { preserveCase: true, at: 4 }), "cat Dog cat");
  assert.equal(replaceAll("a1 a2", searchRegex("a(\\d)", { regex: true }), "b$1", { regex: true, at: 3 }), "a1 b2");
  assert.equal(markup("ab ab", { found: [[0, 2], [3, 5]], current: 1 }), '<span class="match">a</span><span class="match">b</span> <span class="match current">a</span><span class="match current">b</span> ');
});

test("ignoring accents finds and replaces the text as it is", () => {
  assert.deepEqual(foldAccents("Zoë éx"), { folded: "Zoe ex", offsets: [0, 1, 2, 3, 4, 6, 7] });
  const find = (text, search, options) => matches(text, searchRegex(search, { ignoreAccents: true, ...options })).map(([s, e]) => text.slice(s, e));
  assert.deepEqual(find("Zoë zoe Zoë Dvořák", "zoe", { ignoreCase: true }), ["Zoë", "zoe", "Zoë"]);
  assert.deepEqual(find("cafe café", "café"), ["cafe", "café"]);
  assert.deepEqual(find("Dvořák ø", "dvorak|o", { regex: true, ignoreCase: true }), ["Dvořák"]);
  assert.deepEqual(find("naïve naïves", "naive", { wholeWord: true }), ["naïve"]);
  const re = searchRegex("(\\w+) (\\w+)", { regex: true, ignoreAccents: true });
  assert.equal(replaceAll("Zoë Brontë", re, "$2, $1 [$&]", { regex: true }), "Brontë, Zoë [Zoë Brontë]");
  assert.equal(replaceAll("Éclair éclair", searchRegex("eclair", { ignoreAccents: true, ignoreCase: true }), "cake", { preserveCase: true }), "Cake cake");
});

test("decoding HTML entities", () => {
  assert.equal(decodeEntities("&lt;b&gt; &amp;amp; &#233;&#xE9;&#xe9 caf&eacute; AT&T &bogus; &#0; &#x110000;"),
    "<b> &amp; ééé caf&eacute; AT&T &bogus; &#0; &#x110000;");
  assert.equal(decodeEntities("caf&eacute;", (name) => (name === "eacute" ? "é" : null)), "café");
});

test("stripping HTML", () => {
  const html = `<html><head><title>T</title><style>p{}</style></head><body>
    <h1>Title</h1>
    <p>One   <b>bold</b>
       line.<br>Next &amp; last</p><!-- note -->
    <ul><li>a</li><li>b</li></ul>
    <table><tr><td>x</td> <td>y</td></tr></table>
    <pre>  keep
    this</pre><script>alert(1)</script>
  </body></html>`;
  assert.equal(stripHtml(html), "Title\n\nOne bold line.\nNext & last\n\n• a\n• b\n\nx\ty\n\n  keep\n    this");
});

test("decoding URLs", () => {
  assert.equal(decodeUrl("caf%C3%A9%20au+lait %E9 100%"), "café au+lait %E9 100%");
  assert.equal(decodeUrl("q=caf%C3%A9+au+lait", { plus: true }), "q=café au lait");
});

test("unescaping backslashes", () => {
  assert.equal(unescapeBackslashes(String.raw`a\nb\t\"q\" \\ é\xe9\u{1F600}\U0001F600😀 \q \0 \01`), 'a\nb\t"q" \\ éé😀😀😀 \\q \0 \\01');
});

test("extract lists the matches, or the replacement for each", () => {
  const re = (find, options) => searchRegex(find, { regex: true, ...options });
  assert.equal(extract("a1 b22 c", re("\\d+")), "1\n22");
  assert.equal(extract("x", re("y")), "");
  assert.equal(extract("abc", re("x*")), "");
  assert.equal(extract("a1 b2", null), "");
  assert.equal(extract("ann@ex.com, bob@ex.com", re("(\\w+)@ex\\.com"), "$1", { regex: true }), "ann\nbob");
  assert.equal(extract("Cat cat CAT", searchRegex("cat", { ignoreCase: true })), "Cat\ncat\nCAT");
  assert.equal(extract("Cat cat CAT", searchRegex("cat", { ignoreCase: true }), "dog", { preserveCase: true }), "Dog\ndog\nDOG");
  assert.equal(extract("a.b axb", searchRegex("a.b"), "$1"), "$1");
  assert.equal(extract("Zoë Zoe", searchRegex("zoe", { ignoreCase: true, ignoreAccents: true })), "Zoë\nZoe");
});

test("compatible and removeAccents make characters plainer", () => {
  assert.equal(compatible("ﬁne Ａ 𝐁𝐨𝐥𝐝 x² ①"), "fine A Bold x2 1");
  assert.equal(compatible("café"), "café");
  assert.equal(removeAccents("Café Zoë Ångström naïve"), "Cafe Zoe Angstrom naive");
  assert.equal(removeAccents("cafe\u0301"), "cafe");
  assert.equal(removeAccents("ø ß ł"), "ø ß ł");
  assert.equal(removeAccents("が हिन्दी 한국"), "が हिन्दी 한국");
  assert.equal(removeAccents("Ελληνικά"), "Ελληνικα");
  assert.equal(removeAccents("йёжик"), "иежик");
  assert.equal(removeAccents("בְּרֵאשִׁית בָּרָא"), "בראשית ברא");
  assert.equal(removeAccents("שׁ ־ ׀ ׃"), "ש ־ ׀ ׃");
  assert.equal(removeAccents("أَهْلًا إِلَى آخِرِ ٱلْمَسْؤُول ئ ء"), "اهلا الى اخر ٱلمسوول ي ء");
});

test("removeAllAccents also plains letters with strokes and the like", () => {
  assert.equal(removeAllAccents("Łódź Øresund Đặng ħ ƒ"), "Lodz Oresund Dang h f");
  assert.equal(removeAllAccents("Æsir Œuvre Straße þorn ð ı"), "Aesir Oeuvre Strasse thorn d i");
  assert.equal(removeAllAccents("Þorn ÞORN Þ Æther ÆTHER STRAẞE Ĳs"), "Thorn THORN TH Aether AETHER STRASSE IJs");
  assert.equal(removeAllAccents("Þórn"), "Thorn");
  assert.equal(removeAllAccents("ғ қ ң ҋ Ґ"), "г к н и Г");
  assert.equal(removeAllAccents("ٱلْكِتَاب ټ ځ"), "الكتاب ت ح");
  assert.equal(removeAllAccents("café हिन्दी が ŋ"), "cafe हिन्दी が ŋ");
});

test("rot13 rotates letters", () => {
  assert.equal(rot13("Uryyb, Jbeyq! nm NM 123 é \u212a ſ"), "Hello, World! az AZ 123 é \u212a ſ");
  assert.equal(rot13(rot13("The quick brown fox")), "The quick brown fox");
});

test("expandTabs goes to the next tab stop", () => {
  assert.equal(expandTabs("\tx\nab\tc\nabcd\te"), "    x\nab  c\nabcd    e");
  assert.equal(expandTabs("a\t\tb", 8), "a               b");
  assert.equal(expandTabs("é\tx"), "é   x");
});
