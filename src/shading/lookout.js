// Lookout (similar to Kuromasu): shade cells so that each number counts the unshaded cells it can see along its row
// and column, itself included, up to the nearest shaded cell or the edge; numbered cells are unshaded, no two shaded
// cells are side by side, and the unshaded cells are all joined up. A puzzle is { n, clues }, clues being an array of
// n² numbers (0 for none), with its solution (an array of SHADED and UNSHADED).

import { SHADED, UNKNOWN, UNSHADED, joining, groupsOf, levelOf, settler, shuffle, sides, untilLevel } from "./grid.js";
import { randomShading } from "./duplicates.js";

// For each cell, the cells it looks along in each direction (up, down, left, right), nearest first.
export function viewsOf(n) {
  return Array.from({ length: n * n }, (_, c) => {
    const r = Math.floor(c / n);
    const k = c % n;
    return [
      Array.from({ length: r }, (_, i) => (r - 1 - i) * n + k),
      Array.from({ length: n - 1 - r }, (_, i) => (r + 1 + i) * n + k),
      Array.from({ length: k }, (_, i) => r * n + k - 1 - i),
      Array.from({ length: n - 1 - k }, (_, i) => r * n + k + 1 + i),
    ];
  });
}

// What a number can see along a line: at least (the unshaded cells up to the first that isn't) and at most (the
// cells up to the first shaded one).
const least = (state, line) => {
  let i = 0;
  while (i < line.length && state[line[i]] === UNSHADED) i++;
  return i;
};
const most = (state, line) => {
  let i = 0;
  while (i < line.length && state[line[i]] !== SHADED) i++;
  return i;
};

// How many cells a number sees: { low, high }, counting undecided cells as shaded, then as unshaded.
export function seen(state, lines) {
  let low = 1;
  let high = 1;
  for (const line of lines) {
    low += least(state, line);
    high += most(state, line);
  }
  return { low, high };
}

// The puzzle for its clues: { near, start, settle, valid }, start() being the state with only the numbered cells
// decided (unshaded), and settle and valid as in grid.js.
export function lookoutPuzzle(n, clues) {
  const near = sides(n);
  const views = viewsOf(n);
  const cells = n * n;
  const numbered = clues.flatMap((k, c) => (k ? [c] : []));
  const start = () => clues.map((k) => (k ? UNSHADED : UNKNOWN));

  const rules = [
    // (beside a shaded cell, the cells are unshaded)
    { why: "beside", rule(state, set) {
      for (let c = 0; c < cells; c++) {
        if (state[c] !== SHADED) continue;
        for (const b of near[c]) {
          if (state[b] === SHADED) return false;
          set(b, UNSHADED);
        }
      }
    } },
    // (a number that would see too many if a cell were unshaded: that cell is shaded, to block its view)
    { why: "stop", rule(state, set) {
      for (const c of numbered) {
        const lines = views[c];
        const { low, high } = seen(state, lines);
        if (low > clues[c] || high < clues[c]) return false;
        lines.forEach((line, d) => {
          const i = least(state, line);
          if (i === line.length || state[line[i]] !== UNKNOWN) return;
          // (the cells it would then see along this line: on through any unshaded ones after it)
          let j = i + 1;
          while (j < line.length && state[line[j]] === UNSHADED) j++;
          if (low + (j - i) > clues[c]) set(line[i], SHADED, [c]);
        });
      }
    } },
    // (a number that can only see enough by seeing at least so far along a line: the cells that far are unshaded)
    { why: "far", rule(state, set) {
      for (const c of numbered) {
        const lines = views[c];
        const highs = lines.map((line) => most(state, line));
        const total = 1 + highs.reduce((a, b) => a + b, 0);
        lines.forEach((line, d) => {
          // (what it must see along this line, with as much as it can see along the others)
          const need = clues[c] - (total - highs[d]);
          for (let i = 0; i < need; i++) set(line[i], UNSHADED, [c]);
        });
      }
    } },
    // (the unshaded cells stay joined up)
    { why: "joined", rule(state, set) {
      const { ok, needed } = joining(state, near, UNSHADED);
      if (!ok) return false;
      for (const c of needed) set(c, UNSHADED);
    } },
  ];

  function valid(state) {
    if (state.includes(UNKNOWN)) return false;
    for (let c = 0; c < cells; c++) if (state[c] === SHADED && near[c].some((b) => state[b] === SHADED)) return false;
    for (const c of numbered) if (state[c] !== UNSHADED || seen(state, views[c]).low !== clues[c]) return false;
    return groupsOf(state, near, (c) => state[c] === UNSHADED).groups.length === 1;
  }
  return { near, start, settle: settler(rules), valid };
}

// One try at a puzzle: a random shading (none side by side, the unshaded cells joined up), with every unshaded cell
// numbered with what it sees; then numbers taken away (in a random order) while the rules still solve it, and then,
// unless easy, until it takes probing too. Gives { puzzle, level } or null.
function attempt(n, difficulty, { random, density = 0.8 }) {
  const solution = randomShading(n, { density, random });
  const views = viewsOf(n);
  const clues = solution.map((v, c) => (v === UNSHADED ? seen(solution, views[c]).low : 0));
  let level = levelOf(lookoutPuzzle(n, clues), { probing: false });
  if (level !== "easy") return null;
  const order = shuffle(clues.flatMap((k, c) => (k ? [c] : [])), random);
  for (const allowed of difficulty === "easy" ? [["easy"]] : [["easy"], ["easy", "hard"]]) {
    for (const c of order) {
      const was = clues[c];
      if (!was) continue;
      clues[c] = 0;
      const now = levelOf(lookoutPuzzle(n, clues), { probing: allowed.includes("hard") });
      if (allowed.includes(now)) level = now;
      else clues[c] = was;
      if (level === "hard") break;
    }
  }
  return { puzzle: { n, clues, solution }, level };
}

// A new puzzle: { n, clues, solution, level }, of the difficulty asked for ("easy": the rules alone solve it;
// "hard": it takes probing too) if one is made within time (ms), else the last one made.
export function generateLookout(n, difficulty = "easy", { random = Math.random, time = 1500, ...options } = {}) {
  const { puzzle, level } = untilLevel((d) => attempt(n, d, { random, ...options }), difficulty, time);
  return { ...puzzle, level };
}
