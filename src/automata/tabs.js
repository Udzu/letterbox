// The 1D and 2D tabs: #2d in the address shows the 2D one. Showing a tab sends an "automata-tab" event (with the
// tab's name), so its page can size its drawing, which can't be measured while hidden.

const tabs = [...document.querySelectorAll("#tabs .tab")];
const panels = [...document.querySelectorAll("main[data-tab]")];

function show(name) {
  for (const tab of tabs) tab.ariaSelected = String(tab.dataset.tab === name);
  for (const panel of panels) panel.hidden = panel.dataset.tab !== name;
  history.replaceState(null, "", name === "2d" ? "#2d" : location.pathname + location.search);
  window.dispatchEvent(new CustomEvent("automata-tab", { detail: name }));
}

for (const tab of tabs) tab.addEventListener("click", () => show(tab.dataset.tab));
window.addEventListener("hashchange", () => show(location.hash === "#2d" ? "2d" : "1d"));
show(location.hash === "#2d" ? "2d" : "1d");
