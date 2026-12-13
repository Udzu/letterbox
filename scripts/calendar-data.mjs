// Build the data for the Calendar page: songs named after dates through the year, from New Year's Day to
// New Year's Eve.
//
// Usage: node scripts/calendar-data.mjs
//
// The playlist is kept in this repo, as src/calendar/calendar.csv, to edit directly: a row per song, in
// order, with its date (see parseDate in src/calendar/filter.js: "04-23" for St. George's Day, with the
// year when the title names one, "1992-04-29", and past the month's end for a date that doesn't exist,
// "08-33"), its song (the title without extras like "(Remastered)"), the track as it is on Apple Music
// (title, artist, album, ISRC and ID) and its YouTube link. Writes src/calendar/data.json: songs in order,
// each with its month, day, year (or null), song, artist and YouTube video ID (or null without a link).
// The build fails on a date it can't read, dates out of order or repeated, or a link it can't read.

import { readFile, writeFile } from "node:fs/promises";
import { parseCsv } from "./csv.mjs";
import { parseDate } from "../src/calendar/filter.js";

const src = (file) => new URL(`../src/calendar/${file}`, import.meta.url);

const [header, ...rows] = parseCsv(await readFile(src("calendar.csv"), "utf8")).filter((r) => r.some((s) => s.trim()));
const songs = rows.map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()]))).map((r) => {
  const where = `calendar.csv: ${r.Song || r.Track}`;
  const date = parseDate(r.Date);
  if (!date) throw new Error(`${where}: unrecognised date ${r.Date}`);
  const link = r["YouTube link"], id = link.match(/youtu(?:\.be\/|be\.com\/watch\?v=)([\w-]{11})\b/);
  if (link && !id) throw new Error(`${where}: unrecognised YouTube link ${link}`);
  return { ...date, song: r.Song, artist: r.Artist, video: id ? id[1] : null };
});
songs.forEach((s, i) => {
  const before = songs[i - 1];
  if (before && (s.month < before.month || (s.month === before.month && s.day <= before.day))) {
    throw new Error(`calendar.csv: ${s.song} (${s.month}-${s.day}) after ${before.song} (${before.month}-${before.day})`);
  }
});

const json = JSON.stringify({ songs });
await writeFile(src("data.json"), json);
console.log(`Wrote src/calendar/data.json: ${songs.length} songs (${songs.filter((s) => !s.video).length} without a link), ${Math.round(json.length / 1024)} KB`);
