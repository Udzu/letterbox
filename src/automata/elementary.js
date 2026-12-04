// Elementary cellular automata: a row of cells, each on (1) or off (0), where each generation sets every cell
// from itself and its two neighbours. A rule is a number from 0 to 255 (Wolfram's numbering): bit n of the
// rule is the new cell for the neighbourhood whose three cells, read left to right as binary, make n.

export const MAX_CELLS = 2000; // most cells in a row
export const MAX_GENERATIONS = 2000;

// the eight neighbourhoods, in the order rules are usually shown: 111 (bit 7) down to 000 (bit 0)
export const NEIGHBOURHOODS = [7, 6, 5, 4, 3, 2, 1, 0].map((n) => [(n >> 2) & 1, (n >> 1) & 1, n & 1]);

export const isRule = (rule) => Number.isInteger(rule) && rule >= 0 && rule <= 255;

// The new cell for each neighbourhood number (0–7).
export const outputs = (rule) => Array.from({ length: 8 }, (_, n) => (rule >> n) & 1);

const fromOutputs = (cells) => cells.reduce((rule, cell, n) => rule | (cell << n), 0);

// The rule with each neighbourhood read right to left (so the pictures are mirrored).
export const mirror = (rule) => fromOutputs(outputs(rule).map((_, n) => (rule >> (((n & 1) << 2) | (n & 2) | (n >> 2))) & 1));

// The rule with on and off swapped (so the pictures are in negative).
export const complement = (rule) => fromOutputs(outputs(rule).map((_, n) => 1 - ((rule >> (7 - n)) & 1)));

// The next row. With wrap, the ends are neighbours; otherwise the cells beyond the ends are off.
export function step(row, rule, wrap) {
  const width = row.length;
  const next = new Uint8Array(width);
  for (let i = 0; i < width; i++) {
    const left = i > 0 ? row[i - 1] : wrap ? row[width - 1] : 0;
    const right = i < width - 1 ? row[i + 1] : wrap ? row[0] : 0;
    next[i] = (rule >> ((left << 2) | (row[i] << 1) | right)) & 1;
  }
  return next;
}

// The start row and the rows of each generation after it (generations + 1 rows in all).
export function run(start, rule, generations, wrap) {
  const rows = [Uint8Array.from(start)];
  for (let g = 0; g < generations; g++) rows.push(step(rows[g], rule, wrap));
  return rows;
}

// A start row: "one" (a single cell in the middle), "random" (each cell on with probability 1/2),
// or "custom" (the given cells, a string of 0s and 1s, centred, and cropped or padded with 0s to fit).
export function startRow(kind, width, { cells = "", random = Math.random } = {}) {
  const row = new Uint8Array(width);
  if (kind === "one") row[Math.floor(width / 2)] = 1;
  else if (kind === "random") for (let i = 0; i < width; i++) row[i] = random() < 0.5 ? 1 : 0;
  else if (kind === "custom") {
    const offset = Math.floor((width - cells.length) / 2);
    for (let i = 0; i < cells.length; i++) if (i + offset >= 0 && i + offset < width) row[i + offset] = cells[i] === "1" ? 1 : 0;
  }
  return row;
}

// A row as a string of 0s and 1s with the off cells at both ends trimmed (for saving custom rows).
export const rowText = (row) => Array.from(row).join("").replace(/^0+|0+$/g, "");

// SVG path data for the rows, one rectangle per run of on cells, each cell `size` units square.
export function pathData(rows, size = 1) {
  const parts = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      const begin = x;
      while (x + 1 < row.length && row[x + 1]) x++;
      parts.push(`M${begin * size} ${y * size}h${(x + 1 - begin) * size}v${size}h${-(x + 1 - begin) * size}z`);
    }
  });
  return parts.join("");
}

export const EXAMPLES = [
  { name: "Rule 30", rule: 30, start: "one", width: 201, generations: 100, wrap: true },
  { name: "Rule 90", rule: 90, start: "one", width: 257, generations: 128, wrap: true },
  { name: "Rule 110", rule: 110, start: "random", width: 201, generations: 150, wrap: true },
  { name: "Rule 184", rule: 184, start: "random", width: 201, generations: 100, wrap: true },
];
