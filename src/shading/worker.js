// Web Worker that makes puzzles, so the page doesn't stop while one is made: given { id, kind, n, difficulty, options },
// it posts back { id, puzzle } (see kinds.js).

import { KINDS } from "./kinds.js";

self.onmessage = ({ data: { id, kind, n, difficulty, options } }) => {
  self.postMessage({ id, puzzle: KINDS[kind].generate(n, difficulty, options) });
};
