// The kinds of puzzle on the Squares page. Each has a name, its sizes and default size, and:
// - generate(settings): a new puzzle as stored ({ n, difficulty, givens, solution, … }), from the settings
//   { n, difficulty, hidden };
// - layout(stored): the puzzle as the board shows it (see board.js);
// - describe(stored): a line saying what the puzzle is and how to solve it;
// - valid(stored): whether a stored puzzle (e.g. from localStorage) can be shown.

import { DIFFICULTIES, SUDOKU_BOXES, generate, rowsAndColumns, sudokuBoxes, sudokuGroups } from "./latin.js";
import { CALCUDOKU_SIZES, cageMet, clue, generateCalcudoku } from "./calcudoku.js";
import { FUTOSHIKI_SIZES, generateFutoshiki } from "./futoshiki.js";

const isGrid = (array, n, ok) => Array.isArray(array) && array.length === n * n && array.every(ok);
const isNumber = (n) => (v) => Number.isInteger(v) && v >= 0 && v <= n;
const validBasics = (p, sizes) => p && sizes.includes(p.n) && DIFFICULTIES.includes(p.difficulty)
  && isGrid(p.givens, p.n, isNumber(p.n)) && isGrid(p.solution, p.n, (v) => isNumber(p.n)(v) && v > 0);

const sudoku = {
  name: "Sudoku",
  sizes: Object.keys(SUDOKU_BOXES).map(Number),
  size: 9,
  generate({ n, difficulty }) {
    return { n, difficulty, ...generate(n, sudokuGroups(n), difficulty) };
  },
  layout(stored) {
    const regions = new Array(stored.n * stored.n);
    sudokuBoxes(stored.n).forEach((box, i) => box.forEach((cell) => (regions[cell] = i)));
    return { ...stored, groups: sudokuGroups(stored.n), regions };
  },
  describe({ n, difficulty, givens }) {
    const [w, h] = SUDOKU_BOXES[n];
    return `${n} × ${n}, ${difficulty}, ${givens.filter(Boolean).length} numbers given. `
      + `Fill the grid so that every row, column and ${w} × ${h} box holds each number from 1 to ${n} once.`;
  },
  valid: (p) => validBasics(p, sudoku.sizes),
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
  describe({ n, difficulty, hidden }) {
    return `${n} × ${n}, ${difficulty}${hidden ? ", operations hidden" : ""}. `
      + `Fill each row and column with 1 to ${n}, so that the numbers in each cage make the number in its corner `
      + (hidden ? "by +, −, × or ÷ (− and ÷ only in cages of two cells)." : "with its operation (− and ÷ take the larger number first).");
  },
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
  describe({ n, difficulty, givens }) {
    const count = givens.filter(Boolean).length;
    return `${n} × ${n}, ${difficulty}, ${count ? `${count} ${count === 1 ? "number" : "numbers"}` : "no numbers"} given. `
      + `Fill each row and column with 1 to ${n}, so that each sign between two cells points to the smaller number.`;
  },
  valid: (p) => validBasics(p, futoshiki.sizes) && Array.isArray(p.less) && p.less.every((pair) => Array.isArray(pair) && pair.length === 2
    && pair.every((c) => Number.isInteger(c) && c >= 0 && c < p.n * p.n)
    && [1, p.n].includes(Math.abs(pair[0] - pair[1]))),
};

export const VARIANTS = { sudoku, calcudoku, futoshiki };
