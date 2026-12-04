// Life-like cellular automata: a grid of cells, each alive or dead, where each generation a dead cell is born if
// its number of live neighbours (of the eight around it) is one of the rule's B numbers, and a live cell
// survives if it's one of the S numbers. Conway's Game of Life is B3/S23.
//
// The live cells are kept as a Set of numeric keys, so the board can be unbounded. A bounded board has a given
// width and height, with its cells from -floor(width / 2) and -floor(height / 2) in each direction, and its edges
// either wrap (making a torus) or are dead (the cells beyond them are always dead).

const SPAN = 2 ** 26; // keys allow coordinates from -2^25 to 2^25 - 1
const BIAS = 2 ** 25;
export const key = (x, y) => (y + BIAS) * SPAN + (x + BIAS);
export const keyX = (k) => (k % SPAN) - BIAS;
export const keyY = (k) => Math.floor(k / SPAN) - BIAS;
const OFFSETS = [-SPAN - 1, -SPAN, -SPAN + 1, -1, 1, SPAN - 1, SPAN, SPAN + 1];

export const MAX_BOARD = 1000; // largest bounded board side
export const MAX_PATTERN = 1000000; // most live cells in a pasted pattern

// ---- rules

// A rulestring: B…/S… (as B3/S23, in any case, with or without the slash, either way round), or the older
// S/B form (23/3). Returns { born, survive } (arrays of nine booleans) or null.
export function parseRule(text) {
  const t = text.replace(/\s+/g, "").toUpperCase();
  let m;
  let born;
  let survive;
  if ((m = /^B([0-8]*)\/?S([0-8]*)$/.exec(t))) [born, survive] = [m[1], m[2]];
  else if ((m = /^S([0-8]*)\/?B([0-8]*)$/.exec(t))) [survive, born] = [m[1], m[2]];
  else if ((m = /^([0-8]*)\/([0-8]*)$/.exec(t))) [survive, born] = [m[1], m[2]];
  else return null;
  const flags = (digits) => Array.from({ length: 9 }, (_, n) => digits.includes(String(n)));
  return { born: flags(born), survive: flags(survive) };
}

export const formatRule = ({ born, survive }) => {
  const digits = (flags) => flags.map((on, n) => (on ? n : "")).join("");
  return `B${digits(born)}/S${digits(survive)}`;
};

export const RULES = [
  ["Life", "B3/S23"],
  ["HighLife", "B36/S23"],
  ["Seeds", "B2/S"],
  ["Day & Night", "B3678/S34678"],
  ["Maze", "B3/S12345"],
  ["Replicator", "B1357/S1357"],
  ["Life without Death", "B3/S012345678"],
  ["Diamoeba", "B35678/S5678"],
];

// ---- stepping

// The next generation. board is null (unbounded) or { width, height, wrap } (bounded, wrapped or with dead edges).
// On an unbounded board, rules with B0 (cells born with no neighbours) would fill the whole plane, so they're
// only for bounded boards.
export function step(cells, rule, board = null) {
  return board ? stepBounded(cells, rule, board) : stepUnbounded(cells, rule);
}

function stepUnbounded(cells, { born, survive }) {
  const counts = new Map();
  for (const k of cells) for (const d of OFFSETS) counts.set(k + d, (counts.get(k + d) ?? 0) + 1);
  const next = new Set();
  for (const [k, n] of counts) if (cells.has(k) ? survive[n] : born[n]) next.add(k);
  if (survive[0]) for (const k of cells) if (!counts.has(k)) next.add(k); // live cells with no neighbours
  return next;
}

function stepBounded(cells, { born, survive }, { width, height, wrap = true }) {
  const [x0, y0] = boardOrigin({ width, height });
  const alive = new Uint8Array(width * height);
  for (const k of cells) alive[(keyY(k) - y0) * width + (keyX(k) - x0)] = 1;
  const counts = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!alive[y * width + x]) continue;
      for (let dy = -1; dy <= 1; dy++) {
        if (!wrap && (y + dy < 0 || y + dy >= height)) continue;
        const row = ((y + dy + height) % height) * width;
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx || dy) && (wrap || (x + dx >= 0 && x + dx < width))) counts[row + ((x + dx + width) % width)]++;
        }
      }
    }
  }
  const next = new Set();
  for (let i = 0; i < width * height; i++) {
    if (alive[i] ? survive[counts[i]] : born[counts[i]]) next.add(key((i % width) + x0, Math.floor(i / width) + y0));
  }
  return next;
}

// the top-left cell of a bounded board
export const boardOrigin = ({ width, height }) => [-Math.floor(width / 2), -Math.floor(height / 2)];

// The cells moved onto a wrapped board (as if it repeated in every direction).
export function wrapCells(cells, board) {
  const [x0, y0] = boardOrigin(board);
  const mod = (n, m) => ((n % m) + m) % m;
  return new Set([...cells].map((k) => key(mod(keyX(k) - x0, board.width) + x0, mod(keyY(k) - y0, board.height) + y0)));
}

// The cells put on a bounded board: wrapped onto it, or without those beyond its dead edges.
export const fitCells = (cells, board) => (!board ? cells : board.wrap === false ? new Set([...cells].filter((k) => onBoard(keyX(k), keyY(k), board))) : wrapCells(cells, board));

export const onBoard = (x, y, board) => {
  if (!board) return true;
  const [x0, y0] = boardOrigin(board);
  return x >= x0 && x < x0 + board.width && y >= y0 && y < y0 + board.height;
};

// ---- patterns

// { minX, maxX, minY, maxY } of the live cells, or null if there are none
export function bounds(cells) {
  if (!cells.size) return null;
  let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const k of cells) {
    const [x, y] = [keyX(k), keyY(k)];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, maxX, minY, maxY };
}

// The cells moved so that their middle is at (0, 0).
export function centre(cells) {
  const box = bounds(cells);
  if (!box) return new Set();
  const dx = -Math.floor((box.minX + box.maxX) / 2);
  const dy = -Math.floor((box.minY + box.maxY) / 2);
  return new Set([...cells].map((k) => key(keyX(k) + dx, keyY(k) + dy)));
}

// Parse a pattern in RLE (the format of LifeWiki and Golly: runs of b for dead and o for live cells, $ for a new
// row, ! at the end, after an optional "x = …, y = …, rule = …" line) or in plain text (rows of . and O).
// Lines starting with # (or ! in plain text) are comments, except for the name (#N Name, or !Name: Name).
// Returns { cells, rule, name } (the rulestring and name given, or null) or { error }.
export function parsePattern(text) {
  const lines = text.split(/\r?\n/);
  const named = lines.map((line) => /^\s*(?:#N|!Name:)\s*(.*?)\s*$/.exec(line)).find((m) => m && m[1]);
  const result = parsePatternBody(lines);
  return result.error ? result : { ...result, name: named ? named[1] : null };
}

function parsePatternBody(lines) {
  const content = lines.filter((line) => line.trim() && !/^\s*#/.test(line));
  if (!content.length) return { error: "There's no pattern." };
  if (content.every((line) => /^\s*!/.test(line) || /^[.O*o]+\s*$/.test(line.trim()))) return parsePlain(lines);
  let rule = null;
  let body = content;
  const header = /^\s*x\s*=/i.test(content[0]) ? content[0] : null;
  if (header) {
    body = content.slice(1);
    const m = /rule\s*=\s*([^,\s]+)/i.exec(header);
    if (m) rule = m[1];
  }
  const cells = new Set();
  let x = 0;
  let y = 0;
  let run = "";
  for (const ch of body.join("")) {
    if (/\s/.test(ch)) continue;
    if (/[0-9]/.test(ch)) {
      run += ch;
      continue;
    }
    const n = run === "" ? 1 : Number(run);
    run = "";
    if (ch === "!") break;
    if (ch !== "b" && ch !== "o" && ch !== "$") return { error: `The pattern has “${ch}” in it, which RLE doesn't use (only b, o, $, ! and numbers).` };
    if ((ch === "$" ? y : x) + n > BIAS) return { error: "The pattern is too big." };
    if (ch === "o" && cells.size + n > MAX_PATTERN) return { error: `The pattern has over ${MAX_PATTERN.toLocaleString()} live cells, which is too many.` };
    if (ch === "b") x += n;
    else if (ch === "$") {
      y += n;
      x = 0;
    } else for (let i = 0; i < n; i++) cells.add(key(x++, y));
  }
  if (!cells.size) return { error: "The pattern has no live cells." };
  return { cells, rule };
}

function parsePlain(lines) {
  const cells = new Set();
  lines.filter((line) => !/^\s*[!#]/.test(line)).forEach((line, y) => {
    [...line.trim()].forEach((ch, x) => {
      if (ch === "O" || ch === "o" || ch === "*") cells.add(key(x, y));
    });
  });
  if (!cells.size) return { error: "The pattern has no live cells." };
  if (cells.size > MAX_PATTERN) return { error: `The pattern has over ${MAX_PATTERN.toLocaleString()} live cells, which is too many.` };
  return { cells, rule: null };
}

// The cells as RLE, with a header giving the size and rule, and lines of at most 70 characters.
export function toRLE(cells, rule) {
  const box = bounds(cells) ?? { minX: 0, maxX: -1, minY: 0, maxY: -1 };
  const rows = new Map();
  for (const k of cells) {
    const y = keyY(k);
    if (!rows.has(y)) rows.set(y, []);
    rows.get(y).push(keyX(k));
  }
  const tokens = [];
  const add = (n, ch) => tokens.push(`${n === 1 ? "" : n}${ch}`);
  let pendingRows = 0;
  for (let y = box.minY; y <= box.maxY; y++) {
    const xs = (rows.get(y) ?? []).sort((a, b) => a - b);
    if (y > box.minY) pendingRows++;
    if (!xs.length) continue;
    if (pendingRows) add(pendingRows, "$");
    pendingRows = 0;
    let x = box.minX;
    for (let i = 0; i < xs.length; ) {
      let j = i;
      while (j + 1 < xs.length && xs[j + 1] === xs[j] + 1) j++;
      if (xs[i] > x) add(xs[i] - x, "b");
      add(j - i + 1, "o");
      x = xs[j] + 1;
      i = j + 1;
    }
  }
  tokens.push("!");
  const lines = [`x = ${box.maxX - box.minX + 1}, y = ${box.maxY - box.minY + 1}, rule = ${rule}`];
  let line = "";
  for (const t of tokens) {
    if (line.length + t.length > 70) {
      lines.push(line);
      line = "";
    }
    line += t;
  }
  lines.push(line);
  return `${lines.join("\n")}\n`;
}

// The cells turned clockwise by quarter turns (after flipping left to right, with flip), centred.
export function orient(cells, turns = 0, flip = false) {
  const turned = new Set();
  for (const k of cells) {
    let [x, y] = [keyX(k), keyY(k)];
    if (flip) x = -x;
    for (let i = 0; i < ((turns % 4) + 4) % 4; i++) [x, y] = [-y, x];
    turned.add(key(x, y));
  }
  return centre(turned);
}

// Cells in the given rectangle, each alive with the given probability.
export function randomCells(x0, y0, width, height, { density = 0.5, random = Math.random } = {}) {
  const cells = new Set();
  for (let y = y0; y < y0 + height; y++) for (let x = x0; x < x0 + width; x++) if (random() < density) cells.add(key(x, y));
  return cells;
}

// the board the examples (and a first visit) start on
export const DEFAULT_BOARD = { width: 100, height: 100, wrap: true };

export const EXAMPLES = [
  { name: "Glider", rule: "B3/S23", rle: "bob$2bo$3o!", board: DEFAULT_BOARD },
  { name: "Lightweight spaceship", rule: "B3/S23", rle: "bo2bo$o4b$o3bo$4o!", board: DEFAULT_BOARD },
  { name: "Middleweight spaceship", rule: "B3/S23", rle: "3bo$bo3bo$o$o4bo$5o!", board: DEFAULT_BOARD },
  { name: "Heavyweight spaceship", rule: "B3/S23", rle: "3b2o$bo4bo$o$o5bo$6o!", board: DEFAULT_BOARD },
  { name: "Pulsar", rule: "B3/S23", rle: "2b3o3b3o2b2$o4bobo4bo$o4bobo4bo$o4bobo4bo$2b3o3b3o2b2$2b3o3b3o2b$o4bobo4bo$o4bobo4bo$o4bobo4bo2$2b3o3b3o!", board: DEFAULT_BOARD },
  { name: "R-pentomino", rule: "B3/S23", rle: "b2o$2o$bo!", board: DEFAULT_BOARD },
  { name: "Acorn", rule: "B3/S23", rle: "bo5b$3bo3b$2o2b3o!", board: DEFAULT_BOARD },
  { name: "Diehard", rule: "B3/S23", rle: "6bob$2o6b$bo3b3o!", board: DEFAULT_BOARD },
  { name: "Gosper glider gun", rule: "B3/S23", rle: "24bo$22bobo$12b2o6b2o12b2o$11bo3bo4b2o12b2o$2o8bo5bo3b2o$2o8bo3bob2o4bobo$10bo5bo7bo$11bo3bo$12b2o!", board: DEFAULT_BOARD },
  { name: "Replicator (HighLife)", rule: "B36/S23", rle: "2b3o$bo2bo$o3bo$o2bo$3o!", board: DEFAULT_BOARD },
];
