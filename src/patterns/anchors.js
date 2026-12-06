// Anchors: \A matches at the start of the whole string and \z at its end, as in PCRE, wherever they are in the
// pattern. Patterns match whole strings anyway, so they're only needed for patterns like (y|(?!\A)x)+, translated
// from PCRE, where an anchor inside a group says which repetition it can be.
//
// They're rewritten away before compiling: each part of the pattern is rewritten for whether it starts at the
// start of the string (s) and ends at its end (e), where \A becomes () if s and nothing ([]) if not, and \z the
// same with e. A sequence passes s on to an item only if everything before it matched nothing, and e back only if
// everything after it did, so it's split by which items match something:
//   XY with s and e  is  (X&.+)(Y&.+) | X's empty case and Y | X and Y's empty case | both empty cases
// (written out for longer sequences by their first and last items matching something; see sequence below), and
// a repetition is split the same way, by its first and last nonempty repetitions. Alternation, & and ! pass s and
// e straight to their parts, as do (?i:...), (?d:...) and (?c:...), which keep every character where it is.
// Operators that move characters, like ^, (?r:...) and slices, can't have anchors inside them, and nor can
// named patterns used with (?&name), since each use could be at a different place in the string.

import { compile, definitions } from "./compile.js";
import { matches } from "./nfa.js";
import { PatternError } from "./parser.js";

// the modifiers that keep every character where it is
const IN_PLACE = new Set(["i", "d", "c"]);
// bigger repetitions around anchors would be written out at too great a length
const MAX_REPEAT = 20;

const children = (node) => [node.node, node.left, node.right, node.find, node.insert, node.split, ...(node.items ?? [])].filter(Boolean);

// The pattern's AST with any anchors rewritten away (the same AST if it has none).
export function lowerAnchors(ast) {
  const names = definitions(ast);
  const anchored = new WeakMap();
  // (a name's uses count as having its anchors, so they're refused)
  const hasAnchor = (node) => {
    if (!anchored.has(node)) {
      anchored.set(node, node.type === "anchor" || (node.type === "ref" && hasAnchor(names.get(node.name).node)) || children(node).some(hasAnchor));
    }
    return anchored.get(node);
  };
  if (!hasAnchor(ast)) return ast;
  const firstAnchor = (node) => (node.type === "anchor" ? node : children(node).map(firstAnchor).find(Boolean));
  const refuse = (node, where) => {
    const anchor = firstAnchor(node);
    throw new PatternError(`${anchor.end ? "\\z" : "\\A"} can't be used inside ${where}, since it moves characters around`, ...anchor.span);
  };

  // whether a (rewritten) node matches the empty string
  const nullables = new WeakMap();
  const nullable = (node) => {
    if (!nullables.has(node)) nullables.set(node, isNullable(node));
    return nullables.get(node);
  };
  const isNullable = (node) => {
    switch (node.type) {
      case "empty": return true;
      case "char": case "any": case "class": case "shorthand": case "words": return false;
      case "alt": return node.items.some(nullable);
      case "and": return node.items.every(nullable);
      case "concat": return node.items.every(nullable);
      case "not": return !nullable(node.node);
      case "repeat": return node.min === 0 || nullable(node.node);
      case "define": return nullable(node.node);
      case "ref": return nullable(names.get(node.name).node);
      default: {
        // (the word list has no empty word, so @ can be left out by matching nothing)
        const noWords = (n) => (n.type === "words" ? NOTHING(n.span) : n);
        return matches(compile(mapTree(node, noWords), { names }), "");
      }
    }
  };

  const EMPTY = (span) => ({ type: "empty", span });
  const NOTHING = (span) => ({ type: "class", negated: false, ranges: [], span });
  const isNothing = (node) => node.type === "class" && !node.negated && node.ranges.length === 0 && !node.shorthands;
  // smart constructors, which drop what can't match; synthetic nodes are marked implicit, so explanations skip them
  const concat = (items, span, implicit = false) => {
    items = items.filter((n) => n.type !== "empty").flatMap((n) => (n.type === "concat" ? n.items : [n]));
    if (items.some(isNothing)) return NOTHING(span);
    return items.length === 0 ? EMPTY(span) : items.length === 1 ? items[0] : { type: "concat", items, span, ...(implicit && { implicit }) };
  };
  // (an alternation the pattern had isn't implicit, unlike one added to split a sequence)
  const alt = (items, span, implicit = true) => {
    items = items.filter((n) => !isNothing(n));
    return items.length === 0 ? NOTHING(span) : items.length === 1 ? items[0] : { type: "alt", items, span, ...(implicit && { implicit }) };
  };
  // the node's nonempty strings
  const nonempty = (node) => {
    if (isNothing(node) || !nullable(node)) return node;
    const more = { type: "repeat", node: { type: "any", span: node.span }, min: 1, max: null, span: node.span, implicit: true };
    return { type: "and", items: [node, more], span: node.span, implicit: true };
  };

  const memo = new WeakMap();
  // the node rewritten for starting at the start of the string (s) and ending at its end (e)
  const lower = (node, s, e) => {
    if (!hasAnchor(node)) return node;
    if (!memo.has(node)) memo.set(node, [null, null, null, null]);
    const cache = memo.get(node);
    const i = (s ? 1 : 0) + (e ? 2 : 0);
    return (cache[i] ??= rewrite(node, s, e));
  };
  // whether the node can match nothing there
  const canBeEmpty = (node, s, e) => nullable(lower(node, s, e));

  const rewrite = (node, s, e) => {
    const { span } = node;
    switch (node.type) {
      case "anchor":
        return (node.end ? e : s) ? EMPTY(span) : NOTHING(span);
      case "alt":
        return alt(node.items.map((n) => lower(n, s, e)), span, false);
      case "and": {
        const items = node.items.map((n) => lower(n, s, e));
        return items.some(isNothing) ? NOTHING(span) : { ...node, items };
      }
      case "not":
        return { ...node, node: lower(node.node, s, e) };
      case "concat":
        return sequence(node.items, s, e, span);
      case "repeat":
        return repeat(node, s, e);
      case "define":
        // (only used here, as using it elsewhere with (?&name) isn't allowed)
        return lower(node.node, s, e);
      case "ref":
        throw new PatternError(`(?&${node.name}) can't be used, since its pattern has \\A or \\z in it`, ...span);
      case "modifier":
        if (IN_PLACE.has(node.flag)) return { ...node, node: lower(node.node, s, e) };
        return refuse(node, `(?${node.flag}:...)`);
      case "spatial":
        return refuse(node, `the ${node.op} operator`);
      case "slice":
        return refuse(node, "a slice");
      case "replace":
        return refuse(node, `(?${node.strict ? "Z" : "z"}:...)`);
      case "split":
        return refuse(node, `(?${node.unweave ? "u" : "w"}:...)`);
      default:
        throw new Error(`Unexpected node type ${node.type} with an anchor`);
    }
  };

  // A sequence of items: each matching something or nothing, with s passed to the first item to match something
  // (and the ones before it, which match nothing), and e to the last (and the ones after it).
  const sequence = (items, s, e, span) => {
    const n = items.length;
    if (!s && !e) return concat(items.map((x) => lower(x, false, false)), span);
    const branches = [];
    // everything matching nothing
    if (items.every((x) => canBeEmpty(x, s, e))) branches.push(EMPTY(span));
    // the items from first to last matching something, those before and after matching nothing
    const firsts = s ? [...items.keys()] : [0];
    const lasts = e ? [...items.keys()] : [n - 1];
    for (const first of firsts) {
      if (s && !items.slice(0, first).every((x) => canBeEmpty(x, true, false))) break;
      for (const last of lasts) {
        if (last < first) continue;
        if (e && !items.slice(last + 1).every((x) => canBeEmpty(x, false, true))) continue;
        let middle;
        if (first === last) middle = [nonempty(lower(items[first], s, e))];
        else {
          const head = s ? nonempty(lower(items[first], true, false)) : lower(items[first], false, false);
          const tail = e ? nonempty(lower(items[last], false, true)) : lower(items[last], false, false);
          middle = [head, ...items.slice(first + 1, last).map((x) => lower(x, false, false)), tail];
        }
        // (without s or e, the items outside first to last aren't split off: they're in the branch as they are)
        const before = s ? [] : items.slice(0, first).map((x) => lower(x, false, false));
        const after = e ? [] : items.slice(last + 1).map((x) => lower(x, false, false));
        branches.push(concat([...before, ...middle, ...after], span));
      }
    }
    return alt(branches, span);
  };

  // A repetition: written out as a sequence, with A* split by its first and last nonempty repetitions.
  const repeat = (node, s, e) => {
    const { min, max, span } = node;
    if (!s && !e) return { ...node, node: lower(node.node, false, false) };
    if (Math.max(min, max ?? 0) > MAX_REPEAT) {
      throw new PatternError(`A repetition around \\A or \\z can't be more than ${MAX_REPEAT} times`, ...span);
    }
    if (min === 0 && max === null) {
      const x = node.node;
      const once = nonempty(lower(x, s, e));
      const middle = { type: "repeat", node: lower(x, false, false), min: 0, max: null, span, implicit: true };
      const head = s ? nonempty(lower(x, true, false)) : lower(x, false, false);
      const tail = e ? nonempty(lower(x, false, true)) : lower(x, false, false);
      const many = concat(s && e ? [head, middle, tail] : s ? [head, middle] : [middle, tail], span, true);
      return alt([EMPTY(span), s && e ? once : NOTHING(span), many], span);
    }
    const optional = { type: "alt", items: [node.node, EMPTY(span)], span };
    const items = [...new Array(min).fill(node.node), ...(max === null ? [{ ...node, min: 0 }] : new Array(max - min).fill(optional))];
    return sequence(items, s, e, span);
  };

  return lower(ast, true, true);
}

// the tree with f applied to every node, from the leaves up
function mapTree(node, f) {
  const copy = { ...node };
  for (const key of ["node", "left", "right", "find", "insert"]) if (copy[key]) copy[key] = mapTree(copy[key], f);
  if (copy.items) copy.items = copy.items.map((n) => mapTree(n, f));
  return f(copy);
}
