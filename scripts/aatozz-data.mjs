// Build the data for the Aa to Zz page: a playlist with a song with a one-word title for each pair of
// first and last letters, from Aa to Zz.
//
// Usage: node scripts/aatozz-data.mjs
//
// The playlist is kept in this repo, as src/aatozz/aatozz.csv, to edit directly: a row per song, in
// order, with its song (the title without extras like "(Remastered)" or "(feat. …)"), the track as it
// is on Apple Music (title, artist, album, ISRC and ID, blank for a song no longer there), and its YouTube
// link. Writes src/aatozz/data.json: songs in order (Aa, Ab, … Zz), each with its pair of first and last
// letters (ignoring anything but letters, so "G. O. V." is gv), song, artist and YouTube video ID (or
// null without a link). The build fails if a pair is missing, repeated or out of order, or on a link it
// can't read.

import { readFile, writeFile } from "node:fs/promises";
import { parseCsv } from "./csv.mjs";
import { LETTERS, pairOf } from "../src/aatozz/filter.js";

const src = (file) => new URL(`../src/aatozz/${file}`, import.meta.url);

const [header, ...rows] = parseCsv(await readFile(src("aatozz.csv"), "utf8")).filter((r) => r.some((s) => s.trim()));
const col = (r, name) => (r[header.indexOf(name)] ?? "").trim();

const pairs = LETTERS.flatMap((a) => LETTERS.map((b) => a + b));
const songs = rows.map((r, i) => {
  const [song, artist, link] = ["Song", "Artist", "YouTube link"].map((c) => col(r, c));
  const where = `aatozz.csv: ${song || col(r, "Track")}`;
  const pair = pairOf(song);
  if (pair !== pairs[i]) throw new Error(`${where}: expected a song for ${pairs[i]}, not ${pair}`);
  const id = link.match(/youtu(?:\.be\/|be\.com\/watch\?v=)([\w-]{11})\b/);
  if (link && !id) throw new Error(`${where}: unrecognised YouTube link ${link}`);
  return { pair, song, artist, video: id ? id[1] : null };
});
if (songs.length !== pairs.length) throw new Error(`aatozz.csv: ${songs.length} songs, not ${pairs.length}`);

const unlinked = songs.filter((s) => !s.video).length;
const json = JSON.stringify({ songs });
await writeFile(src("data.json"), json);
console.log(`Wrote src/aatozz/data.json: ${songs.length} songs (${unlinked} without a link), ${Math.round(json.length / 1024)} KB`);
