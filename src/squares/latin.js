// Latin squares and the puzzles built on them: an n × n grid holding 1 to n, in which each group of cells (each
// row and column, and e.g. each Sudoku box) holds each number at most once. Cells are numbered across the rows from
// 0, and a grid is an array of n² numbers, with 0 for an empty cell.

// The rows and the columns of an n × n grid.
export function rowsAndColumns(n) {
  const groups = [];
  for (let r = 0; r < n; r++) groups.push(Array.from({ length: n }, (_, c) => r * n + c));
  for (let c = 0; c < n; c++) groups.push(Array.from({ length: n }, (_, r) => r * n + c));
  return groups;
}

// Sudoku: the box sizes (width × height) for each size of grid offered.
export const SUDOKU_BOXES = { 4: [2, 2], 6: [3, 2], 8: [4, 2], 9: [3, 3] };

// The boxes of an n × n Sudoku, each an array of cells.
export function sudokuBoxes(n) {
  const [w, h] = SUDOKU_BOXES[n];
  const boxes = [];
  for (let top = 0; top < n; top += h) {
    for (let left = 0; left < n; left += w) {
      const box = [];
      for (let r = top; r < top + h; r++) for (let c = left; c < left + w; c++) box.push(r * n + c);
      boxes.push(box);
    }
  }
  return boxes;
}

// The rows, columns and boxes of an n × n Sudoku.
export const sudokuGroups = (n) => [...rowsAndColumns(n), ...sudokuBoxes(n)];

// For each cell, the other cells that share a group with it.
export function peersOf(n, groups) {
  const peers = Array.from({ length: n * n }, () => new Set());
  for (const group of groups) for (const a of group) for (const b of group) if (a !== b) peers[a].add(b);
  return peers.map((set) => [...set]);
}

const bitCount = (x) => {
  let count = 0;
  for (; x; x &= x - 1) count++;
  return count;
};
const isSingle = (x) => x !== 0 && (x & (x - 1)) === 0;
const digitOf = (bit) => 31 - Math.clz32(bit) + 1; // the number a single candidate bit stands for

// A solver for one kind of puzzle (a size and its groups, and any cages and inequalities). Candidates are bit masks:
// bit d − 1 for the number d. Each cage is { cells, tuples }: the numbers its cells may hold, as arrays in the order
// of its cells. Each of less is a pair of cells [a, b], with a's number less than b's. Each of rules is { cells,
// prune }, a rule of its own (such as Chesudoku's Capture pieces): prune(cands) narrows the candidates of its cells
// to those the rule allows, giving -1 if none fit, 1 if it changed any and 0 if not.
export function solver(n, groups, cages = [], less = [], rules = []) {
  const cells = n * n;
  const all = (1 << n) - 1;
  const peers = peersOf(n, groups);
  const full = groups.filter((g) => g.length === n); // groups that hold every number (so each must go somewhere)
  // each cage's cells, and its tuples as candidate bits, one after another in one array
  const cageBits = cages.map(({ cells: inCage, tuples }) => ({
    cells: Int32Array.from(inCage),
    bits: Int32Array.from(tuples.flat(), (d) => 1 << (d - 1)),
  }));
  const masks = new Int32Array(Math.max(0, ...cages.map((cage) => cage.cells.length)));
  const ruleCells = rules.map((rule) => Int32Array.from(rule.cells));

  // Narrow the candidates down with the simplest rules until none applies: a cell with one candidate left rules it
  // out of its peers (a naked single), a number with one place left in a group goes there (a hidden single), and
  // a cage's cells keep only the numbers in its tuples that fit their candidates, and in a < b, a must be less than
  // b's largest candidate and b more than a's smallest. False if it finds a cell, a number or a cage with nothing
  // that fits. done marks the cells already ruled out of their peers. With order (an array of a number for each
  // cell, Infinity at first), each cell settled gets the step after which it had one candidate left (counting a
  // step for each use of a rule that changed something).
  function propagate(cands, done, order = null) {
    let step = 0;
    const note = () => {
      for (let cell = 0; cell < cells; cell++) if (order[cell] === Infinity && isSingle(cands[cell])) order[cell] = step;
      step++;
    };
    if (order) note();
    // each cage's cells' candidates when it was last checked (per cage, as cages may share cells)
    const checked = cageBits.map(({ cells: inCage }) => new Int32Array(inCage.length).fill(-1));
    const seen = ruleCells.map((inRule) => new Int32Array(inRule.length).fill(-1)); // each rule's, when last used
    for (let changed = true; changed; ) {
      changed = false;
      for (let cell = 0; cell < cells; cell++) {
        if (done[cell] || !isSingle(cands[cell])) continue;
        done[cell] = 1;
        changed = true;
        const bit = cands[cell];
        for (const p of peers[cell]) {
          if (!(cands[p] & bit)) continue;
          cands[p] &= ~bit;
          if (!cands[p]) return false;
        }
        if (order) note();
      }
      for (const group of full) {
        for (let bit = 1; bit <= all; bit <<= 1) {
          let place = -1;
          let count = 0;
          for (const cell of group) {
            if (cands[cell] & bit) {
              place = cell;
              if (++count > 1) break;
            }
          }
          if (count === 0) return false;
          if (count === 1 && cands[place] !== bit) {
            cands[place] = bit;
            changed = true;
            if (order) note();
          }
        }
      }
      // (a cage is checked again only when its cells' candidates have changed since it was last checked)
      for (let c = 0; c < cageBits.length; c++) {
        const { cells: inCage, bits } = cageBits[c];
        const was = checked[c];
        const k = inCage.length;
        let dirty = false;
        for (let i = 0; i < k; i++) if (cands[inCage[i]] !== was[i]) dirty = true;
        if (!dirty) continue;
        masks.fill(0);
        let fits = false;
        for (let t = 0; t < bits.length; t += k) {
          let ok = true;
          for (let i = 0; i < k && ok; i++) ok = (cands[inCage[i]] & bits[t + i]) !== 0;
          if (!ok) continue;
          fits = true;
          for (let i = 0; i < k; i++) masks[i] |= bits[t + i];
        }
        if (!fits) return false;
        for (let i = 0; i < k; i++) {
          const cell = inCage[i];
          if ((cands[cell] & masks[i]) !== cands[cell]) {
            cands[cell] &= masks[i];
            changed = true;
          }
        }
        for (let i = 0; i < k; i++) was[i] = cands[inCage[i]];
        if (order) note();
      }
      for (const [a, b] of less) {
        const below = (1 << (31 - Math.clz32(cands[b]))) - 1; // the numbers below b's largest
        const above = ~((cands[a] & -cands[a]) * 2 - 1); // the numbers above a's smallest
        if ((cands[a] & below) !== cands[a]) {
          cands[a] &= below;
          changed = true;
        }
        if ((cands[b] & above) !== cands[b]) {
          cands[b] &= above;
          changed = true;
        }
        if (!cands[a] || !cands[b]) return false;
        if (order) note();
      }
      // (a rule is used again only when its cells' candidates have changed since it was last used)
      for (let r = 0; r < rules.length; r++) {
        const inRule = ruleCells[r];
        let dirty = false;
        for (let i = 0; i < inRule.length; i++) if (cands[inRule[i]] !== seen[r][i]) dirty = true;
        if (!dirty) continue;
        const result = rules[r].prune(cands);
        if (result < 0) return false;
        if (result > 0) changed = true;
        if (order && result > 0) note();
        for (let i = 0; i < inRule.length; i++) seen[r][i] = cands[inRule[i]];
      }
    }
    return true;
  }

  function start(grid) {
    const cands = new Array(cells).fill(all);
    for (let cell = 0; cell < cells; cell++) if (grid[cell]) cands[cell] = 1 << (grid[cell] - 1);
    return cands;
  }

  // Solve the grid: { count, solution, solutions, gaveUp }, with count the number of solutions up to limit,
  // solutions those found, and solution the first (or null). With random (a function giving numbers in [0, 1)), the
  // numbers are tried in a random order. With steps, it gives up (with gaveUp true) after trying that many cells.
  function solve(grid, { limit = 2, random = null, steps = Infinity } = {}) {
    let count = 0;
    let gaveUp = false;
    const solutions = [];
    function search(cands, done) {
      if (--steps < 0) {
        gaveUp = true;
        return;
      }
      if (!propagate(cands, done)) return;
      let best = -1;
      let fewest = Infinity;
      for (let cell = 0; cell < cells; cell++) {
        const k = bitCount(cands[cell]);
        if (k > 1 && k < fewest) {
          fewest = k;
          best = cell;
          if (k === 2) break;
        }
      }
      if (best < 0) {
        count++;
        solutions.push(cands.map(digitOf));
        return;
      }
      const bits = [];
      for (let bit = 1; bit <= all; bit <<= 1) if (cands[best] & bit) bits.push(bit);
      if (random) shuffle(bits, random);
      for (const bit of bits) {
        const next = cands.slice();
        next[best] = bit;
        search(next, done.slice());
        if (count >= limit || gaveUp) return;
      }
    }
    search(start(grid), new Uint8Array(cells));
    return { count, solution: solutions[0] ?? null, solutions, gaveUp };
  }

  // Whether the simplest rules alone (see propagate) solve the grid, with no guessing.
  function singlesSolve(grid) {
    const cands = start(grid);
    return propagate(cands, new Uint8Array(cells)) && cands.every(isSingle);
  }

  // Each cell's candidates (as bit masks) once the simplest rules have narrowed them down, or null if they show
  // the grid can't be finished. With order (an array of a number for each cell), it gets the step after which each
  // cell was settled (see propagate), and Infinity for those that aren't.
  function candidates(grid, order = null) {
    const cands = start(grid);
    order?.fill(Infinity);
    return propagate(cands, new Uint8Array(cells), order) ? cands : null;
  }

  return { solve, singlesSolve, candidates, unique: (grid) => solve(grid).count === 1 };
}

// Shuffle an array in place.
export function shuffle(array, random = Math.random) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

export const DIFFICULTIES = ["easy", "medium", "hard"];

// A new puzzle: { givens, solution }, with a single solution. Cells are emptied in pairs opposite each other (so the
// givens are symmetric under a half turn), while the answer stays unique and, by difficulty:
// - easy: the two simplest rules (naked and hidden singles) solve it, and over 45% of the cells are given;
// - medium: those rules solve it, with as few givens as that allows;
// - hard: as few givens as keep the answer unique; if those rules alone solve it, it tries again (up to 10 times).
export function generate(n, groups, difficulty = "medium", random = Math.random) {
  // (these use only naked and hidden singles, as there are no cages)
  const { solve, singlesSolve, unique } = solver(n, groups);
  const cells = n * n;
  let result = null;
  for (let attempt = 0; attempt < (difficulty === "hard" ? 10 : 1); attempt++) {
    const solution = solve(new Array(cells).fill(0), { limit: 1, random }).solution;
    const givens = solution.slice();
    const keep = difficulty === "easy" ? Math.ceil(cells * 0.45) : 0;
    let count = cells;
    const pairs = [];
    for (let cell = 0; cell <= (cells - 1) / 2; cell++) pairs.push(cell);
    for (const cell of shuffle(pairs, random)) {
      const pair = [...new Set([cell, cells - 1 - cell])];
      if (count - pair.length < keep) continue;
      for (const c of pair) givens[c] = 0;
      if (unique(givens) && (difficulty === "hard" || singlesSolve(givens))) count -= pair.length;
      else for (const c of pair) givens[c] = solution[c];
    }
    result = { givens, solution };
    if (difficulty !== "hard" || !singlesSolve(givens)) break;
  }
  return result;
}

// The cells whose values clash: the same number twice in a group. values is a grid (0 for empty).
export function clashes(values, groups) {
  const bad = new Set();
  for (const group of groups) {
    const seen = new Map();
    for (const cell of group) {
      const v = values[cell];
      if (!v) continue;
      if (seen.has(v)) {
        bad.add(cell);
        bad.add(seen.get(v));
      } else seen.set(v, cell);
    }
  }
  return bad;
}
