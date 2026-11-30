// Build the data for the LGBTQ page: its playlists, Queer Old Songs and LGBTQ Jazz.
//
// Usage: node scripts/lgbtq-data.mjs
//
// The playlists are kept in this repo, to edit directly, a row per song:
// - src/lgbtq/queer-old-songs.csv, in order of year: the year, language (as sung: English, French, Yiddish
//   and so on), song and artist (as in the playlist's sheet, which is where the years and languages come
//   from), the track as it is on Apple Music (title, artist, album, ISRC and ID) and its YouTube link
// - src/lgbtq/lgbtq-jazz.csv, one song per queer songwriter (or pair of them), in order of their birth:
//   their years of birth and death (none if living; "~1974" for an estimate, "~~1974" for a rough one),
//   names and nationalities (as in "American"; for a pair, the names separated by " & " and the rest by
//   ";"), any note (such as who arranged it), whether they had other co-writers ("yes"), the song and
//   artist as shown, the track as it is on Apple Music and its YouTube link
// Writes src/lgbtq/data.json:
// - lists: for each playlist (queer, jazz), its songs in order, each with its song, artist and YouTube
//   video ID (or null without a link), and:
//   - queer: its year and language
//   - jazz: its songwriters (each with name, nationality, born, died and approx: 1 for an estimated birth
//     year, 2 for a rough one), year and approx (the first songwriter's), any note and mixed (whether it
//     had co-writers)
// - flags: the flag for each language (none for Yiddish, which has no flag) and songwriter nationality;
//   English's and American's are only shown on their filters, not on the cards
// The build fails on a language it doesn't know, a year that's missing or out of order, or a link it
// can't read.

import { readFile, writeFile } from "node:fs/promises";
import { parseCsv } from "./csv.mjs";

const FLAGS = {
  English: "🇺🇸", Bosnian: "🇧🇦", Croatian: "🇭🇷", Danish: "🇩🇰", Dutch: "🇳🇱", Finnish: "🇫🇮", French: "🇫🇷", German: "🇩🇪",
  Italian: "🇮🇹", Portuguese: "🇵🇹", Serbian: "🇷🇸", Slovene: "🇸🇮", Spanish: "🇪🇸", Turkish: "🇹🇷", Yiddish: "",
};
// the flag for each songwriter nationality (LGBTQ Jazz); American's is only shown on its filter
const NATIONALITIES = {
  American: "🇺🇸", Australian: "🇦🇺", Belgian: "🇧🇪", Brazilian: "🇧🇷", British: "🇬🇧", Canadian: "🇨🇦", Chinese: "🇨🇳", Finnish: "🇫🇮",
  French: "🇫🇷", German: "🇩🇪", Israeli: "🇮🇱", Pakistani: "🇵🇰", Russian: "🇷🇺", Spanish: "🇪🇸", Swiss: "🇨🇭",
};
const LISTS = { queer: "queer-old-songs.csv", jazz: "lgbtq-jazz.csv" };

const src = (file) => new URL(`../src/lgbtq/${file}`, import.meta.url);

const lists = {};
for (const [list, file] of Object.entries(LISTS)) {
  const [header, ...rows] = parseCsv(await readFile(src(file), "utf8")).filter((r) => r.some((s) => s.trim()));
  const col = (r, name) => (r[header.indexOf(name)] ?? "").trim();
  lists[list] = rows.map((r) => {
    const [song, artist, link] = ["Song", "Artist", "YouTube link"].map((c) => col(r, c));
    const where = `${file}: ${song}`;
    if (!song || !artist) throw new Error(`${where}: no song or artist`);
    const id = link.match(/youtu(?:\.be\/|be\.com\/watch\?v=)([\w-]{11})\b/);
    if (link && !id) throw new Error(`${where}: unrecognised YouTube link ${link}`);
    const video = id ? id[1] : null;
    if (list === "jazz") {
      const names = col(r, "Songwriter").split(" & "), born = col(r, "Born").split(";"), died = col(r, "Died").split(";");
      const nationalities = col(r, "Nationality").split(";").map((n) => n.trim());
      if (born.length !== names.length || nationalities.length !== names.length) throw new Error(`${where}: ${names.length} songwriters but ${born.length} birth years and ${nationalities.length} nationalities`);
      for (const n of nationalities) if (!(n in NATIONALITIES)) throw new Error(`${where}: unknown nationality ${n} (add it to NATIONALITIES)`);
      const writers = names.map((name, i) => {
        const b = born[i].trim().match(/^(~{0,2})(\d{4})$/);
        if (!b) throw new Error(`${where}: bad birth year ${born[i]}`);
        const d = (died[i] ?? "").trim();
        if (d && !/^\d{4}$/.test(d)) throw new Error(`${where}: bad death year ${d}`);
        return { name: name.trim(), nationality: nationalities[i], born: Number(b[2]), approx: b[1].length, died: d ? Number(d) : null };
      });
      const first = writers.reduce((a, w) => (w.born < a.born ? w : a));
      const mixed = col(r, "Co-writers");
      if (mixed && mixed !== "yes") throw new Error(`${where}: co-writers should be "yes" or blank, not ${mixed}`);
      return { song, artist, writers, year: first.born, approx: first.approx, note: col(r, "Note") || null, mixed: Boolean(mixed), video };
    }
    const [year, language] = ["Year", "Language"].map((c) => col(r, c));
    if (!/^\d{4}$/.test(year)) throw new Error(`${where}: bad year ${year}`);
    if (!(language in FLAGS)) throw new Error(`${where}: unknown language ${language} (add it to FLAGS)`);
    return { year: Number(year), language, song, artist, video };
  });
  lists[list].forEach((s, i) => { if (i && s.year < lists[list][i - 1].year) throw new Error(`${file}: ${s.song}: out of order`); });
}

const flags = Object.fromEntries(Object.entries({ ...FLAGS, ...NATIONALITIES }).filter(([, f]) => f));
const json = JSON.stringify({ lists, flags });
await writeFile(src("data.json"), json);
console.log(`Wrote src/lgbtq/data.json: ${Object.entries(lists).map(([l, s]) => `${s.length} ${l} songs (${s.filter((x) => !x.video).length} without a link)`).join(", ")}, ${Math.round(json.length / 1024)} KB`);
