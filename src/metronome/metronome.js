// Time signatures, how their notes group into beats, and the timing of a metronome's clicks.
//
// A meter is { top, bottom, groups }: top notes of 1/bottom each, in groups (the beats) adding up to top, so
// 3/4 is [1, 1, 1], 6/8 is [3, 3] and 7/8 might be [2, 2, 3]. It can also have accents, the strength of each note,
// replacing those that follow from the groups.

export const MIN_BPM = 20;
export const MAX_BPM = 1000;
export const MAX_TOP = 32;
export const BOTTOMS = [1, 2, 4, 8, 16];

// The strengths of a note, in the order that clicking goes through them.
export const STRONG = 2, MEDIUM = 1, QUIET = 0, SILENT = -1;
export const nextLevel = (level) => (level === SILENT ? STRONG : level - 1);

export const isMeter = (m) => Number.isInteger(m?.top) && m.top >= 1 && m.top <= MAX_TOP && BOTTOMS.includes(m.bottom)
  && Array.isArray(m.groups) && m.groups.every((g) => Number.isInteger(g) && g >= 1) && sum(m.groups) === m.top
  && (m.accents === undefined || (Array.isArray(m.accents) && m.accents.length === m.top && m.accents.every((a) => [STRONG, MEDIUM, QUIET, SILENT].includes(a))));
const sum = (ns) => ns.reduce((a, b) => a + b, 0);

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
// another beat and quiet in between.
export const defaultLevels = ({ groups }) => groups.flatMap((g, i) => Array.from({ length: g }, (_, j) => (j ? QUIET : i ? MEDIUM : STRONG)));
export const levels = (meter) => meter.accents ?? defaultLevels(meter);

// Change the strength of one note (in place, so a running clock picks it up), dropping accents that match the groups.
export function setAccent(meter, index, level) {
  const accents = levels(meter).with(index, level);
  if (defaultLevels(meter).every((l, i) => l === accents[i])) delete meter.accents;
  else meter.accents = accents;
}

// Whether each note of a bar starts a beat.
export const beatStarts = ({ groups }) => groups.flatMap((g) => Array.from({ length: g }, (_, j) => j === 0));

// The seconds from one note to the next.
export const noteSeconds = (meter, bpm) => 60 / bpm / tempoNote(meter).count;

// The times of a metronome's notes, in seconds on whatever clock the caller uses (the page uses the audio clock).
// Each note's time comes from the one before, not from when the caller asks, so late callers don't add drift.
export class Clock {
  constructor(meter, bpm, start) {
    this.bpm = bpm;
    this.next = start; // when the next note is due
    this.index = 0; // its place in the bar
    this.pending = null; // a meter to change to at the next bar
    this.#use(meter);
  }

  #use(meter) {
    this.meter = meter;
    this.beats = beatStarts(meter);
    this.step = noteSeconds(meter, this.bpm);
  }

  // Change the tempo now, including for the rest of the wait for the next note.
  setTempo(bpm, now) {
    if (this.next > now) this.next = now + ((this.next - now) * this.bpm) / bpm;
    this.bpm = bpm;
    this.step = noteSeconds(this.meter, bpm);
  }

  // Change the meter from the next bar.
  setMeter(meter) {
    this.pending = meter;
  }

  // The notes due before a time, each { time, index, level, beat, meter }, leaving out any before now (when the caller
  // was held up, so they're too late to play) while still counting them.
  take(until, now = -Infinity) {
    const notes = [];
    while (this.next < until) {
      if (this.index === 0 && this.pending) {
        this.#use(this.pending);
        this.pending = null;
      }
      if (this.next >= now) notes.push({ time: this.next, index: this.index, level: levels(this.meter)[this.index], beat: this.beats[this.index], meter: this.meter });
      this.next += this.step;
      this.index = (this.index + 1) % this.beats.length;
    }
    return notes;
  }
}

// The tempo of taps at these times (in ms), or null for fewer than two.
export function tapTempo(times) {
  if (times.length < 2) return null;
  const bpm = (60000 * (times.length - 1)) / (times.at(-1) - times[0]);
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
}
