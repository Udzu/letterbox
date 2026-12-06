// The 2D tab: Life-like automata on a board that can be zoomed, moved and drawn on.
import { thumbnail } from "./thumbs.js";
import { EXAMPLES, MAX_BOARD, RULES, boardOrigin, bounds, centre, fitCells, formatRule, key, keyX, keyY, onBoard, orient, parsePattern, parseRule, randomCells, step, toRLE } from "./life.js";

const STORAGE_KEY = "life-attempts";
const CURRENT_KEY = "life-current"; // the board as last edited or stopped, to show again next time
const MIN_SCALE = 1 / 64; // CSS pixels per cell
const MAX_SCALE = 64;
const GRID_SCALE = 6; // from this many pixels per cell, cells are drawn inside the grid lines (below, over them)
const GRID_FADE = [3, 8]; // the grid lines fade in between these many pixels per cell
const TENS_SCALE = 1; // a line every 10 cells from this many pixels per cell, up to GRID_SCALE
const HUNDREDS_SCALE = 0.1; // a line every 100 cells from this many pixels per cell, up to TENS_SCALE
const RANDOM_MAX = 256; // the most cells across that Random fills
// the speeds on the slider, in generations a second (0: as fast as possible), each about 1.5 times the last
const SPEEDS = [1, 1.5, 2, 3, 5, 7, 10, 15, 20, 30, 50, 70, 100, 150, 200, 300, 500, 700, 1000, 0];

const $ = (id) => document.getElementById(id);
const nameBox = $("l-name");
const ruleBox = $("l-rule");
const presetBox = $("l-preset");
const boardBox = $("l-board");
const widthBox = $("l-width");
const heightBox = $("l-height");
const speedBox = $("l-speed");
const playButton = $("l-play");
const status = $("l-status");
const message = $("l-message");
const canvas = $("l-canvas");
const drawing = $("l-drawing");
const attemptsList = $("l-attempts");

const storage = {
  get(k) {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch (e) {
      return null;
    }
  },
  set(k, value) {
    try {
      localStorage.setItem(k, JSON.stringify(value));
    } catch (e) {}
  },
};

function say(text, error = false) {
  message.textContent = text;
  message.classList.toggle("error", error);
}

// ---- state

let rule = parseRule("B3/S23");
let board = null; // null (unbounded) or { width, height, wrap } (bounded, wrapped or with dead edges)
let cells = new Set();
let start = new Set(); // the pattern as last edited, for Reset
let generation = 0;
let running = false;
let view = { x: 0, y: 0, scale: 16 }; // the cell position at the middle of the canvas, and CSS pixels per cell

const count = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

// the generation, the number of live cells and the size of the box around them, and while playing, how many
// generations a second it's managing (in orange if that's short of the speed set)
let samples = []; // while playing: [time, generation] over the last second or so
// the afterglow (if on): the cells that died in each of the last few generations, as [{ gen, keys }], oldest
// first, drawn fading out (not saved); on a busy board, only the latest generations, up to TRAIL_MAX cells in all
const trail = [];
const TRAIL_MAX = 200000;
let trailCells = 0; // (in all of trail's generations)
let steps = 0; // generations stepped, ever (gen above counts these, as edits set the generation back to 0)
function clearTrail() {
  trail.length = 0;
  trailCells = 0;
}
// forget what's older than the afterglow's length, or more than it can draw quickly
function trimTrail(length = glowLength()) {
  while (trail.length && (!length || trail[0].gen <= steps - length || trailCells > TRAIL_MAX)) trailCells -= trail.shift().keys.length;
}
// The afterglow's colour for a strength (0, the board, to 1, as dark as a live cell): a blue as light as the grey
// that far from white to black (matched in OKLab lightness), as [r, g, b].
const GLOW_HUE = 275; // (degrees in OKLCH: a violet blue)
const GLOW_CHROMA = 0.12; // (the most, where it fits in sRGB)
const glowCache = new Map();
function glowRGB(strength) {
  const id = Math.round(strength * 1000);
  if (glowCache.has(id)) return glowCache.get(id);
  const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const fromLinear = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const L = Math.cbrt(toLinear(1 - strength)); // (a grey's OKLab lightness)
  const h = (GLOW_HUE * Math.PI) / 180;
  let rgb;
  // (less colourful until it fits: very light and very dark blues can't be very colourful)
  for (let C = GLOW_CHROMA; ; C -= 0.005) {
    const [a, b] = [Math.max(0, C) * Math.cos(h), Math.max(0, C) * Math.sin(h)];
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const linear = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (C <= 0 || linear.every((c) => c >= -1e-4 && c <= 1 + 1e-4)) {
      rgb = linear.map((c) => Math.round(255 * fromLinear(Math.min(1, Math.max(0, c)))));
      break;
    }
  }
  glowCache.set(id, rgb);
  return rgb;
}
const GLOW_LENGTHS = [0, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64]; // (the afterglow slider's steps: 0 is off)
const glowLength = () => GLOW_LENGTHS[$("l-glow").value];
function rate() {
  if (!running || samples.length < 2) return null;
  const [t0, g0] = samples[0];
  const [t1, g1] = samples.at(-1);
  return t1 - t0 >= 250 ? ((g1 - g0) * 1000) / (t1 - t0) : null;
}
// (each part kept on one line, so the status only wraps between them, after a ·; and the rate in a fixed width,
// so it doesn't move the rest about as it changes)
function showStatus() {
  const box = bounds(cells);
  const parts = [`Generation ${generation.toLocaleString()}`, count(cells.size, "live cell")];
  if (box) parts.push(`${(box.maxX - box.minX + 1).toLocaleString()} × ${(box.maxY - box.minY + 1).toLocaleString()}`);
  const hz = rate();
  const target = SPEEDS[speedBox.value];
  for (const el of [status, $("l-full-status")]) {
    const spans = parts.map((text) => Object.assign(document.createElement("span"), { textContent: text, className: "part" }));
    if (hz !== null) {
      const behind = target > 0 && hz < target * 0.9;
      const shown = hz < 10 ? hz.toFixed(1) : Math.round(hz).toLocaleString();
      spans.push(Object.assign(document.createElement("span"), {
        textContent: `${shown} Hz`,
        className: behind ? "part rate behind" : "part rate",
        title: target ? `Generations a second: ${behind ? "short of" : "keeping up with"} the speed set, ${target.toLocaleString()} a second` : "Generations a second, as fast as it can go",
      }));
    }
    el.replaceChildren(...spans.flatMap((span, i) => (i ? ["\u00a0· ", span] : [span])));
  }
  status.title = box ? "The generation, the number of live cells, and the width and height of the area they cover" : "";
}

// the board as saved (in local storage and the attempts)
const snapshot = () => ({ name: nameBox.value.trim(), rule: formatRule(rule), rle: toRLE(cells, formatRule(rule)), board });

// after the cells are changed by hand (drawn, cleared, filled, loaded): that's the new start
function edited() {
  start = new Set(cells);
  generation = 0;
  showStatus();
  storage.set(CURRENT_KEY, snapshot());
  render();
}

// ---- the rule: the rulestring, the named rules and the grid of toggles, kept in step

presetBox.innerHTML = `<option value="" disabled>other rule</option>` + RULES.map(([name, r]) => `<option value="${r}">${name}</option>`).join("");

const toggles = { born: [], survive: [] };
for (const row of ["born", "survive"]) {
  const tr = document.querySelector(`#l-grid tr[data-row="${row}"]`);
  for (let n = 0; n <= 8; n++) {
    const td = document.createElement("td");
    const button = document.createElement("button");
    button.type = "button";
    button.title = `${row === "born" ? "Born" : "Survives"} with ${count(n, "neighbour")}`;
    button.addEventListener("click", () => {
      const next = { born: [...rule.born], survive: [...rule.survive] };
      next[row][n] = !next[row][n];
      setRule(next);
    });
    td.appendChild(button);
    tr.appendChild(td);
    toggles[row].push(button);
  }
}

function setRule(next, { fromBox = false } = {}) {
  rule = next;
  const text = formatRule(rule);
  if (!fromBox) ruleBox.value = text;
  presetBox.value = RULES.some(([, r]) => r === text) ? text : "";
  for (const row of ["born", "survive"]) toggles[row].forEach((button, n) => (button.ariaPressed = String(rule[row][n])));
  checkRule();
}

// rules with B0 can't run on an unbounded board (every empty cell would be born)
function checkRule() {
  if (rule.born[0] && !board) {
    say("Rules with B0 need a bounded board, as every empty cell around the pattern would be born.", true);
    return false;
  }
  if (message.classList.contains("error")) say("");
  return true;
}

ruleBox.addEventListener("input", () => {
  const parsed = parseRule(ruleBox.value);
  if (parsed) setRule(parsed, { fromBox: true });
  else say("Write the rule as B, the Born numbers, then S, the Survives numbers, e.g. B3/S23.", true);
});
ruleBox.addEventListener("change", () => {
  if (parseRule(ruleBox.value)) ruleBox.value = formatRule(rule);
});
presetBox.addEventListener("change", () => setRule(parseRule(presetBox.value)));

// ---- the board: unbounded, or bounded with wrapped or dead edges

function readBoard() {
  if (boardBox.value === "unbounded") return null;
  const size = (box) => {
    const n = Number(box.value);
    return Number.isInteger(n) && n >= 3 && n <= MAX_BOARD ? n : null;
  };
  const [width, height] = [size(widthBox), size(heightBox)];
  if (!width || !height) {
    say(`The board's width and height should be whole numbers from 3 to ${MAX_BOARD.toLocaleString()}.`, true);
    return undefined;
  }
  return { width, height, wrap: boardBox.value === "wrap" };
}

function setBoard(next) {
  board = next;
  boardBox.value = !board ? "unbounded" : board.wrap ? "wrap" : "dead";
  $("l-size").hidden = !board;
  if (board) {
    widthBox.value = board.width;
    heightBox.value = board.height;
    cells = fitCells(cells, board);
    start = fitCells(start, board);
  }
  checkRule();
}

// a note saying how many of the cells are beyond a bounded board's edges (so are wrapped round or cut off)
function beyondNote(pattern, onto = board) {
  if (!onto) return "";
  let beyond = 0;
  for (const k of pattern) if (!onBoard(keyX(k), keyY(k), onto)) beyond++;
  if (!beyond) return "";
  const they = beyond === 1 ? "it was" : "they were";
  return ` ${count(beyond, "cell")} ${beyond === 1 ? "was" : "were"} beyond the board's edges, so ${they} ${onto.wrap ? "wrapped round" : "cut off"}.`;
}

function boardChanged() {
  const next = readBoard();
  if (next === undefined) return;
  const note = beyondNote(cells, next).trim();
  setBoard(next);
  clearTrail();
  if (board && checkRule()) say(note);
  edited();
  fit();
}
boardBox.addEventListener("change", boardChanged);
widthBox.addEventListener("change", boardChanged);
heightBox.addEventListener("change", boardChanged);

// ---- running

function advance() {
  const next = step(cells, rule, board);
  generation++;
  steps++;
  // stop when nothing changes any more
  const still = next.size === cells.size && [...next].every((k) => cells.has(k));
  const length = glowLength();
  if (length) {
    const keys = [];
    for (const k of cells) if (!next.has(k)) keys.push(k);
    trail.push({ gen: steps, keys });
    trailCells += keys.length;
    trimTrail(length);
  }
  cells = next;
  if (running && (still || !cells.size)) {
    stop();
    say(cells.size ? `The pattern stopped changing at generation ${(generation - 1).toLocaleString()}.` : `Every cell had died by generation ${generation.toLocaleString()}.`);
  }
}

let lastTime = 0;
let owed = 0; // generations due, at the chosen speed

function frame(time) {
  if (!running) return;
  const speed = SPEEDS[speedBox.value];
  const begin = performance.now();
  if (speed === 0) {
    do advance();
    while (running && performance.now() - begin < 12);
  } else {
    owed += (Math.min(250, time - lastTime) / 1000) * speed;
    while (running && owed >= 1) {
      advance();
      owed--;
      if (performance.now() - begin > 30) owed = 0; // too slow for this speed: go as fast as possible
    }
  }
  lastTime = time;
  const now = performance.now();
  samples.push([now, generation]);
  while (samples.length > 2 && now - samples[0][0] > 1000) samples.shift();
  showStatus();
  render();
  if (running) requestAnimationFrame(frame);
}

function play() {
  if (!checkRule()) return;
  if (!cells.size) return say("Draw or load a pattern first.", true);
  running = true;
  playButton.textContent = $("l-full-play").textContent = "Stop";
  say("");
  lastTime = performance.now();
  samples = [[lastTime, generation]];
  owed = 1; // a step straight away
  requestAnimationFrame(frame);
}

function stop() {
  running = false;
  playButton.textContent = $("l-full-play").textContent = "Play";
  showStatus(); // (without the rate)
  storage.set(CURRENT_KEY, snapshot());
}

const playOrStop = () => (running ? stop() : play());
function stepOnce() {
  if (!checkRule()) return;
  if (running) stop();
  advance();
  showStatus();
  render();
}
playButton.addEventListener("click", playOrStop);
$("l-step").addEventListener("click", stepOnce);
$("l-full-play").addEventListener("click", playOrStop);
$("l-full-step").addEventListener("click", stepOnce);
$("l-reset").addEventListener("click", () => {
  if (running) stop();
  cells = new Set(start);
  generation = 0;
  clearTrail();
  showStatus();
  render();
});
function showSpeed() {
  const speed = SPEEDS[speedBox.value];
  $("l-speed-label").textContent = speed ? `${speed.toLocaleString()} a second` : "fastest";
  speedBox.ariaValueText = $("l-speed-label").textContent;
  $("l-full-speed").value = speedBox.value;
  $("l-full-speed").ariaValueText = $("l-full-speed").title = `Speed: ${$("l-speed-label").textContent}, slower ([) or faster (])`;
  owed = Math.min(owed, 1);
  if (running) samples = [[performance.now(), generation]]; // (the rate starts again at the new speed)
}
speedBox.addEventListener("input", showSpeed);
// (turning the afterglow off forgets the trail; turning it on starts one from the next generation)
function showGlow() {
  const length = glowLength();
  $("l-glow-label").textContent = $("l-glow").ariaValueText = length ? count(length, "generation") : "off";
  $("l-full-glow").value = $("l-glow").value;
  $("l-full-glow").ariaValueText = $("l-glow-label").textContent;
  $("l-full-glow").title = `Afterglow: ${$("l-glow-label").textContent}, shorter ({) or longer (})`;
}
$("l-glow").addEventListener("input", () => {
  showGlow();
  render();
});
$("l-full-glow").addEventListener("input", () => {
  $("l-glow").value = $("l-full-glow").value;
  showGlow();
  render();
});
showGlow();
$("l-full-speed").addEventListener("input", () => {
  speedBox.value = $("l-full-speed").value;
  showSpeed();
});
showSpeed();

// [ and ] for slower and faster, and { and } for a shorter or longer afterglow, on the 2D tab
document.addEventListener("keydown", (event) => {
  if (canvas.offsetParent === null || event.ctrlKey || event.metaKey || event.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
  if (event.key === "[" || event.key === "]") {
    event.preventDefault();
    speedBox.value = Number(speedBox.value) + (event.key === "]" ? 1 : -1);
    showSpeed();
  } else if (event.key === "{" || event.key === "}") {
    event.preventDefault();
    $("l-glow").value = Number($("l-glow").value) + (event.key === "}" ? 1 : -1);
    showGlow();
    render();
  }
});

// ---- drawing the board

function canvasSize() {
  const width = canvas.parentElement.clientWidth;
  // (in full screen, all the height below the toolbar)
  const full = drawing.classList.contains("full");
  const height = full ? Math.max(120, Math.floor(drawing.getBoundingClientRect().bottom - canvas.parentElement.getBoundingClientRect().top - parseFloat(getComputedStyle(drawing).paddingBottom)))
    : Math.max(240, Math.min(Math.round(width * 0.85), window.innerHeight - 110));
  return { width, height, wrap: boardBox.value === "wrap" };
}

function render() {
  const { width, height } = canvasSize();
  if (width <= 0) return; // (on the hidden tab)
  const ratio = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.height = `${height}px`;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const s = view.scale * ratio; // device pixels per cell
  const ox = canvas.width / 2 - view.x * s; // device position of cell 0's left edge
  const oy = canvas.height / 2 - view.y * s;

  // the background: grey beyond the edges of a bounded board
  ctx.fillStyle = board ? "#e4e4e4" : "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let area = { left: 0, top: 0, right: canvas.width, bottom: canvas.height };
  if (board) {
    const [x0, y0] = boardOrigin(board);
    area = {
      left: Math.max(0, Math.round(ox + x0 * s)),
      top: Math.max(0, Math.round(oy + y0 * s)),
      right: Math.min(canvas.width, Math.round(ox + (x0 + board.width) * s)),
      bottom: Math.min(canvas.height, Math.round(oy + (y0 + board.height) * s)),
    };
    ctx.fillStyle = "#fff";
    ctx.fillRect(area.left, area.top, Math.max(0, area.right - area.left), Math.max(0, area.bottom - area.top));
  }

  // grid lines (one device pixel wide), every `every` cells, in a grey `strength` of the way from white to #d0d0d0
  const lines = (every, strength) => {
    const grey = Math.round(255 - 47 * strength);
    ctx.fillStyle = `rgb(${grey}, ${grey}, ${grey})`;
    const gap = every * s;
    for (let x = Math.ceil((area.left - ox) / gap) * every; ox + x * s <= area.right; x += every) ctx.fillRect(Math.round(ox + x * s), area.top, 1, area.bottom - area.top);
    for (let y = Math.ceil((area.top - oy) / gap) * every; oy + y * s <= area.bottom; y += every) ctx.fillRect(area.left, Math.round(oy + y * s), area.right - area.left, 1);
  };
  const fade = Math.min(1, Math.max(0, (view.scale - GRID_FADE[0]) / (GRID_FADE[1] - GRID_FADE[0])));
  if (fade > 0) lines(1, 0.6 * fade); // every cell, fading in as the cells get bigger
  // every 10 cells, a little darker, while the cells are drawn over the lines (too small to draw on)
  if (view.scale >= TENS_SCALE && view.scale < GRID_SCALE) lines(10, 0.6 + 0.4 * fade);
  // and every 100 cells when even those would be too close together
  if (view.scale >= HUNDREDS_SCALE && view.scale < TENS_SCALE) lines(100, 0.6);

  // the afterglow: the cells that died lately, by how many generations ago (0, this one, to length - 1), forgetting older ones
  const length = glowLength();
  trimTrail(length);
  // (how strongly a cell that died at g glows: fading evenly from live to the board, as if the cells alive were one
  // more of the steps, so 1 generation is 50%, 2 are 67% and 33%; but starting no darker than 70%, to stand apart
  // from the live cells)
  const darkest = Math.min(0.7, length / (length + 1));
  const glow = (g) => (darkest * (length - (steps - g))) / length;
  const glowColour = (g) => `rgb(${glowRGB(glow(g)).join(", ")})`;

  if (s >= 1) {
    const inset = view.scale >= GRID_SCALE ? 1 : 0;
    const square = (k) => {
      const left = Math.round(ox + keyX(k) * s);
      const top = Math.round(oy + keyY(k) * s);
      if (left >= canvas.width || top >= canvas.height || left + s < 0 || top + s < 0) return;
      ctx.fillRect(left + inset, top + inset, Math.round(ox + (keyX(k) + 1) * s) - left - inset, Math.round(oy + (keyY(k) + 1) * s) - top - inset);
    };
    // (the oldest first, so that the latest death of a cell shows, and the live cells over them)
    for (const { gen, keys } of trail) {
      ctx.fillStyle = glowColour(gen);
      for (const k of keys) square(k);
    }
    // each cell a square (inside the grid lines when the cells are big enough to draw on, otherwise over them)
    ctx.fillStyle = "#000";
    for (const k of cells) square(k);
  } else {
    // several cells to a pixel: any pixel with a live cell is dark, and darker the more of its cells are alive
    const [w, h] = [canvas.width, canvas.height];
    const counts = new Uint32Array(w * h);
    for (const k of cells) {
      const px = Math.floor(ox + keyX(k) * s);
      const py = Math.floor(oy + keyY(k) * s);
      if (px >= 0 && py >= 0 && px < w && py < h) counts[py * w + px]++;
    }
    // (and any pixel without, in the afterglow's colour if one of its cells died lately, as for the latest: glows
    // holds 1 + its index in trail)
    const glows = trail.length ? new Uint8Array(w * h) : null;
    const colours = trail.map(({ gen }) => [...glowRGB(glow(gen)), 255]);
    trail.forEach(({ keys }, t) => {
      for (const k of keys) {
        const px = Math.floor(ox + keyX(k) * s);
        const py = Math.floor(oy + keyY(k) * s);
        if (px >= 0 && py >= 0 && px < w && py < h) glows[py * w + px] = t + 1; // (the latest, as oldest first)
      }
    });
    const image = new ImageData(w, h);
    const share = s * s; // the share of a pixel's cells that one cell is
    for (let i = 0; i < counts.length; i++) {
      if (counts[i]) image.data[i * 4 + 3] = Math.round(150 + 105 * Math.sqrt(Math.min(1, counts[i] * share)));
      else if (glows?.[i]) image.data.set(colours[glows[i] - 1], i * 4);
    }
    const layer = document.createElement("canvas");
    layer.width = w;
    layer.height = h;
    layer.getContext("2d").putImageData(image, 0, 0);
    ctx.drawImage(layer, 0, 0);
  }

  // the pattern being placed, in blue
  if (placing) {
    ctx.fillStyle = "rgba(0, 110, 230, 0.55)";
    const inset = view.scale >= GRID_SCALE ? 1 : 0;
    const size = Math.max(1, s);
    for (const k of placing.cells) {
      const [x, y] = [keyX(k) + placing.at[0], keyY(k) + placing.at[1]];
      const left = Math.round(ox + x * s);
      const top = Math.round(oy + y * s);
      if (left >= canvas.width || top >= canvas.height || left + size < 0 || top + size < 0) continue;
      ctx.fillRect(left + inset, top + inset, Math.max(1, Math.round(ox + (x + 1) * s) - left - inset), Math.max(1, Math.round(oy + (y + 1) * s) - top - inset));
    }
  }

  const z = view.scale;
  $("l-zoom-level").textContent = z >= 1 ? `${+z.toFixed(z < 10 ? 1 : 0)} px a cell` : `${+(1 / z).toFixed(1)} cells a px`;
}

// ---- zooming and moving

const clampScale = (scale) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

// the position (in cells) under a point on the canvas (in CSS pixels from its top left)
function cellPosition(px, py) {
  const { width, height } = canvasSize();
  return [view.x + (px - width / 2) / view.scale, view.y + (py - height / 2) / view.scale];
}

// zoom by a factor, keeping the position under (px, py) where it is
function zoomAt(px, py, factor) {
  const [cx, cy] = cellPosition(px, py);
  view.scale = clampScale(view.scale * factor);
  const { width, height } = canvasSize();
  view.x = cx - (px - width / 2) / view.scale;
  view.y = cy - (py - height / 2) / view.scale;
  render();
}

// show the whole pattern, or the whole of a bounded board
let fitPending = false; // (fitting on the hidden tab waits until it's shown)
function fit() {
  const { width, height } = canvasSize();
  fitPending = width <= 0;
  if (fitPending) return;
  let box = board ? null : bounds(cells);
  if (board) {
    const [x0, y0] = boardOrigin(board);
    box = { minX: x0, maxX: x0 + board.width - 1, minY: y0, maxY: y0 + board.height - 1 };
  }
  if (!box) {
    view = { x: 0, y: 0, scale: 16 };
  } else {
    const across = box.maxX - box.minX + 1;
    const down = box.maxY - box.minY + 1;
    const margin = board ? 0 : 4;
    const scale = Math.min((width - 2) / (across + margin), (height - 2) / (down + margin));
    view = { x: (box.minX + box.maxX + 1) / 2, y: (box.minY + box.maxY + 1) / 2, scale: clampScale(Math.min(scale, 32)) };
  }
  render();
}

$("l-zoom-in").addEventListener("click", () => {
  const { width, height } = canvasSize();
  zoomAt(width / 2, height / 2, 2);
});
$("l-zoom-out").addEventListener("click", () => {
  const { width, height } = canvasSize();
  zoomAt(width / 2, height / 2, 1 / 2);
});
$("l-fit").addEventListener("click", fit);

canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const box = canvas.getBoundingClientRect();
  const lines = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? 800 : 1;
  zoomAt(event.clientX - box.left, event.clientY - box.top, Math.exp(-event.deltaY * lines * 0.002));
}, { passive: false });

canvas.addEventListener("contextmenu", (event) => event.preventDefault());

const mode = () => document.querySelector('input[name="l-mode"]:checked').value;
for (const radio of document.querySelectorAll('input[name="l-mode"]')) {
  radio.addEventListener("change", () => {
    canvas.classList.toggle("draw", mode() === "draw");
    canvas.classList.toggle("move", mode() === "move");
  });
}

// pointers: one draws (or moves, with the right or middle button, or in move mode); two pinch and move
const pointers = new Map(); // id → { x, y } in CSS pixels from the canvas's top left
let gesture = null;

const point = (event) => {
  const box = canvas.getBoundingClientRect();
  return { x: event.clientX - box.left - canvas.clientLeft, y: event.clientY - box.top - canvas.clientTop };
};

// set the cells on the line from (x1, y1) to (x2, y2), remembering what they were (to undo a stroke that
// turns out to be the start of a pinch)
function paintLine(x1, y1, x2, y2) {
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x1 + ((x2 - x1) * i) / (steps || 1));
    const y = Math.round(y1 + ((y2 - y1) * i) / (steps || 1));
    if (!onBoard(x, y, board)) continue;
    const k = key(x, y);
    if (!gesture.before.has(k)) gesture.before.set(k, cells.has(k));
    if (gesture.value) cells.add(k);
    else cells.delete(k);
  }
  render();
}

function endStroke() {
  if (gesture?.kind === "draw" && gesture.before.size) edited();
  gesture = null;
}

canvas.addEventListener("pointerdown", (event) => {
  canvas.setPointerCapture(event.pointerId);
  const p = point(event);
  pointers.set(event.pointerId, p);
  if (pointers.size === 2) {
    // a second finger: undo the stroke the first one started, and pinch
    if (gesture?.kind === "draw") {
      for (const [k, was] of gesture.before) was ? cells.add(k) : cells.delete(k);
      render();
    }
    const [a, b] = [...pointers.values()];
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    gesture = { kind: "pinch", distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, scale: view.scale, at: cellPosition(middle.x, middle.y) };
    return;
  }
  if (pointers.size > 2) return;
  event.preventDefault();
  if (event.button === 1 || event.button === 2 || mode() === "move") {
    gesture = { kind: "move", from: p, view: { ...view } };
    canvas.style.cursor = "grabbing";
    return;
  }
  if (event.button !== 0) return;
  const [cx, cy] = cellPosition(p.x, p.y).map(Math.floor);
  if (placing) {
    // a click places the pattern there; a finger drags it (and Place puts it down)
    if (event.pointerType === "touch") gesture = { kind: "carry", from: p, at: [...placing.at] };
    else {
      placing.at = [cx, cy];
      place();
    }
    return;
  }
  if (!onBoard(cx, cy, board)) return;
  gesture = { kind: "draw", value: !cells.has(key(cx, cy)), last: [cx, cy], before: new Map() };
  paintLine(cx, cy, cx, cy);
});

canvas.addEventListener("pointermove", (event) => {
  // the pattern being placed follows a mouse or pen
  if (placing && event.pointerType !== "touch" && !pointers.size) {
    const p = point(event);
    const at = cellPosition(p.x, p.y).map(Math.floor);
    if (at[0] !== placing.at[0] || at[1] !== placing.at[1]) {
      placing.at = at;
      render();
    }
    return;
  }
  if (!pointers.has(event.pointerId)) return;
  const p = point(event);
  pointers.set(event.pointerId, p);
  if (!gesture) return;
  if (gesture.kind === "pinch" && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const { width, height } = canvasSize();
    view.scale = clampScale((gesture.scale * Math.hypot(a.x - b.x, a.y - b.y)) / gesture.distance);
    view.x = gesture.at[0] - (middle.x - width / 2) / view.scale;
    view.y = gesture.at[1] - (middle.y - height / 2) / view.scale;
    render();
  } else if (gesture.kind === "move") {
    view.x = gesture.view.x - (p.x - gesture.from.x) / view.scale;
    view.y = gesture.view.y - (p.y - gesture.from.y) / view.scale;
    render();
  } else if (gesture.kind === "carry") {
    placing.at = [gesture.at[0] + Math.round((p.x - gesture.from.x) / view.scale), gesture.at[1] + Math.round((p.y - gesture.from.y) / view.scale)];
    render();
  } else if (gesture.kind === "draw") {
    const [cx, cy] = cellPosition(p.x, p.y).map(Math.floor);
    if (cx === gesture.last[0] && cy === gesture.last[1]) return;
    paintLine(gesture.last[0], gesture.last[1], cx, cy);
    gesture.last = [cx, cy];
  }
});

for (const type of ["pointerup", "pointercancel"]) {
  canvas.addEventListener(type, (event) => {
    pointers.delete(event.pointerId);
    canvas.style.cursor = "";
    if (pointers.size === 0) endStroke();
    else if (gesture?.kind === "pinch") gesture = null; // the other finger does nothing until it's lifted
  });
}

// ---- placing a pattern (from the attempts or the paste box) on the board, adding to its live cells

let placing = null; // { name, pattern, turns, flip, cells (as turned), at: [x, y] } while placing

function startPlacing(name, pattern) {
  placing = { name: name || "the pattern", pattern: centre(pattern), turns: 0, flip: false, at: [Math.floor(view.x), Math.floor(view.y)] };
  placing.cells = orient(placing.pattern);
  $("l-placing-name").textContent = placing.name;
  $("l-placing-hint").textContent = matchMedia("(pointer: coarse)").matches
    ? "Drag it into place, then press Place."
    : "Click to place it (as often as you like). R turns it and F flips it.";
  $("l-placing").hidden = false;
  canvas.classList.add("placing");
  say("");
  canvas.scrollIntoView({ block: "nearest", behavior: "smooth" });
  render();
}

function turn(turns, flip = false) {
  if (!placing) return;
  // a flip mirrors what's shown, so the turns so far go the other way
  if (flip) [placing.flip, placing.turns] = [!placing.flip, (4 - placing.turns) % 4];
  placing.turns = (placing.turns + turns) % 4;
  placing.cells = orient(placing.pattern, placing.turns, placing.flip);
  render();
}

function place() {
  const moved = new Set([...placing.cells].map((k) => key(keyX(k) + placing.at[0], keyY(k) + placing.at[1])));
  for (const k of fitCells(moved, board)) cells.add(k);
  edited();
  say(`Placed ${placing.name}.${beyondNote(moved)}`);
}

function stopPlacing() {
  placing = null;
  $("l-placing").hidden = true;
  canvas.classList.remove("placing");
  render();
}

$("l-rotate-left").addEventListener("click", () => turn(3));
$("l-rotate-right").addEventListener("click", () => turn(1));
$("l-flip").addEventListener("click", () => turn(0, true));
$("l-place").addEventListener("click", place);
$("l-done").addEventListener("click", stopPlacing);
document.addEventListener("keydown", (event) => {
  if (!placing || event.ctrlKey || event.metaKey || event.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
  if (event.key === "r" || event.key === "R") turn(event.shiftKey ? 3 : 1);
  else if (event.key === "f" || event.key === "F") turn(0, true);
  else if (event.key === "Escape") stopPlacing();
  else return;
  event.preventDefault();
});

// ---- full screen: the board and its toolbar fill the screen, where the browser allows it, or else the window

function setFull(on) {
  if (on === drawing.classList.contains("full")) return;
  drawing.classList.toggle("full", on);
  document.documentElement.classList.toggle("no-scroll", on); // (the page behind doesn't scroll)
  $("l-full").ariaPressed = String(on);
  $("l-full").title = on ? "Leave full screen (Esc)" : "Full screen (Esc to leave)";
  // (corners pointing out, or in to leave)
  $("l-full").querySelector("path").setAttribute("d", on ? "M5 1v4H1M11 1v4h4M15 11h-4v4M1 11h4v4" : "M1 5V1h4M11 1h4v4M15 11v4h-4M5 15H1v-4");
  if (on) drawing.requestFullscreen?.().catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  render();
}
$("l-full").addEventListener("click", () => setFull(!drawing.classList.contains("full")));
// (the toolbar's buttons don't keep the focus, so Space then plays or stops rather than pressing them again)
$("l-toolbar").addEventListener("click", (event) => event.target.closest("button")?.blur());
// (leaving the browser's full screen, as with Esc, leaves ours)
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement) setFull(false);
  else render();
});

// Space to play or stop, . to step, and Esc to leave full screen, on the 2D tab
document.addEventListener("keydown", (event) => {
  if (canvas.offsetParent === null || event.ctrlKey || event.metaKey || event.altKey || /^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY)$/.test(event.target.tagName)) return;
  if (event.key === " ") playOrStop();
  else if (event.key === ".") stepOnce();
  else if (event.key === "Escape" && !placing && drawing.classList.contains("full")) setFull(false);
  else return;
  event.preventDefault();
});

let resizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(render, 150);
});

window.addEventListener("automata-tab", (event) => {
  if (event.detail === "2d") fitPending ? fit() : render();
  else if (running) stop();
});

// ---- editing: clear, random, copy and paste

$("l-clear").addEventListener("click", () => {
  if (running) stop();
  cells = new Set();
  clearTrail();
  edited();
  say("");
});

// fill a bounded board, or the view of an unbounded one (up to RANDOM_MAX cells across)
$("l-random").addEventListener("click", () => {
  if (running) stop();
  clearTrail();
  const { width, height } = canvasSize();
  let [left, top] = cellPosition(0, 0).map(Math.floor);
  let [right, bottom] = cellPosition(width, height).map(Math.ceil);
  if (board) {
    const [x0, y0] = boardOrigin(board);
    cells = randomCells(x0, y0, board.width, board.height);
    edited();
    say(`Filled the board at random.`);
    return;
  }
  const cap = (a, b) => {
    const middle = Math.floor((a + b) / 2);
    return b - a > RANDOM_MAX ? [middle - RANDOM_MAX / 2, middle + RANDOM_MAX / 2] : [a, b];
  };
  [left, right] = cap(left, right);
  [top, bottom] = cap(top, bottom);
  cells = randomCells(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
  edited();
  say(`Filled ${(right - left).toLocaleString()} × ${(bottom - top).toLocaleString()} cells at random.`);
});

$("l-copy").addEventListener("click", async () => {
  const text = toRLE(cells, formatRule(rule));
  try {
    await navigator.clipboard.writeText(text);
    say(`Copied the pattern (${count(cells.size, "live cell")}) as RLE.`);
  } catch (e) {
    $("l-rle").value = text;
    $("l-paste").open = true;
    say("Couldn't copy, so the RLE is in the box below.");
  }
});

$("l-place-pasted").addEventListener("click", () => {
  const parsed = parsePattern($("l-rle").value);
  if (parsed.error) return say(parsed.error, true);
  startPlacing(parsed.name || "the pasted pattern", parsed.cells);
});

$("l-load").addEventListener("click", () => {
  const parsed = parsePattern($("l-rle").value);
  if (parsed.error) return say(parsed.error, true);
  if (running) stop();
  let note = "";
  if (parsed.rule) {
    const r = parseRule(parsed.rule);
    if (r) setRule(r);
    else note = ` Its rule, ${parsed.rule}, isn't a Life-like one, so the rule is unchanged.`;
  }
  nameBox.value = parsed.name ?? "";
  highlightCurrent();
  const pattern = centre(parsed.cells);
  note = beyondNote(pattern) + note;
  cells = fitCells(pattern, board);
  clearTrail();
  edited();
  fit();
  say(`Loaded ${count(cells.size, "live cell")}.${note}`, note.includes("isn't a Life-like"));
});

// ---- attempts, saved in the browser's local storage where available; starts with the examples

let attempts = storage.get(STORAGE_KEY);
if (!Array.isArray(attempts)) attempts = structuredClone(EXAMPLES);

function load(attempt) {
  if (running) stop();
  nameBox.value = attempt.name ?? "";
  setRule(parseRule(attempt.rule ?? "") ?? parseRule("B3/S23"));
  const b = attempt.board;
  setBoard(b && b.width >= 3 && b.height >= 3 && b.width <= MAX_BOARD && b.height <= MAX_BOARD ? { width: b.width, height: b.height, wrap: b.wrap !== false } : null);
  const parsed = parsePattern(attempt.rle ?? "");
  cells = parsed.cells ? centre(parsed.cells) : new Set();
  cells = fitCells(cells, board);
  clearTrail();
  edited();
  fit();
  highlightCurrent();
}

const summary = (a) => {
  const parsed = parsePattern(a.rle ?? "");
  return [a.rule, count(parsed.cells?.size ?? 0, "cell"), !a.board ? "unbounded" : `${a.board.width} × ${a.board.height}${a.board.wrap === false ? " with dead edges" : " wrapped"}`].join(" · ");
};

function highlightCurrent() {
  const name = nameBox.value.trim();
  [...attemptsList.children].forEach((li, i) => li.classList.toggle("current", attempts[i]?.name === name));
}

function renderAttempts() {
  attemptsList.innerHTML = "";
  attempts.forEach((attempt, i) => {
    const li = document.createElement("li");
    const parsed = parsePattern(attempt.rle ?? "");
    const thumb = thumbnail(parsed.cells ? [...parsed.cells].map((k) => [keyX(k), keyY(k)]) : []);
    thumb.addEventListener("click", () => load(attempt));
    const text = document.createElement("span");
    text.className = "text";
    text.textContent = attempt.name;
    const detail = document.createElement("span");
    detail.className = "summary";
    detail.textContent = summary(attempt);
    text.appendChild(detail);
    text.addEventListener("click", () => load(attempt));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove";
    remove.title = "Remove";
    remove.ariaLabel = `Remove ${attempt.name}`;
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      attempts.splice(i, 1);
      storage.set(STORAGE_KEY, attempts);
      renderAttempts();
    });
    const placeButton = document.createElement("button");
    placeButton.type = "button";
    placeButton.className = "place";
    placeButton.textContent = "Place";
    placeButton.title = "Add its pattern to the board, wherever you put it";
    placeButton.addEventListener("click", () => {
      const parsed = parsePattern(attempt.rle ?? "");
      if (parsed.error) say(parsed.error, true);
      else startPlacing(attempt.name, parsed.cells);
    });
    li.append(thumb, text, placeButton, remove);
    attemptsList.appendChild(li);
  });
  highlightCurrent();
}

// saving under an existing name replaces that attempt; it saves the board as it is now
$("l-save").addEventListener("click", () => {
  const saved = snapshot();
  if (!saved.name) {
    say("Give it a name to save it.", true);
    nameBox.focus();
    return;
  }
  const i = attempts.findIndex((a) => a.name === saved.name);
  if (i === -1) attempts.push(saved);
  else attempts[i] = saved;
  storage.set(STORAGE_KEY, attempts);
  renderAttempts();
  say(i === -1 ? `Saved ${saved.name}.` : `Updated ${saved.name}.`);
});

$("l-examples").addEventListener("click", () => {
  const names = new Set(attempts.map((a) => a.name));
  const missing = EXAMPLES.filter((e) => !names.has(e.name));
  if (!missing.length) return say("The examples are all in the list already.");
  attempts.push(...structuredClone(missing));
  storage.set(STORAGE_KEY, attempts);
  renderAttempts();
});

$("l-clear-list").addEventListener("click", () => {
  if (attempts.length === 0 || !confirm("Clear all attempts?")) return;
  attempts = [];
  storage.set(STORAGE_KEY, attempts);
  renderAttempts();
});

nameBox.addEventListener("input", highlightCurrent);
$("l-controls").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.target.tagName !== "INPUT") return;
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) $("l-save").click();
  else if (e.target === ruleBox) ruleBox.dispatchEvent(new Event("change"));
  else e.target.dispatchEvent(new Event("change"));
});

renderAttempts();
load(storage.get(CURRENT_KEY) || attempts[0] || EXAMPLES[0]);
