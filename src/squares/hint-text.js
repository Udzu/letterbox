// What a hint says once its number is filled in: the number, and why the rest is ruled out, from the hint's why
// (see hints.js). puzzle is the puzzle as the board shows it (see variants.js), with its groupNames, labels and, for
// some kinds, what the reasons refer to (Chesudoku's pieces, Renzoku's dots). Gives null for hints with no why.

import { PIECE_NAMES } from "./chesudoku.js";
import { clueText, fitsClue } from "./futoshiki.js";

const join = (items, word = "and") => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${word} ${items.at(-1)}`);
const numbersIn = (mask) => Array.from({ length: 31 }, (_, i) => i + 1).filter((d) => mask & (1 << (d - 1)));
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const a = (v) => (v === 8 || v === 11 || v === 18 ? `an ${v}` : `a ${v}`);

export function explainHint(hint, puzzle) {
  const { rule, cell, value, why } = hint;
  if (!why) return null;
  const n = puzzle.n;
  const row = (c) => Math.floor(c / n) + 1;
  const col = (c) => (c % n) + 1;
  // other cells, named by column if they're all in the hint cell's row, by row if all in its column, else both
  const by = (cells) => (cells.every((c) => row(c) === row(cell)) ? "column" : cells.every((c) => col(c) === col(cell)) ? "row" : "");
  const named = (cells) => {
    const kind = by(cells);
    if (kind === "column") return `column${cells.length > 1 ? "s" : ""} ${join(cells.map(col))}`;
    if (kind === "row") return `row${cells.length > 1 ? "s" : ""} ${join(cells.map(row))}`;
    return join(cells.map((c) => `row ${row(c)}, column ${col(c)}`));
  };
  const piece = (c) => {
    const found = puzzle.pieces?.find((p) => p.cell === c);
    return found ? PIECE_NAMES[found.kind] : "piece";
  };
  const name = (group) => puzzle.groupNames[group];
  const left = numbersIn(why.candidates ?? 0);

  if (rule === "place") {
    // (the other cells, gathered by the kind of group that rules each out, then any ruled out by chess pieces)
    const kinds = new Map();
    const pieces = [];
    for (const { cell: c, group, at } of why.others) {
      const kind = name(group);
      if (kind === "piece") {
        pieces.push(puzzle.groups[group][0] === c ? `the ${piece(c)} in ${named([c])} attacks ${a(value)}` : `${named([c])} is attacked by a ${piece(at)} holding ${value}`);
        continue;
      }
      if (!kinds.has(kind)) kinds.set(kind, []);
      kinds.get(kind).push(c);
    }
    // (rows and columns by their own numbers, together: "rows 1 and 3 and column 5 already have a 2")
    const lines = ["row", "column"].filter((kind) => kinds.has(kind)).map((kind) => {
      const numbers = [...new Set(kinds.get(kind).map(kind === "row" ? row : col))];
      return { text: `${kind}${numbers.length > 1 ? "s" : ""} ${join(numbers)}`, many: numbers.length > 1 };
    });
    const clauses = lines.length ? [`${lines.map((l) => l.text).join(" and ")} already ${lines.length > 1 || lines[0].many ? "have" : "has"} ${a(value)}`] : [];
    // (other groups by their cells: "row 3 already has a 2 in its box")
    for (const [kind, cs] of kinds) {
      const some = cs.length > 1;
      if (kind === "row" || kind === "column") continue;
      if (kind === "bishop's diagonal") clauses.push(`${named(cs)} ${some ? "are" : "is"} on a bishop's diagonal with ${a(value)}`);
      else clauses.push(`${named(cs)} already ${some ? "have" : "has"} ${a(value)} ${kind === "diagonal" ? "on" : "in"} ${some ? "their" : "its"} ${kind}`);
    }
    const reasons = [...clauses, ...pieces];
    if (!reasons.length) return `${value} goes here: it's the last empty cell in this ${name(hint.group)}.`;
    return `${value} can only go here in this ${name(hint.group)}: ${join(reasons)}.`;
  }

  if (rule === "single") {
    // (the other numbers, gathered by the kind of group of the cell's holding them, then any ruled out by pieces)
    const kinds = new Map();
    const pieces = [];
    for (const { value: v, group } of why.out) {
      if (name(group) === "piece") {
        const p = puzzle.groups[group][0];
        pieces.push(p === cell ? `the ${piece(cell)} here attacks ${a(v)}` : `a ${piece(p)} holding ${v} attacks it`);
        continue;
      }
      if (!kinds.has(name(group))) kinds.set(name(group), { groups: new Set(), values: [] });
      kinds.get(name(group)).groups.add(group);
      kinds.get(name(group)).values.push(v);
    }
    // ("its row has 1 and 5", "its bishop's diagonals have 3 and 6")
    const clauses = [...kinds].map(([kind, { groups, values }]) => (groups.size > 1 ? `its ${kind}s have ${join(values)}` : `its ${kind} has ${join(values)}`))
      .concat(pieces);
    return `${value} is the only number left here: ${join(clauses)}.`;
  }

  if (rule === "cage") {
    // (the sets of numbers that fit, whatever their order)
    const sets = [...new Set(why.fits.map((t) => t.slice().sort((x, y) => x - y).join(" ")))].map((set) => join(set.split(" ")));
    if (sets.length > 3) return `With what its cells can hold, ${sets.length} sets of numbers fit this cage, and every way of fitting them in puts ${value} here.`;
    return `With what its cells can hold, the only numbers that fit this cage are ${sets.join(", or ")}, and every way of fitting them in puts ${value} here.`;
  }

  if (rule === "arithmetic") {
    const { clue: { op, k }, other } = why;
    const theirs = numbersIn(why.otherCandidates);
    const fractions = { 3: "a third", 4: "a quarter", 5: "a fifth", 6: "a sixth", 7: "a seventh", 8: "an eighth", 9: "a ninth" };
    const relation = op === "+" ? `${k} more or less than` : op === "|" ? "a multiple or a factor of" : k === 2 ? "twice or half" : `${k} times or ${fractions[k] ?? `1/${k}`} of`;
    // (the numbers the clue allows here, before what its row and column already have)
    const allowed = Array.from({ length: n }, (_, i) => i + 1).filter((x) => theirs.some((y) => fitsClue(why.clue, x, y)));
    const symbol = clueText(why.clue);
    return `The ${symbol} between it and row ${row(other)}, column ${col(other)} needs it ${relation} that cell's number, which ${theirs.length === 1 ? `must be ${theirs[0]}` : `can only be ${join(theirs, "or")}`}`
      + (allowed.length > 1 ? `: of ${join(allowed, "and")}, only ${value} isn't already in its row or column.` : `, leaving only ${value}.`);
  }

  if (rule === "clue") {
    const across = row(hint.area[0]) === row(hint.area[1]);
    const orders = why.fits.map((t) => t.join(" "));
    const from = across ? "from the left" : "from the top";
    const line = across ? "row" : "column";
    return orders.length <= 3
      ? `Only ${join(orders, "or")} (${from}) ${orders.length > 1 ? "fit" : "fits"} this ${line}'s clues with what its cells can hold, which puts ${value} here.`
      : `${orders.length} orders fit this ${line}'s clues with what its cells can hold, all with ${value} here, such as ${orders[0]} (${from}).`;
  }

  if (rule === "signs") {
    const { above, below } = why;
    const need = [above > 0 && `more than ${above}`, below <= n && `less than ${below}`].filter(Boolean);
    const between = Array.from({ length: Math.max(0, below - above - 1) }, (_, i) => above + 1 + i);
    return `The signs, with what the cells next to it can hold, need it ${join(need)}`
      + (between.length > 1 ? `, and of those only ${value} isn't already in its row or column.` : ".");
  }

  if (rule === "chains") {
    const { above, below, lower, upper, lowEnd, highEnd } = why;
    const at = (c) => `row ${row(c)}, column ${col(c)}`;
    // (one side: the cell next to it, or a chain of signs to a far end, and what that end could hold)
    const side = (path, end, more) => {
      const [word, bound] = more ? ["more", above] : ["less", below];
      // (an empty far end: what rules out its smallest or largest numbers, unless it could hold any)
      const what = end.value ? `the ${end.value} in ${at(end.cell)}`
        : end.bound === (more ? 1 : n) ? at(end.cell)
        : `${at(end.cell)}, which ${more ? `can't be less than ${end.bound}` : `can't be more than ${end.bound}`}`;
      return path.length === 1
        ? `it's ${word} than ${what}`
        : `a chain of ${path.length} signs goes ${more ? "down" : "up"} from it to ${what}, so it's ${word} than ${bound}`;
    };
    const clauses = [lower.length && side(lower, lowEnd, true), upper.length && side(upper, highEnd, false)].filter(Boolean);
    const between = Array.from({ length: Math.max(0, below - above - 1) }, (_, i) => above + 1 + i);
    return `${capital(join(clauses))}`
      + (between.length > 1 ? `, and of the numbers that leaves only ${value} isn't already in its row or column.` : `, leaving only ${value}.`);
  }

  if (rule === "dots") {
    const side = (other) => (other === cell - n ? "above" : other === cell + n ? "below" : other === cell - 1 ? "to its left" : "to its right");
    const key = (a, b) => `${Math.min(a, b)},${Math.max(a, b)}`;
    const black = new Set((puzzle.black || []).map(([a, b]) => key(a, b)));
    const white = new Set((puzzle.dots || []).map(([a, b]) => key(a, b)));
    const clauses = why.next.map(({ cell: other, allowed }) => {
      const k = key(cell, other);
      const dot = black.has(k) ? "black dot" : white.has(k) ? (puzzle.black ? "white dot" : "dot") : null;
      const kept = left.filter((d) => allowed & (1 << (d - 1)));
      return dot ? `the ${dot} ${side(other)} allows only ${join(kept, "or")}` : `with no dot ${side(other)} it can't be ${join(left.filter((d) => !kept.includes(d)), "or")}`;
    });
    return `${capital(`with what the cells next to it can hold, ${join(clauses)}`)}, leaving only ${value}.`;
  }

  if (rule === "capture") {
    const p = puzzle.pieces?.find((q) => q.cell === why.piece);
    const label = `${why.piece === cell ? "this" : "the"} ${puzzle.labels?.[why.piece] ?? "piece"}`;
    const target = p?.count;
    const [few, many, other] = [[], [], []];
    for (const c of why.counts) (c.most === null ? other : c.most < target ? few : c.least > target ? many : other).push(c);
    const clauses = [];
    if (few.length) clauses.push(`with ${join(few.map((c) => c.value), "or")} here ${label} would capture at most ${Math.max(...few.map((c) => c.most))}`);
    const fewest = Math.min(...many.map((c) => c.least));
    if (many.length) clauses.push(`with ${join(many.map((c) => c.value), "or")}${clauses.length ? "" : ` here ${label} would capture`} at least ${fewest}`);
    if (other.length) clauses.push(`with ${join(other.map((c) => c.value), "or")} ${clauses.length ? "it" : `here ${label}`} couldn't capture exactly ${target}`);
    return clauses.length ? `${capital(join(clauses))}, leaving only ${value}.` : `Only ${value} here gives the piece the right count.`;
  }
  return null;
}
