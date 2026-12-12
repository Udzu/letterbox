import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CATEGORIES, FOOTER, nav, navFiles, withFooter } from "../scripts/nav.mjs";

const root = new URL("..", import.meta.url).pathname;
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("the nav has the categories, bolds the current page, and lists the current category's pages", () => {
  assert.match(nav("dice.html"), /<a href="maths.html" style="font-weight: bold">Maths<\/a>.*<div class="pages"[^>]*>.*<b>Dice<\/b>/);
  assert.doesNotMatch(nav("dice.html"), /stage\.html|anagrams\.html/);
  assert.match(nav("stage.html"), /<div class="pages"[^>]*>.*<b>Stage<\/b>/);
  assert.match(nav("stage.html"), /<a href="playlists.html" style="font-weight: bold">Playlists<\/a>/);
  assert.match(nav("stage.html"), /<a href="letters.html">Letters<\/a>/);
  assert.match(nav("playlists.html"), /<b>Playlists<\/b>.*<div class="pages"[^>]*><a href="aatozz.html">/);
  assert.equal(nav("index.html"), '<nav><img src="icons/icon.svg" alt="Letterbox" title="Letterbox"> &nbsp;|&nbsp; <a href="letters.html">Letters</a>&nbsp;· <a href="maths.html">Maths</a>&nbsp;· <a href="playlists.html">Playlists</a></nav>');
  assert.match(nav("tidy.html"), /Wordlists<\/a>&nbsp;&nbsp;\|&nbsp; <a href="ladders.html">Ladders<\/a>&nbsp;· <a href="search.html">Search<\/a>&nbsp;· <a href="words.html">/);
  assert.match(nav("dice.html"), /L-Systems<\/a>&nbsp;&nbsp;\|&nbsp; <a href="numbers.html">/);
  assert.doesNotMatch(nav("stage.html"), /<div class="pages".*\|/);
  assert.throws(() => nav("nowhere.html"));
});

test("every page's nav is the generated one (run node scripts/nav.mjs)", async () => {
  for (const [file, page] of await navFiles(root)) assert.equal(read(file).match(/<nav>.*?<\/nav>/s)[0], nav(page), file);
});

test("every page ends with the footer", async () => {
  for (const [file] of await navFiles(root)) assert.equal(read(file).match(/<footer\b.*?<\/footer>\s*<\/body>/s)?.[0].split(/\s*<\/body>/)[0], FOOTER, file);
  assert.equal(withFooter("<body>x</body>"), `<body>x${FOOTER}\n</body>`);
  assert.equal(withFooter(`<body>x${FOOTER.replace("AI", "A")}\n</body>`), `<body>x${FOOTER}\n</body>`);
});

test("each category's index has a box for each of its pages, and the main index lists them all", () => {
  const boxes = (file) => [...read(file).matchAll(/<li[^>]*><a href="([\w-]+\.html)"/g)].map((m) => m[1]);
  const index = read("index.html");
  for (const c of CATEGORIES) {
    assert.deepEqual(boxes(c.page), c.pages.map(([f]) => f), c.page);
    assert.ok(index.includes(`<a href="${c.page}" class="name">${c.name}</a>`), c.name);
    const listed = [...index.split(`<a href="${c.page}" class="name">`)[1].split("</li>")[0].matchAll(/<a href="([\w-]+\.html)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(listed, c.pages.map(([f, n]) => [f, n]), c.name);
    const games = [...index.split(`<a href="${c.page}" class="name">`)[1].split("</li>")[0].matchAll(/<a href="([\w-]+\.html)" class="game"/g)].map((m) => m[1]);
    assert.deepEqual(games, c.pages.filter((p) => p[2] === "game").map(([f]) => f), `${c.name} games`);
  }
});
