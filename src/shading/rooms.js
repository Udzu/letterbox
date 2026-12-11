// Rooms (similar to Heyawake): a grid divided into rectangular rooms, some with a number; shade cells so that each
// numbered room has that many shaded cells, no two shaded cells are side by side, the unshaded cells are all joined
// up, and no straight line of unshaded cells crosses more than one room's edge (it spans at most two rooms). A
// puzzle is { n, rooms, clues }: rooms giving each cell's room (numbered from 0, in reading order of their top left
// cells), clues each room's number (-1 for none), with its solution (SHADED and UNSHADED).

import { SHADED, UNKNOWN, UNSHADED, groupsOf, joining, levelOf, settler, shuffle, sides, untilLevel } from "./grid.js";

// Every straight line of cells across the grid: the rows, then the columns.
const linesOf = (n) => [
  ...Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, k) => r * n + k)),
  ...Array.from({ length: n }, (_, k) => Array.from({ length: n }, (_, r) => r * n + k)),
];

// The puzzle for its rooms and clues: { near, start, settle, valid } (see grid.js).
export function roomsPuzzle(n, rooms, clues) {
  const near = sides(n);
  const cells = n * n;
  const members = clues.map(() => []);
  for (let c = 0; c < cells; c++) members[rooms[c]].push(c);
  const lines = linesOf(n);
  const start = () => new Array(cells).fill(UNKNOWN);
  // (for each numbered room, the cells that follow from how its cells are, as [cell, value] pairs, or false at a
  // contradiction: from the ways it can still have its shaded cells, none side by side, a cell shaded in every way
  // being shaded, and one in none unshaded)
  const fitted = new Map();
  function fitRoom(room, state) {
    const open = members[room].filter((c) => state[c] === UNKNOWN);
    const need = clues[room] - members[room].filter((c) => state[c] === SHADED).length;
    const ways = fits(open, need, near);
    if (ways === null) return [];
    if (!ways.count) return false;
    return open.flatMap((c, i) => (ways.shaded[i] === ways.count ? [[c, SHADED]] : !ways.shaded[i] ? [[c, UNSHADED]] : []));
  }

  // (in a line, the unshaded cells next to i on one side, going by step, while they're unshaded: the last one's
  // index, or i if none)
  const reach = (state, line, i, step) => {
    let j = i;
    while (j + step >= 0 && j + step < line.length && state[line[j + step]] === UNSHADED) j += step;
    return j;
  };
  // (how many room edges a stretch of a line crosses)
  const crossings = (line, from, to) => {
    let count = 0;
    for (let i = from; i < to; i++) if (rooms[line[i]] !== rooms[line[i + 1]]) count++;
    return count;
  };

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
    // (a room with as many shaded cells as its number has the rest unshaded; one with only as many cells left as it
    // still needs has them all shaded)
    { why: "count", rule(state, set) {
      for (let room = 0; room < clues.length; room++) {
        if (clues[room] < 0) continue;
        let shaded = 0;
        let open = 0;
        for (const c of members[room]) {
          if (state[c] === SHADED) shaded++;
          else if (state[c] === UNKNOWN) open++;
        }
        if (shaded > clues[room] || shaded + open < clues[room]) return false;
        if (!open) continue;
        // (said to be because of the room)
        if (shaded === clues[room]) for (const c of members[room]) set(c, UNSHADED, members[room]);
        else if (shaded + open === clues[room]) for (const c of members[room]) set(c, SHADED, members[room]);
      }
    } },
    // (a cell that would join unshaded cells into a line crossing two room edges is shaded)
    { why: "span", rule(state, set) {
      for (const line of lines) {
        for (let i = 0; i < line.length; i++) {
          const c = line[i];
          if (state[c] === UNSHADED) {
            // (a line of unshaded cells already crossing two edges, checked from its first cell)
            if ((i === 0 || state[line[i - 1]] !== UNSHADED) && crossings(line, i, reach(state, line, i, 1)) >= 2) return false;
          } else if (state[c] === UNKNOWN) {
            const [from, to] = [reach(state, line, i, -1), reach(state, line, i, 1)];
            // (said to be because of the line of unshaded cells it would join)
            if (crossings(line, from, to) >= 2) set(c, SHADED, line.slice(from, to + 1).filter((d) => d !== c));
          }
        }
      }
    } },
    // (the ways a numbered room can still have its shaded cells, none side by side: a cell shaded in every way is
    // shaded, and one in none unshaded)
    { why: "fit", rule(state, set) {
      for (let room = 0; room < clues.length; room++) {
        if (clues[room] < 0) continue;
        const cells = members[room];
        if (!cells.some((c) => state[c] === UNKNOWN)) continue;
        // (what follows depends only on the room's own cells, so it's kept for each way they can be)
        let key = room;
        for (const c of cells) key = key * 3 + state[c];
        let found = fitted.get(key);
        if (found === undefined) {
          found = fitRoom(room, state);
          if (fitted.size > 100000) fitted.clear();
          fitted.set(key, found);
        }
        if (found === false) return false;
        for (const [c, v] of found) set(c, v, cells);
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
    for (let room = 0; room < clues.length; room++) {
      if (clues[room] >= 0 && members[room].filter((c) => state[c] === SHADED).length !== clues[room]) return false;
    }
    for (const line of lines) {
      for (let i = 0; i < line.length; i++) {
        if (state[line[i]] === UNSHADED && (i === 0 || state[line[i - 1]] !== UNSHADED) && crossings(line, i, reach(state, line, i, 1)) >= 2) return false;
      }
    }
    return groupsOf(state, near, (c) => state[c] === UNSHADED).groups.length === 1;
  }
  return { near, start, settle: settler(rules), valid };
}

// The ways to shade `need` of the open cells, no two side by side: how many (count) and, for each open cell, in how
// many it's shaded; null if there are too many to look at.
const MOST_STEPS = 4000;
function fits(open, need, near) {
  const shaded = new Array(open.length).fill(0);
  const chosen = [];
  let count = 0;
  let steps = 0;
  const index = new Map(open.map((c, i) => [c, i]));
  const touching = open.map((c) => near[c].map((b) => index.get(b)).filter((j) => j !== undefined));
  const blocked = new Int32Array(open.length);
  function go(from, left) {
    if (++steps > MOST_STEPS) return false;
    if (!left) {
      count++;
      for (const i of chosen) shaded[i]++;
      return true;
    }
    if (open.length - from < left) return true;
    for (let i = from; i < open.length; i++) {
      if (blocked[i]) continue;
      chosen.push(i);
      const touched = touching[i];
      for (const j of touched) blocked[j]++;
      const ok = go(i + 1, left - 1);
      for (const j of touched) blocked[j]--;
      chosen.pop();
      if (!ok) return false;
    }
    return true;
  }
  return go(0, need) ? { count, shaded } : null;
}

// Random rooms: rectangles placed in reading order at the first cell not yet in a room, each with sides up to
// `most` and, where there's room, at least `least` cells (or failing that, more than one). Gives each cell's room.
export function randomRooms(n, { most = 4, least = 2, random = Math.random } = {}) {
  const rooms = new Array(n * n).fill(-1);
  let count = 0;
  for (let c = 0; c < n * n; c++) {
    if (rooms[c] >= 0) continue;
    const r = Math.floor(c / n);
    const k = c % n;
    // (the widths free along this row, and for each, the heights free below)
    let wide = 0;
    while (wide < most && k + wide < n && rooms[c + wide] < 0) wide++;
    const shapes = [];
    for (let w = 1; w <= wide; w++) {
      for (let h = 1; h <= most && r + h <= n; h++) {
        let free = true;
        for (let i = 0; i < w && free; i++) free = rooms[(r + h - 1) * n + k + i] < 0;
        if (!free) break;
        if (w * h > 1) shapes.push([w, h]);
      }
    }
    const big = shapes.filter(([w, h]) => w * h >= least);
    const from = big.length ? big : shapes;
    const [w, h] = from.length ? from[Math.floor(random() * from.length)] : [1, 1];
    for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) rooms[(r + i) * n + k + j] = count;
    count++;
  }
  return rooms;
}

// The stretches of unshaded cells crossing two room edges, in a line: [from, to] (indexes in the line), each the
// shortest from its first cell.
function overlong(state, rooms, line) {
  const found = [];
  for (let i = 0; i < line.length; i++) {
    if (state[line[i]] !== UNSHADED) continue;
    let crossed = 0;
    for (let j = i + 1; j < line.length && state[line[j]] === UNSHADED; j++) {
      if (rooms[line[j]] !== rooms[line[j - 1]]) crossed++;
      if (crossed === 2) {
        found.push([i, j]);
        break;
      }
    }
  }
  return found;
}

// A random shading for the rooms, made with the rules (with no numbers): a random undecided cell shaded (with
// chance density) or unshaded, and what follows from that settled, or failing that the other, until every cell is
// decided. Null if neither works.
export function randomShading(n, rooms, { density, random }) {
  const puzzle = roomsPuzzle(n, rooms, new Array(Math.max(...rooms) + 1).fill(-1));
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

// Split the room holding cell c in two with a straight cut (across or down, at random), where the solution still
// has no line of unshaded cells crossing two room edges. The new room gets the next number. Whether it could.
function splitRoom(n, rooms, solution, c, random) {
  const room = rooms[c];
  const cells = rooms.flatMap((x, d) => (x === room ? [d] : []));
  const rows = cells.map((d) => Math.floor(d / n));
  const cols = cells.map((d) => d % n);
  const [top, bottom, left, right] = [Math.min(...rows), Math.max(...rows), Math.min(...cols), Math.max(...cols)];
  // (cuts: [true, r] below row r, or [false, k] right of column k)
  const cuts = shuffle([
    ...Array.from({ length: bottom - top }, (_, i) => [true, top + i]),
    ...Array.from({ length: right - left }, (_, i) => [false, left + i]),
  ], random);
  const added = Math.max(...rooms) + 1;
  const lines = linesOf(n);
  for (const [across, at] of cuts) {
    const moved = cells.filter((d) => (across ? Math.floor(d / n) : d % n) > at);
    for (const d of moved) rooms[d] = added;
    if (lines.every((line) => !overlong(solution, rooms, line).length)) return true;
    for (const d of moved) rooms[d] = room;
  }
  return false;
}

// Whether a shaded cell of a solution can be unshaded: the lines through it still crossing at most one room edge.
function canUnshade(n, rooms, solution, c) {
  solution[c] = UNSHADED;
  const r = Math.floor(c / n);
  const k = c % n;
  const ok = [Array.from({ length: n }, (_, i) => r * n + i), Array.from({ length: n }, (_, i) => i * n + k)].every((line) => !overlong(solution, rooms, line).length);
  solution[c] = SHADED;
  return ok;
}

// The rooms' numbers for a solution: how many shaded cells each has.
function countsFor(rooms, solution) {
  const clues = new Array(Math.max(...rooms) + 1).fill(0);
  solution.forEach((v, c) => v === SHADED && clues[rooms[c]]++);
  return clues;
}

// One try at a puzzle: random rooms and a shading for them, every room numbered; while the rules leave cells
// undecided, a change at one cell in each undecided area (its room split, or the solution changed there); then
// numbers taken away (in a random order) while it can still be solved, with probing too unless easy; null if
// rooms with a 0 cover more than `zeros` of the grid. Gives { puzzle, level } or null.
function attempt(n, difficulty, { random, most = 5, least = 4, density = 0.3, repairs = 60, spread = 3, split = 0.25, zeros = 0.25 }) {
  const near = sides(n);
  const rooms = randomRooms(n, { most, least, random });
  const solution = randomShading(n, rooms, { density, random });
  if (!solution) return null;
  let clues = countsFor(rooms, solution);
  for (let r = 0; ; r++) {
    if (r > repairs) return null;
    const puzzle = roomsPuzzle(n, rooms, clues);
    const state = puzzle.start();
    if (!puzzle.settle(state)) return null;
    if (!state.includes(UNKNOWN)) break;
    const changed = [];
    const far = (c) => changed.every((d) => Math.abs((c % n) - (d % n)) + Math.abs(Math.floor(c / n) - Math.floor(d / n)) > spread);
    for (const c of shuffle(state.flatMap((v, c) => (v === UNKNOWN ? [c] : [])), random)) {
      if (!far(c)) continue;
      if (random() < split && splitRoom(n, rooms, solution, c, random)) {
        changed.push(c);
        continue;
      }
      if (solution[c] === SHADED) {
        if (!canUnshade(n, rooms, solution, c)) continue;
        solution[c] = UNSHADED;
      } else {
        if (near[c].some((b) => solution[b] === SHADED)) continue;
        solution[c] = SHADED;
        if (!joining(solution, near, UNSHADED).ok) {
          solution[c] = UNSHADED;
          continue;
        }
      }
      changed.push(c);
    }
    if (!changed.length) return null;
    clues = countsFor(rooms, solution);
  }
  // (taking numbers away: first while the rules alone still solve it, which is quick to check, then, unless easy,
  // until it takes probing; 0s first, as they're the plainest)
  let level = levelOf(roomsPuzzle(n, rooms, clues));
  const order = shuffle([...clues.keys()], random).sort((a, b) => (clues[b] === 0) - (clues[a] === 0));
  for (const allowed of difficulty === "easy" ? [["easy"]] : [["easy"], ["easy", "hard"]]) {
    for (const room of order) {
      const was = clues[room];
      if (was < 0) continue;
      clues[room] = -1;
      const now = levelOf(roomsPuzzle(n, rooms, clues), { probing: allowed.includes("hard") });
      if (allowed.includes(now)) level = now;
      else clues[room] = was;
      // (once it takes probing, no further: so as not to need more of it than it has to)
      if (level === "hard") break;
    }
  }
  // (not too much of the grid in rooms with a 0: they're the plainest)
  if (rooms.filter((r) => clues[r] === 0).length > zeros * n * n) return null;
  return { puzzle: { n, rooms, clues, solution }, level };
}

// A new puzzle: { n, rooms, clues, solution, level }, of the difficulty asked for ("easy": the rules alone solve it;
// "hard": it takes probing too) if one is made within time (ms), else the last one made.
export function generateRooms(n, difficulty = "easy", { random = Math.random, time = 1500, ...options } = {}) {
  const { puzzle, level } = untilLevel((d) => attempt(n, d, { random, ...options }), difficulty, time);
  return { ...puzzle, level };
}
