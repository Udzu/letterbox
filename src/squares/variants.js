// The kinds of puzzle on the Squares page. Each has a name, its sizes and default size, and:
// - generate(settings): a new puzzle as stored ({ n, difficulty, givens, solution, … }), from the settings
//   { n, difficulty } and its options;
// - options (optional): checkboxes for the settings ({ key, label, title }), each true or false, or menus
//   ({ key, label, title, choices: [[value, text], …] }), the first choice the default; each may have of(stored),
//   the setting a stored puzzle was made with (stored[key] if not given, false if missing), and summary (for a
//   menu, an object from value to a few words saying what it means), for saying what the next puzzle will be;
// - sizesFor(settings) (optional): the sizes offered with those settings, if not all of sizes;
// - layout(stored): the puzzle as the board shows it (see board.js);
// - rules(stored): how to solve the puzzle;
// - details(stored): a short line saying what the puzzle is (its size, difficulty and so on);
// - valid(stored): whether a stored puzzle (e.g. from localStorage) can be shown;
// - logic(stored) (optional): the puzzle's cages (as { cells, tuples }) and signs (less), for hints.
// Layouts name each of their groups in groupNames ("row", "column", "box" and so on), for hints.

import { DIFFICULTIES, SUDOKU_BOXES, generate, rowsAndColumns, sudokuBoxes } from "./latin.js";
import { CALCUDOKU_SIZES, cageMet, cageTuples, clue, generateCalcudoku } from "./calcudoku.js";
import { CLUES, FUTOSHIKI_SIZES, brokenClues as brokenArithmetic, clueCages as arithmeticCages, clueText, generateFutoshiki } from "./futoshiki.js";
import { RENZOKU_SIZES, brokenDots, dotCages, generateRenzoku } from "./renzoku.js";
import { CHAIN_SIZES, generateChains, touching } from "./chains.js";
import { JIGSAW_SIZES, joined, makeJigsaw } from "./jigsaw.js";
import { cageOutlines, generateKiller, killerCages } from "./killer.js";
import { fitGroups } from "./regions.js";
import { SIDES, SKYSCRAPERS_SIZES, brokenClues, clueCages, generateSkyscrapers } from "./skyscrapers.js";
import { CAGE_GLYPHS, CAGE_RELS, RELATIONS_SIZES, RELS, REL_GLYPHS, brokenCages, brokenRelations, doneRelations, generateRelations, neighbours, relationCages, relationRules } from "./relations.js";
import { CAPTURE_KINDS, CHESUDOKU_SIZES, RULES, TRUCE_KINDS, brokenCounts, captureRules, generateChesudoku, glyph, leaps, slides, truceGroups } from "./chesudoku.js";

const givenCount = (givens) => {
  const count = givens.filter(Boolean).length;
  return count ? `${count} ${count === 1 ? "number" : "numbers"}` : "no numbers";
};
const isGrid = (array, n, ok) => Array.isArray(array) && array.length === n * n && array.every(ok);
const isNumber = (n) => (v) => Number.isInteger(v) && v >= 0 && v <= n;
const validBasics = (p, sizes) => p && sizes.includes(p.n) && DIFFICULTIES.includes(p.difficulty)
  && isGrid(p.givens, p.n, isNumber(p.n)) && isGrid(p.solution, p.n, (v) => isNumber(p.n)(v) && v > 0);

const REGULAR_SIZES = Object.keys(SUDOKU_BOXES).map(Number);

// the names of a puzzle's groups: its rows and columns, then any others
const groupNames = (n, ...others) => [...new Array(n).fill("row"), ...new Array(n).fill("column"), ...others.flat()];

// The two long diagonals of an n × n grid.
export const diagonals = (n) => [[...Array(n).keys()].map((i) => i * (n + 1)), [...Array(n).keys()].map((i) => (i + 1) * (n - 1))];

// Sudoku, with the options of irregular regions in place of boxes (Jigsaw), long diagonals that also hold each
// number once (X) and cages with totals (Killer), in any mix. Stored with boxes (for Jigsaw), x (true for X) and
// cages ({ cells, total }, for Killer).
const sudoku = {
  name: "Sudoku",
  sizes: [...new Set([...REGULAR_SIZES, ...JIGSAW_SIZES])].sort((a, b) => a - b),
  sizesFor: ({ jigsaw }) => (jigsaw ? JIGSAW_SIZES : REGULAR_SIZES),
  size: 9,
  options: [
    { key: "jigsaw", label: "Jigsaw", title: "Irregular regions in place of the boxes (for the next new puzzle)", of: (p) => Boolean(p.boxes) },
    { key: "x", label: "X", title: "The two long diagonals also hold each number once (for the next new puzzle)", of: (p) => Boolean(p.x) },
    { key: "killer", label: "Killer", title: "Cages whose numbers add up to the totals shown, with few or no numbers given (for the next new puzzle)", of: (p) => Boolean(p.cages) },
  ],
  generate({ n, difficulty, jigsaw = false, x = false, killer = false }) {
    const diagonal = x ? diagonals(n) : [];
    const boxes = jigsaw ? fitGroups(n, makeJigsaw, diagonal) : sudokuBoxes(n);
    const groups = [...rowsAndColumns(n), ...boxes, ...diagonal];
    const extra = { ...(jigsaw && { boxes }), ...(x && { x }) };
    if (!killer) return { n, difficulty, ...extra, ...generate(n, groups, difficulty) };
    const { cages, givens, solution } = generateKiller(n, groups, difficulty);
    for (const { cells, total } of cages) if (cells.length === 1) givens[cells[0]] = total; // (shown as given)
    return { n, difficulty, ...extra, cages, givens, solution };
  },
  layout(stored) {
    const { n, x, cages } = stored;
    const boxes = stored.boxes || sudokuBoxes(n);
    const regions = new Array(n * n);
    boxes.forEach((box, i) => box.forEach((cell) => (regions[cell] = i)));
    const diagonal = x ? diagonals(n) : [];
    const cageCells = (cages || []).map((c) => c.cells);
    const layout = {
      ...stored,
      groups: [...rowsAndColumns(n), ...boxes, ...diagonal, ...cageCells],
      groupNames: groupNames(n, boxes.map(() => (stored.boxes ? "region" : "box")), diagonal.map(() => "diagonal"), cageCells.map(() => "cage")),
      regions,
      shaded: diagonal.flat(),
      marks: cages ? cageOutlines(n, cages) : "",
    };
    if (cages) {
      layout.labels = Object.fromEntries(cages.filter((c) => c.cells.length > 1).map((c) => [c.cells[0], String(c.total)]));
      // a full cage whose numbers miss its total breaks the rules
      layout.broken = (values) => cages.filter((c) => c.cells.every((d) => values[d]) && c.cells.reduce((sum, d) => sum + values[d], 0) !== c.total)
        .flatMap((c) => c.cells);
    }
    return layout;
  },
  logic: ({ n, cages }) => ({ cages: cages ? killerCages(n, cages) : [] }),
  rules({ n, boxes, x, cages }) {
    const box = boxes ? "outlined region" : `${SUDOKU_BOXES[n].join(" × ")} box`;
    const groups = x ? `row, column, ${box} and long diagonal` : `row, column and ${box}`;
    return `Fill the grid so that every ${groups} holds each number from 1 to ${n} once`
      + (cages ? ", and the numbers in each dashed cage add up to its total, with none repeated." : ".");
  },
  details: ({ n, difficulty, givens, boxes, x, cages }) => `${n} × ${n}${cages ? " killer" : ""}${boxes ? " jigsaw" : ""}${x ? " X" : ""}, ${difficulty}, ${givenCount(givens)} given.`,
  valid: (p) => (p?.boxes === undefined
    ? validBasics(p, REGULAR_SIZES)
    : validBasics(p, JIGSAW_SIZES) && Array.isArray(p.boxes) && p.boxes.length === p.n
      && p.boxes.every((b) => Array.isArray(b) && b.length === p.n && b.every((c) => Number.isInteger(c) && c >= 0 && c < p.n * p.n) && joined(p.n, b))
      && new Set(p.boxes.flat()).size === p.n * p.n)
    && (p.x === undefined || p.x === true)
    && (p.cages === undefined || (Array.isArray(p.cages) && p.cages.every((c) => Array.isArray(c.cells) && c.cells.length && Number.isInteger(c.total)
      && c.cells.every((d) => Number.isInteger(d) && d >= 0 && d < p.n * p.n))
      && new Set(p.cages.flatMap((c) => c.cells)).size === p.n * p.n && p.cages.flatMap((c) => c.cells).length === p.n * p.n)),
};

const calcudoku = {
  name: "Calcudoku",
  sizes: CALCUDOKU_SIZES,
  size: 6,
  options: [{ key: "hidden", label: "Hide operations", title: "Show only each cage's number, not its operation (for the next new puzzle)" }],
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
    return { ...stored, givens, groups: rowsAndColumns(n), groupNames: groupNames(n), regions, labels, broken };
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

// An arithmetic clue between two neighbouring cells, as SVG: ±k, ×k or ×? on the line between them.
function arithmeticText(n, clue) {
  const [a, b] = clue.cells;
  const x = ((a % n) + (b % n) + 1) / 2;
  const y = (Math.floor(a / n) + Math.floor(b / n) + 1) / 2;
  return `<text class="edge-text" x="${x}" y="${y}" dy="0.35em">${clueText(clue)}</text>`;
}

// Futoshiki, stored with signs (less) and, with the option of arithmetic clues, clues (CLUES: "mixed" or
// "arithmetic", missing for signs alone) and arithmetic (see futoshiki.js).
const CLUE_NAMES = { signs: "Signs", mixed: "Signs and arithmetic", arithmetic: "Arithmetic" };
const SIGN_RULE = "each sign between two cells points to the smaller number";
const ARITHMETIC_RULE = "±k between two cells means their numbers differ by k, ×k that one is k times the other, and ×? that one is a multiple of the other";
const plural = (k, word) => `${k} ${k === 1 ? word : `${word}s`}`;
const futoshiki = {
  name: "Futoshiki",
  sizes: FUTOSHIKI_SIZES,
  size: 5,
  options: [{
    key: "clues",
    label: "Clues",
    title: "Signs: which of two cells is smaller. Arithmetic: ±k, two cells differ by k; ×k, one is k times the other; ×?, one is a multiple of the other. Or a mix of both (for the next new puzzle)",
    choices: CLUES.map((c) => [c, CLUE_NAMES[c]]),
    of: (p) => p.clues ?? "signs",
    summary: { signs: "signs only", mixed: "signs and arithmetic clues", arithmetic: "arithmetic clues only" },
  }],
  generate({ n, difficulty, clues = "signs" }) {
    const stored = { n, difficulty, ...generateFutoshiki(n, difficulty, { clues }) };
    return clues === "signs" ? stored : { ...stored, clues };
  },
  layout(stored) {
    const { n, less, arithmetic = [] } = stored;
    const broken = (values) => [...less.filter(([a, b]) => values[a] && values[b] && values[a] >= values[b]).flat(), ...brokenArithmetic(arithmetic, values)];
    const marks = less.map((pair) => signPath(n, pair)).join("") + arithmetic.map((clue) => arithmeticText(n, clue)).join("");
    return { ...stored, groups: rowsAndColumns(n), groupNames: groupNames(n), regions: new Array(n * n).fill(0), marks, broken };
  },
  logic: ({ n, less, arithmetic }) => ({ less, cages: arithmeticCages(n, arithmetic) }),
  rules: ({ n, clues = "signs" }) => {
    const which = { signs: SIGN_RULE, mixed: `${SIGN_RULE}, ${ARITHMETIC_RULE}`, arithmetic: ARITHMETIC_RULE }[clues];
    return `Fill each row and column with 1 to ${n}, so that ${which}.`;
  },
  details: ({ n, difficulty, givens, less, clues = "signs", arithmetic = [] }) => {
    const parts = [givenCount(givens), clues !== "arithmetic" && plural(less.length, "sign"), clues !== "signs" && plural(arithmetic.length, "arithmetic clue")].filter(Boolean);
    return `${n} × ${n}, ${difficulty}, ${parts.slice(0, -1).join(", ")} and ${parts.at(-1)} given.`;
  },
  valid: (p) => validBasics(p, futoshiki.sizes) && Array.isArray(p.less) && p.less.every((pair) => Array.isArray(pair) && pair.length === 2
    && pair.every((c) => Number.isInteger(c) && c >= 0 && c < p.n * p.n)
    && [1, p.n].includes(Math.abs(pair[0] - pair[1])))
    && (p.clues === undefined ? p.arithmetic === undefined
      : CLUES.includes(p.clues) && Array.isArray(p.arithmetic) && isPairs(p.arithmetic.map((c) => c?.cells), p.n)
        && p.arithmetic.every(({ op, k }) => (op === "|" ? k === undefined
          : ["+", "×"].includes(op) && Number.isInteger(k) && (op === "+" ? k >= 1 && k < p.n : k >= 2 && k <= p.n)))),
};

// A dot between two neighbouring cells [a, b], as SVG: a small disc on the line between them, with a white outline
// (hollow, for Kropki's white dots).
function dotPath(n, [a, b], hollow = false) {
  const x = ((a % n) + (b % n) + 1) / 2;
  const y = (Math.floor(a / n) + Math.floor(b / n) + 1) / 2;
  return hollow ? `<circle class="dot-halo" cx="${x}" cy="${y}" r="0.09"/><circle class="dot hollow" cx="${x}" cy="${y}" r="0.09"/>`
    : `<circle class="dot" cx="${x}" cy="${y}" r="0.09"/>`;
}

const isPairs = (pairs, n) => Array.isArray(pairs) && pairs.every((pair) => Array.isArray(pair) && pair.length === 2
  && pair.every((c) => Number.isInteger(c) && c >= 0 && c < n * n) && [1, n].includes(pair[1] - pair[0]));

// Renzoku, stored with dots (pairs of neighbouring cells whose numbers are consecutive: all of them), and with the
// option of Kropki's black dots (black: pairs where one number is twice the other, null without).
const renzoku = {
  name: "Renzoku",
  sizes: RENZOKU_SIZES,
  size: 6,
  options: [{ key: "kropki", label: "Kropki", title: "Add black dots between numbers where one is twice the other, with white dots for those that differ by 1 (for the next new puzzle)", of: (p) => p.black != null }],
  generate({ n, difficulty, kropki = false }) {
    return { n, difficulty, ...generateRenzoku(n, difficulty, { kropki }) };
  },
  layout(stored) {
    const { n, dots, black } = stored;
    const broken = (values) => brokenDots(n, dots, values, black);
    const marks = dots.map((pair) => dotPath(n, pair, !!black)).join("") + (black || []).map((pair) => dotPath(n, pair)).join("");
    return { ...stored, groups: rowsAndColumns(n), groupNames: groupNames(n), regions: new Array(n * n).fill(0), marks, broken };
  },
  logic: ({ n, dots, black }) => ({ cages: dotCages(n, dots, black) }),
  rules: ({ n, black }) => (black
    ? `Fill each row and column with 1 to ${n}. A white dot joins two neighbouring cells whose numbers differ by 1, and a black dot two where one number is twice the other (1 and 2 may have either). Cells with no dot between them are neither.`
    : `Fill each row and column with 1 to ${n}, so that a dot joins every two neighbouring cells whose numbers differ by 1: cells with no dot between them don't.`),
  details: ({ n, difficulty, givens, black }) => `${n} × ${n}${black ? " Kropki" : ""}, ${difficulty}, ${givenCount(givens)} given.`,
  valid: (p) => validBasics(p, renzoku.sizes) && isPairs(p.dots, p.n) && (p.black == null || isPairs(p.black, p.n)),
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
    return { ...stored, groups: [...rowsAndColumns(n), ...chains], regions, round: true, under, groupNames: groupNames(n, chains.map(() => "chain")) };
  },
  rules: ({ n }) => `Fill each row, column and chain (the circles joined by a line) with 1 to ${n}.`,
  details: ({ n, difficulty, givens }) => `${n} × ${n}, ${difficulty}, ${givenCount(givens)} given.`,
  valid: (p) => validBasics(p, chain.sizes) && Array.isArray(p.chains) && p.chains.length === p.n
    && p.chains.every((c) => Array.isArray(c) && c.length === p.n && c.every((cell, i) => Number.isInteger(cell) && (i === 0 || touching(p.n, c[i - 1], cell))))
    && new Set(p.chains.flat()).size === p.n * p.n && p.chains.flat().every((cell) => cell >= 0 && cell < p.n * p.n),
};

// Skyscrapers, stored with clues ({ top, bottom, left, right }: a number for each column or row, 0 for none),
// shown outside the grid.
const skyscrapers = {
  name: "Skyscrapers",
  sizes: SKYSCRAPERS_SIZES,
  size: 5,
  generate({ n, difficulty }) {
    return { n, difficulty, ...generateSkyscrapers(n, difficulty) };
  },
  layout(stored) {
    const { n, clues } = stored;
    const outside = Object.fromEntries(SIDES.map((side) => [side, clues[side].map((v) => (v ? String(v) : ""))]));
    return { ...stored, groups: rowsAndColumns(n), groupNames: groupNames(n), regions: new Array(n * n).fill(0), outside, broken: (values) => brokenClues(n, clues, values) };
  },
  logic: ({ n, clues }) => ({ cages: clueCages(n, clues) }),
  rules: ({ n }) => `Fill each row and column with buildings of heights 1 to ${n}. Each number outside the grid says how many buildings you'd see looking in from there: a building hides the lower ones behind it.`,
  details: ({ n, difficulty, givens, clues }) => {
    const count = SIDES.reduce((sum, side) => sum + clues[side].filter(Boolean).length, 0);
    return `${n} × ${n}, ${difficulty}, ${count} ${count === 1 ? "clue" : "clues"}${givens.some(Boolean) ? ` and ${givenCount(givens)}` : ""} given.`;
  },
  valid: (p) => validBasics(p, skyscrapers.sizes) && p.clues && SIDES.every((side) => Array.isArray(p.clues[side]) && p.clues[side].length === p.n
    && p.clues[side].every(isNumber(p.n))),
};

// Chesudoku, stored with rules ("truce", "capture" or "mixed") and pieces ({ cell, kind, count }, count only for
// Capture pieces), shown in the cells' corners.
const RULE_NAMES = { truce: "Truce", capture: "Capture", mixed: "Mixed" };
const PAWNS = "A white pawn ♙\uFE0E attacks the two cells diagonally above it, and a black pawn ♟\uFE0E the two below.";
const CHESUDOKU_RULES = {
  truce: `Cells with pieces hold a number different from every cell they attack. A bishop's diagonals also hold no number twice. ${PAWNS}`,
  capture: `The number by each piece is how many smaller numbers it attacks. A rook, bishop or queen attacks along its lines up to the first number at least as big as its own. ${PAWNS}`,
  mixed: `The number by a piece is how many smaller numbers it attacks. A rook, bishop or queen attacks along its lines up to the first number at least as big as its own. ${PAWNS} Pieces without a number hold a number different from every cell they attack. An unnumbered bishop's diagonals also hold no number twice.`,
};
const chesudoku = {
  name: "Chesudoku",
  sizes: CHESUDOKU_SIZES,
  size: 7,
  options: [{
    key: "rules",
    label: "Rules",
    title: "Truce: pieces can't attack their own number. Capture: each piece's number counts the smaller numbers it attacks. Mixed: both (for the next new puzzle)",
    choices: RULES.map((r) => [r, RULE_NAMES[r]]),
    summary: {
      truce: "pieces can't attack their own number",
      capture: "each piece's number is how many smaller numbers it attacks",
      mixed: "pieces with a number count the smaller numbers they attack, and those without can't attack their own",
    },
  }],
  generate({ n, difficulty, rules = "truce" }) {
    return { n, difficulty, rules, ...generateChesudoku(n, difficulty, { rules }) };
  },
  layout(stored) {
    const { n, pieces } = stored;
    const { groups, names } = truceGroups(n, pieces);
    const labels = Object.fromEntries(pieces.map((p) => [p.cell, glyph(p.kind) + (p.count ?? "")]));
    return {
      ...stored,
      groups: [...rowsAndColumns(n), ...groups],
      groupNames: groupNames(n, names),
      regions: new Array(n * n).fill(0),
      labels,
      labelSize: 0.36,
      broken: (values) => brokenCounts(n, pieces, values),
    };
  },
  logic: ({ n, pieces }) => ({ rules: captureRules(n, pieces) }),
  rules: ({ n, rules }) => `Fill each row and column with 1 to ${n}. ${CHESUDOKU_RULES[rules]}`,
  details: ({ n, difficulty, givens, rules, pieces }) => `${n} × ${n} ${RULE_NAMES[rules]}, ${difficulty}, ${givenCount(givens)} and ${pieces.length} ${pieces.length === 1 ? "piece" : "pieces"} given.`,
  valid: (p) => validBasics(p, chesudoku.sizes) && RULES.includes(p.rules) && Array.isArray(p.pieces)
    && p.pieces.every((piece) => piece && Number.isInteger(piece.cell) && piece.cell >= 0 && piece.cell < p.n * p.n
      && (piece.count === undefined
        ? p.rules !== "capture" && TRUCE_KINDS.includes(piece.kind)
        : p.rules !== "truce" && CAPTURE_KINDS.includes(piece.kind) && Number.isInteger(piece.count) && piece.count >= 0)
      && (slides(piece.kind) || leaps(p.n, piece.cell, piece.kind).length > 0))
    && new Set(p.pieces.map((piece) => piece.cell)).size === p.pieces.length,
};

// Relations, stored with clues ({ cell, rel, count }), shown in the cells' corners as the relation and the count,
// and with the option of cages, cages ({ cells, rel }), dashed, with the relation in their first cell.
const RELATION_LABEL_SIZE = 0.26;
const relations = {
  name: "Relations",
  sizes: RELATIONS_SIZES,
  size: 6,
  options: [{
    key: "cages",
    label: "Cages",
    title: "Add dashed cages whose relation every two of their numbers have: ≡₂ the same parity, ≡₃ the same remainder on division by 3, ⊥ coprime, ⊥̸ not coprime, ∣ one divides the other (for the next new puzzle)",
    of: (p) => Boolean(p.cages),
  }],
  generate({ n, difficulty, cages = false }) {
    return { n, difficulty, ...generateRelations(n, difficulty, { cages }) };
  },
  layout(stored) {
    const { n, clues, cages } = stored;
    const labels = Object.fromEntries(clues.map((c) => [c.cell, REL_GLYPHS[c.rel] + c.count]));
    for (const cage of cages ?? []) labels[cage.cells[0]] = CAGE_GLYPHS[cage.rel];
    return {
      ...stored,
      groups: rowsAndColumns(n),
      groupNames: groupNames(n),
      regions: new Array(n * n).fill(0),
      labels,
      labelSize: RELATION_LABEL_SIZE,
      marks: cages ? cageOutlines(n, cages, { label: (cage) => CAGE_GLYPHS[cage.rel], size: RELATION_LABEL_SIZE, labels }) : "",
      broken: (values) => [...brokenRelations(n, clues, values), ...(cages ? brokenCages(cages, values) : [])],
      done: (values) => doneRelations(n, clues, values),
    };
  },
  logic: ({ n, clues, cages }) => ({ rules: relationRules(n, clues), cages: relationCages(n, cages) }),
  rules: ({ n, cages }) => `Fill each row and column with 1 to ${n}. A clue such as >3 says how many of the cells around its cell, `
    + "sideways and diagonally, its number has that relation with: = the same as, > greater than, < less than, ∣ divides, "
    + "⊥ coprime with (no common factor but 1), ≡₂ the same parity as (both odd or both even)."
    + (cages ? " Every two numbers in a dashed cage have its relation: ≡₂ the same parity, ≡₃ the same remainder on division by 3, "
      + "⊥ coprime, ⊥̸ not coprime, ∣ one divides the other. Numbers may repeat in a cage if not in the same row or column." : ""),
  details: ({ n, difficulty, givens, clues, cages }) => `${n} × ${n}${cages ? " with cages" : ""}, ${difficulty}, ${givenCount(givens)} and ${clues.length} ${clues.length === 1 ? "clue" : "clues"} given.`,
  valid: (p) => validBasics(p, relations.sizes) && Array.isArray(p.clues)
    && p.clues.every((c) => c && Number.isInteger(c.cell) && c.cell >= 0 && c.cell < p.n * p.n && RELS.includes(c.rel)
      && Number.isInteger(c.count) && c.count >= 0 && c.count <= neighbours(p.n, c.cell).length)
    && new Set(p.clues.map((c) => c.cell)).size === p.clues.length
    && (p.cages === undefined || (Array.isArray(p.cages) && p.cages.every((c) => c && CAGE_RELS.includes(c.rel) && Array.isArray(c.cells) && c.cells.length > 1
      && c.cells.every((d, i) => Number.isInteger(d) && d >= 0 && d < p.n * p.n && (i === 0 || d > c.cells[i - 1])))
      && new Set(p.cages.flatMap((c) => c.cells)).size === p.cages.flatMap((c) => c.cells).length
      && !p.clues.some((k) => p.cages.some((c) => c.cells[0] === k.cell)))),
};

export const VARIANTS = { sudoku, chain, calcudoku, futoshiki, renzoku, skyscrapers, chesudoku, relations };
