// Shading puzzles: an n × n grid whose cells are shaded or not. A state is an array of n² cells, each UNKNOWN,
// SHADED or UNSHADED; cells are numbered across the rows from 0.

export const UNKNOWN = 0;
export const SHADED = 1;
export const UNSHADED = 2;

// For each cell, the cells beside it (sharing a side).
export function sides(n) {
  return Array.from({ length: n * n }, (_, c) => {
    const r = Math.floor(c / n);
    const k = c % n;
    return [r > 0 && c - n, r < n - 1 && c + n, k > 0 && c - 1, k < n - 1 && c + 1].filter((b) => b !== false);
  });
}

// The connected groups of the cells for which keep(cell) holds: { label, groups }, label[c] being the index of
// c's group, or -1.
export function groupsOf(state, near, keep) {
  const label = new Int32Array(state.length).fill(-1);
  const groups = [];
  for (let c = 0; c < state.length; c++) {
    if (label[c] >= 0 || !keep(c)) continue;
    const group = [c];
    label[c] = groups.length;
    for (let i = 0; i < group.length; i++) {
      for (const b of near[group[i]]) {
        if (label[b] < 0 && keep(b)) {
          label[b] = groups.length;
          group.push(b);
        }
      }
    }
    groups.push(group);
  }
  return { label, groups };
}

// Whether the cells that are `colour` can still all be joined up through cells that aren't the other colour,
// and the unknown cells that have to be `colour` for that (each one that would cut them apart): { ok, needed }.
// (Tarjan's articulation points, over the cells that aren't the other colour, counting `colour` cells below each.)
export function joining(state, near, colour) {
  const size = state.length;
  const open = (c) => state[c] === colour || state[c] === UNKNOWN;
  let total = 0;
  let root = -1;
  for (let c = 0; c < size; c++) {
    if (state[c] === colour) {
      total++;
      if (root < 0) root = c;
    }
  }
  if (total <= 1) return { ok: true, needed: [] };
  const order = new Int32Array(size).fill(-1);
  const low = new Int32Array(size);
  const below = new Int32Array(size); // the colour cells in each cell's subtree
  const needed = new Set();
  let time = 0;
  // (iteratively: a stack of [cell, index of the next side to try])
  const stack = [[root, 0]];
  order[root] = low[root] = time++;
  below[root] = 1;
  const parent = new Int32Array(size).fill(-1);
  while (stack.length) {
    const top = stack[stack.length - 1];
    const [c, i] = top;
    if (i < near[c].length) {
      top[1]++;
      const b = near[c][i];
      if (!open(b)) continue;
      if (order[b] < 0) {
        parent[b] = c;
        order[b] = low[b] = time++;
        below[b] = state[b] === colour ? 1 : 0;
        stack.push([b, 0]);
      } else if (b !== parent[c]) low[c] = Math.min(low[c], order[b]);
    } else {
      stack.pop();
      const p = parent[c];
      if (p < 0) continue;
      low[p] = Math.min(low[p], low[c]);
      below[p] += below[c];
      // (cutting p off would part c's subtree, with colour cells in it, from the colour cells outside it)
      if (low[c] >= order[p] && state[p] === UNKNOWN && below[c] > 0 && total - below[c] - (state[p] === colour ? 1 : 0) > 0) {
        needed.add(p);
      }
    }
  }
  return { ok: below[root] === total, needed: [...needed] };
}

// A puzzle's rules, as settle(state, { first }) for a list of rules, each rule(state, set) setting the cells that
// follow from it (set(cell, value)) and returning false at a contradiction. The rules are tried in order (the
// simplest first), going back to the first after any change, until none changes anything. Gives false at a
// contradiction, else true; with first, it stops after the first rule that changes something, and gives
// { why, cells, about } (that rule's name, the cells it set, and what it said the first was set because of, if
// anything: set(cell, value, about), such as the cells of a number it follows from), or null if none does, or at a
// contradiction
// { why: "contradiction", rule } (the rule broken).
export function settler(rules) {
  return (state, { first = false } = {}) => {
    const cells = [];
    let about;
    let changed = false;
    const set = (c, v, what) => {
      if (state[c] === UNKNOWN) {
        state[c] = v;
        changed = true;
        if (first && !cells.length) about = what;
        if (first) cells.push(c);
      }
    };
    for (let i = 0; i < rules.length; ) {
      changed = false;
      if (rules[i].rule(state, set) === false) return first ? { why: "contradiction", rule: rules[i].why, cells } : false;
      if (changed && first) return { why: rules[i].why, cells, about };
      i = changed ? 0 : i + 1;
    }
    return first ? null : true;
  };
}

// Probing: for each undecided cell, an answer that leads (by the rules) to a contradiction means the other one;
// repeated until nothing changes. False at a contradiction.
export function probe(puzzle, state) {
  for (let changed = true; changed; ) {
    changed = false;
    for (let c = 0; c < state.length; c++) {
      if (state[c] !== UNKNOWN) continue;
      for (const v of [SHADED, UNSHADED]) {
        const trial = state.slice();
        trial[c] = v;
        if (puzzle.settle(trial)) continue;
        state[c] = v === SHADED ? UNSHADED : SHADED;
        if (!puzzle.settle(state)) return false;
        changed = true;
        break;
      }
    }
  }
  return true;
}

// How hard a puzzle is: "easy" if the rules alone solve it, "hard" if it takes probing too, or null if neither
// does (or it contradicts itself).
export function levelOf(puzzle, { probing = true } = {}) {
  const state = puzzle.start();
  if (!puzzle.settle(state)) return null;
  if (!state.includes(UNKNOWN)) return "easy";
  if (!probing) return null;
  return probe(puzzle, state) && !state.includes(UNKNOWN) ? "hard" : null;
}

// The next step from a state that's right so far: { cell, value, why }, why being the name of the rule that gives
// it, or "probe" for a cell whose other answer leads to a contradiction (with the steps there, as for explain);
// null if there's none. Of the probes, the one with the fewest steps to its contradiction.
export function nextStep(puzzle, state) {
  const trial = state.slice();
  const step = puzzle.settle(trial, { first: true });
  if (step && step.cells.length) {
    const cell = step.cells[0];
    return { cell, value: trial[cell], why: step.why, about: step.about };
  }
  let best = null;
  for (let c = 0; c < state.length; c++) {
    if (state[c] !== UNKNOWN) continue;
    for (const v of [SHADED, UNSHADED]) {
      const tried = state.slice();
      tried[c] = v;
      if (puzzle.settle(tried)) continue;
      const why = explain(puzzle, state, c, v);
      if (why && (!best || why.chain.length < best.chain.length)) best = { cell: c, value: v === SHADED ? UNSHADED : SHADED, why: "probe", ...why };
    }
  }
  return best;
}

// Why cell c can't be v: the cells that would follow by the rules, one rule at a time ({ cell, value, why } each),
// until one is broken: { chain, broken } (broken being that rule's name), or null if none is.
export function explain(puzzle, state, c, v) {
  const trial = state.slice();
  trial[c] = v;
  const chain = [];
  for (;;) {
    const step = puzzle.settle(trial, { first: true });
    if (!step) return null;
    if (step.why === "contradiction") return { chain, broken: step.rule };
    for (const cell of step.cells) chain.push({ cell, value: trial[cell], why: step.why });
  }
}

// Look for a solution other than the one given (to test generated puzzles): depth first, setting each undecided
// cell to the other answer first. Gives { other, gaveUp }.
export function findOther(puzzle, solution, { steps: limit = 20000 } = {}) {
  let steps = 0;
  let gaveUp = false;
  const search = (state) => {
    if (++steps > limit) {
      gaveUp = true;
      return null;
    }
    if (!puzzle.settle(state)) return null;
    const best = state.indexOf(UNKNOWN);
    if (best < 0) return puzzle.valid(state) && state.some((v, c) => v !== solution[c]) ? state : null;
    for (const v of solution[best] === SHADED ? [UNSHADED, SHADED] : [SHADED, UNSHADED]) {
      const next = state.slice();
      next[best] = v;
      const found = search(next);
      if (found || gaveUp) return found;
    }
    return null;
  };
  const other = search(puzzle.start());
  return { other, gaveUp };
}

// Make puzzles until one has the difficulty asked for, or time (ms) runs out, giving the last one made then.
// attempt() makes a puzzle with one solution, { puzzle, level }, or null.
export function untilLevel(attempt, difficulty, time) {
  const until = Date.now() + time;
  let last = null;
  for (;;) {
    const made = attempt(difficulty);
    if (made) {
      if (made.level === difficulty) return made;
      last = made;
    }
    if (last && Date.now() > until) return last;
  }
}

export function shuffle(array, random = Math.random) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}
