// The kinds of puzzle on the Squares page. Each has a name, its sizes and default size, and:
// - generate(settings): a new puzzle as stored ({ n, difficulty, givens, solution, … }), from the settings
//   { n, difficulty, hidden };
// - layout(stored): the puzzle as the board shows it (see board.js);
// - describe(stored): a line saying what the puzzle is and how to solve it;
// - valid(stored): whether a stored puzzle (e.g. from localStorage) can be shown.

import { DIFFICULTIES, SUDOKU_BOXES, generate, rowsAndColumns, sudokuBoxes, sudokuGroups } from "./latin.js";
import { CALCUDOKU_SIZES, cageMet, clue, generateCalcudoku } from "./calcudoku.js";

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

export const VARIANTS = { sudoku, calcudoku };
