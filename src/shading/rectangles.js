// Rectangles (similar to Mochikoro): shade cells so that the unshaded cells make rectangles, no two sharing an edge
// but all joined up through their corners, with no 2 × 2 block of shaded cells. A number is the size of the
// rectangle it's in, which has no other number; some rectangles have none. A puzzle is { n, clues }, clues being an
// array of n² numbers (0 for none), with its solution (an array of SHADED and UNSHADED).
//
// (The unshaded cells make rectangles just when no 2 × 2 block has three of them and a shaded cell.)

import { SHADED, UNKNOWN, UNSHADED, groupsOf, joining, levelOf, probe, settler, shuffle, sides, untilLevel } from "./grid.js";

// The 2 × 2 blocks of cells.
const squaresOf = (n) => {
  const squares = [];
  for (let r = 0; r < n - 1; r++) for (let k = 0; k < n - 1; k++) squares.push([r * n + k, r * n + k + 1, (r + 1) * n + k, (r + 1) * n + k + 1]);
  return squares;
};

// For each cell, the cells round it, corners included.
export function around(n) {
  return Array.from({ length: n * n }, (_, c) => {
    const r = Math.floor(c / n);
    const k = c % n;
    const found = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dk = -1; dk <= 1; dk++) {
        if ((dr || dk) && r + dr >= 0 && r + dr < n && k + dk >= 0 && k + dk < n) found.push((r + dr) * n + k + dk);
      }
    }
    return found;
  });
}

// The rectangles of `size` cells holding cell c that fit in an n × n grid: [top, left, height, width] each.
function rectanglesAt(n, c, size) {
  const r = Math.floor(c / n);
  const k = c % n;
  const found = [];
  for (let h = 1; h <= Math.min(size, n); h++) {
    if (size % h || size / h > n) continue;
    const w = size / h;
    for (let top = Math.max(0, r - h + 1); top <= Math.min(r, n - h); top++) {
      for (let left = Math.max(0, k - w + 1); left <= Math.min(k, n - w); left++) found.push([top, left, h, w]);
    }
  }
  return found;
}

// A rectangle's cells, and the cells beside it outside it (its edge).
function cellsOf(n, [top, left, h, w]) {
  const inside = [];
  const edge = [];
  for (let r = top; r < top + h; r++) for (let k = left; k < left + w; k++) inside.push(r * n + k);
  for (let k = left; k < left + w; k++) {
    if (top > 0) edge.push((top - 1) * n + k);
    if (top + h < n) edge.push((top + h) * n + k);
  }
  for (let r = top; r < top + h; r++) {
    if (left > 0) edge.push(r * n + left - 1);
    if (left + w < n) edge.push(r * n + left + w);
  }
  return { inside, edge };
}

// The puzzle for its clues: { near, start, settle, valid }, start() being the state with only the numbered cells
// decided (unshaded), and settle and valid as in grid.js.
export function rectanglesPuzzle(n, clues) {
  const near = sides(n);
  const corners = around(n);
  const cells = n * n;
  const squares = squaresOf(n);
  const numbered = clues.flatMap((k, c) => (k ? [c] : []));
  // (each number's rectangles, with their cells and edges)
  const options = new Map(numbered.map((c) => [c, rectanglesAt(n, c, clues[c]).map((rect) => cellsOf(n, rect))
    .filter(({ inside }) => inside.every((d) => d === c || !clues[d]))]));
  const start = () => clues.map((k) => (k ? UNSHADED : UNKNOWN));

  const rules = [
    // (no 2 × 2 block shaded, and none with three unshaded cells and a shaded one: three of either leave the fourth
    // unshaded)
    { why: "block", rule(state, set) {
      for (const square of squares) {
        let shaded = 0;
        let open = -1;
        for (const c of square) {
          if (state[c] === SHADED) shaded++;
          else if (state[c] === UNKNOWN) open = c;
        }
        if (shaded === 4) return false;
        if (shaded === 3 && open >= 0) set(open, UNSHADED);
      }
    } },
    { why: "corner", rule(state, set) {
      for (const square of squares) {
        let unshaded = 0;
        let shaded = 0;
        let open = -1;
        for (const c of square) {
          if (state[c] === UNSHADED) unshaded++;
          else if (state[c] === SHADED) shaded++;
          else open = c;
        }
        if (unshaded === 3 && shaded === 1) return false;
        if (unshaded === 3 && open >= 0) set(open, UNSHADED);
      }
    } },
    // (the rectangles a number can still make: a cell in all of them is unshaded, and one on the edge of all of them
    // shaded)
    { why: "fit", rule(state, set) {
      for (const c of numbered) {
        const fits = options.get(c).filter(({ inside, edge }) => inside.every((d) => state[d] !== SHADED) && edge.every((d) => state[d] !== UNSHADED));
        if (!fits.length) return false;
        const inAll = new Map();
        const edgeAll = new Map();
        for (const { inside, edge } of fits) {
          for (const d of inside) inAll.set(d, (inAll.get(d) ?? 0) + 1);
          for (const d of edge) edgeAll.set(d, (edgeAll.get(d) ?? 0) + 1);
        }
        // (said to be because of the number's cell)
        for (const [d, k] of inAll) if (k === fits.length) set(d, UNSHADED, [c]);
        for (const [d, k] of edgeAll) if (k === fits.length) set(d, SHADED, [c]);
      }
    } },
    // (the unshaded cells stay joined up, through corners too)
    { why: "joined", rule(state, set) {
      const { ok, needed } = joining(state, corners, UNSHADED);
      if (!ok) return false;
      for (const c of needed) set(c, UNSHADED);
    } },
  ];

  function valid(state) {
    if (state.includes(UNKNOWN)) return false;
    for (const square of squares) {
      const unshaded = square.filter((c) => state[c] === UNSHADED).length;
      if (unshaded === 0 || unshaded === 3) return false;
    }
    // (each rectangle with at most one number, its size)
    for (const group of groupsOf(state, near, (c) => state[c] === UNSHADED).groups) {
      const numbers = group.filter((c) => clues[c]);
      if (numbers.length > 1 || (numbers.length === 1 && clues[numbers[0]] !== group.length)) return false;
    }
    return groupsOf(state, corners, (c) => state[c] === UNSHADED).groups.length === 1;
  }
  return { near, start, settle: settler(rules), valid };
}

// A random solution, made with the rules (with no numbers): undecided cells taken in order across the rows, each
// unshaded (with chance density) or shaded and what follows settled, going back to try the other where that leads
// nowhere (up to `budget` tries in all). Null if none is found.
export function randomRectangles(n, { density = 0.6, random = Math.random, budget = 3000 } = {}) {
  const puzzle = rectanglesPuzzle(n, new Array(n * n).fill(0));
  let tries = 0;
  function search(state) {
    const c = state.indexOf(UNKNOWN);
    if (c < 0) return puzzle.valid(state) ? state : null;
    const first = random() < density ? UNSHADED : SHADED;
    for (const v of [first, first === SHADED ? UNSHADED : SHADED]) {
      if (++tries > budget) return null;
      const next = state.slice();
      next[c] = v;
      if (!puzzle.settle(next)) continue;
      const found = search(next);
      if (found) return found;
    }
    return null;
  }
  const state = puzzle.start();
  return puzzle.settle(state) ? search(state) : null;
}

// Numbers for a solution: each rectangle keeps its old number where it has just one, of its size (and the number
// isn't taken away), else gets one in a random cell. Rectangles listed in `bare` (by a cell in them) get none.
function cluesFor(n, solution, old, random) {
  const near = sides(n);
  const clues = new Array(n * n).fill(0);
  for (const group of groupsOf(solution, near, (c) => solution[c] === UNSHADED).groups) {
    const kept = group.filter((c) => old[c] === group.length);
    const c = kept.length === 1 ? kept[0] : group[Math.floor(random() * group.length)];
    clues[c] = group.length;
  }
  return clues;
}

// One try at a puzzle: a random solution with every rectangle numbered; while the rules leave cells undecided, a
// change at one cell in each undecided area (a number moved within its rectangle, or the solution changed there:
// a cell flipped, where it still fits); then numbers taken away (in a random order) while it can still be solved,
// with probing too unless easy (until it takes probing). Gives { puzzle, level } or null.
function attempt(n, difficulty, { random, density = 0.6, repairs = 60, spread = 3 }) {
  let solution = randomRectangles(n, { density, random });
  // (none too big: a rectangle of more than 2n cells is mostly just space)
  const near = sides(n);
  if (!solution || groupsOf(solution, near, (c) => solution[c] === UNSHADED).groups.some((g) => g.length > 2 * n)) return null;
  const empty = rectanglesPuzzle(n, new Array(n * n).fill(0));
  let clues = cluesFor(n, solution, new Array(n * n).fill(0), random);
  let level = null;
  for (let r = 0; ; r++) {
    if (r > repairs) return null;
    const puzzle = rectanglesPuzzle(n, clues);
    const state = puzzle.start();
    if (!puzzle.settle(state)) return null;
    if (!state.includes(UNKNOWN)) {
      level = "easy";
      break;
    }
    if (difficulty !== "easy" && probe(puzzle, state) && !state.includes(UNKNOWN)) {
      level = "hard";
      break;
    }
    const changed = [];
    const far = (c) => changed.every((d) => Math.abs((c % n) - (d % n)) + Math.abs(Math.floor(c / n) - Math.floor(d / n)) > spread);
    const next = solution.slice();
    for (const c of shuffle(state.flatMap((v, c) => (v === UNKNOWN ? [c] : [])), random)) {
      if (!far(c)) continue;
      next[c] = next[c] === SHADED ? UNSHADED : SHADED;
      if (empty.valid(next.slice())) {
        changed.push(c);
        continue;
      }
      next[c] = solution[c];
    }
    // (failing that, a number moved: the old ones taken away where the rectangles are undecided)
    if (!changed.length) {
      const old = clues.slice();
      for (let c = 0; c < n * n; c++) if (state[c] === UNKNOWN || old[c]) old[c] = random() < 0.5 ? 0 : old[c];
      clues = cluesFor(n, solution, old, random);
      continue;
    }
    solution = next;
    clues = cluesFor(n, solution, clues, random);
  }
  // (taking numbers away: first while the rules alone still solve it, then, unless easy, until it takes probing;
  // 1s first, as they're the plainest)
  const order = shuffle(clues.flatMap((k, c) => (k ? [c] : [])), random).sort((a, b) => (clues[b] === 1) - (clues[a] === 1));
  for (const allowed of difficulty === "easy" ? [["easy"]] : [["easy"], ["easy", "hard"]]) {
    for (const c of order) {
      const was = clues[c];
      if (!was) continue;
      clues[c] = 0;
      const now = levelOf(rectanglesPuzzle(n, clues), { probing: allowed.includes("hard") });
      if (allowed.includes(now)) level = now;
      else clues[c] = was;
      if (level === "hard") break;
    }
  }
  return { puzzle: { n, clues, solution }, level };
}

// A new puzzle: { n, clues, solution, level }, of the difficulty asked for ("easy": the rules alone solve it;
// "hard": it takes probing too) if one is made within time (ms), else the last one made.
export function generateRectangles(n, difficulty = "easy", { random = Math.random, time = 1500, ...options } = {}) {
  const { puzzle, level } = untilLevel((d) => attempt(n, d, { random, ...options }), difficulty, time);
  return { ...puzzle, level };
}
