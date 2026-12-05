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

// A solver for one kind of puzzle (a size and its groups). Candidates are bit masks: bit d − 1 for the number d.
export function solver(n, groups) {
  const cells = n * n;
  const all = (1 << n) - 1;
  const peers = peersOf(n, groups);
  const full = groups.filter((g) => g.length === n); // groups that hold every number (so each must go somewhere)

  // Narrow the candidates down with the two simplest rules until neither applies: a cell with one candidate left
  // rules it out of its peers (a naked single), and a number with one place left in a group goes there (a hidden
  // single). False if it finds a cell or a number with nowhere to go. done marks the cells already ruled out of
  // their peers.
  function propagate(cands, done) {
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
          }
        }
      }
    }
    return true;
  }

  function start(grid) {
    const cands = new Array(cells).fill(all);
    for (let cell = 0; cell < cells; cell++) if (grid[cell]) cands[cell] = 1 << (grid[cell] - 1);
    return cands;
  }

  // Solve the grid: { count, solution }, with count the number of solutions up to limit, and solution the first one
  // found (or null). With random (a function giving numbers in [0, 1)), the numbers are tried in a random order.
  function solve(grid, { limit = 2, random = null } = {}) {
    let count = 0;
    let solution = null;
    function search(cands, done) {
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
        if (count++ === 0) solution = cands.map(digitOf);
        return;
      }
      const bits = [];
      for (let bit = 1; bit <= all; bit <<= 1) if (cands[best] & bit) bits.push(bit);
      if (random) shuffle(bits, random);
      for (const bit of bits) {
        const next = cands.slice();
        next[best] = bit;
        search(next, done.slice());
        if (count >= limit) return;
      }
    }
    search(start(grid), new Uint8Array(cells));
    return { count, solution };
  }

  // Whether the two simplest rules alone (see propagate) solve the grid, with no guessing.
  function singlesSolve(grid) {
    const cands = start(grid);
    return propagate(cands, new Uint8Array(cells)) && cands.every(isSingle);
  }

  return { solve, singlesSolve, unique: (grid) => solve(grid).count === 1 };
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
