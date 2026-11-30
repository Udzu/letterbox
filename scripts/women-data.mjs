// Build the data for the Women page: the 100 Women Challenge playlist, songs named after historical women.
//
// Usage: node scripts/women-data.mjs
//
// The playlist is kept in this repo, as src/women/women.csv, to edit directly: a row per song, in order of
// the woman's birth, with her years of birth and death ("~1412" for an estimate, "~~870 BC" for a rough
// one, "?" for an unknown death), her name, her occupations (one or two of OCCUPATIONS in
// src/women/filter.js, the main one first, separated by ";"), the song's place when sorted by name (as
// the Apple Music playlist is, roughly by surname), the song and artist as shown, the track as it is
// on Apple Music (title, artist, album, ISRC and ID) and its YouTube link. A song about several women
// (the Schuyler Sisters) has their names separated by " & " and their years by ";".
// Writes src/women/data.json: songs, in order, each with its song, artist, occupations, nameOrder,
// YouTube video ID (or null without a link), women (each with name, born, died, approx: 1 for an estimated birth year, 2
// for a rough one, and diedApprox), and year and approx (the first woman's birth; negative for BC).
// The build fails on a year it can't read or out of order, an unknown occupation, or a link it can't read.

import { readFile, writeFile } from "node:fs/promises";
import { parseCsv } from "./csv.mjs";
import { OCCUPATIONS } from "../src/women/filter.js";

const src = (file) => new URL(`../src/women/${file}`, import.meta.url);
const [header, ...rows] = parseCsv(await readFile(src("women.csv"), "utf8")).filter((r) => r.some((s) => s.trim()));
const col = (r, name) => (r[header.indexOf(name)] ?? "").trim();

// "~1412" → [1412, 1], "~~870 BC" → [-870, 2], "?" → [null, 0]
function year(text, where) {
  if (text === "?") return [null, 0];
  const m = text.match(/^(~{0,2})(\d{1,4})( BC)?$/);
  if (!m) throw new Error(`${where}: bad year ${text}`);
  return [m[3] ? -Number(m[2]) : Number(m[2]), m[1].length];
}

const songs = rows.map((r) => {
  const [song, artist, link, nameOrder] = ["Song", "Artist", "YouTube link", "Name order"].map((c) => col(r, c));
  const where = `women.csv: ${song}`;
  if (!song || !artist) throw new Error(`${where}: no song or artist`);
  if (!/^\d+$/.test(nameOrder)) throw new Error(`${where}: bad name order ${nameOrder}`);
  const names = col(r, "Woman").split(" & "), born = col(r, "Born").split(";"), died = col(r, "Died").split(";");
  if (born.length !== names.length || died.length !== names.length) throw new Error(`${where}: ${names.length} women but ${born.length} births and ${died.length} deaths`);
  const women = names.map((name, i) => {
    const [b, approx] = year(born[i].trim(), where);
    const [d, diedApprox] = year(died[i].trim(), where);
    if (b === null) throw new Error(`${where}: no birth year`);
    return { name: name.trim(), born: b, approx, died: d, diedApprox };
  });
  const occupations = col(r, "Occupation").split(";").map((s) => s.trim()).filter(Boolean);
  if (!occupations.length) throw new Error(`${where}: no occupation`);
  for (const o of occupations) if (!OCCUPATIONS.includes(o)) throw new Error(`${where}: unknown occupation ${o} (add it to OCCUPATIONS)`);
  const id = link.match(/youtu(?:\.be\/|be\.com\/watch\?v=)([\w-]{11})\b/);
  if (link && !id) throw new Error(`${where}: unrecognised YouTube link ${link}`);
  return { song, artist, occupations, nameOrder: Number(nameOrder), video: id ? id[1] : null, women, year: women[0].born, approx: women[0].approx };
});
songs.forEach((s, i) => { if (i && s.year < songs[i - 1].year) throw new Error(`women.csv: ${s.song}: out of order`); });
const orders = songs.map((s) => s.nameOrder).sort((a, b) => a - b);
orders.forEach((n, i) => { if (n !== i + 1) throw new Error(`women.csv: the name orders should be 1 to ${songs.length}, each once`); });

const json = JSON.stringify({ songs });
await writeFile(src("data.json"), json);
console.log(`Wrote src/women/data.json: ${songs.length} songs (${songs.filter((s) => !s.video).length} without a link), ${Math.round(json.length / 1024)} KB`);
