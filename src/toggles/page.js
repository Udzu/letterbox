import { PRESETS, prepare, press, randomBoard, solve } from "./toggles.js";

const $ = (id) => document.getElementById(id);
const OFF = "#3a3f4b";
const COLOURS = ["#ffd23f", "#ff8a3d", "#ff5277", "#b77bff", "#4fc3ff"]; // states 1, 2, ... (up to 6 states)
const MAX_STATES = COLOURS.length + 1;
const SETTINGS = "toggles-settings";

// ---- settings

const DEFAULTS = { rows: 5, cols: 5, states: 2, wrap: false, offsets: PRESETS.plus.offsets };

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS));
    const s = { ...DEFAULTS, ...saved };
    const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
    s.rows = int(s.rows, 2, 12, 5);
    s.cols = int(s.cols, 2, 12, 5);
    s.states = int(s.states, 2, MAX_STATES, 2);
    s.wrap = s.wrap === true;
    const offsets = Array.isArray(s.offsets) ? s.offsets.filter((o) => Array.isArray(o) && (o.length === 2 || o.length === 3)
      && o.every((v) => Number.isInteger(v)) && Math.abs(o[0]) <= 2 && Math.abs(o[1]) <= 2 && (o[2] ?? 1) >= 1 && (o[2] ?? 1) < MAX_STATES) : [];
    s.offsets = offsets.length ? offsets : DEFAULTS.offsets;
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}
let settings = loadSettings();
const saveSettings = () => { try { localStorage.setItem(SETTINGS, JSON.stringify(settings)); } catch {} };

const key = ([dr, dc]) => `${dr},${dc}`;
// a pattern cell's steps as set (kept when fewer states make them count as fewer), and as they count
const stepsOf = (offsets, k) => offsets.find((o) => key(o) === k)?.[2] ?? (offsets.some((o) => key(o) === k) ? 1 : 0);
const counted = (steps) => steps % settings.states;
const fullKey = ([dr, dc, steps = 1]) => `${dr},${dc},${steps}`;
const samePattern = (a, b) => a.length === b.length && a.every((o) => b.some((p) => fullKey(p) === fullKey(o)));
const presetOf = (offsets) => Object.keys(PRESETS).find((name) => samePattern(PRESETS[name].offsets, offsets)) ?? "custom";

// ---- the game

let game; // { system, start, cells, moves, fewest, history, future, hint }

function newGame() {
  const system = prepare({ rows: settings.rows, cols: settings.cols, states: settings.states, wrap: settings.wrap, offsets: settings.offsets });
  const start = randomBoard(system) ?? new Array(system.n).fill(0);
  game = { settings: { ...settings }, system, start, cells: start, moves: 0, fewest: solve(system, start), history: [], future: [], hint: null };
  showNext();
  if (!start.some(Boolean)) $("next").textContent = "With these settings no press changes anything (the pattern cancels itself out), so there's no puzzle.";
  buildBoard();
  render();
}

const solved = () => game.cells.every((v) => v === 0);

function update(cells, moves) {
  game.history.push({ cells: game.cells, moves: game.moves });
  game.future = [];
  game.cells = cells;
  game.moves = moves;
  game.hint = null;
  render();
}

function pressLight(index) {
  if (solved()) return;
  update(press(game.cells, game.system.effect, index, game.system.states), game.moves + 1);
}

function step(from, to) {
  if (!from.length) return;
  to.push({ cells: game.cells, moves: game.moves });
  ({ cells: game.cells, moves: game.moves } = from.pop());
  game.hint = null;
  render();
}

// ---- drawing

let lights = [];

function buildBoard() {
  const { rows, cols } = game.system;
  const board = $("board");
  board.style.setProperty("--rows", rows);
  board.style.setProperty("--cols", cols);
  board.replaceChildren();
  lights = game.cells.map((_, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "light";
    b.addEventListener("click", () => pressLight(i));
    b.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") showAffected(i); });
    b.addEventListener("pointerleave", () => showAffected(null));
    board.append(b);
    return b;
  });
  sizeLights();
}

// the lights' size, for their text and glow
function sizeLights() {
  const light = lights[0];
  if (light) $("board").style.setProperty("--size", `${light.getBoundingClientRect().width}px`);
}
new ResizeObserver(sizeLights).observe($("board"));

function showAffected(index) {
  const affected = new Set(index === null || solved() ? [] : game.system.effect[index]);
  lights.forEach((b, i) => b.classList.toggle("affected", affected.has(i)));
}

function render() {
  const { states, rows, cols } = game.system;
  const solution = $("show-solution").checked && !solved() ? solve(game.system, game.cells) : null;
  game.cells.forEach((v, i) => {
    const b = lights[i];
    const colour = v ? COLOURS[v - 1] : OFF;
    b.style.setProperty("--colour", colour);
    b.style.setProperty("--glow", `${colour}99`);
    b.classList.toggle("on", v > 0);
    b.classList.toggle("hint", game.hint === i);
    const times = solution?.presses[i] ?? 0;
    b.replaceChildren(states > 2 && v ? String(v) : "");
    if (times) {
      const mark = document.createElement("span");
      mark.className = "mark";
      mark.textContent = times > 1 ? `●${times}` : "●";
      b.append(mark);
    }
    const r = Math.floor(i / cols) + 1, c = (i % cols) + 1;
    b.setAttribute("aria-label", `Row ${r}, column ${c}: ${v ? (states > 2 ? `state ${v}` : "on") : "off"}${times ? `, press ${times > 1 ? `${times} times` : "once"}` : ""}`);
  });
  const done = solved();
  $("board").classList.toggle("solved", done);
  if (done) showAffected(null);

  const { fewest } = game;
  $("status").textContent = `Moves: ${game.moves}` + (!fewest ? "" : fewest.exact ? ` · Fewest possible: ${fewest.moves}` : ` · Fewest found: ${fewest.moves}`);
  const message = $("message");
  message.className = done ? "solved" : "";
  if (done) {
    const best = !fewest ? "." : fewest.exact ? (game.moves <= fewest.moves ? ", the fewest possible!" : ".") : game.moves < fewest.moves ? ", fewer than the page found!" : ".";
    message.textContent = game.moves ? `Solved in ${game.moves} move${game.moves === 1 ? "" : "s"}${best}` : "";
  } else if (game.hint !== null || solution) {
    const left = solution ?? game.hintSolution;
    const more = `${left.moves} more press${left.moves === 1 ? "" : "es"}${left.exact ? " at fewest" : " (maybe fewer)"}`;
    message.textContent = game.hint !== null ? `Press the light outlined in purple (${more}).` : `${more[0].toUpperCase()}${more.slice(1)}.`;
  } else {
    message.textContent = "";
  }
  $("undo").disabled = !game.history.length;
  $("redo").disabled = !game.future.length;
  $("restart").disabled = game.cells === game.start;
  $("hint").disabled = done;
  $("board").setAttribute("aria-label", `${rows} by ${cols} board`);
}

// ---- controls

for (let k = 2; k <= MAX_STATES; k++) $("states").append(new Option(k === 2 ? "2 (on, off)" : String(k), k));
for (const [name, { name: label }] of Object.entries(PRESETS)) $("preset").append(new Option(label, name));
$("preset").append(new Option("Custom", "custom"));

function showSettings() {
  $("rows").value = settings.rows;
  $("cols").value = settings.cols;
  $("states").value = settings.states;
  $("wrap").checked = settings.wrap;
  $("preset").value = presetOf(settings.offsets);
  [...$("pattern").children].forEach((b) => {
    const steps = counted(stepsOf(settings.offsets, b.dataset.offset));
    b.classList.toggle("on", steps > 0);
    b.setAttribute("aria-pressed", steps > 0);
    b.textContent = settings.states > 2 && steps ? steps : "";
    b.style.background = steps ? COLOURS[steps - 1] : ""; // (the colour of a light that many states on)
    b.title = settings.states > 2 ? `${steps ? `Moves a light ${steps} step${steps === 1 ? "" : "s"} on` : "Changes nothing"} (click for ${steps + 1 < settings.states ? steps + 1 : "none"})` : "";
  });
}

// how the settings differ from the current puzzle's: New puzzle in blue, and a line saying what the next one will be
function showNext() {
  const was = game.settings;
  const next = [];
  if (settings.rows !== was.rows || settings.cols !== was.cols) next.push(`${settings.rows}×${settings.cols}`);
  if (settings.states !== was.states) next.push(`${settings.states} states`);
  if (settings.wrap !== was.wrap) next.push(settings.wrap ? "wrapping round" : "not wrapping round");
  if (!samePattern(settings.offsets, was.offsets)) {
    const preset = presetOf(settings.offsets);
    next.push(preset === "custom" ? "your own press pattern" : `the ${PRESETS[preset].name} pattern`);
  }
  $("new").classList.toggle("changed", next.length > 0);
  $("next").textContent = next.length ? `Next puzzle: ${next.join(", ")}. Click New puzzle to start it.` : "";
}

// changed settings start a new puzzle if this one is untouched, and otherwise apply to the next one
function settingsChanged() {
  saveSettings();
  showSettings();
  if (!game.history.length) newGame();
  else showNext();
}

for (const id of ["rows", "cols"]) {
  $(id).addEventListener("change", () => {
    const v = Math.round(Number($(id).value));
    if (!Number.isFinite(v)) return showSettings();
    settings[id] = Math.min(12, Math.max(2, v));
    settingsChanged();
  });
}
$("states").addEventListener("change", () => { settings.states = Number($("states").value); settingsChanged(); });
$("wrap").addEventListener("change", () => { settings.wrap = $("wrap").checked; settingsChanged(); });
$("preset").addEventListener("change", () => {
  const preset = PRESETS[$("preset").value];
  if (!preset) return showSettings(); // (Custom: edit the pattern itself)
  settings.offsets = preset.offsets;
  settingsChanged();
});

for (let dr = -2; dr <= 2; dr++) {
  for (let dc = -2; dc <= 2; dc++) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.offset = key([dr, dc]);
    if (!dr && !dc) b.classList.add("centre");
    b.setAttribute("aria-label", !dr && !dc ? "The pressed light" : `${Math.abs(dr) ? `${Math.abs(dr)} ${dr < 0 ? "up" : "down"}` : ""} ${Math.abs(dc) ? `${Math.abs(dc)} ${dc < 0 ? "left" : "right"}` : ""}`.trim());
    // each click moves the cell one step more, then back to none
    b.addEventListener("click", () => {
      const k = key([dr, dc]);
      const steps = (counted(stepsOf(settings.offsets, k)) + 1) % settings.states;
      const others = settings.offsets.filter((o) => key(o) !== k);
      if (!steps && !others.some((o) => counted(o[2] ?? 1))) {
        $("next").textContent = "A press has to change at least one light.";
        return;
      }
      settings.offsets = steps ? [...others, steps === 1 ? [dr, dc] : [dr, dc, steps]] : others;
      settingsChanged();
    });
    $("pattern").append(b);
  }
}

$("new").addEventListener("click", newGame);
$("undo").addEventListener("click", () => step(game.history, game.future));
$("redo").addEventListener("click", () => step(game.future, game.history));
$("restart").addEventListener("click", () => update(game.start, 0));
$("show-solution").addEventListener("change", render);
$("hint").addEventListener("click", () => {
  const solution = solve(game.system, game.cells);
  if (!solution) return;
  // the first light to press in reading order, or the next one after the light hinted last
  const order = solution.presses.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
  game.hint = order.find((i) => i > (game.hint ?? -1)) ?? order[0];
  game.hintSolution = solution;
  render();
});
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.target.matches("input, select, textarea")) return;
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) step(game.history, game.future);
  else if (k === "y" || (k === "z" && e.shiftKey)) step(game.future, game.history);
  else return;
  e.preventDefault();
});

showSettings();
newGame();
