// Clusters (similar to Kurotto): shade cells so that each number gives the total size of the groups of shaded cells
// (clusters) beside it, counting each once; numbered cells are unshaded, and nothing else limits the shading. A puzzle
// is { n, clues }, clues being an array of n² numbers (-1 for none, as 0 is a number here), with its solution (an
// array of SHADED and UNSHADED).

import { SHADED, UNKNOWN, UNSHADED, groupsOf, levelOf, settler, shuffle, sides, untilLevel } from "./grid.js";

export const NONE = -1;

// The total size of the groups (by label) beside a set of cells, each counted once.
function total(cells, near, label, groups) {
  const seen = new Set();
  let size = 0;
  for (const c of cells) {
    for (const b of near[c]) {
      const g = label[b];
      if (g < 0 || seen.has(g)) continue;
      seen.add(g);
      size += groups[g].length;
    }
  }
  return { size, seen };
}

// What a number sees: { least, most }, the total size of the shaded clusters beside it now, and of the groups of
// cells not unshaded beside it (as much as its clusters could grow to).
export function counted(state, near, c) {
  const shaded = groupsOf(state, near, (d) => state[d] === SHADED);
  const open = groupsOf(state, near, (d) => state[d] !== UNSHADED);
  return { least: total([c], near, shaded.label, shaded.groups).size, most: total([c], near, open.label, open.groups).size };
}

// The puzzle for its clues: { near, start, settle, valid }, start() being the state with only the numbered cells
// decided (unshaded), and settle and valid as in grid.js.
export function kurottoPuzzle(n, clues) {
  const near = sides(n);
  const cells = n * n;
  const numbered = clues.flatMap((k, c) => (k >= 0 ? [c] : []));
  const start = () => clues.map((k) => (k >= 0 ? UNSHADED : UNKNOWN));

  // (work space for cutOff)
  const order = new Int32Array(cells);
  const low = new Int32Array(cells);
  const below = new Int32Array(cells);
  // For a number at c, how many cells not unshaded it reaches (through its sides), and for each undecided one, how
  // many of them it would cut off from c if it were unshaded, itself included: { size, lost: [[cell, count]] }.
  // (Tarjan's articulation points, from c as the root, so parts that reach c some other way aren't cut off.)
  function cutOff(state, c) {
    order.fill(-1);
    order[c] = low[c] = 0;
    let time = 1;
    const cutAt = new Map();
    const stack = [[c, -1, 0]];
    while (stack.length) {
      const top = stack[stack.length - 1];
      const [v, parent] = top;
      if (top[2] < near[v].length) {
        const w = near[v][top[2]++];
        if (w === parent || (state[w] === UNSHADED && w !== c)) continue;
        if (order[w] < 0) {
          order[w] = low[w] = time++;
          below[w] = 1;
          stack.push([w, v, 0]);
        } else low[v] = Math.min(low[v], order[w]);
        continue;
      }
      stack.pop();
      if (parent >= 0) {
        low[parent] = Math.min(low[parent], low[v]);
        below[parent] += below[v];
        // (v's subtree hangs only from parent)
        if (parent !== c && low[v] >= order[parent]) cutAt.set(parent, (cutAt.get(parent) ?? 0) + below[v]);
      }
    }
    const lost = [];
    for (let d = 0; d < cells; d++) if (d !== c && order[d] >= 0 && state[d] === UNKNOWN) lost.push([d, 1 + (cutAt.get(d) ?? 0)]);
    return { size: time - 1, lost };
  }

  const rules = [
    // (a cell that, shaded, would make a number's clusters add up to more than it, is unshaded)
    { why: "over", rule(state, set) {
      const { label, groups } = groupsOf(state, near, (d) => state[d] === SHADED);
      for (const c of numbered) {
        const { size, seen } = total([c], near, label, groups);
        if (size > clues[c]) return false;
        // (the cells that would join them: beside the number or beside one of its clusters)
        const edge = new Set(near[c]);
        for (const g of seen) for (const d of groups[g]) for (const b of near[d]) edge.add(b);
        for (const x of edge) {
          if (state[x] !== UNKNOWN) continue;
          let grow = 1;
          const added = new Set();
          for (const b of near[x]) {
            const g = label[b];
            if (g >= 0 && !seen.has(g) && !added.has(g)) added.add(g), (grow += groups[g].length);
          }
          // (said to be because of the number)
          if (size + grow > clues[c]) set(x, UNSHADED, [c]);
        }
      }
    } },
    // (a number that needs every cell its clusters could grow into: they're all shaded)
    { why: "under", rule(state, set) {
      const { label, groups } = groupsOf(state, near, (d) => state[d] !== UNSHADED);
      for (const c of numbered) {
        const { size, seen } = total([c], near, label, groups);
        if (size < clues[c]) return false;
        if (size === clues[c]) for (const g of seen) for (const d of groups[g]) set(d, SHADED, [c]);
      }
    } },
    // (a cell that, unshaded, would leave a number's clusters unable to grow big enough, is shaded: found with one
    // search from the number over the cells not unshaded, by how many cells each one's subtree cuts off)
    { why: "needed", rule(state, set) {
      for (const c of numbered) {
        const cut = cutOff(state, c);
        if (!cut) continue;
        // (said to be because of the number)
        for (const [x, lost] of cut.lost) if (cut.size - lost < clues[c]) set(x, SHADED, [c]);
      }
    } },
  ];

  function valid(state) {
    if (state.includes(UNKNOWN)) return false;
    const { label, groups } = groupsOf(state, near, (d) => state[d] === SHADED);
    return numbered.every((c) => state[c] === UNSHADED && total([c], near, label, groups).size === clues[c]);
  }
  return { near, start, settle: settler(rules), valid };
}

// One try at a puzzle: a random shading, with every unshaded cell numbered; then numbers taken away (in a random
// order) while the rules still solve it, and then, unless easy, until it takes probing too. Gives { puzzle, level }
// or null.
function attempt(n, difficulty, { random, density, most, zeros }) {
  const near = sides(n);
  const solution = Array.from({ length: n * n }, () => (random() < density ? SHADED : UNSHADED));
  // (clusters bigger than most broken up, a random cell of one unshaded at a time)
  for (;;) {
    const big = groupsOf(solution, near, (d) => solution[d] === SHADED).groups.find((g) => g.length > most);
    if (!big) break;
    solution[big[Math.floor(random() * big.length)]] = UNSHADED;
  }
  const { label, groups } = groupsOf(solution, near, (d) => solution[d] === SHADED);
  const clues = solution.map((v, c) => (v === UNSHADED ? total([c], near, label, groups).size : NONE));
  let level = levelOf(kurottoPuzzle(n, clues), { probing: false });
  if (level !== "easy") return null;
  // (0s first, if zeros, as they tell least)
  const order = shuffle(clues.flatMap((k, c) => (k >= 0 ? [c] : [])), random);
  if (zeros) order.sort((a, b) => (clues[a] === 0 ? 0 : 1) - (clues[b] === 0 ? 0 : 1));
  for (const allowed of difficulty === "easy" ? [["easy"]] : [["easy"], ["easy", "hard"]]) {
    for (const c of order) {
      const was = clues[c];
      if (was < 0) continue;
      clues[c] = NONE;
      const now = levelOf(kurottoPuzzle(n, clues), { probing: allowed.includes("hard") });
      if (allowed.includes(now)) level = now;
      else clues[c] = was;
      if (level === "hard") break;
    }
  }
  return { puzzle: { n, clues, solution }, level };
}

// A new puzzle: { n, clues, solution, level }, of the difficulty asked for ("easy": the rules alone solve it;
// "hard": it takes probing too) if one is made within time (ms), else the last one made.
export function generateKurotto(n, difficulty = "easy", { random = Math.random, time = 1500, density = 0.45, most = 8, zeros = true } = {}) {
  const { puzzle, level } = untilLevel((d) => attempt(n, d, { random, density, most, zeros }), difficulty, time);
  return { ...puzzle, level };
}
