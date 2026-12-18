// The Wordlists page: the lists in wordlists/, each of which can be loaded as the word list
// shared by the Anagrams, Pangrams and Patterns pages (or added to it, combining lists), or as
// the @ list that @ stands for on the Patterns page, or downloaded. Whichever it is, the
// list is stripped of comments and blank lines (apart from a downloaded list's attribution, which
// the other pages skip), so a downloaded list loads with the same words. With the NSFW filter on,
// the general lists are loaded, added and downloaded without the words in wordlists/nsfw/nsfw.txt.

import { TOPICS, appendList, attributionParts, downloadText, removeList, stripList, withoutWords, wordCount } from "./lists.js";
import { zipFiles } from "./zip.js";

// [{ file, name, description, tag?, attribution?, size, nsfw? }], general lists first and then by
// name, written into the page by the build; nsfw is a general list's number of NSFW words
const LISTS = JSON.parse(document.getElementById("lists-data").textContent);
const BY_FILE = new Map(LISTS.map((list) => [list.file, list]));

// the stored entries for the word list shared by the Anagrams, Pangrams and Patterns pages, and
// for the Patterns page's @ list: { name, text }, plus, for lists loaded here, the files they
// came from, as files: [file], in order. The word list can combine several lists, added with
// the + buttons; its name is then their file names joined by " + ", which the other pages show.
const DB = { name: "patterns", store: "wordlist" };
// Each slot's button on a list's row loads it there, or unloads it if it's already there,
// and shows as pressed while it is.
const SLOTS = {
  words: {
    key: "list",
    rowClass: "loaded",
    button: "load",
    label: () => "Load",
    title: (on) => on
      ? "Unload the word list from the Anagrams, Pangrams, Patterns and Words pages"
      : "Load as the word list on the Anagrams, Pangrams, Patterns and Words pages, replacing the one they use now",
    current: [],
  },
  at: {
    key: "at-list",
    rowClass: "at",
    button: "at",
    label: () => "@",
    title: (on) => on
      ? "Stop using this as the @ list on the Patterns and Words pages"
      : "Load as the @ list: @ on the Patterns page stands for these words, and Words takes its answers from them",
    current: [],
  },
};

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB.name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(DB.store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// unlike on the other pages, failing to store a list is an error worth reporting
async function storeList(slot, value) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(DB.store, "readwrite");
    if (value === null) tx.objectStore(DB.store).delete(slot.key);
    else tx.objectStore(DB.store).put(value, slot.key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

async function fetchList(slot) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const request = db.transaction(DB.store).objectStore(DB.store).get(slot.key);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  }
}

const count = (n, noun) => `${n.toLocaleString()} ${noun}${n === 1 ? "" : "s"}`;

// the NSFW filter's setting, kept with the stored lists
const NSFW_KEY = "nsfw-filter";
let nsfwFilter = false;

const texts = new Map(); // path -> stripped text, fetched when first needed
async function fetchText(path) {
  if (!texts.has(path)) {
    const response = await fetch(`wordlists/${path}`);
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    texts.set(path, stripList(await response.text()));
  }
  return texts.get(path);
}

let nsfwWords = null; // the NFC forms of the NSFW words, fetched when first needed
async function listText(list) {
  const text = await fetchText(encodeURIComponent(list.file));
  if (!nsfwFilter || list.tag !== "general") return text;
  nsfwWords ??= new Set((await fetchText("nsfw/nsfw.txt")).split("\n").filter(Boolean).map((w) => w.normalize("NFC")));
  return withoutWords(text, nsfwWords);
}

const rows = new Map(); // file -> { li, buttons: { load, add, at }, size, status }

// the files a stored list came from: just its name for one loaded elsewhere
const filesOf = (stored) => (stored === null ? [] : stored.files ?? [stored.name]);

// Show which lists are in a slot, given their files (some of which may not be on this page).
// The first list in the word list has its Load button pressed, and the others their + buttons.
function markSlot(slot, files) {
  slot.current = files;
  for (const [file, row] of rows) {
    const first = file === files[0];
    const button = row.buttons[slot.button];
    row.li.classList.toggle(slot.rowClass, files.includes(file));
    button.textContent = slot.label(first);
    button.title = slot.title(first);
    button.setAttribute("aria-pressed", first);
    if (slot !== SLOTS.words) continue;
    const added = files.includes(file) && !first;
    row.buttons.add.setAttribute("aria-pressed", added);
    row.buttons.add.disabled = first;
    row.buttons.add.title = first
      ? "This is the word list already"
      : added
        ? "Take this list out of the word list"
        : "Add this list to the word list on the Anagrams, Pangrams and Patterns pages, after the words already in it";
  }
  if (slot === SLOTS.words) markGroup();
}

// lists loaded or cleared elsewhere (on another page, or in another tab) show up on return
async function refreshLoaded() {
  for (const slot of Object.values(SLOTS)) markSlot(slot, filesOf(await fetchList(slot)));
  const on = (await fetchList({ key: NSFW_KEY })) === true;
  if (on !== nsfwFilter) {
    nsfwFilter = on;
    showSizes();
  }
}

function setStatus(row, message, error = false) {
  row.status.textContent = message;
  row.status.classList.toggle("error", error);
}

// the slot's button: load the list there, or unload it if it's there already
function toggle(list, row, slot) {
  if (slot.current[0] === list.file) unload(row, slot);
  else load(list, row, slot);
}

// the + button: add the list to the word list, or take it out if it's been added
function toggleAdd(list, row) {
  if (SLOTS.words.current.includes(list.file)) takeOut(list, row);
  else add(list, row);
}

async function unload(row, slot) {
  try {
    await storeList(slot, null);
  } catch {
    setStatus(row, "This browser wouldn't unload the list.", true);
    return;
  }
  markSlot(slot, []);
  for (const other of [...rows.values(), group]) setStatus(other, "");
  setStatus(row, slot === SLOTS.words
    ? "Unloaded. Reload any of the other pages that are already open to see it."
    : "No longer the @ list, so @ on the Patterns page stands for the word list again. Reload Patterns if it's already open.");
}

async function load(list, row, slot) {
  setStatus(row, "Loading…");
  let text;
  try {
    text = await listText(list);
  } catch (e) {
    setStatus(row, `Couldn't fetch the list (${e.message}).`, true);
    return;
  }
  try {
    await storeList(slot, { name: list.file, text, files: [list.file] });
  } catch {
    setStatus(row, "This browser won't store the list, but you can download it and load it on each page instead.", true);
    return;
  }
  markSlot(slot, [list.file]);
  for (const other of [...rows.values(), group]) setStatus(other, "");
  const words = count(wordCount(text), "word");
  setStatus(row, slot === SLOTS.words
    ? `Loaded ${words}. Reload any of the other pages that are already open to see it.`
    : `Loaded ${words} as the @ list, so @ on the Patterns page stands for these words. Reload Patterns if it's already open.`);
}

// The word list's name, for its files: the files joined by " + ", but with every list after the
// general ones as "All themed lists", or each topic's lists, when all there, as "<Topic> lists".
function nameOf(files) {
  const themed = LISTS.filter((list) => list.tag !== "general");
  const whole = (lists) => lists.length > 0 && lists.every((list) => files.includes(list.file));
  const groups = whole(themed) ? [[null, themed]]
    : [...TOPICS, "other"].map((topic) => [topic, themed.filter((list) => filterOf(list) === topic)]).filter(([, lists]) => whole(lists));
  const names = new Map(); // file -> the name it's part of
  for (const [topic, lists] of groups) for (const list of lists) names.set(list.file, groupNameOf(topic));
  return [...new Set(files.map((file) => names.get(file) ?? file))].join(" + ");
}

// change the word list to the given files and text, reporting how it went in the row (or the
// group bar)
async function storeWords(row, files, text, done) {
  const name = nameOf(files);
  try {
    await storeList(SLOTS.words, { name, text, files });
  } catch {
    setStatus(row, "This browser won't store the list.", true);
    return;
  }
  markSlot(SLOTS.words, files);
  for (const other of [...rows.values(), group]) setStatus(other, "");
  setStatus(row, `${done} The word list is now ${name}, with ${count(wordCount(text), "word")}. Reload any of the other pages that are already open to see it.`);
}

async function add(list, row) {
  const stored = await fetchList(SLOTS.words);
  if (stored === null) return load(list, row, SLOTS.words);
  setStatus(row, "Adding…");
  let text;
  try {
    text = await listText(list);
  } catch (e) {
    setStatus(row, `Couldn't fetch the list (${e.message}).`, true);
    return;
  }
  const combined = appendList(stored.text, text);
  const added = wordCount(combined) - wordCount(stored.text);
  await storeWords(row, [...filesOf(stored), list.file], combined, `Added ${count(added, "new word")}.`);
}

async function takeOut(list, row) {
  const stored = await fetchList(SLOTS.words);
  const files = filesOf(stored).filter((file) => file !== list.file);
  if (stored === null || files.length === 0) return unload(row, SLOTS.words);
  setStatus(row, "Taking out…");
  let text, kept;
  try {
    text = await listText(list);
    kept = await Promise.all(files.filter((file) => BY_FILE.has(file)).map((file) => listText(BY_FILE.get(file))));
  } catch (e) {
    setStatus(row, `Couldn't fetch the lists (${e.message}).`, true);
    return;
  }
  await storeWords(row, files, removeList(stored.text, text, kept), "Taken out.");
}

async function download(list, row) {
  let text;
  try {
    text = await listText(list);
  } catch (e) {
    setStatus(row, `Couldn't fetch the list (${e.message}).`, true);
    return;
  }
  setStatus(row, "");
  save(new Blob([downloadText(text, list.attribution)], { type: "text/plain;charset=utf-8" }), list.file);
}

function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

// the Download all button: every list, each as its own Download button saves it, in one ZIP
// file, whatever the topic filter shows
const downloadAllButton = document.getElementById("download-all");
downloadAllButton.addEventListener("click", downloadAll);

async function downloadAll() {
  const status = document.getElementById("nsfw-status");
  const report = (message, error = false) => {
    status.textContent = message;
    status.classList.toggle("error", error);
  };
  downloadAllButton.disabled = true;
  try {
    const files = [];
    let fetched = 0;
    report(`Fetching the lists (0 of ${LISTS.length})…`);
    await Promise.all(LISTS.map(async (list) => {
      const text = await listText(list);
      files.push({ list, text });
      report(`Fetching the lists (${++fetched} of ${LISTS.length})…`);
    }));
    report("Compressing…");
    files.sort((a, b) => LISTS.indexOf(a.list) - LISTS.indexOf(b.list));
    const zip = await zipFiles(files.map(({ list, text }) => ({ name: list.file, text: downloadText(text, list.attribution) })));
    save(zip, nsfwFilter ? "letterbox-wordlists-sfw.zip" : "letterbox-wordlists.zip");
    report("");
  } catch (e) {
    report(`Couldn't download the lists (${e.message ?? e}).`, true);
  } finally {
    downloadAllButton.disabled = false;
  }
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

// an attribution, with its [text](url) links as links
function attributionElement(attribution) {
  const p = element("p", "attribution");
  for (const part of attributionParts(attribution)) {
    if (part.href === undefined) {
      p.append(part.text);
    } else {
      const a = element("a", "", part.text);
      a.href = part.href;
      p.append(a);
    }
  }
  return p;
}

// Between the general lists and the topic and untagged lists after them, an "all" badge, then a
// badge for each topic in use and an "other" badge for untagged lists, each with its number of
// lists: pressing a topic or "other" shows only the lists it's for, and pressing it again or
// pressing "all" shows them all. A row's topic badge works like the topic's badge here.
const listsBox = document.getElementById("lists");
const filterBox = element("div", "filters");
filterBox.setAttribute("role", "group");
filterBox.setAttribute("aria-label", "Show only lists about");
const filters = new Map(); // filter -> button
let filter = null;
const filterOf = (list) => list.tag ?? "other";
// a topic's class for its badge's colours (politics-religion for politics & religion)
const badgeClass = (topic) => `badge ${topic.replace(/\W+/g, "-")}`;
const counts = new Map(); // filter -> number of lists
for (const list of LISTS) {
  if (list.tag !== "general") counts.set(filterOf(list), (counts.get(filterOf(list)) ?? 0) + 1);
}
const allButton = element("button", "badge all", `all (${[...counts.values()].reduce((a, b) => a + b, 0)})`);
allButton.title = "Show all the lists";
allButton.addEventListener("click", () => setFilter(null));
filterBox.append(allButton);
for (const name of [...TOPICS, "other"].filter((name) => counts.has(name))) {
  const button = element("button", badgeClass(name), `${name} (${counts.get(name)})`);
  button.setAttribute("aria-pressed", "false");
  button.addEventListener("click", () => setFilter(filter === name ? null : name));
  filters.set(name, button);
  filterBox.append(button);
}
const filtered = []; // [{ list, li }] for the lists the filter applies to
const rowBadges = []; // [{ topic, button }] for the badges on the lists' rows

function setFilter(name) {
  filter = name;
  allButton.setAttribute("aria-pressed", String(name === null));
  for (const [key, button] of filters) {
    button.setAttribute("aria-pressed", String(key === name));
    button.title = key === name ? "Show all the lists" : `Show only the ${key === "other" ? "untagged" : key} lists`;
  }
  for (const { topic, button } of rowBadges) {
    button.setAttribute("aria-pressed", String(topic === name));
    button.title = topic === name ? "Show all the lists" : `Show only the ${topic} lists`;
  }
  filterBox.classList.toggle("active", name !== null);
  for (const { list, li } of filtered) li.hidden = name !== null && filterOf(list) !== name;
  // the last row shown has no border under it
  const shown = filtered.filter(({ li }) => !li.hidden);
  for (const { li } of filtered) li.classList.toggle("last", li === shown.at(-1)?.li);
  setStatus(group, "");
  markGroup();
}

// Under the badges, a bar for the lists the filter shows (all the lists after the general ones
// with no filter): Load loads them all as the word list, + adds them all to it, and Download
// saves them in one ZIP file, named after the filter. Load and + show as pressed, and take the
// lists out again, like a row's.
const groupLabel = element("span", "group-label");
const groupButtons = { load: element("button", "load", "Load"), add: element("button", "add", "+") };
const groupDownload = element("button", "", "Download");
const groupStatus = element("p", "status");
groupStatus.setAttribute("aria-live", "polite");
const groupBar = element("div", "group");
const groupTitle = element("div", "title");
groupTitle.append(groupLabel, groupButtons.load, groupButtons.add, groupDownload);
groupBar.append(groupTitle, groupStatus);
const group = { status: groupStatus };

const shownLists = () => filtered.map(({ list }) => list).filter((list) => filter === null || filterOf(list) === filter);
// what the group is called: in the word list's name and the bar, and in the ZIP file's name
const groupNameOf = (topic) => (topic === null ? "All themed lists" : `${topic[0].toUpperCase()}${topic.slice(1)} lists`);
const groupName = () => groupNameOf(filter);
const groupSlug = () => (filter === null ? "themed" : filter.replace(/\W+/g, "-"));

function markGroup() {
  const files = shownLists().map((list) => list.file);
  const current = SLOTS.words.current;
  const loaded = current.length === files.length && files.every((file, i) => current[i] === file);
  const added = !loaded && files.every((file) => current.includes(file));
  groupLabel.textContent = `${groupName()} (${files.length}):`;
  groupButtons.load.setAttribute("aria-pressed", String(loaded));
  groupButtons.load.title = loaded
    ? "Unload the word list from the Anagrams, Pangrams, Patterns and Words pages"
    : `Load these ${files.length} lists together as the word list, replacing the one the other pages use now`;
  groupButtons.add.setAttribute("aria-pressed", String(added));
  groupButtons.add.disabled = loaded;
  groupButtons.add.title = loaded
    ? "These lists are the word list already"
    : added
      ? "Take these lists out of the word list"
      : `Add these ${files.length} lists to the word list, after the words already in it`;
  groupDownload.title = `Save these ${files.length} lists in one ZIP file, letterbox-${groupSlug()}-wordlists.zip`;
}

async function groupTexts(lists) {
  try {
    return await Promise.all(lists.map(listText));
  } catch (e) {
    setStatus(group, `Couldn't fetch the lists (${e.message}).`, true);
    return null;
  }
}

groupButtons.load.addEventListener("click", async () => {
  if (groupButtons.load.getAttribute("aria-pressed") === "true") return unload(group, SLOTS.words);
  const lists = shownLists();
  setStatus(group, "Loading…");
  const texts = await groupTexts(lists);
  if (texts) await storeWords(group, lists.map((list) => list.file), texts.reduce(appendList), "Loaded.");
});

groupButtons.add.addEventListener("click", async () => {
  const lists = shownLists();
  const stored = await fetchList(SLOTS.words);
  const files = filesOf(stored);
  if (groupButtons.add.getAttribute("aria-pressed") === "true") {
    // take them out, keeping the words the remaining lists share with them
    const shown = new Set(lists.map((list) => list.file));
    const left = files.filter((file) => !shown.has(file));
    if (left.length === 0) return unload(group, SLOTS.words);
    setStatus(group, "Taking out…");
    const removed = await groupTexts(lists);
    const kept = removed && await groupTexts(left.filter((file) => BY_FILE.has(file)).map((file) => BY_FILE.get(file)));
    if (kept) await storeWords(group, left, removeList(stored.text, removed.reduce(appendList), kept), "Taken out.");
    return;
  }
  const adding = lists.filter((list) => !files.includes(list.file));
  setStatus(group, "Adding…");
  const texts = await groupTexts(adding);
  if (!texts) return;
  if (stored === null) {
    await storeWords(group, adding.map((list) => list.file), texts.reduce(appendList), "Loaded.");
    return;
  }
  const combined = texts.reduce(appendList, stored.text);
  const added = wordCount(combined) - wordCount(stored.text);
  await storeWords(group, [...files, ...adding.map((list) => list.file)], combined, `Added ${count(added, "new word")}.`);
});

groupDownload.addEventListener("click", async () => {
  const lists = shownLists();
  groupDownload.disabled = true;
  try {
    const texts = await groupTexts(lists);
    if (!texts) return;
    setStatus(group, "Compressing…");
    const zip = await zipFiles(lists.map((list, i) => ({ name: list.file, text: downloadText(texts[i], list.attribution) })));
    save(zip, `letterbox-${groupSlug()}-wordlists.zip`);
    setStatus(group, "");
  } catch (e) {
    setStatus(group, `Couldn't download the lists (${e.message ?? e}).`, true);
  } finally {
    groupDownload.disabled = false;
  }
});

// one <ul> for the general lists and another, after the badges, for the other lists
let section = null;
for (const list of LISTS) {
  const general = list.tag === "general";
  if (section?.general !== general) {
    section = { general, ul: element("ul") };
    if (!general) listsBox.append(filterBox, groupBar);
    listsBox.append(section.ul);
  }
  const buttons = { load: element("button", "load"), add: element("button", "add", "+"), at: element("button", "at") };
  const downloadButton = element("button", "", "Download");
  downloadButton.title = `Save the list as ${list.file}`;
  const title = element("div", "title");
  title.append(element("span", "name", list.name));
  if (list.tag && !general) {
    const badge = element("button", badgeClass(list.tag), list.tag);
    // filtering hides rows above this one, so keep its badge where it was on the screen
    badge.addEventListener("click", () => {
      const top = badge.getBoundingClientRect().top;
      setFilter(filter === list.tag ? null : list.tag);
      window.scrollBy(0, badge.getBoundingClientRect().top - top);
    });
    rowBadges.push({ topic: list.tag, button: badge });
    title.append(badge);
  }
  const size = element("span", "size");
  title.append(size, buttons.load, buttons.add, buttons.at, downloadButton);
  const status = element("p", "status");
  status.setAttribute("aria-live", "polite");
  const li = element("li");
  li.append(title, element("p", "description", list.description));
  if (list.attribution) li.append(attributionElement(list.attribution));
  li.append(status);
  section.ul.append(li);
  if (!general) filtered.push({ list, li });

  const row = { li, buttons, size, status };
  rows.set(list.file, row);
  buttons.load.addEventListener("click", () => toggle(list, row, SLOTS.words));
  buttons.add.addEventListener("click", () => toggleAdd(list, row));
  buttons.at.addEventListener("click", () => toggle(list, row, SLOTS.at));
  downloadButton.addEventListener("click", () => download(list, row));
}

setFilter(null);

// the NSFW buttons, and each list's size, less its NSFW words if they're excluded and it has any
function showSizes() {
  for (const button of nsfwButtons) button.setAttribute("aria-pressed", String((button.dataset.nsfw === "excluded") === nsfwFilter));
  for (const list of LISTS) {
    const nsfw = nsfwFilter ? list.nsfw ?? 0 : 0;
    rows.get(list.file).size.textContent = count(list.size - nsfw, "word") + (nsfw ? ` (excluding ${count(nsfw, "NSFW one")})` : "");
  }
}

// The NSFW words: Included | Excluded buttons, before the general lists: switching also redoes the
// word list and @ list if they're made of lists on this page, at least one of them general.
const nsfwButtons = [...document.querySelectorAll("#nsfw button")];
const nsfwStatus = document.getElementById("nsfw-status");
for (const button of nsfwButtons) {
  button.addEventListener("click", () => {
    const on = button.dataset.nsfw === "excluded";
    if (on !== nsfwFilter) setNsfwFilter(on);
  });
}

async function setNsfwFilter(on) {
  nsfwFilter = on;
  showSizes();
  const done = [];
  try {
    await storeList({ key: NSFW_KEY }, on);
    for (const [slot, noun] of [[SLOTS.words, "word list"], [SLOTS.at, "@ list"]]) {
      const stored = await fetchList(slot);
      const files = filesOf(stored);
      const lists = files.map((file) => BY_FILE.get(file));
      if (files.length === 0 || lists.includes(undefined) || !lists.some((list) => list.tag === "general")) continue;
      const text = (await Promise.all(lists.map(listText))).reduce(appendList);
      const change = wordCount(text) - wordCount(stored.text);
      await storeList(slot, { ...stored, text });
      if (change) done.push(`${change < 0 ? "Removed" : "Restored"} ${count(Math.abs(change), "NSFW word")} ${change < 0 ? "from" : "to"} the ${noun}.`);
    }
  } catch (e) {
    nsfwStatus.textContent = `Couldn't update the loaded lists (${e.message ?? e}).`;
    nsfwStatus.classList.add("error");
    return;
  }
  nsfwStatus.classList.remove("error");
  nsfwStatus.textContent = done.length ? `${done.join(" ")} Reload any of the other pages that are already open to see the change.` : "";
  if (done.length) for (const row of rows.values()) setStatus(row, "");
}

// a list loaded from this page (or a file with the same name) is marked as loaded
for (const slot of Object.values(SLOTS)) markSlot(slot, []);
showSizes();
refreshLoaded();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refreshLoaded();
});
