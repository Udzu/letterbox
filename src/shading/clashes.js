// What breaks the rules in a player's grid, for Show clashes, and the numbers whose islands are done. Each takes
// the puzzle and a state (SHADED, UNSHADED for a cell marked unshaded or numbered, UNKNOWN for one left blank) and
// gives { clashes, done }: sets of cells, done being numbers to grey out.

import { SHADED, UNKNOWN, UNSHADED, groupsOf, sides } from "./grid.js";

// (a group of cells with nothing undecided beside it: it can't grow)
const closed = (group, state, near) => group.every((c) => near[c].every((b) => state[b] !== UNKNOWN));

export function islandsClashes({ n, clues }, state) {
  const near = sides(n);
  const clashes = new Set();
  const done = new Set();
  // (a 2 × 2 block of shaded cells)
  for (let r = 0; r < n - 1; r++) {
    for (let k = 0; k < n - 1; k++) {
      const four = [r * n + k, r * n + k + 1, (r + 1) * n + k, (r + 1) * n + k + 1];
      if (four.every((c) => state[c] === SHADED)) for (const c of four) clashes.add(c);
    }
  }
  // (an island with two numbers, or bigger than its number, or walled in before it's big enough or with none)
  for (const group of groupsOf(state, near, (c) => state[c] === UNSHADED).groups) {
    const numbers = group.filter((c) => clues[c]);
    const shut = closed(group, state, near);
    if (numbers.length > 1) for (const c of numbers) clashes.add(c);
    else if (numbers.length === 1) {
      const [c] = numbers;
      if (group.length > clues[c] || (shut && group.length < clues[c])) clashes.add(c);
      else if (shut) done.add(c);
    } else if (shut) for (const c of group) clashes.add(c);
  }
  // (shaded cells walled off from the other shaded cells)
  const { groups } = groupsOf(state, near, (c) => state[c] === SHADED);
  if (groups.length > 1) for (const group of groups) if (closed(group, state, near)) for (const c of group) clashes.add(c);
  return { clashes, done };
}

export function duplicatesClashes({ n, numbers }, state) {
  const near = sides(n);
  const clashes = new Set();
  for (let c = 0; c < n * n; c++) {
    // (shaded cells side by side)
    if (state[c] === SHADED) for (const b of near[c]) if (state[b] === SHADED) clashes.add(c), clashes.add(b);
    // (a number marked unshaded twice in a row or column)
    if (state[c] !== UNSHADED) continue;
    const r = Math.floor(c / n);
    const k = c % n;
    for (let i = 0; i < n; i++) {
      for (const d of [r * n + i, i * n + k]) if (d !== c && state[d] === UNSHADED && numbers[d] === numbers[c]) clashes.add(c), clashes.add(d);
    }
  }
  // (unshaded cells cut off from the rest by shaded ones: all but the biggest group)
  const { groups } = groupsOf(state, near, (c) => state[c] !== SHADED);
  if (groups.length > 1) {
    const biggest = groups.reduce((a, b) => (b.length > a.length ? b : a));
    for (const group of groups) if (group !== biggest) for (const c of group) clashes.add(c);
  }
  return { clashes, done: new Set() };
}
