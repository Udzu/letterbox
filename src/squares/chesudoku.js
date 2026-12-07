// Chesudoku: an n × n Latin square with chess pieces on some cells (each cell also holding a number), with two kinds
// of piece clue:
// - Truce (a piece with no count): a bishop's diagonals hold no number twice, counting the bishop's own; a knight,
//   king or pawn differs from every cell it attacks.
// - Capture (a piece with a count): the count is how many lower numbers the piece attacks. Rooks, bishops and
//   queens look outwards along their lines, attacking the lower numbers, and stop at the first number at least as
//   big as their own (or the edge); knights, kings and pawns attack their usual cells.
// White pawns (P) attack the two cells diagonally above them, black ones (p) the two below.
// A piece is { cell, kind, count }, with kind one of TRUCE_KINDS or CAPTURE_KINDS and count missing for Truce.
// rules is "truce", "capture" or "mixed" (each piece either, at random).

import { rowsAndColumns, shuffle, solver } from "./latin.js";

export const CHESUDOKU_SIZES = [4, 5, 6, 7, 8, 9];
export const RULES = ["truce", "capture", "mixed"];
export const TRUCE_KINDS = ["B", "N", "K", "P", "p"];
export const CAPTURE_KINDS = ["R", "B", "Q", "N", "K", "P", "p"];
export const PIECE_NAMES = { R: "rook", B: "bishop", Q: "queen", N: "knight", K: "king", P: "white pawn", p: "black pawn" };
// (black glyphs, which read better small, and a white one for the white pawn; U+FE0E asks for text, not emoji)
export const GLYPHS = { R: "♜", B: "♝", Q: "♛", N: "♞", K: "♚", P: "♙", p: "♟" };
export const glyph = (kind) => `${GLYPHS[kind]}︎`;

const ROOK = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const SLIDES = { R: ROOK, B: BISHOP, Q: [...ROOK, ...BISHOP] };
const LEAPS = {
  N: [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]],
  K: [...ROOK, ...BISHOP],
  P: [[-1, -1], [-1, 1]],
  p: [[1, -1], [1, 1]],
};
export const slides = (kind) => kind in SLIDES;

const inside = (n, r, c) => r >= 0 && c >= 0 && r < n && c < n;

// A sliding piece's lines: for each direction, the cells from the piece outwards (empty lines left out).
export function rays(n, cell, kind) {
  const [r, c] = [Math.floor(cell / n), cell % n];
  return SLIDES[kind].map(([dr, dc]) => {
    const ray = [];
    for (let k = 1; inside(n, r + k * dr, c + k * dc); k++) ray.push((r + k * dr) * n + c + k * dc);
    return ray;
  }).filter((ray) => ray.length);
}

// The cells a knight, king or pawn attacks.
export function leaps(n, cell, kind) {
  const [r, c] = [Math.floor(cell / n), cell % n];
  return LEAPS[kind].filter(([dr, dc]) => inside(n, r + dr, c + dc)).map(([dr, dc]) => (r + dr) * n + c + dc);
}

// Every cell a piece may attack (for a sliding piece, all along its lines).
export const reach = (n, { cell, kind }) => (slides(kind) ? rays(n, cell, kind).flat() : leaps(n, cell, kind));

// A bishop's two diagonals through its cell, each edge to edge (diagonals of one cell left out).
export function bishopLines(n, cell) {
  const [r, c] = [Math.floor(cell / n), cell % n];
  return [[1, 1], [1, -1]].map(([dr, dc]) => {
    let [r0, c0] = [r, c];
    while (inside(n, r0 - dr, c0 - dc)) [r0, c0] = [r0 - dr, c0 - dc];
    const line = [];
    for (let [x, y] = [r0, c0]; inside(n, x, y); x += dr, y += dc) line.push(x * n + y);
    return line;
  }).filter((line) => line.length > 1);
}

// The Truce pieces as groups (each holding a number at most once): a bishop's diagonals, and each other piece
// with each cell it attacks, as pairs. { groups, names }, names saying what each group is, for hints.
export function truceGroups(n, pieces) {
  const groups = [];
  const names = [];
  for (const piece of pieces) {
    if (piece.count !== undefined) continue;
    if (piece.kind === "B") {
      for (const line of bishopLines(n, piece.cell)) groups.push(line), names.push("bishop's diagonal");
    } else {
      for (const target of leaps(n, piece.cell, piece.kind)) groups.push([piece.cell, target]), names.push("piece");
    }
  }
  return { groups, names };
}

// How many lower numbers a piece attacks in a grid (0 for empty cells, which count as neither lower nor blocking).
export function captures(n, { cell, kind }, values) {
  const v = values[cell];
  if (slides(kind)) {
    let total = 0;
    for (const ray of rays(n, cell, kind)) for (const c of ray) {
      if (values[c] && values[c] >= v) break;
      if (values[c]) total++;
    }
    return total;
  }
  return leaps(n, cell, kind).filter((c) => values[c] && values[c] < v).length;
}

// A Capture piece as a rule for the solver (see solver in latin.js): { cells, prune, kind: "capture" }. prune
// narrows the candidates (bit masks) of the piece's cell and the cells it attacks to those some way of meeting its
// count allows, giving -1 if none does, 1 if it changed any and 0 if not.
export function captureRule(n, piece) {
  const { cell, kind, count } = piece;
  const all = (1 << n) - 1;
  const lines = slides(kind) ? rays(n, cell, kind) : null;
  const targets = lines ? lines.flat() : leaps(n, cell, kind);
  const masks = new Int32Array(n * n);
  function prune(cands) {
    let pieceMask = 0;
    for (const t of targets) masks[t] = 0;
    for (let v = 1; v <= n; v++) {
      const bit = 1 << (v - 1);
      if (!(cands[cell] & bit)) continue;
      const lo = bit - 1; // the numbers below v
      const hi = all & ~lo; // v and above
      if (lines) {
        // each line's possible runs of lower numbers (stopping at a number ≥ v or the edge), then which runs some
        // total of count allows, from the totals possible before and after each line
        const runs = lines.map((ray) => {
          const ks = [];
          for (let k = 0; k <= ray.length; k++) {
            if (k > 0 && !(cands[ray[k - 1]] & lo)) break;
            if (k === ray.length || cands[ray[k]] & hi) ks.push(k);
          }
          return ks;
        });
        // (sets of totals as bit masks: bit t for the total t, up to count, which is under 32)
        const upTo = count >= 31 ? -1 : (2 << count) - 1;
        const m = lines.length;
        const before = [1]; // before[i]: the totals of lines 0 to i − 1
        for (let i = 0; i < m; i++) {
          let next = 0;
          for (const k of runs[i]) next |= before[i] << k;
          before.push(next & upTo);
        }
        if (!(before[m] >> count & 1)) continue;
        const after = new Array(m + 1); // after[i]: the totals of lines i to m − 1
        after[m] = 1;
        for (let i = m - 1; i >= 0; i--) {
          let next = 0;
          for (const k of runs[i]) next |= after[i + 1] << k;
          after[i] = next & upTo;
        }
        pieceMask |= bit;
        for (let i = 0; i < m; i++) {
          let others = 0;
          for (let x = before[i]; x; x &= x - 1) others |= after[i + 1] << (31 - Math.clz32(x & -x));
          others &= upTo;
          for (const k of runs[i]) {
            if (k > count || !(others >> (count - k) & 1)) continue;
            lines[i].forEach((t, j) => (masks[t] |= j < k ? lo : j === k ? hi : all));
          }
        }
      } else {
        let must = 0;
        let may = 0;
        for (const t of targets) {
          if (!(cands[t] & ~lo)) must++;
          else if (cands[t] & lo) may++;
        }
        if (count < must || count > must + may) continue;
        pieceMask |= bit;
        for (const t of targets) {
          const [low, high] = [cands[t] & lo, cands[t] & ~lo];
          // (an undecided cell must be lower if every undecided one is needed, and not if none is)
          masks[t] |= low && high ? (count > must ? lo : 0) | (count < must + may ? ~lo & all : 0) : all;
        }
      }
    }
    let changed = 0;
    if ((cands[cell] & pieceMask) !== cands[cell]) {
      cands[cell] &= pieceMask;
      if (!cands[cell]) return -1;
      changed = 1;
    }
    for (const t of targets) {
      if ((cands[t] & masks[t]) === cands[t]) continue;
      cands[t] &= masks[t];
      if (!cands[t]) return -1;
      changed = 1;
    }
    return changed;
  }
  // The fewest and most lower numbers the piece could capture with these candidates, whatever its count says, as
  // [least, most], or null if it can't hold any of its numbers (for explaining hints).
  function range(cands) {
    let [least, most] = [Infinity, -1];
    for (let v = 1; v <= n; v++) {
      const bit = 1 << (v - 1);
      if (!(cands[cell] & bit)) continue;
      const lo = bit - 1;
      const hi = all & ~lo;
      let [low, high] = [0, 0];
      if (lines) {
        let ok = true;
        for (const ray of lines) {
          const ks = [];
          for (let k = 0; k <= ray.length; k++) {
            if (k > 0 && !(cands[ray[k - 1]] & lo)) break;
            if (k === ray.length || cands[ray[k]] & hi) ks.push(k);
          }
          if (!ks.length) ok = false;
          low += Math.min(...ks);
          high += Math.max(...ks);
        }
        if (!ok) continue;
      } else {
        for (const t of targets) {
          if (!(cands[t] & ~lo)) low++;
          if (cands[t] & lo) high++;
        }
      }
      least = Math.min(least, low);
      most = Math.max(most, high);
    }
    return most < 0 ? null : [least, most];
  }
  return { cells: [cell, ...targets], prune, range, kind: "capture" };
}

export const captureRules = (n, pieces) => pieces.filter((p) => p.count !== undefined).map((p) => captureRule(n, p));

// Whether a Truce piece's rule holds in a full grid.
export function truceHolds(n, piece, values) {
  return truceGroups(n, [piece]).groups.every((g) => new Set(g.map((c) => values[c])).size === g.length);
}

// The cells breaking a Capture count: a piece whose count is settled (its cell and every cell it attacks filled)
// and wrong, with those cells.
export function brokenCounts(n, pieces, values) {
  const bad = [];
  for (const piece of pieces) {
    if (piece.count === undefined) continue;
    const cells = [piece.cell, ...reach(n, piece)];
    if (cells.every((c) => values[c]) && captures(n, piece, values) !== piece.count) bad.push(...cells);
  }
  return bad;
}

// A solver for a puzzle's pieces.
export const pieceSolver = (n, pieces) => {
  const { groups } = truceGroups(n, pieces);
  return solver(n, [...rowsAndColumns(n), ...groups], [], [], captureRules(n, pieces));
};

// How many numbers and pieces an easy puzzle keeps, as a share of the cells.
const EASY_CLUES = 0.45;

// A new puzzle: { pieces, givens, solution }, with a single solution. For Truce (and Mixed), a few bishops are
// placed first and the solution made to suit them (bishops rarely suit a random Latin square); then every cell gets
// a piece of a random kind whose rule the solution keeps (with its true count, for Capture). Numbers and then pieces
// are taken away in a random order while the answer stays unique, avoiding cells with both (they look cluttered): a
// number that has to stay takes its cell's piece away instead if it can, and pieces in cells with numbers go first.
// By difficulty:
// - easy: the simplest rules (singles, and each piece's rule) solve it, with about 45% of the cells as clues;
// - medium: those rules solve it, with as few clues as that allows;
// - hard: as few clues as keep the answer unique, needing more than those rules if it can find one within the time
//   allowed (in ms).
// Clues stop being taken away after three times the time allowed, so a big hard puzzle may keep a few extra. If a
// cell keeps both a number and a piece, it tries again within the time allowed, and otherwise gives the puzzle with
// fewest such cells.
export function generateChesudoku(n, difficulty = "medium", { rules = "truce", random = Math.random, time = 1500 } = {}) {
  const empty = new Array(n * n).fill(0);
  const until = Date.now() + time;
  const deadline = until + 2 * time; // (past which no more clues are taken away: big hard puzzles are slow)
  let fallback = null;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (fallback && Date.now() > until) break;
    // (bishops first: about half as many as the grid's size)
    const bishops = rules === "capture" ? [] : shuffle([...empty.keys()], random).slice(0, Math.ceil(n / 2)).map((cell) => ({ cell, kind: "B" }));
    const solution = pieceSolver(n, bishops).solve(empty, { limit: 1, random, steps: 20000 }).solution;
    if (!solution) continue;
    const seeded = new Set(bishops.map((b) => b.cell));
    let pieces = [];
    for (let cell = 0; cell < n * n; cell++) {
      const capture = rules === "capture" || (rules === "mixed" && !seeded.has(cell) && random() < 0.5);
      const kinds = seeded.has(cell) ? ["B"] : (capture ? CAPTURE_KINDS : TRUCE_KINDS).filter((kind) => slides(kind) || leaps(n, cell, kind).length);
      const fits = kinds.filter((kind) => capture || truceHolds(n, { cell, kind }, solution));
      if (!fits.length) continue;
      const piece = { cell, kind: fits[Math.floor(random() * fits.length)] };
      if (capture) piece.count = captures(n, piece, solution);
      pieces.push(piece);
    }
    const givens = solution.slice();
    // (a puzzle is kept if the solver settles it within a few thousand steps)
    const settled = (s) => {
      const { count, gaveUp } = s.solve(givens, { steps: 3000 });
      return count === 1 && !gaveUp && (difficulty === "hard" || s.singlesSolve(givens));
    };
    const keep = difficulty === "easy" ? Math.ceil(n * n * EASY_CLUES) : 0;
    let clues = n * n + pieces.length;
    // (numbers go first, so the puzzle leans on its pieces; where a number has to stay, its cell's piece goes if it
    // can, while the other pieces are all still there)
    let all = pieceSolver(n, pieces);
    for (const cell of shuffle([...empty.keys()], random)) {
      if (clues <= keep || Date.now() > deadline) break;
      givens[cell] = 0;
      if (settled(all)) {
        clues--;
        continue;
      }
      givens[cell] = solution[cell];
      const without = pieces.filter((p) => p.cell !== cell);
      if (without.length === pieces.length) continue;
      const fewer = pieceSolver(n, without);
      if (settled(fewer)) {
        pieces = without;
        all = fewer;
        clues--;
      }
    }
    const shuffled = shuffle(pieces.slice(), random);
    for (const piece of [...shuffled.filter((p) => givens[p.cell]), ...shuffled.filter((p) => !givens[p.cell])]) {
      // (pieces in cells with numbers come first, and are tried even past the deadline or the clues an easy puzzle
      // keeps: there are few)
      if (!givens[piece.cell] && (clues <= keep || Date.now() > deadline)) break;
      const without = pieces.filter((p) => p !== piece);
      if (settled(pieceSolver(n, without))) {
        pieces = without;
        clues--;
      }
    }
    pieces.sort((a, b) => a.cell - b.cell);
    const result = { pieces, givens, solution };
    // (the puzzles that fall short: cells with both count most, then a hard puzzle the simplest rules solve)
    const both = pieces.filter((p) => givens[p.cell]).length;
    const short = 2 * both + (difficulty === "hard" && pieceSolver(n, pieces).singlesSolve(givens) ? 1 : 0);
    if (!short) return result;
    if (!fallback || short < fallback.short) fallback = { result, short };
  }
  return fallback.result;
}
