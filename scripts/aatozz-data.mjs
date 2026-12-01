// Build the data for the Aa to Zz page's three playlists: Aa to Zz, a song with a one-word title for each
// pair of first and last letters, Count Up, songs whose titles have more and more words, and One, songs
// with one-character titles.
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
//
// Count Up is in src/aatozz/countup.csv, with the same columns (its song is the full title, which Apple
// Music sometimes cuts short, without extras like "(Remastered)"), and goes in data.json as countup:
// songs in order, each with its number of words (see words in src/aatozz/filter.js), song, artist and
// video ID. The build fails if the numbers of words don't go up, or on a link it can't read.
//
// One is in src/aatozz/one.csv, with the same columns (its song is the title without extras like
// "(feat. …)", corrected where Apple Music has it wrong, as with "s", not "S"), and goes in data.json as
// one: songs in order, each with its character (see charOf in src/aatozz/filter.js), song, artist and
// video ID. The build fails if a title isn't one character, or the characters don't go up in Unicode
// order, or on a link it can't read.

import { readFile, writeFile } from "node:fs/promises";
import { parseCsv } from "./csv.mjs";
import { charOf, codePoint, LETTERS, pairOf, words } from "../src/aatozz/filter.js";

const src = (file) => new URL(`../src/aatozz/${file}`, import.meta.url);

async function readRows(file) {
  const [header, ...rows] = parseCsv(await readFile(src(file), "utf8")).filter((r) => r.some((s) => s.trim()));
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])));
}

function video(link, where) {
  const id = link.match(/youtu(?:\.be\/|be\.com\/watch\?v=)([\w-]{11})\b/);
  if (link && !id) throw new Error(`${where}: unrecognised YouTube link ${link}`);
  return id ? id[1] : null;
}

const pairs = LETTERS.flatMap((a) => LETTERS.map((b) => a + b));
const songs = (await readRows("aatozz.csv")).map((r, i) => {
  const where = `aatozz.csv: ${r.Song || r.Track}`;
  const pair = pairOf(r.Song);
  if (pair !== pairs[i]) throw new Error(`${where}: expected a song for ${pairs[i]}, not ${pair}`);
  return { pair, song: r.Song, artist: r.Artist, video: video(r["YouTube link"], where) };
});
if (songs.length !== pairs.length) throw new Error(`aatozz.csv: ${songs.length} songs, not ${pairs.length}`);

const countup = (await readRows("countup.csv")).map((r) => {
  const where = `countup.csv: ${r.Song || r.Track}`;
  if (!r.Song) throw new Error(`${where}: no song`);
  return { words: words(r.Song).length, song: r.Song, artist: r.Artist, video: video(r["YouTube link"], where) };
});
countup.forEach((s, i) => {
  if (i && s.words <= countup[i - 1].words) throw new Error(`countup.csv: ${s.song}: ${s.words} words, after ${countup[i - 1].words}`);
});

const one = (await readRows("one.csv")).map((r) => {
  const where = `one.csv: ${r.Song || r.Track}`;
  const char = charOf(r.Song);
  if (!char) throw new Error(`${where}: not one character`);
  return { char, song: r.Song, artist: r.Artist, video: video(r["YouTube link"], where) };
});
one.forEach((s, i) => {
  const before = one[i - 1]?.char;
  if (i && s.char.codePointAt(0) <= before.codePointAt(0)) throw new Error(`one.csv: ${s.song} (${codePoint(s.char)}) after ${one[i - 1].song} (${codePoint(before)})`);
});

const unlinked = (list) => list.filter((s) => !s.video).length;
const json = JSON.stringify({ songs, countup, one });
await writeFile(src("data.json"), json);
console.log(`Wrote src/aatozz/data.json: ${songs.length} Aa to Zz songs (${unlinked(songs)} without a link), ${countup.length} Count Up songs (${unlinked(countup)} without a link) and ${one.length} One songs (${unlinked(one)} without a link), ${Math.round(json.length / 1024)} KB`);
