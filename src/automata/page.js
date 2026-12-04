import { EXAMPLES, MAX_CELLS, MAX_GENERATIONS, NEIGHBOURHOODS, complement, isRule, mirror, pathData, rowText, run, startRow } from "./elementary.js";
import { THUMB, seeded, thumbnail } from "./thumbs.js";

const STORAGE_KEY = "automata-attempts";
const CURRENT_KEY = "automata-current"; // what was last drawn, to show again next time

const $ = (id) => document.getElementById(id);
const nameBox = $("name");
const ruleBox = $("rule");
const startBox = $("start");
const edgesBox = $("edges");
const widthBox = $("width");
const generationsBox = $("generations");
const tilesBox = $("tiles");
const message = $("message");
const rowEditor = $("row-editor");
const rowScroll = $("row-scroll");
const rowStrip = $("row-strip");
const canvas = $("canvas");
const attemptsList = $("attempts");

const storage = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch (e) {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  },
};

function say(text, error = false) {
  message.textContent = text;
  message.classList.toggle("error", error);
}

const wholeNumber = (box) => (box.value.trim() === "" ? NaN : Number(box.value));
const currentRule = () => wholeNumber(ruleBox);

// ---- the rule: the number and the tiles, kept in step

const tiles = NEIGHBOURHOODS.map((cells, i) => {
  const bit = 7 - i;
  const tile = document.createElement("button");
  tile.type = "button";
  tile.className = "tile";
  tile.innerHTML = `<span class="cells">${cells.map((c) => `<span class="cell${c ? " on" : ""}"></span>`).join("")}</span>
    <span class="cell output"></span><span class="bit">${1 << bit}</span>`;
  tile.addEventListener("click", () => {
    const rule = isRule(currentRule()) ? currentRule() : 0;
    setRule(rule ^ (1 << bit));
  });
  tilesBox.appendChild(tile);
  return { tile, bit, cells };
});

function showRule() {
  const rule = currentRule();
  const valid = isRule(rule);
  for (const { tile, bit, cells } of tiles) {
    const on = valid && (rule >> bit) & 1;
    tile.querySelector(".output").classList.toggle("on", !!on);
    tile.title = `${cells.join("")} makes ${on ? "on" : "off"} (click to change)`;
    tile.ariaLabel = `${cells.join("")} makes ${on ? "on" : "off"}`;
  }
  const equivalents = $("equivalents");
  equivalents.innerHTML = "";
  if (!valid) return;
  const others = [[mirror(rule), "mirrored"], [complement(rule), "in negative"], [mirror(complement(rule)), "mirrored in negative"]];
  if (others.every(([r]) => r === rule)) {
    equivalents.textContent = "Its own mirror image and negative.";
    return;
  }
  equivalents.append("The same as ");
  others.forEach(([r, how], i) => {
    if (i) equivalents.append(i === others.length - 1 ? " and " : ", ");
    if (r === rule) equivalents.append(`itself ${how}`);
    else {
      const link = document.createElement("button");
      link.type = "button";
      link.textContent = `rule ${r}`;
      link.title = `Show rule ${r}`;
      link.addEventListener("click", () => setRule(r));
      equivalents.append(link, ` ${how}`);
    }
  });
  equivalents.append(".");
}

// change the rule (renaming the drawing if it was named after the old rule) and redraw
function setRule(rule) {
  const old = nameBox.value.trim();
  if (old === "" || /^Rule \d+$/.test(old)) nameBox.value = `Rule ${rule}`;
  ruleBox.value = rule;
  showRule();
  draw({ keepRow: true });
}

// ---- the form as a whole

function readForm() {
  const form = {
    name: nameBox.value.trim(),
    rule: currentRule(),
    start: startBox.value,
    width: wholeNumber(widthBox),
    generations: wholeNumber(generationsBox),
    wrap: edgesBox.value === "wrap",
  };
  if (form.start === "custom" && startCells) form.cells = rowText(startCells);
  return form;
}

function fillForm(automaton) {
  nameBox.value = automaton.name ?? "";
  ruleBox.value = isRule(automaton.rule) ? automaton.rule : 30;
  startBox.value = ["one", "random", "custom"].includes(automaton.start) ? automaton.start : "one";
  edgesBox.value = automaton.wrap === false ? "dead" : "wrap";
  widthBox.value = automaton.width ?? 201;
  generationsBox.value = automaton.generations ?? 100;
  startCells = null;
  customCells = automaton.cells ?? "";
  showRule();
}

// ---- drawing

let startCells = null; // the start row as last drawn, kept when only the rule changes
let customCells = ""; // the drawn start row, as saved (0s and 1s, trimmed)
let rows = null; // every generation, as last drawn
let layout = null; // { cssCell } as last drawn, for clicks and the SVG

function draw({ keepRow = false } = {}) {
  const form = readForm();
  const errors = [];
  if (!isRule(form.rule)) errors.push("The rule should be a whole number from 0 to 255.");
  if (!Number.isInteger(form.width) || form.width < 1 || form.width > MAX_CELLS) errors.push(`The width should be a whole number from 1 to ${MAX_CELLS.toLocaleString()}.`);
  if (!Number.isInteger(form.generations) || form.generations < 0 || form.generations > MAX_GENERATIONS) errors.push(`The generations should be a whole number from 0 to ${MAX_GENERATIONS.toLocaleString()}.`);
  if (errors.length) {
    say(errors.join(" "), true);
    return;
  }
  // a new start row, unless only the rule changed (so a random row stays the same while trying rules)
  if (!keepRow || !startCells || startCells.length !== form.width) {
    if (form.start === "custom" && startCells && startCells.length !== form.width) customCells = rowText(startCells);
    startCells = startRow(form.start, form.width, { cells: customCells });
  }
  if (form.start === "custom") form.cells = rowText(startCells);
  storage.set(CURRENT_KEY, form);
  rows = run(startCells, form.rule, form.generations, form.wrap);
  showStrip();
  render();
  const on = rows[rows.length - 1].reduce((sum, c) => sum + c, 0);
  say(`${form.generations.toLocaleString()} generation${form.generations === 1 ? "" : "s"}; ${on.toLocaleString()} of ${form.width.toLocaleString()} cells on at the end.`);
  highlightCurrent();
}

// Size the canvas to fit its box (and the window's height), with whole device pixels per cell where
// there's room for at least one, and draw the rows.
function render() {
  layout = null;
  if (!rows) return;
  const columns = rows[0].length;
  const ratio = window.devicePixelRatio || 1;
  const room = canvas.parentElement.clientWidth - 2; // inside the border
  if (room <= 0) return; // (on the hidden tab)
  const height = Math.max(200, window.innerHeight - 34 - (rowEditor.hidden ? 0 : rowEditor.offsetHeight + 10));
  const cssCell = Math.min(room / columns, height / rows.length);
  const cell = cssCell * ratio >= 1 ? Math.floor(cssCell * ratio) : null; // device pixels per cell
  canvas.width = cell ? columns * cell : Math.max(1, Math.round(columns * cssCell * ratio));
  canvas.height = cell ? rows.length * cell : Math.max(1, Math.round(rows.length * cssCell * ratio));
  canvas.style.width = `${canvas.width / ratio}px`;
  canvas.style.height = `${canvas.height / ratio}px`;
  canvas.style.imageRendering = cell ? "pixelated" : "auto";
  layout = { cssCell: canvas.width / ratio / columns };

  // one pixel per cell, then scaled up (or smoothly down, when the cells are smaller than a pixel)
  const image = new ImageData(columns, rows.length);
  rows.forEach((row, y) => {
    for (let x = 0; x < columns; x++) {
      const i = (y * columns + x) * 4;
      const value = row[x] ? 0 : 255;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
  });
  const pixels = document.createElement("canvas");
  pixels.width = columns;
  pixels.height = rows.length;
  pixels.getContext("2d").putImageData(image, 0, 0);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = !cell;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(pixels, 0, 0, canvas.width, canvas.height);
}

let resizeTimer = null;
let lastSize = "";
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const size = `${canvas.parentElement.clientWidth}×${window.innerHeight}`;
    if (size === lastSize) return;
    lastSize = size;
    showStrip();
    render();
  }, 150);
});

// ---- the start row editor, always shown: big cells to click, or drag across with a mouse or pen (which makes the start drawn)

const STRIP_CELL = 16; // CSS pixels, as in the styles

// Show the editor with the current start row (centred when it's new or resized).
function showStrip() {
  rowEditor.hidden = !startCells;
  if (rowEditor.hidden) return;
  const resized = rowStrip.children.length !== startCells.length;
  if (resized) {
    rowStrip.innerHTML = "";
    for (let x = 0; x < startCells.length; x++) rowStrip.appendChild(document.createElement("span"));
    rowStrip.children[Math.floor(startCells.length / 2)].className = "middle";
  }
  [...rowStrip.children].forEach((span, x) => span.classList.toggle("on", !!startCells[x]));
  // a scrollbar that takes no room is drawn over the cells: make room for it below them
  const scrolls = rowStrip.scrollWidth > rowScroll.clientWidth;
  const takesRoom = rowScroll.offsetHeight - rowScroll.clientHeight > 0;
  rowScroll.classList.toggle("overlay", scrolls && !takesRoom);
  if (resized) rowScroll.scrollLeft = (rowStrip.scrollWidth - rowScroll.clientWidth) / 2;
}

let redrawPending = false;

// set cells from..to (either way round) to value, then redraw (once per frame while dragging)
function setCells(from, to, value) {
  startBox.value = "custom"; // (starting from the row shown, e.g. a random one)
  const [a, b] = [Math.max(0, Math.min(from, to)), Math.min(startCells.length - 1, Math.max(from, to))];
  for (let x = a; x <= b; x++) {
    startCells[x] = value;
    rowStrip.children[x]?.classList.toggle("on", !!value);
  }
  customCells = rowText(startCells);
  if (redrawPending) return;
  redrawPending = true;
  requestAnimationFrame(() => {
    redrawPending = false;
    draw({ keepRow: true });
  });
}

const stripCell = (event) => Math.floor((event.clientX - rowStrip.getBoundingClientRect().left) / STRIP_CELL);
let painting = null; // { value, last } while a mouse or pen drags across the row
let lastPointer = "";

rowStrip.addEventListener("pointerdown", (event) => {
  lastPointer = event.pointerType;
  // on touch screens, a tap flips a cell and a drag scrolls the row (see the click handler)
  if (event.pointerType === "touch" || event.button !== 0) return;
  const x = stripCell(event);
  if (x < 0 || x >= startCells.length) return;
  event.preventDefault();
  rowStrip.setPointerCapture(event.pointerId);
  painting = { value: startCells[x] ? 0 : 1, last: x };
  setCells(x, x, painting.value);
});

rowStrip.addEventListener("pointermove", (event) => {
  if (!painting) return;
  const x = stripCell(event);
  if (x === painting.last) return;
  setCells(painting.last, x, painting.value); // filling any cells skipped by a fast drag
  painting.last = x;
});

for (const type of ["pointerup", "pointercancel"]) rowStrip.addEventListener(type, () => (painting = null));

rowStrip.addEventListener("click", (event) => {
  if (lastPointer !== "touch") return;
  const x = stripCell(event);
  if (x >= 0 && x < startCells.length) setCells(x, x, startCells[x] ? 0 : 1);
});

$("clear-row").addEventListener("click", () => setCells(0, startCells.length - 1, 0));

function save(blob, extension) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${nameBox.value.trim() || "automaton"}.${extension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

$("download").addEventListener("click", () => {
  if (rows) canvas.toBlob((blob) => save(blob, "png"));
});

// the same picture as the canvas, at its size in CSS pixels
$("download-svg").addEventListener("click", () => {
  if (!rows || !layout) return;
  const width = rows[0].length;
  const height = rows.length;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${+(width * layout.cssCell).toFixed(2)}" height="${+(height * layout.cssCell).toFixed(2)}" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges">`,
    `<rect width="100%" height="100%" fill="#fff"/>`,
    `<path fill="#000" d="${pathData(rows)}"/>`,
    `</svg>\n`,
  ];
  save(new Blob([svg.join("\n")], { type: "image/svg+xml" }), "svg");
});

// ---- attempts, saved in the browser's local storage where available; starts with the examples

let attempts = storage.get(STORAGE_KEY);
if (!Array.isArray(attempts)) attempts = structuredClone(EXAMPLES);

const STARTS = { one: "one cell", random: "random start", custom: "drawn start" };
const summary = (a) =>
  [`rule ${a.rule}`, STARTS[a.start] ?? a.start, `${a.width} wide`, `${a.generations} generations`, a.wrap === false ? "edges off" : "edges wrap"].join(" · ");

function highlightCurrent() {
  const name = nameBox.value.trim();
  [...attemptsList.children].forEach((li, i) => li.classList.toggle("current", attempts[i]?.name === name));
}

// the top middle of an attempt's picture, a cell to a pixel (a random start row is the same each time)
function attemptThumb(a) {
  const width = Number.isInteger(a.width) && a.width >= 1 && a.width <= MAX_CELLS ? a.width : 201;
  const generations = Math.min(THUMB - 1, Number.isInteger(a.generations) && a.generations >= 0 ? a.generations : 100);
  if (!isRule(a.rule)) return thumbnail([]);
  const rows = run(startRow(a.start, width, { cells: a.cells ?? "", random: seeded(`${a.name} ${a.rule}`) }), a.rule, generations, a.wrap !== false);
  const left = Math.floor(width / 2) - THUMB / 2;
  const points = [];
  rows.forEach((row, y) => row.forEach((on, x) => on && x >= left && x < left + THUMB && points.push([x - left, y])));
  return thumbnail(points, { box: { minX: 0, maxX: THUMB - 1, minY: 0, maxY: THUMB - 1 }, maxCell: 1 });
}

function renderAttempts() {
  attemptsList.innerHTML = "";
  attempts.forEach((attempt, i) => {
    const li = document.createElement("li");
    const thumb = attemptThumb(attempt);
    thumb.addEventListener("click", () => {
      fillForm(attempt);
      draw();
    });
    const text = document.createElement("span");
    text.className = "text";
    text.textContent = attempt.name;
    const detail = document.createElement("span");
    detail.className = "summary";
    detail.textContent = summary(attempt);
    text.appendChild(detail);
    text.addEventListener("click", () => {
      fillForm(attempt);
      draw();
    });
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
    li.append(thumb, text, remove);
    attemptsList.appendChild(li);
  });
  highlightCurrent();
}

// saving under an existing name replaces that attempt
$("save").addEventListener("click", () => {
  const form = readForm();
  if (!form.name) {
    say("Give it a name to save it.", true);
    nameBox.focus();
    return;
  }
  if (!isRule(form.rule) || !Number.isInteger(form.width) || !Number.isInteger(form.generations)) {
    draw(); // to show what's wrong
    return;
  }
  const i = attempts.findIndex((a) => a.name === form.name);
  if (i === -1) attempts.push(form);
  else attempts[i] = form;
  storage.set(STORAGE_KEY, attempts);
  renderAttempts();
  say(i === -1 ? `Saved ${form.name}.` : `Updated ${form.name}.`);
});

$("examples").addEventListener("click", () => {
  const names = new Set(attempts.map((a) => a.name));
  const missing = EXAMPLES.filter((e) => !names.has(e.name));
  if (!missing.length) return say("The examples are all in the list already.");
  attempts.push(...structuredClone(missing));
  storage.set(STORAGE_KEY, attempts);
  renderAttempts();
});

$("clear").addEventListener("click", () => {
  if (attempts.length === 0 || !confirm("Clear all attempts?")) return;
  attempts = [];
  storage.set(STORAGE_KEY, attempts);
  renderAttempts();
});

// ---- wiring

$("draw").addEventListener("click", () => draw());
$("random-rule").addEventListener("click", () => setRule(Math.floor(Math.random() * 256)));
ruleBox.addEventListener("input", () => {
  showRule();
  if (isRule(currentRule())) setRule(currentRule());
});
startBox.addEventListener("change", () => {
  if (startBox.value === "custom" && startCells) customCells = rowText(startCells); // start drawing from the current row
  draw();
});
edgesBox.addEventListener("change", () => draw({ keepRow: true }));
widthBox.addEventListener("change", () => draw());
generationsBox.addEventListener("change", () => draw({ keepRow: true }));
nameBox.addEventListener("input", highlightCurrent);
$("controls").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.target.tagName !== "INPUT") return;
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) $("save").click();
  else draw();
});

// on showing this tab, size the drawing and the start row editor (which can't be measured while hidden)
window.addEventListener("automata-tab", (event) => {
  if (event.detail !== "1d") return;
  lastSize = `${canvas.parentElement.clientWidth}×${window.innerHeight}`;
  showStrip();
  render();
  rowScroll.scrollLeft = (rowStrip.scrollWidth - rowScroll.clientWidth) / 2;
});

renderAttempts();
fillForm(storage.get(CURRENT_KEY) || attempts[0] || EXAMPLES[0]);
lastSize = `${canvas.parentElement.clientWidth}×${window.innerHeight}`;
draw();
