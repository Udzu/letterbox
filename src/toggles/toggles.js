// Toggles: a lights-out style game. Pressing a cell moves it, and the other cells in the press pattern, one state
// on (mod the number of states); the goal is every cell at state 0 (off).
//
// A board's presses form a linear system over the integers mod k: pressing cell j x_j times changes cell i by
// sum_j M[i][j] x_j, where M[i][j] counts the pattern's offsets taking j to i. The system is put in echelon form once
// per board (by gcd row operations, which are invertible over the integers mod k, so composite k works too), and
// every board state is then solved by back substitution, searching the free choices for the fewest presses.

export const PRESETS = {
  plus: { name: "Plus", offsets: [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]] },
  ring: { name: "Plus, not itself", offsets: [[-1, 0], [1, 0], [0, -1], [0, 1]] },
  x: { name: "X", offsets: [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]] },
  square: { name: "Square", offsets: [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 0], [0, 1], [1, -1], [1, 0], [1, 1]] },
  knight: { name: "Knight", offsets: [[0, 0], [-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]] },
};

const mod = (a, k) => ((a % k) + k) % k;

// [g, s, t] with s*a + t*b = g = gcd(a, b), for a, b ≥ 0
function egcd(a, b) {
  if (b === 0) return [a, 1, 0];
  const [g, s, t] = egcd(b, a % b);
  return [g, t, s - Math.floor(a / b) * t];
}
const gcd = (a, b) => egcd(a, b)[0];

// For each cell (row-major index), the cells a press there changes, once per step, so with repeats where an offset
// moves a cell several steps or a wrapped pattern meets the same cell twice. offsets: [dr, dc] or [dr, dc, steps]
// (1 step if not given; steps count mod states); cells off the board are skipped unless wrap is set.
export function effects({ rows, cols, offsets, wrap, states }) {
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cells = [];
      for (const [dr, dc, steps = 1] of offsets) {
        let rr = r + dr;
        let cc = c + dc;
        if (wrap) { rr = mod(rr, rows); cc = mod(cc, cols); }
        else if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
        for (let s = mod(steps, states); s > 0; s--) cells.push(rr * cols + cc);
      }
      out.push(cells);
    }
  }
  return out;
}

// The board after pressing cell `index` `times` times.
export function press(cells, effect, index, states, times = 1) {
  const next = cells.slice();
  for (const i of effect[index]) next[i] = mod(next[i] + times, states);
  return next;
}

// The board after a press count for each cell.
export function applyPresses(cells, effect, presses, states) {
  const next = cells.slice();
  presses.forEach((x, j) => { if (x) for (const i of effect[j]) next[i] = mod(next[i] + x, states); });
  return next;
}

// The unit u (mod k) with a·u ≡ gcd(a, k) (mod k), for a ≠ 0.
function normaliser(a, k) {
  const g = gcd(a, k);
  for (let u = 1; u < k; u++) if (gcd(u, k) === 1 && (a * u) % k === g) return u;
  throw new Error(`no unit for ${a} mod ${k}`);
}

// A board's system in diagonal (Smith) form, for solve(): P·M·Q = D mod k, with P and Q invertible mod k. Then
// M·x = t has a solution x = Q·y wherever each d_i·y_i = (P·t)_i can be solved, and every other solution adds
// multiples of the generators (columns of Q, times k / gcd(d_i, k)).
export function prepare(board) {
  const { states: k } = board;
  const effect = effects(board);
  const n = effect.length;
  const A = Array.from({ length: n }, () => new Int32Array(n));
  effect.forEach((cells, j) => { for (const i of cells) A[i][j] = (A[i][j] + 1) % k; });
  const P = Array.from({ length: n }, (_, i) => { const row = new Int32Array(n); row[i] = 1; return row; });
  const Q = Array.from({ length: n }, (_, i) => { const row = new Int32Array(n); row[i] = 1; return row; }); // (Q[i][j])

  // row operations act on A and P; column operations on A and Q
  const rowsCombine = (r1, r2, a, b, c, d) => { // r1 ← a·r1 + b·r2, r2 ← c·r1 + d·r2
    for (const M of [A, P]) {
      const x = M[r1], y = M[r2];
      for (let j = 0; j < n; j++) { const u = x[j], v = y[j]; x[j] = mod(a * u + b * v, k); y[j] = mod(c * u + d * v, k); }
    }
  };
  const colsCombine = (c1, c2, a, b, c, d) => {
    for (const M of [A, Q]) {
      for (let i = 0; i < n; i++) { const u = M[i][c1], v = M[i][c2]; M[i][c1] = mod(a * u + b * v, k); M[i][c2] = mod(c * u + d * v, k); }
    }
  };
  const swapRows = (r1, r2) => { for (const M of [A, P]) [M[r1], M[r2]] = [M[r2], M[r1]]; };
  const swapCols = (c1, c2) => { for (const M of [A, Q]) for (const row of M) [row[c1], row[c2]] = [row[c2], row[c1]]; };

  let rank = 0;
  for (let t = 0; t < n; t++) {
    let found = null;
    for (let i = t; i < n && !found; i++) for (let j = t; j < n; j++) if (A[i][j]) { found = [i, j]; break; }
    if (!found) break;
    swapRows(t, found[0]);
    swapCols(t, found[1]);
    // clear column t below the pivot and row t right of it; each gcd step makes the pivot a smaller divisor of k
    let dirty = true;
    while (dirty) {
      dirty = false;
      const u = normaliser(A[t][t], k);
      if (u !== 1) for (const M of [A, P]) M[t] = M[t].map((v) => (v * u) % k); // (the pivot becomes gcd(pivot, k))
      for (let i = t + 1; i < n; i++) {
        const g = A[t][t], b = A[i][t];
        if (!b) continue;
        if (b % g === 0) rowsCombine(i, t, 1, -(b / g), 0, 1);
        else {
          // [[s, s'], [-b/h, g/h]] has determinant 1, so the rows stay equivalent
          const [h, s, s2] = egcd(g, b);
          rowsCombine(t, i, s, s2, -(b / h), g / h);
          dirty = true;
        }
      }
      for (let j = t + 1; j < n; j++) {
        const g = A[t][t], b = A[t][j];
        if (!b) continue;
        if (b % g === 0) colsCombine(j, t, 1, -(b / g), 0, 1);
        else {
          const [h, s, s2] = egcd(g, b);
          colsCombine(t, j, s, s2, -(b / h), g / h);
          dirty = true;
        }
      }
    }
    rank++;
  }
  const d = Array.from({ length: n }, (_, i) => (i < rank ? A[i][i] : 0));
  // the generators of the presses that change nothing: column i of Q times k / gcd(d_i, k), of order gcd(d_i, k)
  const generators = [];
  for (let i = 0; i < n; i++) {
    const order = d[i] ? d[i] : k; // (d_i divides k)
    if (order === 1) continue;
    const step = k / order;
    const vector = new Int32Array(n);
    for (let j = 0; j < n; j++) vector[j] = (Q[j][i] * step) % k;
    if (vector.some(Boolean)) generators.push({ vector, order });
  }
  return { ...board, effect, n, P, Q, d, generators, free: generators.length };
}

const EXHAUSTIVE = 4e7; // (solutions × cells) worth checking one by one

// The fewest presses that turn every cell off: { presses (a count per cell, each below states), moves (their sum),
// exact (false if there were too many solutions to check them all, so one with fewer moves might exist) }, or null
// if there is none. Too many solutions are searched for `time` milliseconds, going downhill from random ones.
export function solve(system, cells, time = 150, random = Math.random) {
  const { n, states: k, P, Q, d, generators } = system;
  // P·t, for t = -cells
  const y = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    let c = 0;
    const row = P[i];
    for (let j = 0; j < n; j++) if (row[j] && cells[j]) c -= row[j] * cells[j];
    c = mod(c, k);
    if (!d[i]) { if (c) return null; continue; }
    if (c % d[i]) return null;
    y[i] = c / d[i];
  }
  const x = new Int32Array(n);
  for (let j = 0; j < n; j++) {
    let v = 0;
    for (let i = 0; i < n; i++) if (y[i]) v += Q[j][i] * y[i];
    x[j] = mod(v, k);
  }
  const cost = (v) => v.reduce((a, b) => a + b, 0);
  let best = Int32Array.from(x);
  let bestMoves = cost(x);

  const count = generators.reduce((a, g) => a * g.order, 1);
  if (count * n <= EXHAUSTIVE) {
    // every solution: a mixed-radix Gray code, adding or taking away one generator a step
    const digits = generators.map(() => 0);
    const direction = generators.map(() => 1);
    let moves = bestMoves;
    for (let s = 1; s < count; s++) {
      // the lowest digit that can move in its direction (the others reverse)
      let i = 0;
      while (digits[i] + direction[i] < 0 || digits[i] + direction[i] >= generators[i].order) { direction[i] = -direction[i]; i++; }
      digits[i] += direction[i];
      const { vector } = generators[i];
      const sign = direction[i] > 0 ? 1 : k - 1;
      for (let j = 0; j < n; j++) {
        if (!vector[j]) continue;
        const v = (x[j] + sign * vector[j]) % k;
        moves += v - x[j];
        x[j] = v;
      }
      if (moves < bestMoves) { bestMoves = moves; best = Int32Array.from(x); }
    }
    return { presses: Array.from(best), moves: bestMoves, exact: true };
  }

  // downhill from random solutions: add any multiple of a generator that lowers the moves, until none does
  const end = Date.now() + time;
  const start = Int32Array.from(x);
  for (let round = 0; round === 0 || Date.now() < end; round++) {
    const z = Int32Array.from(start);
    if (round) for (const { vector, order } of generators) {
      const m = Math.floor(random() * order);
      if (m) for (let j = 0; j < n; j++) z[j] = (z[j] + m * vector[j]) % k;
    }
    let moves = cost(z);
    for (let improved = true; improved;) {
      improved = false;
      for (const { vector, order } of generators) {
        for (let m = 1; m < order; m++) {
          let delta = 0;
          for (let j = 0; j < n; j++) if (vector[j]) delta += ((z[j] + m * vector[j]) % k) - z[j];
          if (delta < 0) {
            for (let j = 0; j < n; j++) if (vector[j]) z[j] = (z[j] + m * vector[j]) % k;
            moves += delta;
            improved = true;
          }
        }
      }
    }
    if (moves < bestMoves) { bestMoves = moves; best = z; }
  }
  return { presses: Array.from(best), moves: bestMoves, exact: false };
}


// A random board that can be solved and isn't already off: the result of random presses.
export function randomBoard(system, random = Math.random) {
  const { n, states, effect } = system;
  for (let attempt = 0; attempt < 100; attempt++) {
    const presses = Array.from({ length: n }, () => Math.floor(random() * states));
    const cells = applyPresses(new Array(n).fill(0), effect, presses, states);
    if (cells.some(Boolean)) return cells;
  }
  return null; // (only if no press changes anything, like a plus that wraps onto itself on a 2-row board)
}
