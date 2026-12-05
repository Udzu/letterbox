// The kinds of puzzle on the Squares page. Each has a name, its sizes and default size, and:
// - generate(settings): a new puzzle as stored ({ n, difficulty, givens, solution, … }), from the settings
//   { n, difficulty, hidden, jigsaw };
// - sizesFor(settings) (optional): the sizes offered with those settings, if not all of sizes;
// - layout(stored): the puzzle as the board shows it (see board.js);
// - rules(stored): how to solve the puzzle;
// - details(stored): a short line saying what the puzzle is (its size, difficulty and so on);
// - valid(stored): whether a stored puzzle (e.g. from localStorage) can be shown;
// - logic(stored) (optional): the puzzle's cages (as { cells, tuples }) and signs (less), for hints.
// Layouts name their groups other than rows and columns with groupName (e.g. "box"), for hints.

import { DIFFICULTIES, SUDOKU_BOXES, generate, rowsAndColumns, sudokuBoxes, sudokuGroups } from "./latin.js";
import { CALCUDOKU_SIZES, cageMet, cageTuples, clue, generateCalcudoku } from "./calcudoku.js";
import { FUTOSHIKI_SIZES, generateFutoshiki } from "./futoshiki.js";
import { CHAIN_SIZES, generateChains, touching } from "./chains.js";
import { JIGSAW_SIZES, generateJigsaw, joined } from "./jigsaw.js";

const givenCount = (givens) => {
  const count = givens.filter(Boolean).length;
  return count ? `${count} ${count === 1 ? "number" : "numbers"}` : "no numbers";
};
const isGrid = (array, n, ok) => Array.isArray(array) && array.length === n * n && array.every(ok);
const isNumber = (n) => (v) => Number.isInteger(v) && v >= 0 && v <= n;
const validBasics = (p, sizes) => p && sizes.includes(p.n) && DIFFICULTIES.includes(p.difficulty)
  && isGrid(p.givens, p.n, isNumber(p.n)) && isGrid(p.solution, p.n, (v) => isNumber(p.n)(v) && v > 0);

const REGULAR_SIZES = Object.keys(SUDOKU_BOXES).map(Number);

const sudoku = {
  name: "Sudoku",
  sizes: [...new Set([...REGULAR_SIZES, ...JIGSAW_SIZES])].sort((a, b) => a - b),
  sizesFor: ({ jigsaw }) => (jigsaw ? JIGSAW_SIZES : REGULAR_SIZES),
  size: 9,
  jigsaw: true, // (it has the option of irregular boxes)
  generate({ n, difficulty, jigsaw = false }) {
    if (jigsaw) return { n, difficulty, ...generateJigsaw(n, difficulty) };
    return { n, difficulty, ...generate(n, sudokuGroups(n), difficulty) };
  },
  layout(stored) {
    const boxes = stored.boxes || sudokuBoxes(stored.n);
    const regions = new Array(stored.n * stored.n);
    boxes.forEach((box, i) => box.forEach((cell) => (regions[cell] = i)));
    return { ...stored, groups: [...rowsAndColumns(stored.n), ...boxes], regions, groupName: stored.boxes ? "region" : "box" };
  },
  rules({ n, boxes }) {
    if (boxes) return `Fill the grid so that every row, column and outlined region holds each number from 1 to ${n} once.`;
    const [w, h] = SUDOKU_BOXES[n];
    return `Fill the grid so that every row, column and ${w} × ${h} box holds each number from 1 to ${n} once.`;
  },
  details: ({ n, difficulty, givens, boxes }) => `${n} × ${n}${boxes ? " jigsaw" : ""}, ${difficulty}, ${givenCount(givens)} given.`,
  valid: (p) => (p?.boxes === undefined
    ? validBasics(p, REGULAR_SIZES)
    : validBasics(p, JIGSAW_SIZES) && Array.isArray(p.boxes) && p.boxes.length === p.n
      && p.boxes.every((b) => Array.isArray(b) && b.length === p.n && b.every((c) => Number.isInteger(c) && c >= 0 && c < p.n * p.n) && joined(p.n, b))
      && new Set(p.boxes.flat()).size === p.n * p.n),
};

const calcudoku = {
  name: "Calcudoku",
  sizes: CALCUDOKU_SIZES,
  size: 6,
  hidden: true, // (it has the option of hidden operations)
  generate({ n, difficulty, hidden = false }) {
    const { cages, solution } = generateCalcudoku(n, difficulty, { hidden });
    const givens = new Array(n * n).fill(0);
    for (const cage of cages) if (cage.cells.length === 1) givens[cage.cells[0]] = cage.target; // (shown as given)
    return { n, difficulty, hidden, givens, solution, cages };
  },
  layout(stored) {
    const { n, cages, hidden } = stored;
    const regions = new Array(n * n);
    const labels = {};
    const givens = stored.givens.slice();
    cages.forEach((cage, i) => {
      for (const cell of cage.cells) regions[cell] = i;
      // a cage of one cell shows its number as given, with no clue
      if (cage.cells.length === 1) givens[cage.cells[0]] = cage.target;
      else labels[Math.min(...cage.cells)] = clue(cage, hidden);
    });
    // a full cage whose numbers miss its target breaks the rules
    const broken = (values) => cages.filter((cage) => cage.cells.every((c) => values[c]) && !cageMet(cage, cage.cells.map((c) => values[c]), hidden))
      .flatMap((cage) => cage.cells);
    return { ...stored, givens, groups: rowsAndColumns(n), regions, labels, broken };
  },
  rules({ n, hidden }) {
    return `Fill each row and column with 1 to ${n}, so that the numbers in each cage make the number in its corner `
      + (hidden ? "by +, −, × or ÷ (− and ÷ only in cages of two cells)." : "with its operation (− and ÷ take the larger number first).");
  },
  details: ({ n, difficulty, hidden }) => `${n} × ${n}, ${difficulty}${hidden ? ", operations hidden" : ""}.`,
  logic: ({ n, cages, hidden }) => ({ cages: cages.map((cage) => ({ cells: cage.cells, tuples: cageTuples(n, cage, hidden) })) }),
  valid: (p) => validBasics(p, calcudoku.sizes) && Array.isArray(p.cages)
    && p.cages.every((cage) => Array.isArray(cage.cells) && cage.cells.length && Number.isInteger(cage.target) && typeof cage.op === "string")
    && p.cages.flatMap((cage) => cage.cells).sort((a, b) => a - b).every((c, i) => c === i) && p.cages.flatMap((c) => c.cells).length === p.n * p.n,
};

// A sign between two neighbouring cells [a, b] (a's number less than b's), as SVG: a chevron on the line between
// them, pointing at a, drawn over a white outline so it stands clear of the line.
function signPath(n, [a, b]) {
  const [ar, ac, br, bc] = [Math.floor(a / n), a % n, Math.floor(b / n), b % n];
  const x = (ac + bc + 1) / 2;
  const y = (ar + br + 1) / 2;
  const w = 0.1; // half the chevron's depth
  const h = 0.13; // half its width
  // (pointing left, right, up or down: the direction from b to a)
  const [dx, dy] = [ac - bc, ar - br];
  const d = dx ? `M${x - dx * w} ${y - h}L${x + dx * w} ${y}L${x - dx * w} ${y + h}`
    : `M${x - h} ${y - dy * w}L${x} ${y + dy * w}L${x + h} ${y - dy * w}`;
  return `<path class="sign-halo" d="${d}"/><path class="sign" d="${d}"/>`;
}

const futoshiki = {
  name: "Futoshiki",
  sizes: FUTOSHIKI_SIZES,
  size: 5,
  generate({ n, difficulty }) {
    return { n, difficulty, ...generateFutoshiki(n, difficulty) };
  },
  layout(stored) {
    const { n, less } = stored;
    const broken = (values) => less.filter(([a, b]) => values[a] && values[b] && values[a] >= values[b]).flat();
    return { ...stored, groups: rowsAndColumns(n), regions: new Array(n * n).fill(0), marks: less.map((pair) => signPath(n, pair)).join(""), broken };
  },
  logic: ({ less }) => ({ less }),
  rules: ({ n }) => `Fill each row and column with 1 to ${n}, so that each sign between two cells points to the smaller number.`,
  details: ({ n, difficulty, givens, less }) => `${n} × ${n}, ${difficulty}, ${givenCount(givens)} and ${less.length} ${less.length === 1 ? "sign" : "signs"} given.`,
  valid: (p) => validBasics(p, futoshiki.sizes) && Array.isArray(p.less) && p.less.every((pair) => Array.isArray(pair) && pair.length === 2
    && pair.every((c) => Number.isInteger(c) && c >= 0 && c < p.n * p.n)
    && [1, p.n].includes(Math.abs(pair[0] - pair[1]))),
};

// colours for the chains' lines, distinct and dark enough to see on white
export const CHAIN_COLOURS = ["#e15759", "#4e79a7", "#59a14f", "#f28e2b", "#b07aa1", "#76b7b2", "#edc948", "#9c755f", "#ff9da7"];

const chain = {
  name: "Chain Sudoku",
  sizes: CHAIN_SIZES,
  size: 5,
  generate({ n, difficulty }) {
    return { n, difficulty, ...generateChains(n, difficulty) };
  },
  layout(stored) {
    const { n, chains } = stored;
    const regions = new Array(n * n);
    chains.forEach((c, i) => c.forEach((cell) => (regions[cell] = i)));
    const at = (cell) => `${(cell % n) + 0.5} ${Math.floor(cell / n) + 0.5}`;
    const under = chains.map((c, i) => `<path class="chain" stroke="${CHAIN_COLOURS[i % CHAIN_COLOURS.length]}" d="M${c.map(at).join("L")}"/>`).join("");
    return { ...stored, groups: [...rowsAndColumns(n), ...chains], regions, round: true, under, groupName: "chain" };
  },
  rules: ({ n }) => `Fill each row, column and chain (the circles joined by a line) with 1 to ${n}.`,
  details: ({ n, difficulty, givens }) => `${n} × ${n}, ${difficulty}, ${givenCount(givens)} given.`,
  valid: (p) => validBasics(p, chain.sizes) && Array.isArray(p.chains) && p.chains.length === p.n
    && p.chains.every((c) => Array.isArray(c) && c.length === p.n && c.every((cell, i) => Number.isInteger(cell) && (i === 0 || touching(p.n, c[i - 1], cell))))
    && new Set(p.chains.flat()).size === p.n * p.n && p.chains.flat().every((cell) => cell >= 0 && cell < p.n * p.n),
};

export const VARIANTS = { sudoku, chain, calcudoku, futoshiki };
