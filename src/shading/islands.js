// Islands (similar to Nurikabe): shade cells so that the shaded cells are all joined up, with no 2 × 2 block of
// them, and each group of unshaded cells (an island) holds exactly one number, its size. A puzzle is { n, clues },
// clues being an array of n² numbers (0 for none), with its solution (an array of SHADED and UNSHADED).

import { SHADED, UNKNOWN, UNSHADED, groupsOf, joining, levelOf, probe, settler, shuffle, sides, untilLevel } from "./grid.js";

// The 2 × 2 blocks: their top left cells.
const blocksOf = (n) => Array.from({ length: (n - 1) * (n - 1) }, (_, i) => Math.floor(i / (n - 1)) * n + (i % (n - 1)));
const four = (n, b) => [b, b + 1, b + n, b + n + 1];

// The islands (groups of unshaded cells) of a state, with each one's number (0 for none, -1 for more than one).
export function islandsOf(state, near, clues) {
  const { label, groups } = groupsOf(state, near, (c) => state[c] === UNSHADED);
  const number = groups.map((group) => {
    let k = 0;
    for (const c of group) {
      if (!clues[c]) continue;
      if (k) return -1;
      k = clues[c];
    }
    return k;
  });
  return { label, groups, number };
}

// The puzzle for its clues: { near, start, settle, valid }, start() being the state with only the numbered cells
// decided (unshaded), and settle and valid as in grid.js.
export function islandsPuzzle(n, clues) {
  const near = sides(n);
  const blocks = blocksOf(n);
  const start = () => clues.map((k) => (k ? UNSHADED : UNKNOWN));
  const rules = islandRules(n, clues);

  function valid(state) {
    if (state.includes(UNKNOWN)) return false;
    if (blocks.some((b) => four(n, b).every((c) => state[c] === SHADED))) return false;
    if (groupsOf(state, near, (c) => state[c] === SHADED).groups.length > 1) return false;
    const { groups, number } = islandsOf(state, near, clues);
    return groups.every((group, i) => number[i] === group.length);
  }
  return { near, start, settle: settler(rules), valid };
}

// The rules for Islands, as for settler in grid.js (each with a why: count, block, complete, join, exit, reach and
// joined), some of which other kinds with numbered islands use too.
export function islandRules(n, clues) {
  const near = sides(n);
  const blocks = blocksOf(n);
  const cells = n * n;
  const total = clues.reduce((a, b) => a + b, 0);
  // (work space for reach)
  const beside = new Int32Array(cells);
  const reach = new Uint8Array(cells);
  const seen = new Int32Array(cells);
  const dist = new Int32Array(cells);
  const queue = new Int32Array(cells);
  let stamp = 0;

  const rules = [
    // (as many unshaded cells as the numbers add up to)
    { why: "count", rule(state, set) {
      let shaded = 0;
      let unshaded = 0;
      for (const v of state) {
        if (v === SHADED) shaded++;
        else if (v === UNSHADED) unshaded++;
      }
      if (unshaded > total || shaded > cells - total) return false;
      if (unshaded === total) for (let c = 0; c < cells; c++) set(c, SHADED);
      else if (shaded === cells - total) for (let c = 0; c < cells; c++) set(c, UNSHADED);
    } },
    // (no 2 × 2 block shaded: three shaded leave the fourth unshaded)
    { why: "block", rule(state, set) {
      for (const b of blocks) {
        const cs = four(n, b);
        const count = cs.filter((c) => state[c] === SHADED).length;
        if (count === 4) return false;
        if (count === 3) for (const c of cs) set(c, UNSHADED);
      }
    } },
    // (a finished island is walled in)
    { why: "complete", rule(state, set) {
      const { groups, number } = islandsOf(state, near, clues);
      if (number.includes(-1)) return false;
      for (const [i, group] of groups.entries()) {
        if (number[i] && group.length > number[i]) return false;
        if (number[i] !== group.length) continue;
        for (const c of group) for (const b of near[c]) set(b, SHADED);
      }
    } },
    // (a cell that would join two numbered islands, or make one too big, is shaded)
    { why: "join", rule(state, set) {
      const { label, groups, number } = islandsOf(state, near, clues);
      for (let c = 0; c < cells; c++) {
        if (state[c] !== UNKNOWN) continue;
        const joined = [...new Set(near[c].map((b) => label[b]).filter((g) => g >= 0))];
        if (joined.length < 2) continue;
        let size = 1;
        let numbers = 0;
        let k = 0;
        for (const g of joined) {
          size += groups[g].length;
          if (number[g]) numbers++, (k = number[g]);
        }
        if (numbers > 1 || (numbers === 1 && size > k)) set(c, SHADED);
      }
    } },
    // (an unfinished island with one way out grows that way, whether or not it has its number yet)
    { why: "exit", rule(state, set) {
      const { groups, number } = islandsOf(state, near, clues);
      for (const [i, group] of groups.entries()) {
        if (number[i] && group.length >= number[i]) continue;
        const exits = new Set();
        for (const c of group) for (const b of near[c]) if (state[b] === UNKNOWN) exits.add(b);
        if (exits.size === 0) return false;
        if (exits.size === 1) {
          set([...exits][0], UNSHADED);
          return; // (islands may have joined, so they're found again)
        }
      }
    } },
    // (each unshaded cell is within reach of a numbered island, without passing next to another one)
    { why: "reach", rule(state, set) {
      const { label, groups, number } = islandsOf(state, near, clues);
      // (beside[b]: the numbered island beside b, -1 for none, -2 for more than one)
      beside.fill(-1);
      for (let b = 0; b < cells; b++) {
        for (const d of near[b]) {
          const g = label[d];
          if (g < 0 || !number[g] || beside[b] === g) continue;
          beside[b] = beside[b] === -1 ? g : -2;
        }
      }
      reach.fill(0);
      for (const [i, group] of groups.entries()) {
        const k = number[i];
        if (!k) continue;
        const budget = k - group.length;
        stamp++;
        let end = 0;
        for (const c of group) seen[c] = stamp, (dist[c] = 0), (queue[end++] = c), (reach[c] = 1);
        for (let q = 0; q < end; q++) {
          const c = queue[q];
          if (dist[c] >= budget) continue;
          for (const b of near[c]) {
            if (seen[b] === stamp || state[b] === SHADED || (beside[b] !== -1 && beside[b] !== i)) continue;
            seen[b] = stamp;
            dist[b] = dist[c] + 1;
            reach[b] = 1;
            queue[end++] = b;
          }
        }
      }
      for (let c = 0; c < cells; c++) {
        if (reach[c]) continue;
        if (state[c] === UNSHADED) return false;
        set(c, SHADED);
      }
    } },
    // (the shaded cells stay joined up)
    { why: "joined", rule(state, set) {
      const { ok, needed } = joining(state, near, SHADED);
      if (!ok) return false;
      for (const c of needed) set(c, SHADED);
    } },
  ];
  return rules;
}

// A random solution: all shaded, then cells unshaded to break up every 2 × 2 block, keeping the shaded cells
// joined up and no island bigger than most. Null if it gets stuck.
export function randomIslands(n, { most = 9, grow = 0, random = Math.random } = {}) {
  const near = sides(n);
  const state = new Array(n * n).fill(SHADED);
  const blocks = blocksOf(n);
  const free = (c, island) => state[c] === SHADED && near[c].every((b) => state[b] === SHADED || island.has(b));
  for (;;) {
    const full = blocks.filter((b) => four(n, b).every((c) => state[c] === SHADED));
    if (full.length === 0) return state;
    const b = full[Math.floor(random() * full.length)];
    // (a new island, away from the others, growing (with chance grow) to a random size; else a cell that joins
    // islands, or makes one bigger)
    const island = new Set();
    const seed = shuffle(four(n, b), random).find((d) => free(d, island) && canFlip(n, near, state, d, most));
    if (seed === undefined) {
      const c = shuffle(four(n, b), random).find((d) => canFlip(n, near, state, d, most));
      if (c === undefined) return null;
      state[c] = UNSHADED;
      continue;
    }
    state[seed] = UNSHADED;
    island.add(seed);
    const size = random() < grow ? 2 + Math.floor(random() * (most - 1)) : 1;
    while (island.size < size) {
      const edge = shuffle([...new Set([...island].flatMap((c) => near[c]))], random);
      const c = edge.find((d) => free(d, island) && canFlip(n, near, state, d, most));
      if (c === undefined) break;
      state[c] = UNSHADED;
      island.add(c);
    }
  }
}

// Whether flipping cell c of a solution (shaded to unshaded or back) leaves a solution, with islands no bigger than
// most.
function canFlip(n, near, solution, c, most) {
  const was = solution[c];
  solution[c] = was === SHADED ? UNSHADED : SHADED;
  let ok = joining(solution, near, SHADED).ok;
  if (ok && was === UNSHADED) {
    // (no 2 × 2 block shaded)
    const r = Math.floor(c / n);
    const k = c % n;
    for (const [dr, dk] of [[0, 0], [0, -1], [-1, 0], [-1, -1]]) {
      if (r + dr < 0 || k + dk < 0 || r + dr >= n - 1 || k + dk >= n - 1) continue;
      if (four(n, (r + dr) * n + k + dk).every((d) => solution[d] === SHADED)) ok = false;
    }
  }
  if (ok && was === SHADED) {
    const seen = new Set([c]);
    for (const d of seen) for (const b of near[d]) if (solution[b] === UNSHADED) seen.add(b);
    ok = seen.size <= most;
  }
  solution[c] = was;
  return ok;
}

// Whether flipping cell c would leave an island of one cell: a new one, or what's left of one it splits or shrinks.
function makesOne(n, near, solution, c) {
  if (solution[c] === SHADED) return near[c].every((b) => solution[b] === SHADED);
  solution[c] = SHADED;
  const one = near[c].some((b) => solution[b] === UNSHADED && near[b].every((d) => solution[d] === SHADED));
  solution[c] = UNSHADED;
  return one;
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
// cells undecided, the solution changes at an undecided cell in each such area (preferring a new island of one
// there, which gives a 1), and the numbers follow. A puzzle the rules solve has only one solution. Gives
// { puzzle, level } or null.
function attempt(n, difficulty, { random, most = 9, repairs = 60, spread = 4, ones = true, grow = 0.8, moves = 0 }) {
  const near = sides(n);
  const solution = randomIslands(n, { most, grow, random });
  if (!solution) return null;
  let clues = cluesFor(n, near, solution, null, random);
  for (let r = 0; r <= repairs; r++) {
    const puzzle = islandsPuzzle(n, clues);
    const state = puzzle.start();
    if (!puzzle.settle(state) || (difficulty !== "easy" && !probe(puzzle, state))) return null;
    if (!state.includes(UNKNOWN)) return { puzzle: { n, clues, solution }, level: levelOf(puzzle) };
    // (first, a few tries at moving the number of an island by an undecided cell within it, kept if fewer cells are
    // left undecided)
    let left = state.filter((v) => v === UNKNOWN).length;
    let moved = false;
    for (let m = 0; m < moves; m++) {
      const { label, groups } = groupsOf(solution, near, (c) => solution[c] === UNSHADED);
      const unknown = state.flatMap((v, c) => (v === UNKNOWN ? [c] : []));
      const by = shuffle(unknown.flatMap((c) => [c, ...near[c]]), random).find((c) => label[c] >= 0 && groups[label[c]].length > 1);
      if (by === undefined) break;
      const group = groups[label[by]];
      const next = clues.slice();
      for (const c of group) next[c] = 0;
      next[group[Math.floor(random() * group.length)]] = group.length;
      const tried = islandsPuzzle(n, next);
      const after = tried.start();
      if (!tried.settle(after) || (difficulty !== "easy" && !probe(tried, after))) continue;
      const k = after.filter((v) => v === UNKNOWN).length;
      if (k < left) {
        clues = next;
        left = k;
        moved = true;
        if (k === 0) break;
      }
    }
    if (moved) continue;
    const open = shuffle(state.flatMap((v, c) => (v === UNKNOWN ? [c] : [])), random);
    // (preferring a new island of one cell, whose 1 settles most, which makes puzzles quickest, though with many 1s;
    // or else avoiding them)
    const lone = (c) => (solution[c] === SHADED && near[c].every((b) => solution[b] === SHADED) ? 1 : 0);
    const one = (c) => (makesOne(n, near, solution, c) ? 1 : 0);
    open.sort((a, b) => (ones ? lone(b) - lone(a) : one(a) - one(b)));
    const flipped = [];
    const far = (c) => flipped.every((d) => Math.abs((c % n) - (d % n)) + Math.abs(Math.floor(c / n) - Math.floor(d / n)) > spread);
    for (const c of open) {
      if (!far(c) || !canFlip(n, near, solution, c, most)) continue;
      solution[c] = solution[c] === SHADED ? UNSHADED : SHADED;
      flipped.push(c);
    }
    if (flipped.length === 0) return null;
    clues = cluesFor(n, near, solution, clues, random);
  }
  return null;
}

// A new puzzle: { n, clues, solution, level }, of the difficulty asked for ("easy": the rules alone solve it;
// "hard": it takes probing too) if one is made within time (ms), else the last one made.
// (moving numbers and polishing mean fewer islands of one cell, but they're slow with probing, so hard puzzles do
// less of them, except on grids up to 10 × 10)
const HEAVY = { moves: 8, polishing: 1000 };
const effort = (n, difficulty) => (difficulty === "easy" || n <= 10 ? HEAVY : { moves: 0, polishing: 300 });
export function generateIslands(n, difficulty = "easy", { random = Math.random, time = 1500, ...options } = {}) {
  const { most = 9, polishing, ...rest } = { ...effort(n, difficulty), ...options };
  const { puzzle, level } = untilLevel((d) => attempt(n, d, { random, most, ...rest }), difficulty, time);
  return { ...(level ? polish(puzzle, level, { random, most, time: polishing }) : puzzle), level };
}

// Fewer islands of one cell: each grows into a cell beside it (touching no other island), if the puzzle still has
// one solution at the same level, until none can or time (ms) runs out. Gives the puzzle, changed.
function polish({ n, clues, solution }, level, { random, most, time }) {
  const near = sides(n);
  const until = Date.now() + time;
  const single = (c) => solution[c] === UNSHADED && near[c].every((b) => solution[b] === SHADED);
  for (let grown = true; grown && Date.now() < until; ) {
    grown = false;
    const singles = shuffle(solution.flatMap((v, c) => (single(c) ? [c] : [])), random);
    for (const c of singles) {
      if (Date.now() > until) break;
      if (!single(c)) continue;
      for (const b of shuffle(near[c].slice(), random)) {
        if (!near[b].every((d) => d === c || solution[d] === SHADED) || !canFlip(n, near, solution, b, most)) continue;
        solution[b] = UNSHADED;
        const next = cluesFor(n, near, solution, clues, random);
        if (levelOf(islandsPuzzle(n, next)) === level) {
          clues = next;
          grown = true;
          break;
        }
        solution[b] = SHADED;
      }
    }
  }
  return { n, clues, solution };
}
