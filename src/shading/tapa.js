// Runs (similar to Tapa): shade cells so that each clue lists the lengths of the runs of shaded cells in the eight
// cells around it (in any order), the shaded cells are all joined up, with no 2 × 2 block of them, and clue cells are
// unshaded. A puzzle is { n, clues }, clues being an array of n² clues (null for none; a clue is an array of run
// lengths, smallest first, [0] for none shaded), with its solution (an array of SHADED and UNSHADED).

import { SHADED, UNKNOWN, UNSHADED, joining, groupsOf, levelOf, settler, shuffle, sides, untilLevel } from "./grid.js";

// The eight cells around each cell, clockwise from the top left, -1 for those off the grid.
const STEPS = [[-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1]];
export function ringsOf(n) {
  return Array.from({ length: n * n }, (_, c) => {
    const r = Math.floor(c / n);
    const k = c % n;
    return STEPS.map(([dr, dk]) => (r + dr >= 0 && r + dr < n && k + dk >= 0 && k + dk < n ? (r + dr) * n + k + dk : -1));
  });
}

// The clue for a pattern of shaded cells around a cell (bit i for the i-th of the ring): the lengths of its runs,
// going round, smallest first.
export function clueOf(bits) {
  if (bits === 0) return [0];
  if (bits === 255) return [8];
  // (start just after an unshaded cell, so no run wraps round)
  let start = 0;
  while (bits & (1 << start)) start++;
  const runs = [];
  let run = 0;
  for (let i = 1; i <= 8; i++) {
    if (bits & (1 << ((start + i) % 8))) run++;
    else if (run) runs.push(run), (run = 0);
  }
  return runs.sort((a, b) => a - b);
}
const KEYS = Array.from({ length: 256 }, (_, bits) => clueOf(bits).join(" "));
// (the patterns for each clue)
const PATTERNS = new Map();
KEYS.forEach((key, bits) => PATTERNS.set(key, [...(PATTERNS.get(key) ?? []), bits]));

// The clue's text, as shown.
export const clueText = (clue) => clue.join(" ");

// The patterns around a cell that fit its clue and what's decided so far (off the grid counting as unshaded).
export function fitting(state, ring, clue) {
  let on = 0;
  let off = 0;
  ring.forEach((d, i) => {
    if (d < 0 || state[d] === UNSHADED) off |= 1 << i;
    else if (state[d] === SHADED) on |= 1 << i;
  });
  return (PATTERNS.get(clueText(clue)) ?? []).filter((bits) => (bits & off) === 0 && (bits & on) === on);
}

// The 2 × 2 blocks: the cells of each.
const blocksOf = (n) => Array.from({ length: (n - 1) * (n - 1) }, (_, i) => {
  const b = Math.floor(i / (n - 1)) * n + (i % (n - 1));
  return [b, b + 1, b + n, b + n + 1];
});

// The puzzle for its clues: { near, start, settle, valid }, start() being the state with only the clue cells decided
// (unshaded), and settle and valid as in grid.js.
export function tapaPuzzle(n, clues) {
  const near = sides(n);
  const rings = ringsOf(n);
  const blocks = blocksOf(n);
  const cells = n * n;
  const clued = clues.flatMap((k, c) => (k ? [c] : []));
  const start = () => clues.map((k) => (k ? UNSHADED : UNKNOWN));

  const rules = [
    // (no 2 × 2 block shaded: three shaded leave the fourth unshaded)
    { why: "block", rule(state, set) {
      for (const four of blocks) {
        const count = four.filter((c) => state[c] === SHADED).length;
        if (count === 4) return false;
        if (count === 3) for (const c of four) set(c, UNSHADED);
      }
    } },
    // (the cells around a clue that every way of matching it shades, or none does)
    { why: "ring", rule(state, set) {
      for (const c of clued) {
        const ring = rings[c];
        if (ring.every((d) => d < 0 || state[d] !== UNKNOWN)) {
          if (!fitting(state, ring, clues[c]).length) return false;
          continue;
        }
        const fits = fitting(state, ring, clues[c]);
        if (!fits.length) return false;
        let all = 255;
        let any = 0;
        for (const bits of fits) all &= bits, (any |= bits);
        // (said to be because of the clue)
        ring.forEach((d, i) => {
          if (d < 0 || state[d] !== UNKNOWN) return;
          if (all & (1 << i)) set(d, SHADED, [c]);
          else if (!(any & (1 << i))) set(d, UNSHADED, [c]);
        });
      }
    } },
    // (the shaded cells stay joined up)
    { why: "joined", rule(state, set) {
      const { ok, needed } = joining(state, near, SHADED);
      if (!ok) return false;
      for (const c of needed) set(c, SHADED);
    } },
  ];

  function valid(state) {
    if (state.includes(UNKNOWN)) return false;
    if (blocks.some((four) => four.every((c) => state[c] === SHADED))) return false;
    for (const c of clued) if (state[c] !== UNSHADED || !fitting(state, rings[c], clues[c]).length) return false;
    return groupsOf(state, near, (c) => state[c] === SHADED).groups.length === 1;
  }
  return { near, start, settle: settler(rules), valid };
}

// A random shading, made with the rules and no clues: each cell in a random order is shaded (with chance `density`)
// or not, the other way if that breaks the rules, and the rules then followed. Null if neither way works.
export function randomShading(n, { density = 0.65, random = Math.random } = {}) {
  const puzzle = tapaPuzzle(n, new Array(n * n).fill(null));
  let state = puzzle.start();
  for (const c of shuffle([...state.keys()], random)) {
    if (state[c] !== UNKNOWN) continue;
    const first = random() < density ? SHADED : UNSHADED;
    const tried = [first, first === SHADED ? UNSHADED : SHADED].map((v) => {
      const next = state.slice();
      next[c] = v;
      return puzzle.settle(next) ? next : null;
    }).find(Boolean);
    if (!tried) return null;
    state = tried;
  }
  return state;
}

// One try at a puzzle: a random shading, with a clue in every unshaded cell; then clues taken away (in a random
// order) while the rules still solve it, and then, unless easy, until it takes probing too. Gives { puzzle, level }
// or null.
function attempt(n, difficulty, { random, density }) {
  const solution = randomShading(n, { density, random });
  if (!solution) return null;
  const rings = ringsOf(n);
  const clues = solution.map((v, c) => {
    if (v !== UNSHADED) return null;
    let bits = 0;
    rings[c].forEach((d, i) => {
      if (d >= 0 && solution[d] === SHADED) bits |= 1 << i;
    });
    return clueOf(bits);
  });
  let level = levelOf(tapaPuzzle(n, clues), { probing: false });
  if (level !== "easy") return null;
  // (single numbers first, so that more of the clues left have several)
  const order = shuffle(clues.flatMap((k, c) => (k ? [c] : [])), random).sort((a, b) => clues[a].length - clues[b].length);
  for (const allowed of difficulty === "easy" ? [["easy"]] : [["easy"], ["easy", "hard"]]) {
    for (const c of order) {
      const was = clues[c];
      if (!was) continue;
      clues[c] = null;
      const now = levelOf(tapaPuzzle(n, clues), { probing: allowed.includes("hard") });
      if (allowed.includes(now)) level = now;
      else clues[c] = was;
      if (level === "hard") break;
    }
  }
  return { puzzle: { n, clues, solution }, level };
}

// A new puzzle: { n, clues, solution, level }, of the difficulty asked for ("easy": the rules alone solve it;
// "hard": it takes probing too) if one is made within time (ms), else the last one made.
export function generateTapa(n, difficulty = "easy", { random = Math.random, time = 1500, density = 0.65 } = {}) {
  const { puzzle, level } = untilLevel((d) => attempt(n, d, { random, density }), difficulty, time);
  return { ...puzzle, level };
}
