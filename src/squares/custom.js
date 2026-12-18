// Custom puzzles: grids people design themselves, with a solution, the cells given at the start, and clues the
// page shows but doesn't understand (thick lines, text on edges, labels, colours and cages). They're kept and shared as text, like this ("." is nothing; only size is required):
//
//   Squares puzzle
//   title: Little Futoshiki
//   author: Uri
//   rules: Fill each row and column with 1 to 4. Each sign points to the smaller number.
//   size: 4x4                 (width x height)
//   symbols: A B C D          (the symbols players can enter, if the solution doesn't use them all)
//   latin: yes                (the solution is a Latin square: each symbol once in each row and column)
//
//   solution:                 (a symbol for each cell: any single character)
//   1 3 4 2
//   ...
//   given:                    (the cells shown at the start: their symbol, or any character but ".")
//   regions:                  (thick lines between cells with different letters)
//   lines:                    (more thick lines, inside regions: "r1c1 r1c2" for the edge between two cells)
//   edges:                    (text on an edge: "r1c1 r1c2 <")
//   labels:                   (text in a cell's top left corner: "r1c1 12+")
//   outside:                  (text outside the grid, by a column, "top c2 3" or "bottom c2 3", or a row, "left r1 3"
//                              or "right r1 3")
//   colours:                  (colours 1 to 9 for each cell, several for a split cell: "26")
//   cages:                    (dashed outlines round cells with the same letter, if they're joined up)
//
// Grids list a row a line, their items separated by spaces (or not, for single characters); short rows and
// missing rows are filled out with ".". Text after a rules: line, up to a blank line, is part of the rules.
// Sections it doesn't know are kept as they are.
//
// As an object, a puzzle is { title, author, rules, width, height, solution (a string for each cell, "" for
// none), given (true for each cell given), lines (thick lines, as pairs of neighbouring cells [a, b], a < b),
// symbols (more symbols players can enter, besides those in the solution), latin (true if the solution is meant to
// be a Latin square, or missing), edges ([{ a, b, text }]), labels ({ cell: text }),
// outside ({ top, bottom, left, right }: text for each column or row, "" for none; see outsideOf), colours (an array of colours for each cell), cages
// (arrays of cells), extra (the
// lines of sections it doesn't know) }. Cells are numbered across the rows from 0.

import { cageOutlines } from "./killer.js";
import { rowsAndColumns, solver } from "./latin.js";

export const MAX_SIZE = 16;
const COLOUR_COUNT = 9;

// No clues outside a width × height grid.
const noOutside = (width, height) => ({ top: new Array(width).fill(""), bottom: new Array(width).fill(""), left: new Array(height).fill(""), right: new Array(height).fill("") });

// A blank puzzle of the size given.
export function blankPuzzle(width = 6, height = width) {
  const cells = width * height;
  return {
    title: "", author: "", rules: "", width, height, symbols: [],
    solution: new Array(cells).fill(""), given: new Array(cells).fill(false), lines: [], edges: [], labels: {},
    outside: noOutside(width, height),
    colours: Array.from({ length: cells }, () => []), cages: [],
    extra: [],
  };
}

// A puzzle's clues outside the grid, in full (puzzles saved before there were any have none), and whether it has any.
export function outsideOf(puzzle) {
  const outside = noOutside(puzzle.width, puzzle.height);
  for (const side of OUTSIDE_SIDES) outside[side] = outside[side].map((_, i) => puzzle.outside?.[side]?.[i] ?? "");
  return outside;
}
export const OUTSIDE_SIDES = ["top", "bottom", "left", "right"];
export const hasOutside = (puzzle) => OUTSIDE_SIDES.some((side) => puzzle.outside?.[side]?.some(Boolean));
// a place outside the grid as named in the text (and the editor): "top c2", "left r1" and so on
export const outsideName = (side, i) => `${side} ${side === "top" || side === "bottom" ? "c" : "r"}${i + 1}`;

// A cell's name, like r1c2, and the cell a name stands for (or null).
export const cellName = (width, cell) => `r${Math.floor(cell / width) + 1}c${(cell % width) + 1}`;
function cellAt(width, height, name) {
  const match = /^r(\d+)c(\d+)$/i.exec(name);
  if (!match) return null;
  const [r, c] = [Number(match[1]) - 1, Number(match[2]) - 1];
  return r >= 0 && r < height && c >= 0 && c < width ? r * width + c : null;
}

// Whether two cells share a side, and the cells next to one.
export const neighbours = (width, a, b) => Math.abs(a - b) === width || (Math.abs(a - b) === 1 && Math.floor(a / width) === Math.floor(b / width));
const sides = (width, height, cell) => [cell - width, cell + width, cell % width ? cell - 1 : -1, cell % width < width - 1 ? cell + 1 : -1]
  .filter((b) => b >= 0 && b < width * height);
const edgeKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

// The regions the thick lines (and the grid's edge) mark out: a region number for each cell, counting from 0
// in reading order.
export function regionsOf(puzzle) {
  const { width, height } = puzzle;
  const thick = new Set(puzzle.lines.map(([a, b]) => edgeKey(a, b)));
  const region = new Array(width * height).fill(-1);
  let count = 0;
  for (let start = 0; start < width * height; start++) {
    if (region[start] >= 0) continue;
    const stack = [start];
    region[start] = count;
    while (stack.length) {
      const cell = stack.pop();
      for (const b of sides(width, height, cell)) {
        if (region[b] < 0 && !thick.has(edgeKey(cell, b))) {
          region[b] = count;
          stack.push(b);
        }
      }
    }
    count++;
  }
  return region;
}

// Letters for groups of cells (a group number for each cell, -1 for none): a letter each, in reading order (a
// to z, then A to Z, then digits), or if there are more groups than that, letters only different for groups that
// touch.
const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
function letterGrid(width, height, group) {
  const letter = new Map();
  if (new Set(group.filter((g) => g >= 0)).size <= LETTERS.length) {
    return group.map((g) => {
      if (g < 0) return ".";
      if (!letter.has(g)) letter.set(g, LETTERS[letter.size]);
      return letter.get(g);
    });
  }
  const touching = new Map();
  for (let cell = 0; cell < width * height; cell++) {
    if (group[cell] < 0) continue;
    if (!touching.has(group[cell])) touching.set(group[cell], new Set());
    for (const b of sides(width, height, cell)) if (group[b] >= 0 && group[b] !== group[cell]) touching.get(group[cell]).add(group[b]);
  }
  return group.map((g) => {
    if (g < 0) return ".";
    if (!letter.has(g)) {
      const used = new Set([...touching.get(g)].map((t) => letter.get(t)));
      letter.set(g, [...LETTERS].find((l) => !used.has(l)) ?? "?");
    }
    return letter.get(g);
  });
}

// The cells in groups by their letters in a grid (null for "."), each split into the parts that are joined up.
function lettered(width, height, letters) {
  const groups = [];
  const seen = new Array(width * height).fill(false);
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || letters[start] === null) continue;
    const group = [start];
    seen[start] = true;
    for (let i = 0; i < group.length; i++) {
      for (const b of sides(width, height, group[i])) {
        if (!seen[b] && letters[b] === letters[start]) {
          seen[b] = true;
          group.push(b);
        }
      }
    }
    groups.push(group.sort((a, b) => a - b));
  }
  return groups;
}

// ---- writing

// A puzzle as text (see the top of this file), leaving out what's empty.
export function formatPuzzle(puzzle) {
  const { width, height } = puzzle;
  const out = ["Squares puzzle"];
  for (const key of ["title", "author"]) if (puzzle[key]) out.push(`${key}: ${puzzle[key]}`);
  if (puzzle.rules) out.push(`rules: ${puzzle.rules.replace(/\n\s*\n/g, "\n")}`);
  out.push(`size: ${width}x${height}`);
  if (puzzle.latin) out.push("latin: yes");
  const extraSymbols = (puzzle.symbols ?? []).filter((x) => !puzzle.solution.includes(x));
  if (extraSymbols.length) out.push(`symbols: ${[...new Set([...puzzle.solution.filter(Boolean), ...extraSymbols])].sort().join(" ")}`);
  const grid = (name, items) => {
    if (items.every((x) => x === ".")) return;
    out.push("", `${name}:`);
    for (let r = 0; r < height; r++) out.push(items.slice(r * width, (r + 1) * width).join(" "));
  };
  grid("solution", puzzle.solution.map((s) => s || "."));
  grid("given", puzzle.given.map((g, c) => (g ? puzzle.solution[c] || "x" : ".")));
  // (the regions the lines mark out, then the lines left over, inside regions)
  const region = regionsOf(puzzle);
  if (puzzle.lines.length) grid("regions", letterGrid(width, height, region));
  const inside = puzzle.lines.filter(([a, b]) => region[a] === region[b]);
  const list = (name, items) => items.length && out.push("", `${name}:`, ...items);
  list("lines", inside.map(([a, b]) => `${cellName(width, a)} ${cellName(width, b)}`));
  list("edges", puzzle.edges.map(({ a, b, text }) => `${cellName(width, a)} ${cellName(width, b)} ${text}`));
  list("labels", Object.entries(puzzle.labels).filter(([, text]) => text).sort(([a], [b]) => a - b)
    .map(([cell, text]) => `${cellName(width, Number(cell))} ${text}`));
  const outside = outsideOf(puzzle);
  list("outside", OUTSIDE_SIDES.flatMap((side) => outside[side].map((text, i) => (text ? `${outsideName(side, i)} ${text}` : "")).filter(Boolean)));
  grid("colours", puzzle.colours.map((c) => (c.length ? c.join("") : ".")));
  const cage = new Array(width * height).fill(-1);
  puzzle.cages.forEach((cells, i) => cells.forEach((c) => (cage[c] = i)));
  grid("cages", letterGrid(width, height, cage));
  if (puzzle.extra.length) out.push("", ...puzzle.extra);
  return `${out.join("\n")}\n`;
}

// ---- reading

const KNOWN = new Set(["title", "author", "rules", "size", "latin", "symbols", "solution", "given", "regions", "lines", "edges", "labels", "outside", "colours", "cages"]);

// A puzzle from text (see the top of this file): { puzzle, errors }, with errors a list of problems (each a
// message with a line number), and puzzle null if it has no size.
export function parsePuzzle(text) {
  const errors = [];
  const lines = text.replace(/\r/g, "").split("\n");
  // the sections: { key, value, at (the line number), rows: [[line number, text]] }
  const sections = [];
  for (const [i, line] of lines.entries()) {
    const header = /^([a-z]+):\s*(.*)$/.exec(line.trim());
    if (header && line === line.trimStart()) sections.push({ key: header[1], value: header[2], at: i + 1, rows: [] });
    else if (line.trim() && sections.length) sections.at(-1).rows.push([i + 1, line]);
    else if (!line.trim() && sections.length) sections.at(-1).ended = true;
    else if (line.trim() && !/^squares puzzle$/i.test(line.trim())) errors.push(`Line ${i + 1}: expected a section, like “size: 6x6”`);
  }
  const size = sections.find((s) => s.key === "size");
  const match = size && /^(\d+)\s*[x×]\s*(\d+)$/i.exec(size.value);
  if (!match) {
    errors.unshift(size ? `Line ${size.at}: the size should be like “6x6”` : "No size: add a line like “size: 6x6”");
    return { puzzle: null, errors };
  }
  const [width, height] = [Number(match[1]), Number(match[2])];
  if (width < 1 || height < 1 || width > MAX_SIZE || height > MAX_SIZE) {
    return { puzzle: null, errors: [`Line ${size.at}: the size can be from 1x1 to ${MAX_SIZE}x${MAX_SIZE}`, ...errors] };
  }
  const puzzle = blankPuzzle(width, height);
  const cells = width * height;

  // a grid's items, in reading order ("." for none)
  function gridOf(section) {
    const items = new Array(cells).fill(".");
    if (section.value) errors.push(`Line ${section.at}: put the ${section.key} grid on the lines after “${section.key}:”`);
    section.rows.forEach(([at, row], r) => {
      if (r >= height) return errors.push(`Line ${at}: the ${section.key} grid has more rows than the size (${height})`);
      let tokens = row.trim().split(/\s+/);
      if (tokens.length === 1 && [...tokens[0]].length === width && section.key !== "colours") tokens = [...tokens[0]];
      if (tokens.length > width) errors.push(`Line ${at}: the row has more items than the size (${width})`);
      tokens.slice(0, width).forEach((t, c) => (items[r * width + c] = t));
    });
    return items;
  }
  // a cell pair, like "r1c1 r1c2", at the start of a list item: [a, b, the rest of the line], or null
  function pairOf(section, at, row) {
    const [first, second, ...rest] = row.trim().split(/\s+/);
    const [a, b] = [cellAt(width, height, first ?? ""), cellAt(width, height, second ?? "")];
    if (a === null || b === null || !neighbours(width, a, b)) {
      errors.push(`Line ${at}: expected two neighbouring cells, like “r1c1 r1c2”`);
      return null;
    }
    return [Math.min(a, b), Math.max(a, b), rest.join(" ")];
  }

  const thick = new Set();
  const addLine = (a, b) => {
    if (!thick.has(edgeKey(a, b))) puzzle.lines.push([Math.min(a, b), Math.max(a, b)]);
    thick.add(edgeKey(a, b));
  };
  for (const section of sections) {
    const { key } = section;
    if (!KNOWN.has(key)) {
      puzzle.extra.push(`${key}: ${section.value}`.trimEnd(), ...section.rows.map(([, row]) => row));
      continue;
    }
    if (key === "size") continue;
    if (key === "title" || key === "author") puzzle[key] = section.value;
    else if (key === "latin") {
      if (/^(yes|true)$/i.test(section.value.trim())) puzzle.latin = true;
      else if (!/^(no|false)$/i.test(section.value.trim())) errors.push(`Line ${section.at}: expected “latin: yes” or “latin: no”`);
    }
    else if (key === "symbols") {
      const tokens = section.value.split(/\s+/).filter(Boolean);
      for (const t of tokens) if ([...t].length > 1) errors.push(`Line ${section.at}: “${t}” isn't a single character`);
      puzzle.symbols = [...new Set(tokens.map((t) => [...t][0]))];
    }
    else if (key === "rules") puzzle.rules = [section.value, ...section.rows.map(([, row]) => row.trim())].filter(Boolean).join("\n");
    else if (key === "solution") {
      puzzle.solution = gridOf(section).map((t, c) => {
        if (t === ".") return "";
        if ([...t].length > 1) errors.push(`Solution ${cellName(width, c)}: “${t}” isn't a single character`);
        return [...t][0];
      });
    } else if (key === "given") {
      gridOf(section).forEach((t, c) => {
        if (t === ".") return;
        if (!puzzle.solution[c]) errors.push(`Given ${cellName(width, c)}: the cell has no solution`);
        else if (t !== puzzle.solution[c]) errors.push(`Given ${cellName(width, c)}: “${t}” isn't the solution, “${puzzle.solution[c]}”`);
        else puzzle.given[c] = true;
      });
    } else if (key === "regions") {
      const letters = gridOf(section);
      for (let cell = 0; cell < cells; cell++) {
        for (const b of [cell + 1, cell + width]) if (b < cells && neighbours(width, cell, b) && letters[cell] !== letters[b]) addLine(cell, b);
      }
    } else if (key === "lines") {
      for (const [at, row] of section.rows) {
        const pair = pairOf(section, at, row);
        if (pair) addLine(pair[0], pair[1]);
      }
    } else if (key === "edges") {
      for (const [at, row] of section.rows) {
        const pair = pairOf(section, at, row);
        if (!pair) continue;
        if (!pair[2]) errors.push(`Line ${at}: the edge has no text`);
        else puzzle.edges.push({ a: pair[0], b: pair[1], text: pair[2] });
      }
    } else if (key === "labels") {
      for (const [at, row] of section.rows) {
        const [name, ...rest] = row.trim().split(/\s+/);
        const cell = cellAt(width, height, name);
        if (cell === null || !rest.length) errors.push(`Line ${at}: expected a cell and its label, like “r1c1 12+”`);
        else puzzle.labels[cell] = rest.join(" ");
      }
    } else if (key === "outside") {
      for (const [at, row] of section.rows) {
        const match = /^(top|bottom|left|right)\s+([rc])(\d+)\s+(.+)$/i.exec(row.trim());
        const side = match?.[1].toLowerCase();
        const across = side === "top" || side === "bottom";
        const i = Number(match?.[3]) - 1;
        if (!match || match[2].toLowerCase() !== (across ? "c" : "r") || i < 0 || i >= (across ? width : height)) {
          errors.push(`Line ${at}: expected a side, a column or row and the text, like “top c2 3” or “left r1 3”`);
        } else puzzle.outside[side][i] = match[4].trim();
      }
    } else if (key === "colours") {
      puzzle.colours = gridOf(section).map((t, c) => {
        if (t === ".") return [];
        if (!/^[1-9]+$/.test(t)) errors.push(`Colours ${cellName(width, c)}: “${t}” should be colours 1 to ${COLOUR_COUNT}, like 2 or 26`);
        return [...new Set([...t].filter((d) => /[1-9]/.test(d)).map(Number))].sort((a, b) => a - b);
      });
    } else if (key === "cages") {
      const letters = gridOf(section).map((t) => (t === "." ? null : t));
      puzzle.cages = lettered(width, height, letters);
    }
  }
  return { puzzle, errors };
}

// ---- checking

// The symbols a puzzle uses (in its solution, and any more it lists), in order (digits and letters by their
// character codes); or when anySymbols is false, 1 up to the largest digit it uses (and while its solution isn't
// complete, at least up to its larger side, at most 9).
export function symbolsOf(puzzle, anySymbols) {
  const used = [...puzzle.solution.filter(Boolean), ...(puzzle.symbols ?? [])];
  if (!anySymbols) {
    const largest = Math.max(0, ...used.filter((s) => /^[1-9]$/.test(s)).map(Number));
    const side = puzzle.solution.every(Boolean) ? 0 : Math.min(9, Math.max(puzzle.width, puzzle.height));
    return [..."123456789"].slice(0, Math.max(largest, side));
  }
  return [...new Set(used)].sort();
}

// Whether a puzzle uses symbols other than 1 to 9 (in its solution, or listed).
export const usesOtherSymbols = (puzzle) => [...puzzle.solution, ...(puzzle.symbols ?? [])].some((s) => s && !/^[1-9]$/.test(s));

// The groups of cells in which the solution repeats no symbol (rows, columns, regions and cages, each with a
// name), so a repeat there must be a mistake. Only for a complete solution.
export function groupsOf(puzzle) {
  const { width, height, solution } = puzzle;
  const groups = [];
  for (let r = 0; r < height; r++) groups.push(["row", Array.from({ length: width }, (_, c) => r * width + c)]);
  for (let c = 0; c < width; c++) groups.push(["column", Array.from({ length: height }, (_, r) => r * width + c)]);
  const region = regionsOf(puzzle);
  const count = Math.max(...region) + 1;
  if (count > 1) for (let i = 0; i < count; i++) groups.push(["region", [...region.keys()].filter((c) => region[c] === i)]);
  for (const cage of puzzle.cages) groups.push(["cage", cage]);
  // (with no repeats among the cells that have a solution so far)
  return groups.filter(([, cells]) => {
    const known = cells.map((c) => solution[c]).filter(Boolean);
    return cells.length > 1 && new Set(known).size === known.length;
  });
}

// Problems with a puzzle as it's designed, to show while editing: cells with no solution (which make it
// unplayable), and repeats in rows and columns (which may be typos).
export function checkPuzzle(puzzle) {
  const { width, height, solution } = puzzle;
  const missing = solution.filter((s) => !s).length;
  const repeats = [];
  const lines = [
    ...Array.from({ length: height }, (_, r) => [`row ${r + 1}`, Array.from({ length: width }, (_, c) => r * width + c)]),
    ...Array.from({ length: width }, (_, c) => [`column ${c + 1}`, Array.from({ length: height }, (_, r) => r * width + c)]),
  ];
  for (const [name, cells] of lines) {
    const seen = new Map();
    for (const c of cells) if (solution[c]) seen.set(solution[c], (seen.get(solution[c]) ?? 0) + 1);
    for (const [symbol, n] of seen) if (n > 1) repeats.push(`${name} has ${symbol} ${n === 2 ? "twice" : `${n} times`}`);
  }
  return { missing, repeats, playable: missing === 0 };
}

// ---- Latin squares

// What a Latin square solution needs (see latinCount and latinFill): { n, symbols, grid, problems, short }, with
// symbols the n it uses (1 to n, or with anySymbols those in the solution and on the pad), grid the solution as
// numbers (the place of each symbol in symbols, from 1, and 0 for none), problems what rules a Latin square out
// (null n and grid if it isn't square), and short how many more symbols the pad needs (with anySymbols).
export function latinOf(puzzle, anySymbols) {
  const { width, height, solution } = puzzle;
  if (width !== height) return { n: null, symbols: [], grid: null, problems: ["a Latin square needs a square grid"], short: 0 };
  const n = width;
  const problems = [];
  let symbols;
  if (anySymbols) {
    symbols = symbolsOf(puzzle, true);
    if (symbols.length > n) problems.push(`the solution and pad have ${symbols.length} symbols, but a ${n} × ${n} Latin square has ${n}`);
  } else {
    symbols = [..."123456789"].slice(0, n);
    const over = [...solution.keys()].filter((c) => solution[c] && !symbols.includes(solution[c]));
    if (over.length) {
      const where = over.slice(0, 3).map((c) => `${cellName(width, c)} has ${solution[c]}`).join(", ") + (over.length > 3 ? `, and ${over.length - 3} more` : "");
      problems.push(`${where}, but a ${n} × ${n} Latin square has only 1 to ${n}`);
    }
  }
  const grid = problems.length ? null : solution.map((s) => symbols.indexOf(s) + 1);
  return { n, symbols, grid, problems, short: Math.max(0, n - symbols.length) };
}

// The ways to finish a Latin square solution: { count, gaveUp }, counting up to limit, and giving up after trying
// steps cells (null with problems, see latinOf).
export function latinCount(puzzle, anySymbols, { limit = 101, steps = 20000 } = {}) {
  const { n, grid } = latinOf(puzzle, anySymbols);
  if (!grid) return null;
  const { count, gaveUp } = solver(n, rowsAndColumns(n)).solve(grid, { limit, steps });
  return { count, gaveUp };
}

// A Latin square solution, finished at random (the symbol for each cell), or null if there's no way to (or none was
// found within steps), or the pad doesn't have enough symbols.
export function latinFill(puzzle, anySymbols, { random = Math.random, steps = 50000 } = {}) {
  const { n, symbols, grid, short } = latinOf(puzzle, anySymbols);
  if (!grid || short) return null;
  const { solution } = solver(n, rowsAndColumns(n)).solve(grid, { limit: 1, random, steps });
  return solution && solution.map((d) => symbols[d - 1]);
}

// ---- changing

// A puzzle at a new size, keeping what's in the cells (and edges) both sizes have.
export function resizePuzzle(puzzle, width, height) {
  const resized = { ...blankPuzzle(width, height), title: puzzle.title, author: puzzle.author, rules: puzzle.rules, symbols: puzzle.symbols ?? [], extra: puzzle.extra };
  const at = (cell) => {
    const [r, c] = [Math.floor(cell / puzzle.width), cell % puzzle.width];
    return r < height && c < width ? r * width + c : -1;
  };
  puzzle.solution.forEach((s, cell) => at(cell) >= 0 && (resized.solution[at(cell)] = s));
  puzzle.given.forEach((g, cell) => at(cell) >= 0 && (resized.given[at(cell)] = g));
  puzzle.colours.forEach((c, cell) => at(cell) >= 0 && (resized.colours[at(cell)] = c.slice()));
  for (const [cell, text] of Object.entries(puzzle.labels)) if (at(Number(cell)) >= 0) resized.labels[at(Number(cell))] = text;
  const outside = outsideOf(puzzle);
  for (const side of OUTSIDE_SIDES) resized.outside[side] = resized.outside[side].map((_, i) => outside[side][i] ?? "");
  const pair = (a, b) => (at(a) >= 0 && at(b) >= 0 ? [Math.min(at(a), at(b)), Math.max(at(a), at(b))] : null);
  resized.lines = puzzle.lines.map(([a, b]) => pair(a, b)).filter(Boolean);
  resized.edges = puzzle.edges.map(({ a, b, text }) => pair(a, b) && { a: pair(a, b)[0], b: pair(a, b)[1], text }).filter(Boolean);
  resized.cages = puzzle.cages.map((cells) => cells.map(at).filter((c) => c >= 0)).filter((cells) => cells.length);
  return resized;
}

// ---- showing

const escapeText = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// A puzzle as the board shows it (see board.js), to play, or while editing (with every digit as a symbol, its
// solution in the cells, and rows and columns as groups, to show repeats). anySymbols says whether its symbols
// can be any characters.
// With showOutside, the ring for clues outside the grid shows even with none.
export function layoutCustom(puzzle, { editing = false, anySymbols = usesOtherSymbols(puzzle), showOutside = false } = {}) {
  const { width, height } = puzzle;
  const symbols = editing && !anySymbols ? [..."123456789"] : symbolsOf(puzzle, anySymbols);
  const solution = puzzle.solution.map((s) => symbols.indexOf(s) + 1);
  const groups = editing
    ? [...Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => r * width + c)),
      ...Array.from({ length: width }, (_, c) => Array.from({ length: height }, (_, r) => r * width + c))]
    : groupsOf(puzzle).map(([, cells]) => cells);
  // clues drawn over the grid: cage outlines and text on edges
  const marks = [];
  if (puzzle.cages.length) marks.push(cageOutlines(width, puzzle.cages.map((cells) => ({ cells })), { height, label: ({ cells }) => puzzle.labels[cells[0]] ?? "" }));
  for (const { a, b, text } of puzzle.edges) {
    const [r, c] = [Math.floor(a / width), a % width];
    const [x, y] = b === a + 1 ? [c + 1, r + 0.5] : [c + 0.5, r + 1];
    marks.push(`<text class="edge-text" x="${x}" y="${y}" dy="0.35em">${escapeText(text)}</text>`);
  }
  return {
    width, height, n: Math.max(width, height), symbols,
    // (a Latin square, with its solution complete, n symbols and no repeats: hints can work it out step by step)
    latin: Boolean(puzzle.latin) && !editing && width === height && symbols.length === width && solution.every(Boolean)
      && !checkPuzzle(puzzle).repeats.length,
    givens: puzzle.given.map((g, c) => (g ? solution[c] : 0)),
    solution,
    groups,
    regions: new Array(width * height).fill(0),
    lines: puzzle.lines,
    labels: puzzle.labels,
    outside: outsideOf(puzzle),
    showOutside,
    fills: puzzle.colours,
    marks: marks.join(""),
  };
}
