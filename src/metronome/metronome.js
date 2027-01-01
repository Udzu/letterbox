// Time signatures, how their notes group into beats, and the timing of a metronome's clicks.
//
// A meter is { top, bottom, groups }: top notes of 1/bottom each, in groups (the beats) adding up to top, so
// 3/4 is [1, 1, 1], 6/8 is [3, 3] and 7/8 might be [2, 2, 3]. It can also have accents, the strength of each note,
// replacing those that follow from the groups, and when every group is 1, a split: how many notes to play in each
// beat (2 in 4/4 for eighth notes). A cross is a cross-rhythm: a second row of that many even notes across the bar
// (3 in 2/4 for 3 against 2), which can have accents of its own, crossAccents.

export const MIN_BPM = 20;
export const MAX_BPM = 1000;
export const MAX_TOP = 32;
export const BOTTOMS = [1, 2, 4, 8, 16];
export const MAX_SPLIT = 4;
export const MIN_CROSS = 2;
export const MAX_CROSS = 16;
// swing is the first note's share of each pair, as a percentage: even, to a dotted note and a short one
export const MIN_SWING = 50;
export const MAX_SWING = 75;
export const TRIPLET_SWING = 67; // (played as exactly two thirds)

// The strengths of a note, in the order that clicking goes through them.
export const STRONG = 2, MEDIUM = 1, QUIET = 0, SILENT = -1;
export const nextLevel = (level) => (level === SILENT ? STRONG : level - 1);

export const isMeter = (m) => Number.isInteger(m?.top) && m.top >= 1 && m.top <= MAX_TOP && BOTTOMS.includes(m.bottom)
  && Array.isArray(m.groups) && m.groups.every((g) => Number.isInteger(g) && g >= 1) && sum(m.groups) === m.top
  && (m.split === undefined || (canSplit(m) && Number.isInteger(m.split) && m.split >= 2 && m.split <= MAX_SPLIT))
  && (m.cross === undefined || (Number.isInteger(m.cross) && m.cross >= MIN_CROSS && m.cross <= MAX_CROSS))
  && areAccents(m.accents, sum(beatSizes(m))) && areAccents(m.crossAccents, m.cross);
const areAccents = (accents, length) => accents === undefined
  || (Array.isArray(accents) && accents.length === length && accents.every((a) => [STRONG, MEDIUM, QUIET, SILENT].includes(a)));
const sum = (ns) => ns.reduce((a, b) => a + b, 0);

// Whether the beats can be split (when they're single notes), and how many notes are played in each beat.
export const canSplit = ({ groups }) => groups.every((g) => g === 1);
export const beatSizes = ({ groups, split = 1 }) => groups.map((g) => g * split);

// Swing applies to beats of 2 or 4 notes, as one or two pairs.
const swings = (size) => size === 2 || size === 4;
export const canSwing = (meter) => beatSizes(meter).some(swings);

// The length of each note played in a bar, as a multiple of the meter's bottom note.
export function noteLengths(meter, swing) {
  const first = swing === TRIPLET_SWING ? 4 / 3 : swing / 50;
  return beatSizes(meter).flatMap((size) => Array.from({ length: size }, (_, j) => (swings(size) ? (j % 2 ? 2 - first : first) : 1) / (meter.split ?? 1)));
}

// The usual grouping: threes for compound meters (6, 9, 12, ... on top, and 3/8 and 3/16), otherwise a beat for
// each note, or for eighths and sixteenths twos, with a three at the end when the top is odd.
export function defaultGroups(top, bottom) {
  const short = bottom >= 8;
  if (top % 3 === 0 && (top > 3 || short)) return new Array(top / 3).fill(3);
  if (!short || top === 1) return new Array(top).fill(1);
  const groups = new Array(Math.floor(top / 2)).fill(2);
  if (top % 2) groups[groups.length - 1] = 3;
  return groups;
}

// The groups in text such as "2+2+3" (or with spaces or commas), or null unless they add up to top.
export function parseGroups(text, top) {
  const parts = text.trim().split(/\s*[+,]\s*|\s+/);
  if (!parts.every((p) => /^\d{1,2}$/.test(p))) return null;
  const groups = parts.map(Number);
  return groups.every((g) => g >= 1) && sum(groups) === top ? groups : null;
}

// The single note lasting count notes of 1/bottom, as { note, dotted } (note 4 is a quarter note), or null.
function singleNote(count, bottom) {
  const dotted = count % 3 === 0;
  const note = bottom / (dotted ? (count * 2) / 3 : count);
  return BOTTOMS.includes(note) ? { note, dotted } : null;
}

// The note the tempo counts, as { note, dotted, count }, lasting count of the meter's notes. That's the beat when
// every beat is the same length and can be written as one note (a dotted quarter in 6/8). Otherwise it's the
// bottom note, or twice that for eighths and sixteenths (a quarter in 7/8).
export function tempoNote({ bottom, groups }) {
  const beat = groups.every((g) => g === groups[0]) && singleNote(groups[0], bottom);
  if (beat) return { ...beat, count: groups[0] };
  const count = bottom >= 8 ? 2 : 1;
  return { ...singleNote(count, bottom), count };
}

// How strong each note of a bar is from its groups alone: strong at the start of the bar, medium at the start of
// another beat and quiet in between. Row 1 is the cross-rhythm, all medium.
export const defaultLevels = (meter, row = 0) => row ? new Array(meter.cross ?? 0).fill(MEDIUM) : beatSizes(meter).flatMap((g, i) => Array.from({ length: g }, (_, j) => (j ? QUIET : i ? MEDIUM : STRONG)));
const accentsKey = (row) => (row ? "crossAccents" : "accents");
export const levels = (meter, row = 0) => meter[accentsKey(row)] ?? defaultLevels(meter, row);

// Change the strength of one note (in place, so a running clock picks it up), dropping accents that match the groups.
export function setAccent(meter, index, level, row = 0) {
  const accents = levels(meter, row).with(index, level);
  if (defaultLevels(meter, row).every((l, i) => l === accents[i])) delete meter[accentsKey(row)];
  else meter[accentsKey(row)] = accents;
}

// Whether each note of a bar starts a beat.
export const beatStarts = (meter) => beatSizes(meter).flatMap((g) => Array.from({ length: g }, (_, j) => j === 0));

// The seconds the bottom note of a meter lasts.
export const noteSeconds = (meter, bpm) => 60 / bpm / tempoNote(meter).count;

// The notes of a bar in order, both rows together, each { row, index, beat, at, length }: at is its place in the bar
// and length how long it lasts, both in the meter's bottom notes, and beat whether it starts a beat.
export function barNotes(meter, swing = MIN_SWING) {
  const lengths = noteLengths(meter, swing);
  const notes = [];
  let start = 0; // of the beat (a whole number, so beats are exactly placed)
  beatSizes(meter).forEach((size, beat) => {
    let at = start;
    for (let i = 0; i < size; i++) {
      const length = lengths[notes.length];
      notes.push({ row: 0, index: notes.length, beat: i === 0, at, length });
      at += length;
    }
    start += meter.groups[beat];
  });
  const { top, cross = 0 } = meter;
  for (let i = 0; i < cross; i++) notes.push({ row: 1, index: i, beat: false, at: (top * i) / cross, length: top / cross });
  return notes.sort((a, b) => a.at - b.at || a.row - b.row);
}

// The times of a metronome's notes, in seconds on whatever clock the caller uses (the page uses the audio clock).
// Each note's time comes from the one before, not from when the caller asks, so late callers don't add drift. The
// two rows of a cross-rhythm are one list of notes, so they can't drift apart either.
export class Clock {
  constructor(meter, bpm, start, swing = MIN_SWING) {
    this.bpm = bpm;
    this.swing = swing;
    this.next = start; // when the next note is due
    this.position = 0; // its place in the bar's list of notes
    this.pending = null; // a meter to change to at the next bar
    this.#use(meter);
  }

  #use(meter) {
    this.meter = meter;
    this.unit = noteSeconds(meter, this.bpm);
    this.#arrange();
  }

  #arrange() {
    this.notes = barNotes(this.meter, this.swing);
    this.arranged = this.swing;
  }

  // Change the tempo now, including for the rest of the wait for the next note.
  setTempo(bpm, now) {
    if (this.next > now) this.next = now + ((this.next - now) * this.bpm) / bpm;
    this.bpm = bpm;
    this.unit = noteSeconds(this.meter, bpm);
  }

  // Change the swing from the next beat (changing it within a beat would move the beats after it).
  setSwing(swing) {
    this.swing = swing;
  }

  // Change the meter from the next bar.
  setMeter(meter) {
    this.pending = meter;
  }

  // The notes due before a time, each { time, seconds, row, index, level, beat, meter }, leaving out any before now
  // (when the caller was held up, so they're too late to play) while still counting them.
  take(until, now = -Infinity) {
    const due = [];
    while (this.next < until) {
      if (this.position === 0 && this.pending) {
        this.#use(this.pending);
        this.pending = null;
      }
      // (swing only moves notes within their beats, so a beat keeps its place in the list)
      if (this.swing !== this.arranged && this.notes[this.position].beat) this.#arrange();
      const { row, index, beat, at, length } = this.notes[this.position];
      if (this.next >= now) due.push({ time: this.next, seconds: this.unit * length, row, index, level: levels(this.meter, row)[index], beat, meter: this.meter });
      this.position++;
      this.next += this.unit * ((this.notes[this.position]?.at ?? this.meter.top) - at);
      if (this.position === this.notes.length) this.position = 0;
    }
    return due;
  }
}

// The tempo of taps at these times (in ms), or null for fewer than two.
export function tapTempo(times) {
  if (times.length < 2) return null;
  const bpm = (60000 * (times.length - 1)) / (times.at(-1) - times[0]);
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
}
