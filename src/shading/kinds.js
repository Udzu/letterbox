// The kinds of puzzle on the Shading page (a tab each): how to make one, its rules for the solver, what it shows in
// each cell, and the words for its rules and hints. A puzzle (as stored) is { n, difficulty, level, solution } and
// the kind's clues; see islands.js, rectangles.js, strips.js, tapa.js, kurotto.js, duplicates.js, rooms.js and lookout.js.

import { SHADED } from "./grid.js";
import { duplicatesPuzzle, generateDuplicates } from "./duplicates.js";
import { generateIslands, islandsPuzzle } from "./islands.js";
import { generateRooms, roomsPuzzle } from "./rooms.js";
import { generateRectangles, rectanglesPuzzle } from "./rectangles.js";
import { LOOKOUT_PIECES, generateLookout, lookoutPuzzle } from "./lookout.js";
import { PIECE_NAMES, glyph } from "../squares/chesudoku.js";
import { clueText, generateTapa, tapaPuzzle } from "./tapa.js";
import { generateStrips, stripsPuzzle } from "./strips.js";
import { generateKurotto, kurottoPuzzle } from "./kurotto.js";
import { duplicatesClashes, islandsClashes, kurottoClashes, lookoutClashes, stripsClashes, tapaClashes, rectanglesClashes, roomCorners, roomsClashes } from "./clashes.js";

export const SIZES = [6, 8, 10, 12, 14];
export const DIFFICULTIES = ["easy", "hard"];

const validGrid = (p, key) => p && SIZES.includes(p.n) && Array.isArray(p[key]) && p[key].length === p.n ** 2
  && Array.isArray(p.solution) && p.solution.length === p.n ** 2;

// why a cell is shaded or unshaded, by the rule that settles it (see the rules in islands.js and duplicates.js):
// why[rule](shaded, step, broken, puzzle), step being as from nextStep in grid.js
// (a probe hint: what would follow from the other answer, as for explain in grid.js, and the rule it breaks)
const PROBE = (shaded, { chain = [], broken } = {}, brokenText = {}) => {
  const follow = !chain.length ? "" : chain.length === 1 ? "the cell outlined in blue would follow, and then " : `the ${chain.length} cells outlined in blue would follow (as shown), and then `;
  const end = brokenText[broken] ?? "the rules would be broken";
  return `If this cell were ${shaded ? "unshaded" : "shaded"}, ${follow}${end}. So it's ${shaded ? "shaded" : "unshaded"}.`;
};

// (the number a Lookout hint follows from, which is outlined, with its piece if it has one)
const lookoutNumber = (p, about) => {
  if (!about || !p) return "a number";
  const c = about[0];
  return p.pieces?.[c] ? `the ${PIECE_NAMES[p.pieces[c]]}'s ${p.clues[c]} (outlined)` : `the ${p.clues[c]} (outlined)`;
};
const leaper = (p, about) => about && ["K", "N"].includes(p?.pieces?.[about[0]]);

export const KINDS = {
  islands: {
    name: "Islands",
    rules: "Islands (similar to Nurikabe): shade and unshade cells so that each number is in a group of that many unshaded cells (an island), with one number to an island. The shaded cells must all be joined up, with no 2 × 2 block of them.",
    generate: (n, difficulty) => ({ difficulty, ...generateIslands(n, difficulty) }),
    puzzle: (p) => islandsPuzzle(p.n, p.clues),
    valid: (p) => validGrid(p, "clues"),
    // (the numbers, which are unshaded from the start)
    label: (p, c) => p.clues[c] || "",
    fixed: (p, c) => p.clues[c] > 0,
    details: (p) => `${p.clues.filter(Boolean).length} islands`,
    clashes: islandsClashes,
    why: {
      count: (shaded) => (shaded ? "The numbers add up to as many cells as are already unshaded, so the rest, this one included, are shaded."
        : "The numbers leave room for only as many shaded cells as there are already, so the rest, this one included, are unshaded."),
      block: () => "The other three cells of a 2 × 2 block here are shaded, so this one isn't.",
      complete: () => "An island next to this cell already has as many cells as its number, so this cell is shaded.",
      join: () => "Unshading this cell would join two islands with numbers, or make an island bigger than its number, so it's shaded.",
      exit: () => "An island next to this cell still has to grow (or reach a number), and this cell is its only way out, so it's unshaded.",
      reach: () => "No numbered island can reach this cell with the cells its number allows, so it's shaded.",
      joined: () => "The shaded cells must all be joined up, and some can only join the rest through this cell, so it's shaded.",
      probe: PROBE,
    },
    // (what a wrong answer leads to, for a probe hint: "and then …")
    broken: {
      count: "there would be more shaded or unshaded cells than the numbers allow",
      block: "a 2 × 2 block would be shaded",
      complete: "an island would have two numbers, or be bigger than its number",
      exit: "an island would be walled in before it reached its number",
      reach: "a cell marked unshaded couldn't be reached by any island",
      joined: "the shaded cells would be cut apart",
    },
  },
  rectangles: {
    name: "Rectangles",
    rules: "Rectangles (similar to Mochikoro): shade and unshade cells so that the unshaded cells make rectangles, no two sharing an edge but all joined up through their corners. A number is the size of its rectangle, which holds no other number; some rectangles have none. No 2 × 2 block can be shaded.",
    generate: (n, difficulty) => ({ difficulty, ...generateRectangles(n, difficulty) }),
    puzzle: (p) => rectanglesPuzzle(p.n, p.clues),
    valid: (p) => validGrid(p, "clues"),
    // (the numbers, which are unshaded from the start)
    label: (p, c) => p.clues[c] || "",
    fixed: (p, c) => p.clues[c] > 0,
    details: (p) => `${p.clues.filter(Boolean).length} numbers, ${p.solution.filter((v) => v === SHADED).length} cells to shade`,
    clashes: rectanglesClashes,
    why: {
      block: () => "The other three cells of a 2 × 2 block here are shaded, so this one isn't.",
      corner: () => "The other three cells of a 2 × 2 block here are unshaded, so this one is too: otherwise the unshaded cells wouldn't make a rectangle.",
      // (naming the number it follows from, which is outlined)
      fit: (shaded, { about } = {}, broken, p) => {
        const number = about && p ? `the ${p.clues[about[0]]} (outlined)` : "a number nearby";
        return shaded ? `Every rectangle ${number} could still make has this cell along its edge, so it's shaded.`
          : `Every rectangle ${number} could still make covers this cell, so it's unshaded.`;
      },
      joined: () => "The unshaded cells must all be joined up, at least through corners, and some can only join the rest through this cell, so it's unshaded.",
      probe: PROBE,
    },
    broken: {
      block: "a 2 × 2 block would be shaded",
      corner: "the unshaded cells wouldn't make a rectangle",
      fit: "a number couldn't make its rectangle",
      joined: "the unshaded cells would be cut apart",
    },
  },
  strips: {
    name: "Strips",
    rules: "Strips (similar to Nuribou): shade and unshade cells so that each number is in a group of that many unshaded cells (an island), with one number to an island. The shaded cells make straight strips one cell wide, and strips that touch at a corner must differ in length.",
    generate: (n, difficulty) => ({ difficulty, ...generateStrips(n, difficulty) }),
    puzzle: (p) => stripsPuzzle(p.n, p.clues),
    valid: (p) => validGrid(p, "clues"),
    // (the numbers, which are unshaded from the start)
    label: (p, c) => p.clues[c] || "",
    fixed: (p, c) => p.clues[c] > 0,
    details: (p) => `${p.clues.filter(Boolean).length} islands`,
    clashes: stripsClashes,
    why: {
      straight: () => "Shading this cell would bend a strip (or make one wider), so it's unshaded.",
      count: (shaded) => (shaded ? "The numbers add up to as many cells as are already unshaded, so the rest, this one included, are shaded."
        : "The numbers leave room for only as many shaded cells as there are already, so the rest, this one included, are unshaded."),
      complete: () => "An island next to this cell already has as many cells as its number, so this cell is shaded.",
      join: () => "Unshading this cell would join two islands with numbers, or make an island bigger than its number, so it's shaded.",
      exit: () => "An island next to this cell still has to grow (or reach a number), and this cell is its only way out, so it's unshaded.",
      reach: () => "No numbered island can reach this cell with the cells its number allows, so it's shaded.",
      // (naming the finished strip it follows from, which is picked out in purple)
      lengths: (shaded, { about } = {}) => `This strip is as long as the finished strip${about?.length ? " picked out" : ""} at its corner, and strips touching at a corner must differ in length, so it carries on here, and this cell is shaded.`,
      probe: PROBE,
    },
    broken: {
      straight: "a strip would bend",
      count: "there would be more shaded or unshaded cells than the numbers allow",
      complete: "an island would have two numbers, or be bigger than its number",
      exit: "an island would be walled in before it reached its number",
      reach: "a cell marked unshaded couldn't be reached by any island",
      lengths: "two strips of the same length would touch at a corner",
    },
  },
  tapa: {
    name: "Runs",
    rules: "Runs (similar to Tapa): shade and unshade cells so that each clue lists the lengths of the runs of shaded cells in the eight cells around it, in any order. Clue cells are unshaded, the shaded cells must all be joined up, and no 2 × 2 block can be shaded.",
    generate: (n, difficulty) => ({ difficulty, ...generateTapa(n, difficulty) }),
    puzzle: (p) => tapaPuzzle(p.n, p.clues),
    valid: (p) => validGrid(p, "clues") && p.clues.every((k) => k === null || (Array.isArray(k) && k.length && k.every(Number.isInteger))),
    // (the clues, which are unshaded from the start)
    label: (p, c) => (p.clues[c] ? clueText(p.clues[c]) : ""),
    fixed: (p, c) => !!p.clues[c],
    details: (p) => `${p.clues.filter(Boolean).length} clues, ${p.solution.filter((v) => v === SHADED).length} cells to shade`,
    clashes: tapaClashes,
    why: {
      block: () => "The three other cells in a 2 × 2 block with this one are shaded, so it's unshaded.",
      // (naming the clue it follows from, which is outlined)
      ring: (shaded, { about } = {}, broken, p) => {
        const clue = about && p ? `the ${clueText(p.clues[about[0]])} (outlined)` : "a clue nearby";
        return shaded ? `Every way of shading the cells around ${clue} to match it shades this cell, so it's shaded.`
          : `No way of shading the cells around ${clue} to match it shades this cell, so it's unshaded.`;
      },
      joined: () => "The shaded cells must all be joined up, and some can only join the rest through this cell, so it's shaded.",
      probe: PROBE,
    },
    broken: {
      block: "a 2 × 2 block would be shaded",
      ring: "the cells around a clue couldn't match it",
      joined: "the shaded cells would be cut apart",
    },
  },
  kurotto: {
    name: "Clusters",
    rules: "Clusters (similar to Kurotto): shade and unshade cells so that each number gives the total size of the groups of shaded cells (clusters) touching its sides. Numbered cells are unshaded, and nothing else limits the shading.",
    generate: (n, difficulty) => ({ difficulty, ...generateKurotto(n, difficulty) }),
    puzzle: (p) => kurottoPuzzle(p.n, p.clues),
    valid: (p) => validGrid(p, "clues") && p.clues.every(Number.isInteger),
    // (the numbers, which are unshaded from the start; -1 for none, as 0 is a number here)
    label: (p, c) => (p.clues[c] >= 0 ? String(p.clues[c]) : ""),
    fixed: (p, c) => p.clues[c] >= 0,
    details: (p) => `${p.clues.filter((k) => k >= 0).length} numbers, ${p.solution.filter((v) => v === SHADED).length} cells to shade`,
    clashes: kurottoClashes,
    why: {
      // (naming the number it follows from, which is outlined)
      over: (shaded, { about } = {}, broken, p) => {
        const k = about && p ? p.clues[about[0]] : null;
        return k === null ? "Shading this cell would make the clusters beside a number add up to more than it, so it's unshaded."
          : `Shading this cell would make the clusters beside the ${k} (outlined) add up to more than ${k}, so it's unshaded.`;
      },
      under: (shaded, { about } = {}, broken, p) => {
        const k = about && p ? p.clues[about[0]] : null;
        return k === null ? "A number needs every cell its clusters could still grow into, so they're all shaded, this one included."
          : `The ${k} (outlined) needs every cell its clusters could still grow into, so they're all shaded, this one included.`;
      },
      needed: (shaded, { about } = {}, broken, p) => {
        const k = about && p ? p.clues[about[0]] : null;
        return k === null ? "Leaving this cell unshaded would cut a number off from enough cells for its clusters, so it's shaded."
          : `Leaving this cell unshaded would cut the ${k} (outlined) off from enough cells to make ${k}, so it's shaded.`;
      },
      probe: PROBE,
    },
    broken: {
      over: "a number's clusters would add up to too many",
      under: "a number's clusters couldn't add up to enough",
      needed: "a number's clusters couldn't add up to enough",
    },
  },
  duplicates: {
    name: "Duplicates",
    rules: "Duplicates (similar to Hitori): shade and unshade cells so that no number is unshaded twice in a row or column. Shaded cells can't be side by side, and the unshaded cells must all be joined up.",
    generate: (n, difficulty) => ({ difficulty, ...generateDuplicates(n, difficulty) }),
    puzzle: (p) => duplicatesPuzzle(p.n, p.numbers),
    valid: (p) => validGrid(p, "numbers"),
    label: (p, c) => p.numbers[c],
    fixed: () => false,
    details: (p) => `${p.solution.filter((v) => v === SHADED).length} cells to shade`,
    clashes: duplicatesClashes,
    why: {
      unique: () => "This cell's number is the only one of its kind in its row and column, so it's never shaded.",
      beside: () => "A cell next to this one is shaded, and shaded cells can't be side by side, so it's unshaded.",
      twin: () => "The same number is already unshaded in this cell's row or column, so it's shaded.",
      between: () => "This cell is between two of the same number. One of them has to be shaded, and its neighbours can't be, so this cell is unshaded.",
      pair: () => "Two of this number are side by side in this cell's row or column, and one of them stays unshaded, so this one is shaded.",
      joined: () => "The unshaded cells must all be joined up, and some can only join the rest through this cell, so it's unshaded.",
      probe: PROBE,
    },
    broken: {
      beside: "two shaded cells would be side by side",
      twin: "a number would be unshaded twice in a row or column",
      joined: "the unshaded cells would be cut apart",
    },
  },
  rooms: {
    name: "Rooms",
    rules: "Rooms (similar to Heyawake): shade and unshade cells so that each room with a number has that many shaded cells. Shaded cells can't be side by side, the unshaded cells must all be joined up, and no straight line of unshaded cells can cross more than one room's edge.",
    generate: (n, difficulty) => ({ difficulty, ...generateRooms(n, difficulty) }),
    puzzle: (p) => roomsPuzzle(p.n, p.rooms, p.clues),
    valid: (p) => validGrid(p, "rooms") && Array.isArray(p.clues) && p.rooms.every((r) => Number.isInteger(r) && r >= 0 && r < p.clues.length),
    // (each numbered room's number, in its top left cell)
    label: (p, c) => {
      const room = p.rooms[c];
      return p.clues[room] >= 0 && roomCorners(p.rooms)[room] === c ? String(p.clues[room]) : "";
    },
    fixed: () => false,
    walls: (p) => p.rooms,
    details: (p) => `${p.clues.length} rooms, ${p.clues.filter((x) => x >= 0).length} numbered, ${p.solution.filter((v) => v === SHADED).length} cells to shade`,
    clashes: roomsClashes,
    why: {
      beside: () => "A cell next to this one is shaded, and shaded cells can't be side by side, so it's unshaded.",
      // (naming the room, or the line, it follows from, which is picked out in purple: for count and span only with the
      // answer, as it would give the answer away)
      count: (shaded, { about } = {}, broken, p) => {
        if (!about || !p) {
          return shaded ? "This room still needs as many shaded cells as it has cells left, so they're all shaded, this one included."
            : "This room already has as many shaded cells as its number, so the rest, this one included, are unshaded.";
        }
        const k = p.clues[p.rooms[about[0]]];
        return shaded ? `The room picked out still needs as many shaded cells as it has cells left (its number is ${k}), so they're all shaded, this one included.`
          : k === 0 ? "The room picked out has a 0, so none of its cells, this one included, are shaded."
          : `The room picked out already has its ${k} shaded ${k === 1 ? "cell" : "cells"}, so the rest, this one included, are unshaded.`;
      },
      span: (shaded, { about } = {}) => (about?.length ? "Unshading this cell would join the unshaded cells picked out into a straight line crossing two room edges, so it's shaded."
        : "Unshading this cell would make a straight line of unshaded cells cross two room edges, so it's shaded."),
      fit: (shaded, { about } = {}, broken, p) => {
        if (!about || !p) {
          return shaded ? "Every way this room's shaded cells can fit, with none side by side, shades this cell, so it's shaded."
            : "No way this room's shaded cells can fit, with none side by side, shades this cell, so it's unshaded.";
        }
        const k = p.clues[p.rooms[about[0]]];
        return `${shaded ? "Every" : "No"} way the room picked out can have its ${k} shaded ${k === 1 ? "cell" : "cells"}, with none side by side, shades this cell, so it's ${shaded ? "shaded" : "unshaded"}.`;
      },
      joined: () => "The unshaded cells must all be joined up, and some can only join the rest through this cell, so it's unshaded.",
      probe: PROBE,
    },
    // (rules whose cells it follows from are only picked out with the answer)
    late: ["count", "span"],
    broken: {
      beside: "two shaded cells would be side by side",
      count: "a room would have more or fewer shaded cells than its number",
      span: "a straight line of unshaded cells would cross two room edges",
      fit: "a room's shaded cells couldn't fit without some side by side",
      joined: "the unshaded cells would be cut apart",
    },
  },
  lookout: {
    name: "Lookout",
    rules: "Lookout (similar to Kuromasu): shade and unshade cells so that each number counts the unshaded cells it can see along its row and column, itself included, up to the nearest shaded cell or the edge. Numbered cells are unshaded, shaded cells can't be side by side, and the unshaded cells must all be joined up.",
    // (the rules instead, for a puzzle with chess pieces)
    chessRules: "Lookout with chess pieces (similar to Kuromasu): shade and unshade cells so that each number counts the unshaded cells its piece can see. A rook ♜, bishop ♝ or queen ♛ sees along its lines up to the nearest shaded cell or the edge, itself included; a king ♚ or knight ♞ sees just the cells it attacks. Numbered cells are unshaded, shaded cells can't be side by side, and the unshaded cells must all be joined up.",
    // (a checkbox for numbers with chess pieces: the setting, and whether a puzzle has them)
    option: { key: "chess", label: "Chess pieces", title: "Give each number a chess piece, which says how it looks: a rook along its row and column, a bishop along its diagonals, a queen both ways, a king around it, and a knight a knight's move away", has: (p) => Boolean(p.pieces), words: ["with chess pieces", "without chess pieces"] },
    generate: (n, difficulty, { chess = false } = {}) => ({ difficulty, ...generateLookout(n, difficulty, { chess }) }),
    puzzle: (p) => lookoutPuzzle(p.n, p.clues, p.pieces),
    valid: (p) => validGrid(p, "clues") && (p.pieces === undefined || (Array.isArray(p.pieces) && p.pieces.length === p.n ** 2 && p.pieces.every((k, c) => (p.clues[c] ? LOOKOUT_PIECES.includes(k) : !k)))),
    // (the numbers, which are unshaded from the start, each with its piece if it has one)
    label: (p, c) => p.clues[c] || "",
    piece: (p, c) => (p.pieces?.[c] ? glyph(p.pieces[c]) : ""),
    fixed: (p, c) => p.clues[c] > 0,
    details: (p) => `${p.clues.filter(Boolean).length} numbers, ${p.solution.filter((v) => v === SHADED).length} cells to shade`,
    clashes: lookoutClashes,
    why: {
      beside: () => "A cell next to this one is shaded, and shaded cells can't be side by side, so it's unshaded.",
      // (naming the number it follows from, which is outlined)
      stop: (shaded, { about } = {}, broken, p) => `If this cell were unshaded, ${lookoutNumber(p, about)} would see too many cells, so it's shaded.`,
      far: (shaded, { about } = {}, broken, p) => (leaper(p, about)
        ? `Even if all the other cells it attacks that aren't shaded were unshaded, ${lookoutNumber(p, about)} would see too few cells without this one, so it's unshaded.`
        : `Even seeing as far as it can the other ways, ${lookoutNumber(p, about)} has to see this far along this line, so this cell is unshaded.`),
      joined: () => "The unshaded cells must all be joined up, and some can only join the rest through this cell, so it's unshaded.",
      probe: PROBE,
    },
    broken: {
      beside: "two shaded cells would be side by side",
      stop: "a number would see too many cells",
      far: "a number couldn't see enough cells",
      joined: "the unshaded cells would be cut apart",
    },
  },
};
