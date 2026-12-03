import { test } from "node:test";
import assert from "node:assert/strict";
import { counts, lower, plain, reflow, sentence, sentences, squeeze, title, trim, unindent, unwrap, upper } from "../src/tidy/tidy.js";
import { whitespaceMarkup } from "../src/tidy/whitespace.js";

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

test("whitespace markup marks spaces, tabs, odd and invisible characters, line ends and trailing whitespace", () => {
  assert.equal(whitespaceMarkup("a b\t\n< ​> "),
    'a<span class="sp"> </span>b<span class="tab trail">\t</span><span class="eol"></span>\n'
    + '&lt;<span class="odd"> </span><span class="zw">​</span>&gt;<span class="sp trail"> </span> ');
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

test("whitespace markup marks text past the width", () => {
  assert.equal(whitespaceMarkup("abcd\nab", 2), 'ab<span class="long">cd</span><span class="eol"></span>\nab ');
  assert.equal(whitespaceMarkup("😀😀😀", 2), '😀😀<span class="long">😀</span> ');
});
