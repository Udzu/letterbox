// An abstract picture of the solar system for the Countries page's Solar System tab: the Sun on the left
// and everything else to its right by distance (on a log scale), with the planets' moons stacked above
// them, the asteroid and Kuiper belts as speckled bands with their objects spread along them, and
// "Beyond" fading out to the right, with comets drawn with tails, and those leaving the solar system
// (Kohoutek and Voyager 2: no aphelion) trailing off the edge.
// Clicking a planet, the Sun, a belt or Beyond (or its label) picks that region; clicking a moon,
// asteroid, dwarf planet or comet picks that object (with any moons).

const NS = "http://www.w3.org/2000/svg";
const svgEl = (tag, attrs = {}, ...children) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...children);
  return e;
};

export const WIDTH = 1000, HEIGHT = 220;
const CY = 125; // the line everything sits on
const LABEL_Y = HEIGHT - 10;

// distance from the Sun (in AU) → x, on a log scale
const x = (au) => 70 + (Math.log10(au) - Math.log10(0.35)) * 300;

// where each planet is, how big it's drawn, and its colour
const PLANETS = {
  mercury: [0.39, 4, "#a8a8a8"], venus: [0.72, 6.5, "#d9b56c"], earth: [1, 7, "#4a8fd9"], mars: [1.52, 5, "#c1502e"],
  jupiter: [5.2, 17, "#cfa070"], saturn: [9.5, 14, "#e0c48a"], uranus: [19.2, 10, "#93d3dc"], neptune: [30, 10, "#4b6fdc"],
};
// the bands, from x to x
const BANDS = { asteroids: [x(2), x(3.5)], kuiper: [x(40), x(62)], beyond: [x(70), WIDTH - 15] };
const COLOURS = { moon: "#b9b9b9", asteroid: "#a89f91", dwarf: "#c9b9a0", comet: "#8fb7d9", spacecraft: "#888" };
const RADII = { moon: 3, asteroid: 2.5, dwarf: 3.5, comet: 2.5, spacecraft: 2.5 };

// Draw the solar system's songs (each with object, type, region and parent) in svg. onRegion(region) and
// onObject(object) are called on clicks; label(song) is a body's tooltip. Returns update(picked, dimmed,
// region): outlines the songs in the set picked (and the region's label), and fades those in dimmed.
export function createSolar(svg, songs, { onRegion, onObject, regionNames, label }) {
  svg.setAttribute("viewBox", `0 0 ${WIDTH} ${HEIGHT}`);
  const bodies = new Map(); // song → its drawn body
  const labels = new Map(); // region → its label
  const clickable = (e, title, onclick) => {
    e.classList.add("active");
    e.append(svgEl("title", {}, title));
    e.addEventListener("click", onclick);
    return e;
  };
  const regionLabel = (region, cx) => {
    const t = clickable(svgEl("text", { x: cx, y: LABEL_Y, "text-anchor": "middle", class: "label" }, regionNames[region]), `Show ${regionNames[region]}`, () => onRegion(region));
    labels.set(region, t);
    svg.append(t);
  };
  const body = (song, shape) => {
    clickable(shape, label(song), (e) => { e.stopPropagation(); song.type === "planet" || song.type === "star" ? onRegion(song.region) : onObject(song.object); });
    shape.classList.add("body");
    bodies.set(song, shape);
    return shape;
  };
  // a comet: a head with a tail pointing away from the Sun
  const comet = (cx, cy) => svgEl("g", {}, svgEl("path", { d: `M${cx + 2},${cy - 2.5} L${cx + 18},${cy - 6} L${cx + 18},${cy + 6} L${cx + 2},${cy + 2.5} Z`, class: "tail" }), svgEl("circle", { cx, cy, r: 3, fill: COLOURS.comet }), svgEl("circle", { cx: cx + 8, cy, r: 9, class: "hit" }));
  const trail = (x1, cy) => svgEl("line", { x1, y1: cy, x2: WIDTH - 2, y2: cy, class: "trail" });
  const dot = (song, cx, cy) => {
    const g = song.type === "comet" ? comet(cx, cy)
      : song.type === "spacecraft" ? svgEl("g", {}, svgEl("path", { d: `M${cx - 4},${cy - 4} L${cx + 4},${cy} L${cx - 4},${cy + 4} Z`, fill: COLOURS.spacecraft }), svgEl("circle", { cx, cy, r: 7, class: "hit" }))
      : svgEl("g", {}, svgEl("circle", { cx, cy, r: RADII[song.type], fill: COLOURS[song.type] }), svgEl("circle", { cx, cy, r: 6, class: "hit" }));
    if (song.region === "beyond" && song.aphelion == null) g.prepend(trail(cx + (song.type === "comet" ? 20 : 6), cy));
    return g;
  };
  // moons, stacked upwards from above their object
  const moons = (parent, cx, top) => songs.filter((s) => s.parent === parent).forEach((m, i) => svg.append(body(m, dot(m, cx, top - 6 - i * 11))));

  // the bands (behind everything), with a speckled pattern
  svg.append(svgEl("defs", {},
    svgEl("pattern", { id: "speckle", width: 9, height: 9, patternUnits: "userSpaceOnUse" }, svgEl("circle", { cx: 2, cy: 3, r: 0.9, fill: "#c9c3b8" }), svgEl("circle", { cx: 6.5, cy: 7, r: 0.7, fill: "#d6d0c6" })),
    svgEl("linearGradient", { id: "fade" }, svgEl("stop", { offset: 0, "stop-color": "#eef1f6" }), svgEl("stop", { offset: 1, "stop-color": "#eef1f6", "stop-opacity": 0 }))));
  for (const [region, [x0, x1]] of Object.entries(BANDS)) {
    svg.append(clickable(svgEl("rect", { x: x0, y: CY - 22, width: x1 - x0, height: 44, rx: 6, fill: region === "beyond" ? "url(#fade)" : "url(#speckle)", class: "band" }), `Show ${regionNames[region]}`, () => onRegion(region)));
    regionLabel(region, (x0 + x1) / 2);
    // the band's objects spread along it in order (alternating up and down a little in the belts), each
    // with any moons
    const here = songs.filter((s) => s.region === region && s.type !== "moon");
    here.forEach((s, i) => {
      const cx = x0 + ((i + 0.5) * (x1 - x0 - (region === "beyond" ? 30 : 0))) / here.length;
      // in the belts, a little up and down; beyond, those leaving the solar system up and down so their
      // trails don't overlap
      const leaving = here.filter((t) => t.aphelion == null);
      const cy = region !== "beyond" ? CY + (i % 2 ? 7 : -7) : s.aphelion == null ? CY + (leaving.indexOf(s) % 2 ? 9 : -9) : CY;
      svg.append(body(s, dot(s, cx, cy)));
      moons(s.object, cx, cy - RADII[s.type]);
    });
  }

  // the Sun, cut off by the left edge
  const sun = songs.find((s) => s.type === "star");
  if (sun) svg.append(body(sun, svgEl("circle", { cx: -45, cy: CY, r: 90, fill: "#f6c344" })));
  regionLabel("sun", 22);

  // the planets, each with its moons above it (and Saturn with its rings)
  for (const [region, [au, r, colour]] of Object.entries(PLANETS)) {
    const planet = songs.find((s) => s.region === region && s.type === "planet");
    const cx = x(au);
    const g = svgEl("g", {}, svgEl("circle", { cx, cy: CY, r, fill: colour }));
    if (region === "saturn") g.append(svgEl("ellipse", { cx, cy: CY, rx: r + 10, ry: 4, class: "rings" }));
    g.append(svgEl("circle", { cx, cy: CY, r: Math.max(r, 7), class: "hit" }));
    if (planet) { svg.append(body(planet, g)); moons(planet.object, cx, CY - r); }
    regionLabel(region, cx);
  }

  return function update(picked, dimmed, region) {
    for (const [song, shape] of bodies) {
      shape.classList.toggle("picked", picked.has(song));
      shape.classList.toggle("dim", dimmed.has(song));
    }
    for (const [r, t] of labels) t.classList.toggle("picked", r === region);
  };
}
