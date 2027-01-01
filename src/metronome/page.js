import { BOTTOMS, Clock, MAX_BPM, MAX_CROSS, MAX_SPLIT, MAX_SWING, MAX_TOP, MIN_BPM, MIN_CROSS, MIN_SWING, SILENT, TRIPLET_SWING, barNotes, beatSizes, beatStarts, canSplit, canSwing, defaultGroups, isMeter, levels, nextLevel, parseGroups, setAccent, tapTempo, tempoNote } from "./metronome.js";

const $ = (id) => document.getElementById(id);
const SETTINGS = "metronome-settings";
const PRESETS = ["2/4", "3/4", "4/4", "2/2", "6/8", "9/8", "12/8", "5/8", "7/8"];

// ---- settings

const DEFAULTS = { bpm: 120, meter: { top: 4, bottom: 4, groups: [1, 1, 1, 1] }, swing: MIN_SWING, subdivisions: true, volume: 70 };
const validBpm = (v) => Number.isInteger(v) && v >= MIN_BPM && v <= MAX_BPM;

function loadSettings() {
  const s = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS)) ?? {};
    if (validBpm(saved.bpm)) s.bpm = saved.bpm;
    if (isMeter(saved.meter)) s.meter = saved.meter;
    if (Number.isInteger(saved.swing) && saved.swing >= MIN_SWING && saved.swing <= MAX_SWING) s.swing = saved.swing;
    if (typeof saved.subdivisions === "boolean") s.subdivisions = saved.subdivisions;
    if (Number.isInteger(saved.volume) && saved.volume >= 0 && saved.volume <= 100) s.volume = saved.volume;
  } catch {}
  return s;
}
const settings = loadSettings();
const saveSettings = () => { try { localStorage.setItem(SETTINGS, JSON.stringify(settings)); } catch {} };

// ---- sound

// the clicks for quiet, medium and strong notes
const CLICKS = [{ hz: 800, gain: 0.3 }, { hz: 1100, gain: 0.6 }, { hz: 1650, gain: 0.9 }];
const CLICK_SECONDS = 0.04;
// and for the cross-rhythm, more like a woodblock: a lower note with an overtone that doesn't fit it
const CROSS_CLICKS = [{ hz: 430, gain: 0.2 }, { hz: 480, gain: 0.4 }, { hz: 560, gain: 0.55 }];
const OVERTONE = 2.42;

let audio = null; // { context, volume, clicks }, made on the first start (browsers only allow sound after a click)

function makeAudio() {
  const context = new AudioContext({ latencyHint: "interactive" });
  const volume = context.createGain();
  volume.gain.value = gainOf(settings.volume);
  volume.connect(context.destination);
  const makeClick = ({ hz, gain }, cross) => {
    const buffer = context.createBuffer(1, Math.ceil(CLICK_SECONDS * context.sampleRate), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / context.sampleRate;
      const wave = (f) => Math.sin(2 * Math.PI * f * t);
      // a short sine fading out, with a 1 ms fade in
      data[i] = gain * (cross ? 0.6 * wave(hz) + 0.4 * wave(hz * OVERTONE) : wave(hz)) * Math.exp(-t * 130) * Math.min(1, t * 1000);
    }
    return buffer;
  };
  const clicks = [CLICKS.map((c) => makeClick(c, false)), CROSS_CLICKS.map((c) => makeClick(c, true))]; // for each row
  return { context, volume, clicks };
}

const gainOf = (volume) => (volume / 100) ** 2; // (squared, as loudness isn't linear)

function playClick(note) {
  if (note.level === SILENT || (note.row === 0 && !note.beat && !settings.subdivisions)) return;
  const source = audio.context.createBufferSource();
  source.buffer = audio.clicks[note.row][note.level];
  source.connect(audio.volume);
  source.start(note.time);
  sources.add(source);
  source.onended = () => sources.delete(source);
}

// ---- running: a timer hands notes to the audio clock a little early, and each frame lights the note being heard

const TICK = 25; // ms between checks
const AHEAD = 0.1; // seconds of notes to schedule
const AHEAD_HIDDEN = 2.5; // the same in a background tab, where browsers slow timers to about one a second

let clock = null; // the Clock when running
let timer = null;
let queue = []; // scheduled notes not yet shown
let current = [null, null]; // the note being shown in each row
const sources = new Set(); // clicks scheduled or playing
let starting = false;

function schedule() {
  const now = audio.context.currentTime;
  for (const note of clock.take(now + (document.hidden ? AHEAD_HIDDEN : AHEAD), now)) {
    playClick(note);
    queue.push(note);
  }
}

async function start() {
  if (clock || starting) return;
  starting = true;
  $("message").textContent = "";
  try {
    audio ??= makeAudio();
    await audio.context.resume();
  } catch {
    $("message").textContent = "This browser couldn't start the sound.";
    return;
  } finally {
    starting = false;
  }
  clock = new Clock(settings.meter, settings.bpm, audio.context.currentTime + 0.06, settings.swing);
  schedule();
  timer = setInterval(schedule, TICK);
  requestAnimationFrame(frame);
  renderRunning();
}

function stop() {
  if (!clock) return;
  clearInterval(timer);
  for (const source of sources) source.stop();
  sources.clear();
  clock = null;
  queue = [];
  current = [null, null];
  buildBar(settings.meter);
  renderRunning();
  audio.context.suspend();
}

const toggle = () => (clock ? stop() : start());

function frame() {
  if (!clock) return;
  // what's being heard now left the audio clock a little earlier (noticeably so on Bluetooth headphones)
  const heard = audio.context.currentTime - (audio.context.outputLatency || audio.context.baseLatency || 0);
  while (queue.length && queue[0].time <= heard) {
    const note = queue.shift();
    if (note.meter !== shown) {
      buildBar(note.meter);
      current = [null, null];
    }
    current[note.row] = note;
  }
  // (lit for part of the note, so a bar of one note still flashes)
  current.forEach((note, row) => { if (note) light(row, heard < note.time + note.seconds * 0.7 ? note.index : null); });
  requestAnimationFrame(frame);
}

document.addEventListener("visibilitychange", () => { if (clock) schedule(); });

// ---- drawing

let shown = null; // the meter drawn
let dots = [[], []]; // the circles of each row
let lit = [null, null]; // the one lit in each row

function makeDot(meter, row, className, name, number) {
  const dot = document.createElement("button");
  const index = dots[row].length;
  dot.type = "button";
  dot.className = `dot ${className}`;
  dot.dataset.name = name;
  if (number) dot.textContent = number;
  dot.addEventListener("click", () => {
    setAccent(meter, index, nextLevel(levels(meter, row)[index]), row);
    renderAccents();
    saveSettings();
  });
  dots[row].push(dot);
  return dot;
}

// Without a cross-rhythm the circles are in a group for each beat, which can wrap. With one, each row is a line with
// its circles placed by time (see placeDots).
function buildBar(meter) {
  shown = meter;
  dots = [[], []];
  lit = [null, null];
  const groups = beatSizes(meter).map((size, beat) => Array.from({ length: size }, (_, i) => makeDot(meter, 0,
    i ? "" : beat ? "beat" : "beat first", `Beat ${beat + 1}${i ? `, note ${i + 1}` : ""}`, i ? null : beat + 1)));
  for (let i = 0; i < (meter.cross ?? 0); i++) makeDot(meter, 1, "beat cross", `Cross-rhythm ${i + 1}`, i + 1);
  const box = (className, children) => {
    const span = document.createElement("span");
    span.className = className;
    span.append(...children);
    return span;
  };
  $("bar").classList.toggle("timeline", Boolean(meter.cross));
  $("bar").replaceChildren(...(meter.cross ? dots.map((row) => box("track", row)) : groups.map((group) => box("group", group))));
  $("bar").setAttribute("aria-label", `A bar of ${meter.top}/${meter.bottom}, in beats of ${meter.groups.join(" + ")}${meter.split ? `, each split into ${meter.split}` : ""}${meter.cross ? `, against ${meter.cross} even notes` : ""}`);
  placeDots();
  renderAccents();
  renderPending();
}

// Place the circles of a cross-rhythm's rows by time, each no wider than the gap to its nearest neighbour.
function placeDots() {
  if (!shown.cross) return;
  const notes = barNotes(shown, settings.swing);
  for (const row of [0, 1]) {
    const places = notes.filter((n) => n.row === row).map((n) => n.at / shown.top);
    places.forEach((place, i) => {
      dots[row][i].style.setProperty("--at", place);
      dots[row][i].style.setProperty("--room", Math.min((places[i + 1] ?? 1) - place, i ? place - places[i - 1] : 1));
    });
  }
}

const LEVEL_NAMES = { 2: "strong", 1: "medium", 0: "quiet", [SILENT]: "silent" };

function renderAccents() {
  dots.forEach((row, r) => row.forEach((dot, i) => {
    const name = LEVEL_NAMES[levels(shown, r)[i]];
    dot.dataset.level = name;
    dot.setAttribute("aria-label", `${dot.dataset.name}: ${name}`);
    dot.title = `${dot.dataset.name}: ${name} (click to change)`;
  }));
  renderReset();
}

const renderReset = () => { $("reset").hidden = !settings.meter.accents && !settings.meter.crossAccents; };

function light(row, index) {
  if (index === lit[row]) return;
  if (lit[row] !== null) dots[row][lit[row]].classList.remove("lit");
  if (index !== null) dots[row][index].classList.add("lit");
  lit[row] = index;
}

function renderPending() {
  const pending = Boolean(clock) && settings.meter !== shown;
  $("pending").textContent = pending ? "The change starts at the next bar." : "";
  for (const dot of dots.flat()) dot.disabled = pending; // (the bar shown is about to go, so its accents can't be changed)
}

function renderRunning() {
  $("start").textContent = clock ? "Stop" : "Start";
  $("start").classList.toggle("running", Boolean(clock));
}

// A note as a drawing, as many fonts lack the symbols: { note: 4, dotted: true } is a dotted quarter.
const NOTE_NAMES = { 1: "whole note", 2: "half note", 4: "quarter note", 8: "eighth note", 16: "sixteenth note" };
function drawNote({ note, dotted }) {
  const flag = (y) => `<path d="M12.2 ${y}c.5 3.5 5 4 3.6 9" fill="none" stroke="currentColor" stroke-width="1.6"/>`;
  $("note").innerHTML = `<svg viewBox="0 0 23 26" width="23" height="26" aria-hidden="true">
    <ellipse cx="8" cy="21" rx="4.6" ry="3.2" transform="rotate(-20 8 21)" fill="${note >= 4 ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.5"/>
    ${note >= 2 ? '<path d="M12.4 20V2" stroke="currentColor" stroke-width="1.5"/>' : ""}${note >= 8 ? flag(2) : ""}${note >= 16 ? flag(7) : ""}
    ${dotted ? '<circle cx="19" cy="21" r="1.7" fill="currentColor"/>' : ""}</svg>`;
  const name = (dotted ? "dotted " : "") + NOTE_NAMES[note];
  $("note").title = `The tempo counts ${name}s`;
  $("bpm").setAttribute("aria-label", `Tempo, in ${name}s per minute`);
}

// ---- tempo

// the slider is logarithmic, or the usual tempos would be squeezed into a small part of it
const SLIDER = 1000;
const toSlider = (bpm) => Math.round((SLIDER * Math.log(bpm / MIN_BPM)) / Math.log(MAX_BPM / MIN_BPM));
const fromSlider = (v) => Math.round(MIN_BPM * (MAX_BPM / MIN_BPM) ** (v / SLIDER));

function setTempo(bpm, from = null) {
  settings.bpm = bpm;
  clock?.setTempo(bpm, audio.context.currentTime);
  if (from !== $("bpm")) $("bpm").value = bpm;
  if (from !== $("slider")) $("slider").value = toSlider(bpm);
  $("slider").setAttribute("aria-valuetext", `${bpm} bpm`);
  saveSettings();
}

$("bpm").addEventListener("input", () => { if (validBpm($("bpm").valueAsNumber)) setTempo($("bpm").valueAsNumber, $("bpm")); });
$("bpm").addEventListener("change", () => {
  const value = Math.round($("bpm").valueAsNumber);
  setTempo(Number.isNaN(value) ? settings.bpm : Math.min(MAX_BPM, Math.max(MIN_BPM, value)));
});
$("slider").addEventListener("input", () => setTempo(fromSlider($("slider").valueAsNumber), $("slider")));
// arrow keys on the slider change the tempo by exactly 1
$("slider").addEventListener("keydown", (e) => {
  const change = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
  if (!change) return;
  e.preventDefault();
  setTempo(Math.min(MAX_BPM, Math.max(MIN_BPM, settings.bpm + change)));
});

let taps = [];
function tap(time) {
  if (taps.length && time - taps.at(-1) > 60000 / MIN_BPM + 200) taps = []; // a new set after a pause
  taps = [...taps, time].slice(-8);
  const bpm = tapTempo(taps);
  if (bpm) setTempo(bpm);
}
$("tap").addEventListener("pointerdown", (e) => { if (e.button === 0) tap(e.timeStamp); });
$("tap").addEventListener("click", (e) => { if (e.detail === 0) tap(e.timeStamp); }); // (from the keyboard)

// ---- time signature

function setMeter(meter, from = null) {
  settings.meter = meter;
  if (clock) clock.setMeter(meter);
  else buildBar(meter);
  if (from !== $("top")) $("top").value = meter.top;
  $("bottom").value = meter.bottom;
  if (from !== $("groups")) $("groups").value = meter.groups.join("+");
  showGroupsError(false);
  for (const b of $("presets").children) b.setAttribute("aria-pressed", b.textContent === `${meter.top}/${meter.bottom}`);
  // with a beat on every note there's nothing between the beats
  $("subdivisions").disabled = beatSizes(meter).every((size) => size === 1);
  $("split-label").hidden = !canSplit(meter);
  $("split").value = meter.split ?? 1;
  $("swing").disabled = !canSwing(meter);
  $("cross").value = meter.cross ?? "";
  renderReset();
  drawNote(tempoNote(meter));
  renderPending();
  saveSettings();
}

function showGroupsError(show) {
  $("groups").setAttribute("aria-invalid", show);
  $("groups-error").textContent = show ? `The beats need to add up to ${settings.meter.top}, such as ${defaultGroups(settings.meter.top, settings.meter.bottom).join("+")}.` : "";
}

// A meter with the usual accents, its beats split into this many notes (if they can be), and a cross-rhythm if any.
const makeMeter = ({ top, bottom, groups = defaultGroups(top, bottom), split = 1, cross }) => ({
  top, bottom, groups, ...(split > 1 && canSplit({ groups }) && { split }), ...(cross && { cross }) });

// (the split is kept where it can be, so trying 3/4 after 4/4 keeps the eighth notes, and so is the cross-rhythm)
const setSignature = (top, bottom, from) => setMeter(makeMeter({ top, bottom, split: settings.meter.split, cross: settings.meter.cross }), from);

$("presets").append(...PRESETS.map((name) => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = name;
  b.addEventListener("click", () => setSignature(...name.split("/").map(Number)));
  return b;
}));
$("bottom").append(...BOTTOMS.map((n) => new Option(n, n)));
$("top").max = MAX_TOP;
$("top").addEventListener("input", () => {
  const top = $("top").valueAsNumber;
  if (Number.isInteger(top) && top >= 1 && top <= MAX_TOP && top !== settings.meter.top) setSignature(top, settings.meter.bottom, $("top"));
});
$("top").addEventListener("change", () => {
  const top = Math.min(MAX_TOP, Math.max(1, Math.round($("top").valueAsNumber) || settings.meter.top));
  if (top !== settings.meter.top) setSignature(top, settings.meter.bottom);
  else $("top").value = top;
});
$("bottom").addEventListener("change", () => setSignature(settings.meter.top, Number($("bottom").value)));
$("groups").addEventListener("input", () => {
  const groups = parseGroups($("groups").value, settings.meter.top);
  // (the same beats typed differently, such as with spaces, keep their accents)
  if (groups?.join() === settings.meter.groups.join()) showGroupsError(false);
  else if (groups) setMeter(makeMeter({ ...settings.meter, groups, split: 1 }), $("groups"));
  else showGroupsError(true);
});
$("split").append(...Array.from({ length: MAX_SPLIT }, (_, i) => new Option(i + 1, i + 1)));
$("split").addEventListener("change", () => setMeter(makeMeter({ ...settings.meter, split: Number($("split").value) })));
$("cross").append(new Option("Off", ""), ...Array.from({ length: MAX_CROSS - MIN_CROSS + 1 }, (_, i) => new Option(MIN_CROSS + i, MIN_CROSS + i)));
$("cross").addEventListener("change", () => {
  // (the bar itself is the same, so it keeps its accents)
  const meter = makeMeter({ ...settings.meter, cross: Number($("cross").value) });
  if (settings.meter.accents) meter.accents = settings.meter.accents;
  setMeter(meter);
});
// an unfinished grouping goes back to the one in use
$("groups").addEventListener("change", () => {
  $("groups").value = settings.meter.groups.join("+");
  showGroupsError(false);
});

// ---- swing

const SWING_NAMES = { [MIN_SWING]: " (even)", [TRIPLET_SWING]: " (triplet)", [MAX_SWING]: " (dotted)" };

function renderSwing() {
  const text = `${settings.swing}%${SWING_NAMES[settings.swing] ?? ""}`;
  $("swing-value").textContent = text;
  $("swing").setAttribute("aria-valuetext", text);
}
$("swing").addEventListener("input", () => {
  settings.swing = $("swing").valueAsNumber;
  clock?.setSwing(settings.swing);
  renderSwing();
  placeDots();
  saveSettings();
});

// ---- the rest

$("subdivisions").addEventListener("change", () => { settings.subdivisions = $("subdivisions").checked; saveSettings(); });
$("volume").addEventListener("input", () => {
  settings.volume = $("volume").valueAsNumber;
  audio?.volume.gain.setTargetAtTime(gainOf(settings.volume), audio.context.currentTime, 0.01);
  saveSettings();
});
$("reset").addEventListener("click", () => {
  delete settings.meter.accents;
  delete settings.meter.crossAccents;
  renderAccents();
  saveSettings();
});
$("start").addEventListener("click", toggle);

// Space starts and stops, except where it already does something. A button or checkbox that was clicked with the
// mouse gives up the focus, so that space doesn't press it again.
document.addEventListener("click", (e) => {
  if (e.detail > 0 && document.activeElement?.matches("button, input[type=checkbox]")) document.activeElement.blur();
});
document.addEventListener("keydown", (e) => {
  if (e.key !== " " || e.ctrlKey || e.altKey || e.metaKey || e.target.closest("button, select, a, input[type=checkbox], input[type=text]")) return;
  e.preventDefault();
  if (!e.repeat) toggle();
});

$("bpm").min = MIN_BPM;
$("bpm").max = MAX_BPM;
$("slider").max = SLIDER;
$("swing").min = MIN_SWING;
$("swing").max = MAX_SWING;
$("swing").value = settings.swing;
$("swing-marks").append(...[MIN_SWING, TRIPLET_SWING, MAX_SWING].map((v) => new Option("", v)));
renderSwing();
$("subdivisions").checked = settings.subdivisions;
$("volume").value = settings.volume;
setTempo(settings.bpm);
setMeter(settings.meter);
