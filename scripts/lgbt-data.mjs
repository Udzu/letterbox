// Build the data for the LGBT page: the Queer Old Songs playlist (with room for more playlists later).
//
// Usage: node scripts/lgbt-data.mjs
//
// The playlist is kept in this repo, as src/lgbt/queer-old-songs.csv, to edit directly: a row per song,
// in order of year, with the year, language (as sung: English, French, Yiddish and so on), song and
// artist (as in the playlist's sheet, which is where the years and languages come from), the track as it
// is on Apple Music (title, artist, album, ISRC and ID) and its YouTube link. Writes src/lgbt/data.json:
// - lists: for each playlist (queer), its songs in order, each with its year, language, song, artist and
//   YouTube video ID (or null without a link)
// - flags: the flag for each language (none for Yiddish, which has no flag); English's is only shown on
//   its filter, not on the cards
// The build fails on a language it doesn't know, a year that's missing or out of order, or a link it
// can't read.

import { readFile, writeFile } from "node:fs/promises";
import { parseCsv } from "./csv.mjs";

const FLAGS = {
  English: "🇺🇸", Bosnian: "🇧🇦", Croatian: "🇭🇷", Danish: "🇩🇰", Dutch: "🇳🇱", Finnish: "🇫🇮", French: "🇫🇷", German: "🇩🇪",
  Italian: "🇮🇹", Portuguese: "🇵🇹", Serbian: "🇷🇸", Slovene: "🇸🇮", Spanish: "🇪🇸", Turkish: "🇹🇷", Yiddish: "",
};
const LISTS = { queer: "queer-old-songs.csv" };

const src = (file) => new URL(`../src/lgbt/${file}`, import.meta.url);

const lists = {};
for (const [list, file] of Object.entries(LISTS)) {
  const [header, ...rows] = parseCsv(await readFile(src(file), "utf8")).filter((r) => r.some((s) => s.trim()));
  const col = (r, name) => (r[header.indexOf(name)] ?? "").trim();
  lists[list] = rows.map((r) => {
    const [year, language, song, artist, link] = ["Year", "Language", "Song", "Artist", "YouTube link"].map((c) => col(r, c));
    const where = `${file}: ${song}`;
    if (!/^\d{4}$/.test(year)) throw new Error(`${where}: bad year ${year}`);
    if (!(language in FLAGS)) throw new Error(`${where}: unknown language ${language} (add it to FLAGS)`);
    if (!song || !artist) throw new Error(`${where}: no song or artist`);
    const id = link.match(/youtu(?:\.be\/|be\.com\/watch\?v=)([\w-]{11})\b/);
    if (link && !id) throw new Error(`${where}: unrecognised YouTube link ${link}`);
    return { year: Number(year), language, song, artist, video: id ? id[1] : null };
  });
  lists[list].forEach((s, i) => { if (i && s.year < lists[list][i - 1].year) throw new Error(`${file}: ${s.song}: out of order`); });
}

const flags = Object.fromEntries(Object.entries(FLAGS).filter(([, f]) => f));
const json = JSON.stringify({ lists, flags });
await writeFile(src("data.json"), json);
console.log(`Wrote src/lgbt/data.json: ${Object.entries(lists).map(([l, s]) => `${s.length} ${l} songs (${s.filter((x) => !x.video).length} without a link)`).join(", ")}, ${Math.round(json.length / 1024)} KB`);
