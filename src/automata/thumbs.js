// Thumbnails for the attempts lists: a small square canvas showing cells.

export const THUMB = 36; // CSS pixels across

// A canvas showing the live cells (an array of [x, y]) in the box { minX, maxX, minY, maxY } (by default, the
// box around them), fitted and centred, with cells at most maxCell pixels across. Where several cells share a
// pixel, it's shaded by how many of them are alive.
export function thumbnail(points, { box = null, maxCell = 6 } = {}) {
  const ratio = window.devicePixelRatio || 1;
  const size = Math.round(THUMB * ratio);
  const canvas = document.createElement("canvas");
  canvas.className = "thumb";
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size, size);
  if (!box) {
    if (!points.length) return canvas;
    box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    for (const [x, y] of points) {
      box.minX = Math.min(box.minX, x);
      box.maxX = Math.max(box.maxX, x);
      box.minY = Math.min(box.minY, y);
      box.maxY = Math.max(box.maxY, y);
    }
  }
  const across = box.maxX - box.minX + 1;
  const down = box.maxY - box.minY + 1;
  const s = Math.min(size / across, size / down, maxCell * ratio); // device pixels a cell
  const ox = (size - across * s) / 2 - box.minX * s;
  const oy = (size - down * s) / 2 - box.minY * s;
  if (s >= 1) {
    ctx.fillStyle = "#000";
    for (const [x, y] of points) {
      const left = Math.round(ox + x * s);
      const top = Math.round(oy + y * s);
      ctx.fillRect(left, top, Math.round(ox + (x + 1) * s) - left, Math.round(oy + (y + 1) * s) - top);
    }
  } else {
    const counts = new Float32Array(size * size);
    for (const [x, y] of points) {
      const px = Math.min(size - 1, Math.floor(ox + x * s));
      const py = Math.min(size - 1, Math.floor(oy + y * s));
      if (px >= 0 && py >= 0) counts[py * size + px] += s * s; // the share of the pixel's cells
    }
    const image = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < counts.length; i++) {
      if (!counts[i]) continue;
      const shade = Math.round(255 * (1 - Math.min(1, 0.3 + 0.7 * Math.sqrt(Math.min(1, counts[i])))));
      image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = shade;
    }
    ctx.putImageData(image, 0, 0);
  }
  return canvas;
}

// A random number generator seeded by a string (so a random start row looks the same each time it's shown).
export function seeded(text) {
  let h = 1779033703;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 3432918353);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
