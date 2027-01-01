import { test } from "node:test";
import assert from "node:assert/strict";
import { BOTTOMS, Clock, MAX_TOP, barNotes, beatStarts, canSwing, defaultGroups, isMeter, levels, nextLevel, noteLengths, noteSeconds, parseGroups, setAccent, tapTempo, tempoNote } from "../src/metronome/metronome.js";

const meter = (top, bottom, groups = defaultGroups(top, bottom)) => ({ top, bottom, groups });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} isn't ${b}`);

test("the usual groupings of simple, compound and irregular meters", () => {
  const cases = { "4/4": "1+1+1+1", "3/4": "1+1+1", "2/2": "1+1", "6/8": "3+3", "9/8": "3+3+3", "12/8": "3+3+3+3", "6/4": "3+3", "3/8": "3", "5/8": "2+3", "7/8": "2+2+3", "8/8": "2+2+2+2", "5/4": "1+1+1+1+1", "1/8": "1" };
  for (const [name, groups] of Object.entries(cases)) assert.equal(defaultGroups(...name.split("/").map(Number)).join("+"), groups, name);
});

test("every time signature has a valid default grouping and a note for its tempo", () => {
  for (const bottom of BOTTOMS) for (let top = 1; top <= MAX_TOP; top++) {
    for (const m of [meter(top, bottom), meter(top, bottom, [top])]) {
      assert.ok(isMeter(m), `${top}/${bottom}`);
      const { note, count } = tempoNote(m);
      assert.ok(BOTTOMS.includes(note) && count >= 1, `${top}/${bottom}`);
    }
  }
  assert.equal(isMeter(meter(7, 8, [2, 2])), false);
  assert.equal(isMeter(null), false);
});

test("groupings are read with plus signs, commas or spaces, and must add up", () => {
  assert.deepEqual(parseGroups("2+2+3", 7), [2, 2, 3]);
  assert.deepEqual(parseGroups(" 3 + 2, 2 ", 7), [3, 2, 2]);
  assert.deepEqual(parseGroups("3 2 2", 7), [3, 2, 2]);
  for (const text of ["", "2+2", "2+2+", "0+7", "a", "-1+8", "2.5+4.5"]) assert.equal(parseGroups(text, 7), null, text);
});

test("the tempo counts the beat, or a plain note when beats differ", () => {
  assert.deepEqual(tempoNote(meter(4, 4)), { note: 4, dotted: false, count: 1 });
  assert.deepEqual(tempoNote(meter(2, 2)), { note: 2, dotted: false, count: 1 });
  assert.deepEqual(tempoNote(meter(6, 8)), { note: 4, dotted: true, count: 3 });
  assert.deepEqual(tempoNote(meter(7, 8)), { note: 4, dotted: false, count: 2 });
  assert.deepEqual(tempoNote(meter(5, 4, [3, 2])), { note: 4, dotted: false, count: 1 });
  assert.deepEqual(tempoNote(meter(5, 8, [5])), { note: 4, dotted: false, count: 2 }); // (no one note lasts five eighths)
  close(noteSeconds(meter(6, 8), 60), 1 / 3);
  close(noteSeconds(meter(7, 8), 120), 1 / 4);
});

test("levels mark the bar start, the other beats and the notes between", () => {
  assert.deepEqual(levels(meter(7, 8)), [2, 0, 1, 0, 1, 0, 0]);
});

test("the clock gives each note once, however often it's asked", () => {
  const clock = new Clock(meter(6, 8), 100, 1);
  const notes = [];
  for (let t = 0; t < 10; t += 0.033) notes.push(...clock.take(t));
  notes.forEach((n, i) => { close(n.time, 1 + i * 0.2); assert.equal(n.index, i % 6); });
  assert.ok(notes.length >= 44);
});

test("a tempo change applies to the rest of the current wait", () => {
  const clock = new Clock(meter(4, 4), 20, 0);
  clock.take(0.1);
  clock.setTempo(60, 1.5); // halfway through a 3 second note, so half a 1 second note is left
  assert.deepEqual(clock.take(3.1).map((n) => n.time), [2, 3]);
});

test("a new meter starts at the next bar", () => {
  const clock = new Clock(meter(3, 4), 60, 0);
  clock.take(0.5);
  clock.setMeter(meter(6, 8));
  const notes = clock.take(4.1);
  assert.deepEqual(notes.map((n) => [n.index, n.meter.top]), [[1, 3], [2, 3], [0, 6], [1, 6], [2, 6], [3, 6]]);
  close(notes[3].time, 3 + 1 / 3);
});

test("notes missed while held up are counted but not given", () => {
  const notes = new Clock(meter(4, 4), 60, 0).take(6.5, 5);
  assert.deepEqual(notes.map((n) => [n.time, n.index]), [[5, 1], [6, 2]]);
});

test("tapped tempos are averaged and kept in range", () => {
  assert.equal(tapTempo([0]), null);
  assert.equal(tapTempo([0, 480, 1000]), 120);
  assert.equal(tapTempo([0, 10]), 1000);
  assert.equal(tapTempo([0, 3100]), 20);
});

test("clicking goes through strong, medium, quiet and silent", () => {
  assert.deepEqual([2, 1, 0, -1].map(nextLevel), [1, 0, -1, 2]);
});

test("accents replace the usual levels, until they match them again", () => {
  const m = meter(4, 4);
  setAccent(m, 0, -1);
  setAccent(m, 1, 2);
  assert.deepEqual(levels(m), [-1, 2, 1, 1]);
  assert.ok(isMeter(m));
  setAccent(m, 0, 2);
  setAccent(m, 1, 1);
  assert.equal(m.accents, undefined);
  assert.equal(isMeter({ ...m, accents: [2, 1] }), false);
  assert.equal(isMeter({ ...m, accents: [3, 1, 1, 1] }), false);
});

test("a running clock uses changed accents at once, and where the beats are doesn't change", () => {
  const m = meter(6, 8);
  const clock = new Clock(m, 60, 0);
  clock.take(0.5);
  setAccent(m, 2, 2);
  setAccent(m, 3, -1);
  assert.deepEqual(clock.take(1.9).map((n) => [n.level, n.beat]), [[2, false], [-1, true], [0, false], [0, false]]);
  assert.deepEqual(beatStarts(m), [true, false, false, true, false, false]);
});

test("beats of one note can be split, and keep their tempo", () => {
  const m = { ...meter(3, 4), split: 2 };
  assert.ok(isMeter(m));
  assert.deepEqual(levels(m), [2, 0, 1, 0, 1, 0]);
  assert.deepEqual(tempoNote(m), tempoNote(meter(3, 4)));
  assert.deepEqual(new Clock(m, 60, 0).take(2.9).map((n) => n.time), [0, 0.5, 1, 1.5, 2, 2.5]);
  setAccent(m, 5, 2);
  assert.ok(isMeter(m));
  for (const split of [1, 5, 2.5, "2"]) assert.equal(isMeter({ ...meter(3, 4), split }), false, split);
  assert.equal(isMeter({ ...meter(6, 8), split: 2 }), false);
});

test("swing moves the second note of each pair, and only in beats of 2 or 4", () => {
  const near = (actual, expected) => { assert.equal(actual.length, expected.length); actual.forEach((a, i) => close(a, expected[i])); };
  near(noteLengths(meter(7, 8), 75), [1.5, 0.5, 1.5, 0.5, 1, 1, 1]);
  near(noteLengths({ ...meter(1, 4), split: 2 }, 67), [2 / 3, 1 / 3]);
  near(noteLengths({ ...meter(1, 4), split: 4 }, 60), [0.3, 0.2, 0.3, 0.2]);
  near(noteLengths({ ...meter(2, 4), split: 3 }, 75), new Array(6).fill(1 / 3));
  assert.deepEqual([meter(4, 4), meter(6, 8), { ...meter(4, 4), split: 3 }].map(canSwing), [false, false, false]);
  assert.deepEqual([meter(7, 8), { ...meter(4, 4), split: 2 }].map(canSwing), [true, true]);
});

test("changing the swing while running leaves the beats on time", () => {
  const clock = new Clock({ ...meter(4, 4), split: 2 }, 60, 0, 50);
  clock.take(0.1);
  clock.setSwing(75);
  const times = clock.take(3.9).map((n) => n.time);
  [0.5, 1, 1.75, 2, 2.75, 3, 3.75].forEach((t, i) => close(times[i], t));
});

test("a cross-rhythm is evenly spaced across the bar, meeting the beats where it should", () => {
  const m = { ...meter(3, 4), cross: 4 };
  assert.ok(isMeter(m));
  assert.deepEqual(barNotes(m).map((n) => [n.row, n.at]), [[0, 0], [1, 0], [1, 0.75], [0, 1], [1, 1.5], [0, 2], [1, 2.25]]);
  const seven = new Clock({ ...meter(7, 8), cross: 5 }, 120, 0).take(1.74).filter((n) => n.row === 1); // a 1.75 second bar
  assert.equal(seven.length, 5);
  seven.forEach((n, i) => close(n.time, i * 0.35));
  for (const cross of [1, 17, 2.5]) assert.equal(isMeter({ ...meter(3, 4), cross }), false, cross);
});

test("the rows of a cross-rhythm stay together through tempo and swing changes", () => {
  const clock = new Clock({ ...meter(2, 4), split: 2, cross: 3 }, 60, 0);
  const notes = [];
  for (let i = 0; i < 400; i++) {
    if (i % 7 === 0) clock.setTempo(40 + ((i * 37) % 200), i * 0.05);
    if (i % 5 === 0) clock.setSwing(50 + (i % 26));
    notes.push(...clock.take(i * 0.05 + 0.1));
  }
  const starts = [0, 1].map((row) => notes.filter((n) => n.row === row && n.index === 0).map((n) => n.time));
  assert.ok(starts[0].length > 10);
  assert.deepEqual(starts[0], starts[1]);
  for (const [row, size] of [[0, 4], [1, 3]]) notes.filter((n) => n.row === row).forEach((n, i) => assert.equal(n.index, i % size));
});

test("the cross-rhythm has accents of its own", () => {
  const m = { ...meter(2, 4), cross: 3 };
  setAccent(m, 1, -1, 1);
  assert.deepEqual([levels(m), levels(m, 1)], [[2, 1], [1, -1, 1]]);
  assert.ok(isMeter(m));
  assert.equal(isMeter({ ...meter(2, 4), crossAccents: [1, 1, 1] }), false);
  setAccent(m, 1, 1, 1);
  assert.equal(m.crossAccents, undefined);
});
