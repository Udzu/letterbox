// The Calendar page's playlist: songs named after dates through the year, in order, shown as a grid of
// months (rows) by days (columns). Some dates don't exist (30 February, 33 August): they sit in their
// column, past the month's real days. A selection is a month (a row), a day (a column), both (a square)
// or neither (every song), and optionally a kind of song (see KINDS); it's kept as a URL hash.

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// the days in each month (1 to 12), counting 29 February
export const daysIn = (month) => [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

// whether a date (month 1 to 12, day from 1) is in the calendar
export const isReal = (month, day) => day >= 1 && day <= daysIn(month);

// a date as it's written in the playlist's CSV, "04-29" or, if the title names a year, "1992-04-29" (the
// day can be past the month's end, as with "08-33"), as { month, day, year } (year null), or null
export function parseDate(s) {
  const m = s.match(/^(?:(\d{4})-)?(\d\d)-(\d\d)$/);
  if (!m) return null;
  const month = Number(m[2]), day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1) return null;
  return { month, day, year: m[1] ? Number(m[1]) : null };
}

// a date as it's written on the page: "29 April 1992", "23 April"
export const dateLabel = ({ month, day, year }) => `${day} ${MONTHS[month - 1]}${year ? ` ${year}` : ""}`;

// the kinds of song: on a real date, with or without a year in the title, or on a date that doesn't exist
export const KINDS = { "no-year": "not naming a year", year: "naming the year", unreal: "on a date that doesn't exist" };
export const kindOf = (song) => (!isReal(song.month, song.day) ? "unreal" : song.year ? "year" : "no-year");

// whether a song is in the selection ({ month, day, kind }, each null for any)
export const matches = (song, { month, day, kind = null }) => (!month || song.month === month) && (!day || song.day === day) && (!kind || kindOf(song) === kind);

// the selection as a URL hash (#month=4&day=29, #month=4, #day=29, with &kind=year and so on), and back
export function toHash({ month, day, kind }) {
  const params = new URLSearchParams();
  if (month) params.set("month", month);
  if (day) params.set("day", day);
  if (kind) params.set("kind", kind);
  const s = params.toString();
  return s ? `#${s}` : "";
}

export function fromHash(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const number = (key, max) => (/^[1-9]\d?$/.test(params.get(key) ?? "") && Number(params.get(key)) <= max ? Number(params.get(key)) : null);
  const kind = params.get("kind");
  return { month: number("month", 12), day: number("day", 99), kind: Object.hasOwn(KINDS, kind ?? "") ? kind : null };
}
