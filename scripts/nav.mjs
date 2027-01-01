import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// Write the title bar (the <nav>) and the footer of every page from the list of pages below.
//
// Usage: node scripts/nav.mjs (run by npm run build, before the pages are built)
//
// The bar's first line has the site icon (linking to the index) and the three categories, each linking
// to its own index (Letters, Maths and Playlists). On a category's index and its pages, a second line
// has the category's pages. The current page or category index is in bold, and on a category's pages
// the category is a bold link (back to its index). A category's games come last, after a bar. To add a
// page, add it below (marking games) and give it a box on its category's index (the main index lists them too).

export const CATEGORIES = [
  { page: "letters.html", name: "Letters", pages: [
    ["anagrams.html", "Anagrams"], ["format.html", "Format"], ["lipograms.html", "Lipograms"], ["palindromes.html", "Palindromes"], ["pangrams.html", "Pangrams"],
    ["patterns.html", "Patterns"], ["rhymes.html", "Rhymes"], ["tidy.html", "Tidy"], ["unicode.html", "Unicode"], ["wordlists.html", "Wordlists"],
    ["ladders.html", "Ladders", "game"], ["search.html", "Search", "game"], ["words.html", "Words", "game"]] },
  { page: "maths.html", name: "Maths", pages: [
    ["automata.html", "Automata"], ["dates.html", "Dates"], ["dice.html", "Dice"], ["lsystems.html", "L-Systems"], ["metronome.html", "Metronome"], ["numbers.html", "Numbers", "game"], ["shading.html", "Shading", "game"], ["squares.html", "Squares", "game"], ["toggles.html", "Toggles", "game"]] },
  { page: "playlists.html", name: "Playlists", pages: [
    ["aatozz.html", "Aa to Zz"], ["calendar.html", "Calendar"], ["chrismukkah.html", "Chrismukkah"], ["classical.html", "Classical"], ["countries.html", "Countries"],
    ["lgbtq.html", "LGBTQ"], ["lingtape.html", "Lingtape"], ["stage.html", "Stage"], ["women.html", "Women"]] },
];

const SEPARATOR = " &nbsp;|&nbsp; ";
const DOT = "&nbsp;· "; // a line can break after the dot, but not before it
const GAMES = "&nbsp;&nbsp;|&nbsp; "; // before a category's games (listed last), breaking the same way
const link = ([file, name], page) => (file === page ? `<b>${name}</b>` : `<a href="${file}">${name}</a>`);

// The <nav> for a page (its output file name, e.g. "dice.html", or "index.html").
export function nav(page) {
  const category = CATEGORIES.find((c) => c.page === page || c.pages.some(([file]) => file === page));
  if (page !== "index.html" && !category) throw new Error(`${page} isn't in scripts/nav.mjs`);
  const icon = page === "index.html" ? '<img src="icons/icon.svg" alt="Letterbox" title="Letterbox">'
    : '<a href="index.html" title="Letterbox"><img src="icons/icon.svg" alt="Letterbox"></a>';
  // (the current category, on one of its pages: a bold link, styled here rather than in each page's styles)
  const section = (c) => (c === category && c.page !== page ? `<a href="${c.page}" style="font-weight: bold">${c.name}</a>` : link([c.page, c.name], page));
  const first = icon + SEPARATOR + CATEGORIES.map(section).join(DOT);
  if (!category) return `<nav>${first}</nav>`;
  // (styled here rather than in each page's own styles)
  const pages = category.pages.map((p, i) => (i === 0 ? "" : p[2] === "game" && category.pages[i - 1][2] !== "game" ? GAMES : DOT) + link(p, page)).join("");
  return `<nav><div>${first}</div><div class="pages" style="margin-top: 3px">${pages}</div></nav>`;
}

// The footer at the end of every page (styled here rather than in each page's own styles).
export const FOOTER = '<footer style="margin-top: 40px; padding-top: 12px; border-top: 1px solid #ddd; text-align: center; font-size: 0.8rem; color: #666">'
  + "Unless otherwise stated, the content of this site is in the <a href=\"https://github.com/Udzu/letterbox/blob/main/LICENSE\">public domain</a>. The site was implemented with the help of AI.</footer>";

// the files holding each page's nav: the page templates (written to <name>.html) and the pages kept as is
export async function navFiles(root) {
  const files = [];
  for (const dir of await readdir(path.join(root, "src"))) {
    const template = path.join("src", dir, `${dir}.template.html`);
    try {
      await readFile(path.join(root, template));
      files.push([template, `${dir}.html`]);
    } catch {}
  }
  const built = new Set(files.map(([, page]) => page));
  for (const file of await readdir(root)) {
    if (file.endsWith(".html") && !built.has(file) && (await readFile(path.join(root, file), "utf8")).includes("<nav>")) files.push([file, file]);
  }
  return files;
}

const NAV = /<nav>.*?<\/nav>/s;
const FOOTER_TAG = /<footer\b.*?<\/footer>/s;

// A page with its footer written (replacing the old one, or added at the end of the body).
export function withFooter(text) {
  if (FOOTER_TAG.test(text)) return text.replace(FOOTER_TAG, FOOTER);
  if (text.split("</body>").length !== 2) throw new Error("expected one </body>");
  return text.replace("</body>", `${FOOTER}\n</body>`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
  let changed = 0;
  for (const [file, page] of await navFiles(root)) {
    const text = await readFile(path.join(root, file), "utf8");
    if (!NAV.test(text)) throw new Error(`${file} has no <nav>`);
    const updated = withFooter(text.replace(NAV, nav(page)));
    if (updated !== text) { await writeFile(path.join(root, file), updated); changed++; }
  }
  console.log(`Updated the nav and footer in ${changed} file${changed === 1 ? "" : "s"}`);
}
