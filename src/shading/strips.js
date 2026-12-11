// Strips (similar to Nuribou): shade cells so that the shaded cells make straight strips one cell wide, strips that
// touch at a corner have different lengths, and each group of unshaded cells (an island) holds exactly one number,
// its size. A puzzle is { n, clues }, clues being an array of n² numbers (0 for none), with its solution (an array of
// SHADED and UNSHADED).

import { SHADED, UNKNOWN, UNSHADED, groupsOf, levelOf, probe, settler, shuffle, sides, untilLevel } from "./grid.js";
import { islandRules, islandsOf } from "./islands.js";

// Each cell's neighbours across (left, right), down (up, down) and at its corners, -1 for those off the grid.
function neighboursOf(n) {
  return Array.from({ length: n * n }, (_, c) => {
    const r = Math.floor(c / n);
    const k = c % n;
    const at = (dr, dk) => (r + dr >= 0 && r + dr < n && k + dk >= 0 && k + dk < n ? (r + dr) * n + k + dk : -1);
    return {
      across: [at(0, -1), at(0, 1)],
      down: [at(-1, 0), at(1, 0)],
      // (each corner with the two cells between it and this one)
      corners: [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([dr, dk]) => [at(dr, dk), at(dr, 0), at(0, dk)]),
    };
  });
}

// The strips (groups of shaded cells) of a state: { label, groups, straight, ends, finished }, with whether each is
// straight, the cells it could still grow into (undecided cells beside it in line with it, or beside it at all for a
// strip of one), and whether it has none.
export function stripsOf(state, near, around) {
  const { label, groups } = groupsOf(state, near, (c) => state[c] === SHADED);
  const straight = groups.map((g) => g.every((c) => !(around[c].across.some((b) => b >= 0 && state[b] === SHADED)
    && around[c].down.some((b) => b >= 0 && state[b] === SHADED))));
  const ends = groups.map((g, i) => {
    if (!straight[i]) return [];
    const lines = g.length === 1 ? ["across", "down"] : around[g[0]].across.some((b) => b >= 0 && label[b] === i) ? ["across"] : ["down"];
    const out = new Set();
    for (const c of g) for (const line of lines) for (const b of around[c][line]) if (b >= 0 && state[b] === UNKNOWN) out.add(b);
    return [...out];
  });
  return { label, groups, straight, ends, finished: ends.map((e) => e.length === 0) };
}

// The pairs of strips that touch at a corner: [i, j] each, i < j.
function touching(state, around, label) {
  const pairs = new Set();
  state.forEach((v, c) => {
    if (v !== SHADED) return;
    for (const [d] of around[c].corners) {
      if (d >= 0 && state[d] === SHADED && label[d] !== label[c]) pairs.add(Math.min(label[c], label[d]) * 1e4 + Math.max(label[c], label[d]));
    }
  });
  return [...pairs].map((p) => [Math.floor(p / 1e4), p % 1e4]);
}

// The puzzle for its clues: { near, start, settle, valid }, start() being the state with only the numbered cells
// decided (unshaded), and settle and valid as in grid.js. Without areas, only the rules about strips, and, with most,
// that no island is bigger than that (for making solutions).
export function stripsPuzzle(n, clues, { areas = true, most = 0 } = {}) {
  const near = sides(n);
  const around = neighboursOf(n);
  const cells = n * n;
  const start = () => clues.map((k) => (k ? UNSHADED : UNKNOWN));
  const islands = !areas ? [] : islandRules(n, clues).filter((r) => ["count", "complete", "join", "exit", "reach"].includes(r.why));

  const rules = [
    // (a shaded cell with a shaded cell across from it has none above or below, and the other way round; two shaded
    // cells at each other's corners have none between them; and a cell with both would bend a strip)
    { why: "straight", rule(state, set) {
      for (let c = 0; c < cells; c++) {
        if (state[c] === UNSHADED) continue;
        const { across, down, corners } = around[c];
        const a = across.some((b) => b >= 0 && state[b] === SHADED);
        const d = down.some((b) => b >= 0 && state[b] === SHADED);
        // (an undecided cell with shaded cells across from it and above or below would bend a strip)
        if (state[c] === UNKNOWN) {
          if (a && d) set(c, UNSHADED);
          continue;
        }
        if (a && d) return false;
        if (a) for (const b of down) if (b >= 0) set(b, UNSHADED);
        if (d) for (const b of across) if (b >= 0) set(b, UNSHADED);
        for (const [e, x, y] of corners) {
          if (e < 0 || state[e] !== SHADED) continue;
          set(x, UNSHADED);
          set(y, UNSHADED);
        }
      }
    } },
    ...islands,
    // (no island bigger than most: one that big is walled in)
    ...(!most ? [] : [{ why: "most", rule(state, set) {
      for (const group of groupsOf(state, near, (c) => state[c] === UNSHADED).groups) {
        if (group.length > most) return false;
        if (group.length === most) for (const c of group) for (const b of near[c]) set(b, SHADED);
      }
    } }]),
    // (a strip as long as a finished one at its corner has to grow, so if it has one way to, it does)
    { why: "lengths", rule(state, set) {
      const { label, groups, straight, ends, finished } = stripsOf(state, near, around);
      if (straight.includes(false)) return false;
      for (const [i, j] of touching(state, around, label)) {
        if (groups[i].length !== groups[j].length) continue;
        if (finished[i] && finished[j]) return false;
        // (said to be because of the finished strip)
        for (const [a, b] of [[i, j], [j, i]]) if (finished[a] && ends[b].length === 1) set(ends[b][0], SHADED, groups[a]);
      }
    } },
  ];

  function valid(state) {
    if (state.includes(UNKNOWN)) return false;
    const { label, groups, straight } = stripsOf(state, near, around);
    if (straight.includes(false)) return false;
    if (touching(state, around, label).some(([i, j]) => groups[i].length === groups[j].length)) return false;
    const { groups: areas, number } = islandsOf(state, near, clues);
    return areas.every((group, i) => number[i] === group.length);
  }
  return { near, start, settle: settler(rules), valid };
}

// Whether a solution keeps to the rules about strips, with no island bigger than most.
function fine(state, near, around, most) {
  const { label, groups, straight } = stripsOf(state, near, around);
  if (straight.includes(false)) return false;
  if (touching(state, around, label).some(([i, j]) => groups[i].length === groups[j].length)) return false;
  return groupsOf(state, near, (c) => state[c] === UNSHADED).groups.every((g) => g.length <= most);
}

// A random solution, found by search with the rules about strips and no island bigger than most: cells in order,
// each shaded (with chance density) or not, the other way if that leads nowhere. Null if it takes more than budget
// steps.
export function randomStrips(n, { most = 8, density = 0.5, random = Math.random, budget = 3000 } = {}) {
  const near = sides(n);
  const around = neighboursOf(n);
  const puzzle = stripsPuzzle(n, new Array(n * n).fill(0), { areas: false, most });
  let tries = 0;
  function search(state) {
    const c = state.indexOf(UNKNOWN);
    if (c < 0) return fine(state, near, around, most) ? state : null;
    const first = random() < density ? SHADED : UNSHADED;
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

// The numbers for a solution: each island's size, where the island's number was before if it can be (one of them,
// at random, where islands have joined), else in a random cell of it.
function cluesFor(n, near, solution, old, random) {
  const clues = new Array(n * n).fill(0);
  for (const group of groupsOf(solution, near, (c) => solution[c] === UNSHADED).groups) {
    const kept = old ? group.filter((c) => old[c]) : [];
    const at = kept.length ? kept[Math.floor(random() * kept.length)] : group[Math.floor(random() * group.length)];
    clues[at] = group.length;
  }
  return clues;
}

// One try at a puzzle: a random solution and its numbers, then, while the rules (with probing, unless easy) leave
// cells undecided, the solution changes at undecided cells (spread apart), and the numbers follow. Gives
// { puzzle, level } or null.
function attempt(n, difficulty, { random, most = 7, density = 0.5, repairs = 60, spread = 3 }) {
  const near = sides(n);
  const around = neighboursOf(n);
  const solution = randomStrips(n, { most, density, random });
  if (!solution) return null;
  let clues = cluesFor(n, near, solution, null, random);
  for (let r = 0; r <= repairs; r++) {
    const puzzle = stripsPuzzle(n, clues);
    const state = puzzle.start();
    if (!puzzle.settle(state) || (difficulty !== "easy" && !probe(puzzle, state))) return null;
    if (!state.includes(UNKNOWN)) return { puzzle: { n, clues, solution }, level: levelOf(puzzle) };
    const open = shuffle(state.flatMap((v, c) => (v === UNKNOWN ? [c] : [])), random);
    const flipped = [];
    const far = (c) => flipped.every((d) => Math.abs((c % n) - (d % n)) + Math.abs(Math.floor(c / n) - Math.floor(d / n)) > spread);
    for (const c of open) {
      if (!far(c)) continue;
      solution[c] = solution[c] === SHADED ? UNSHADED : SHADED;
      if (fine(solution, near, around, most)) flipped.push(c);
      else solution[c] = solution[c] === SHADED ? UNSHADED : SHADED;
    }
    if (flipped.length === 0) return null;
    clues = cluesFor(n, near, solution, clues, random);
  }
  return null;
}

// A new puzzle: { n, clues, solution, level }, of the difficulty asked for ("easy": the rules alone solve it;
// "hard": it takes probing too) if one is made within time (ms), else the last one made.
export function generateStrips(n, difficulty = "easy", { random = Math.random, time = 1500, ...options } = {}) {
  const { puzzle, level } = untilLevel((d) => attempt(n, d, { random, ...options }), difficulty, time);
  return { ...puzzle, level };
}
