import { test } from "node:test";
import assert from "node:assert/strict";
import { compile, explainer, matches, PatternError } from "../src/patterns/index.js";
import { seededRandom } from "./helpers.js";

// every string over the alphabet up to the given length
function* strings(alphabet, length) {
  yield "";
  let level = [""];
  for (let n = 1; n <= length; n++) {
    level = level.flatMap((s) => [...alphabet].map((c) => s + c));
    yield* level;
  }
}

// \A and \z mean what ^ and $ do in JavaScript (without the m flag), wherever they are
function sameAsJs(pattern, length = 6) {
  const nfa = compile(pattern);
  const js = new RegExp(`^(?:${pattern.replaceAll("\\A", "^").replaceAll("\\z", "$")})$`, "u");
  for (const s of strings("ab", length)) assert.equal(matches(nfa, s), js.test(s), `${pattern} on "${s}"`);
}

test("anchors inside groups", () => {
  for (const pattern of [
    "\\Aab\\z",
    "(y|(?!\\A)x)+".replaceAll("y", "a").replaceAll("x", "b"),
    "(\\Aa|b)+",
    "(a|b\\z)+",
    "(\\Aa|b)*(a\\z|b)*",
    "a*(\\A|b)a*",
    "(a\\z|\\Ab|ab)*",
    "((?!\\A)a|\\Ab*a)(ba*)*",
    "(a(?=\\z)b|b)*",
    "(\\A\\z|a)b?",
    "(?!\\A)",
    "\\A\\A\\z\\z",
    "a\\Ab",
    "(a|\\A){2,4}b",
    "(\\Ab|a)?(\\Ab|a)?",
  ]) sameAsJs(pattern);
  // the example from PCRE that prompted them
  const hearts = "(((?!\\A)💗|\\A💗*💙)(🤍💗*💙)*💙)+";
  const nfa = compile(hearts);
  const js = /^(((?!^)💗|^💗*💙)(🤍💗*💙)*💙)+$/u;
  for (const s of strings(["💗", "💙", "🤍"], 7)) assert.equal(matches(nfa, s), js.test(s), s);
});

test("anchors in random patterns", () => {
  const random = seededRandom(7);
  const pick = (xs) => xs[Math.floor(random() * xs.length)];
  const atom = (depth) => {
    const r = random();
    if (r < 0.25) return pick(["a", "b", "\\A", "\\z"]);
    if (r < 0.35) return pick(["(?!\\A)", "(?=\\z)", "(?<!\\z)", "(?<=\\A)"]);
    if (depth > 2) return pick(["a", "b"]);
    const group = `(${expr(depth + 1)})`;
    return group + pick(["", "", "*", "+", "?", "{1,2}"]);
  };
  const expr = (depth) => {
    const seq = () => Array.from({ length: 1 + Math.floor(random() * 3) }, () => atom(depth)).join("");
    return random() < 0.3 ? `${seq()}|${seq()}` : seq();
  };
  let tested = 0;
  for (let i = 0; i < 1000; i++) {
    const pattern = expr(0);
    try {
      compile(pattern);
    } catch (e) {
      if (e instanceof PatternError) continue; // (as with a lookaround at the end of a group)
      throw e;
    }
    sameAsJs(pattern, 5);
    tested++;
  }
  assert.ok(tested > 300, `only ${tested} patterns tested`);
});

test("anchors where they can't go", () => {
  const error = (pattern, message) => assert.throws(() => compile(pattern), (e) => e instanceof PatternError && message.test(e.message), pattern);
  error("(?r:\\Aab)", /\\A can't be used inside \(\?r:\.\.\.\)/);
  error("(a\\z)^b", /\\z can't be used inside the \^ operator/);
  error("(?[1:]:\\Aab)", /inside a slice/);
  error("(?<v>\\Aa)(?&v)", /\(\?&v\) can't be used/);
  error("(\\Aa){30}", /more than 20/);
  error("[\\A]", /can't be used inside classes/);
  error("\\Z", /Write \\z/);
  error("\\A+", /can't be repeated/);
  // ignoring case or accents, or shifting letters, keeps characters in place
  assert.ok(matches(compile("(?i:(\\AA|b)+)"), "abb"));
  assert.ok(!matches(compile("(?i:(\\AA|b)+)"), "bab"));
  assert.ok(matches(compile("(?c1:(\\Aa|b)+)"), "bcc"));
  // a named pattern with an anchor is fine where it's defined
  assert.ok(matches(compile("(?<v>\\Aa|b)+"), "abb"));
});

test("explaining a pattern with anchors", () => {
  const explain = explainer("(y|(?!\\A)x)+");
  assert.equal(explain("xyy"), null);
  const rows = explain("yxx").rows.map((r) => r.label);
  assert.deepEqual(rows, ["(y|(?!\\A)x)+", "y|(?!\\A)x", "y|(?!\\A)x", "(?!\\A)", "y|(?!\\A)x", "(?!\\A)"]);
});
