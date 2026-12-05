// Web Worker that makes puzzles, so the page doesn't stop while a big one is made: given { id, variant, settings },
// it posts back { id, puzzle } (the puzzle as stored; see variants.js).

import { VARIANTS } from "./variants.js";

self.onmessage = ({ data: { id, variant, settings } }) => {
  self.postMessage({ id, puzzle: VARIANTS[variant].generate(settings) });
};
