// What breaks the rules in a player's grid, for Show clashes, and the numbers whose islands are done. Each takes
// the puzzle and a state (SHADED, UNSHADED for a cell marked unshaded or numbered, UNKNOWN for one left blank) and
// gives { clashes, done }: sets of cells, done being numbers to grey out (islands that are done, or rooms with as
// many shaded cells as their numbers).

import { SHADED, UNKNOWN, UNSHADED, groupsOf, sides } from "./grid.js";
import { around } from "./rectangles.js";
import { lookoutViews, seen } from "./lookout.js";
import { fitting, ringsOf } from "./tapa.js";
import { counted } from "./kurotto.js";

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

// (a room's top left cell, where its number goes)
export const roomCorners = (rooms) => {
  const corners = [];
  rooms.forEach((room, c) => corners[room] ??= c);
  return corners;
};

export function roomsClashes({ n, rooms, clues }, state) {
  const near = sides(n);
  const clashes = new Set();
  const done = new Set();
  const corners = roomCorners(rooms);
  // (shaded cells side by side)
  for (let c = 0; c < n * n; c++) {
    if (state[c] === SHADED) for (const b of near[c]) if (state[b] === SHADED) clashes.add(c), clashes.add(b);
  }
  // (a room with more shaded cells than its number, or with every cell decided and too few; one with every cell
  // decided and just enough is done)
  clues.forEach((clue, room) => {
    if (clue < 0) return;
    const cells = rooms.flatMap((r, c) => (r === room ? [c] : []));
    const shaded = cells.filter((c) => state[c] === SHADED).length;
    const decided = cells.every((c) => state[c] !== UNKNOWN);
    if (shaded > clue || (shaded < clue && decided)) clashes.add(corners[room]);
    else if (decided) done.add(corners[room]);
  });
  // (a straight line of unshaded cells crossing two room edges)
  for (let r = 0; r < n; r++) {
    for (const line of [Array.from({ length: n }, (_, i) => r * n + i), Array.from({ length: n }, (_, i) => i * n + r)]) {
      for (let i = 0; i < n; i++) {
        if (state[line[i]] !== UNSHADED || (i > 0 && state[line[i - 1]] === UNSHADED)) continue;
        let j = i;
        let crossed = 0;
        while (j + 1 < n && state[line[j + 1]] === UNSHADED) {
          if (rooms[line[j]] !== rooms[line[j + 1]]) crossed++;
          j++;
        }
        if (crossed >= 2) for (let t = i; t <= j; t++) clashes.add(line[t]);
      }
    }
  }
  // (unshaded cells cut off from the rest by shaded ones: all but the biggest group)
  const { groups } = groupsOf(state, near, (c) => state[c] !== SHADED);
  if (groups.length > 1) {
    const biggest = groups.reduce((a, b) => (b.length > a.length ? b : a));
    for (const group of groups) if (group !== biggest) for (const c of group) clashes.add(c);
  }
  return { clashes, done };
}

export function rectanglesClashes({ n, clues }, state) {
  const near = sides(n);
  const clashes = new Set();
  const done = new Set();
  // (a 2 × 2 block shaded, or with three unshaded cells and a shaded one)
  for (let r = 0; r < n - 1; r++) {
    for (let k = 0; k < n - 1; k++) {
      const four = [r * n + k, r * n + k + 1, (r + 1) * n + k, (r + 1) * n + k + 1];
      const shaded = four.filter((c) => state[c] === SHADED).length;
      const unshaded = four.filter((c) => state[c] === UNSHADED).length;
      if (shaded === 4 || (unshaded === 3 && shaded === 1)) for (const c of four) clashes.add(c);
    }
  }
  // (a rectangle with two numbers, or bigger than its number, or walled in too small; one walled in at its size is
  // done)
  for (const group of groupsOf(state, near, (c) => state[c] === UNSHADED).groups) {
    const numbers = group.filter((c) => clues[c]);
    const shut = group.every((c) => near[c].every((b) => state[b] !== UNKNOWN));
    if (numbers.length > 1) for (const c of numbers) clashes.add(c);
    else if (numbers.length === 1) {
      const [c] = numbers;
      if (group.length > clues[c] || (shut && group.length < clues[c])) clashes.add(c);
      else if (shut) done.add(c);
    }
  }
  // (unshaded cells cut off from the rest, even through corners, by shaded ones: all but the biggest group)
  const { groups } = groupsOf(state, around(n), (c) => state[c] !== SHADED);
  if (groups.length > 1) {
    const biggest = groups.reduce((a, b) => (b.length > a.length ? b : a));
    for (const group of groups) if (group !== biggest) for (const c of group) clashes.add(c);
  }
  return { clashes, done };
}

export function lookoutClashes({ n, clues, pieces }, state) {
  const near = sides(n);
  const views = lookoutViews(n, pieces);
  const clashes = new Set();
  const done = new Set();
  // (shaded cells side by side)
  for (let c = 0; c < n * n; c++) {
    if (state[c] === SHADED) for (const b of near[c]) if (state[b] === SHADED) clashes.add(c), clashes.add(b);
  }
  // (a number seeing too many, even if every blank cell were shaded, or too few, even if every one were unshaded;
  // one seeing just enough either way is done)
  clues.forEach((k, c) => {
    if (!k) return;
    const { low, high } = seen(state, views[c].lines, views[c].self);
    if (low > k || high < k) clashes.add(c);
    else if (low === k && high === k) done.add(c);
  });
  // (unshaded cells cut off from the rest by shaded ones: all but the biggest group)
  const { groups } = groupsOf(state, near, (c) => state[c] !== SHADED);
  if (groups.length > 1) {
    const biggest = groups.reduce((a, b) => (b.length > a.length ? b : a));
    for (const group of groups) if (group !== biggest) for (const c of group) clashes.add(c);
  }
  return { clashes, done };
}

export function tapaClashes({ n, clues }, state) {
  const near = sides(n);
  const rings = ringsOf(n);
  const clashes = new Set();
  const done = new Set();
  // (a 2 × 2 block of shaded cells)
  for (let r = 0; r < n - 1; r++) {
    for (let k = 0; k < n - 1; k++) {
      const four = [r * n + k, r * n + k + 1, (r + 1) * n + k, (r + 1) * n + k + 1];
      if (four.every((c) => state[c] === SHADED)) for (const c of four) clashes.add(c);
    }
  }
  // (a clue that no way of shading the blank cells around it can match; one whose cells are all decided and match is
  // done)
  clues.forEach((clue, c) => {
    if (!clue) return;
    if (!fitting(state, rings[c], clue).length) clashes.add(c);
    else if (rings[c].every((d) => d < 0 || state[d] !== UNKNOWN)) done.add(c);
  });
  // (shaded cells walled off from the other shaded cells)
  const { groups } = groupsOf(state, near, (c) => state[c] === SHADED);
  if (groups.length > 1) for (const group of groups) if (closed(group, state, near)) for (const c of group) clashes.add(c);
  return { clashes, done };
}

export function stripsClashes({ n, clues }, state) {
  const near = sides(n);
  const clashes = new Set();
  const done = new Set();
  const at = (r, k) => (r >= 0 && r < n && k >= 0 && k < n ? state[r * n + k] : 0);
  // (a bent strip: a shaded cell with shaded cells across from it and above or below)
  for (let c = 0; c < n * n; c++) {
    if (state[c] !== SHADED) continue;
    const r = Math.floor(c / n);
    const k = c % n;
    const across = [[r, k - 1], [r, k + 1]].filter(([a, b]) => at(a, b) === SHADED);
    const down = [[r - 1, k], [r + 1, k]].filter(([a, b]) => at(a, b) === SHADED);
    if (across.length && down.length) for (const [a, b] of [[r, k], ...across, ...down]) clashes.add(a * n + b);
  }
  // (two finished strips of the same length touching at a corner: finished meaning walled in)
  const { label, groups } = groupsOf(state, near, (c) => state[c] === SHADED);
  const finished = groups.map((g) => closed(g, state, near));
  for (let c = 0; c < n * n; c++) {
    if (state[c] !== SHADED) continue;
    const r = Math.floor(c / n);
    const k = c % n;
    for (const [dr, dk] of [[1, -1], [1, 1]]) {
      if (at(r + dr, k + dk) !== SHADED) continue;
      const [i, j] = [label[c], label[(r + dr) * n + k + dk]];
      if (i !== j && finished[i] && finished[j] && groups[i].length === groups[j].length) for (const d of [...groups[i], ...groups[j]]) clashes.add(d);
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
  return { clashes, done };
}

export function kurottoClashes({ n, clues }, state) {
  const near = sides(n);
  const clashes = new Set();
  const done = new Set();
  // (a number whose clusters already add up to more than it, or can't grow to it; one whose clusters can't change and
  // add up to it is done)
  clues.forEach((k, c) => {
    if (k < 0) return;
    const { least, most } = counted(state, near, c);
    if (least > k || most < k) clashes.add(c);
    else if (least === k && most === k) done.add(c);
  });
  return { clashes, done };
}
