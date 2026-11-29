/* The Matcha Index: riso-zine data story. Expects window.DATA (src/export_story.py) and d3. */

const INK = { green: "#00a95c", pink: "#ff48b0", blue: "#0078bf", black: "#1d1d1b", soft: "#4b4d55", rule: "#d7d9e0", stock: "#fdfdfb" };
const CITY_KEYS = Object.keys(DATA);
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const MOTION_MS = 650;
const EASE = d3.easeExpOut;
const P_SIGNIFICANT = 0.05;

// Halftone screen: one dot per cell, dot radius grows with the Matcha Index.
const BIN_EDGES = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35];
const SCREEN_CELL = 6;
const SCREEN_ANGLE = 15; // riso green screen angle, degrees
const DOT_RADII = [0.45, 0.85, 1.2, 1.5, 1.8, 2.1, 2.45, 2.85];
const HERO_CYCLE_MS = 3600;
const TOP_STICKERS = 3;
const MAP_MIN_HEIGHT = 300;
const AXIS_ROOM = 58; // px under a chart for tick labels plus the axis title
const NARROW = 640; // px; below this charts drop secondary labels
const STICKER_PAD = 6;
const MAP_MAX_HEIGHT = 700;

const pct = value => `${Math.round(value * 100)}%`;
const signed = value => (value > 0 ? "+" : value < 0 ? "−" : "") + Math.abs(value).toFixed(2);
const fmt = d3.format(",");
const levelOf = value => d3.bisectRight(BIN_EDGES, value);
const fold = text => (text || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const reliableAreas = key => DATA[key].geo.features.filter(f => f.properties.reliable && f.properties.name);
const ranked = key => reliableAreas(key).slice().sort((a, b) => b.properties.index - a.properties.index);
const correlation = (key, prefix) => DATA[key].correlations.find(row => row.variable.startsWith(prefix));
const listJoin = items => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/* ---------- Inks: halftone patterns shared by every map ---------- */
function buildInks() {
  const defs = d3.select("#inks");
  DOT_RADII.forEach((radius, level) => {
    const pattern = defs.append("pattern").attr("id", `screen-${level}`)
      .attr("width", SCREEN_CELL).attr("height", SCREEN_CELL)
      .attr("patternUnits", "userSpaceOnUse").attr("patternTransform", `rotate(${SCREEN_ANGLE})`);
    pattern.append("circle").attr("cx", SCREEN_CELL / 2).attr("cy", SCREEN_CELL / 2).attr("r", radius).attr("fill", INK.green);
  });
  const hatch = defs.append("pattern").attr("id", "screen-none")
    .attr("width", 5).attr("height", 5).attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)");
  hatch.append("line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 5).attr("stroke", INK.blue).attr("stroke-width", 0.7).attr("stroke-opacity", 0.35);
}
const screenFill = p => (p.reliable ? `url(#screen-${levelOf(p.index)})` : "url(#screen-none)");

/* ---------- Geometry: plate carrée stretched by cos(latitude), no winding issues ---------- */
const flatCache = new Map(), outlineCache = new Map();
const stretchOf = key => Math.cos(d3.mean(DATA[key].geo.features, f => d3.geoCentroid(f)[1]) * Math.PI / 180);
function flatten(features, stretch) {
  const ring = coords => coords.map(([x, y]) => [x * stretch, y]);
  const shape = g => (g.type === "Polygon" ? { type: "Polygon", coordinates: g.coordinates.map(ring) }
    : g.type === "MultiPolygon" ? { type: "MultiPolygon", coordinates: g.coordinates.map(p => p.map(ring)) } : g);
  return { type: "FeatureCollection", features: features.map(f => ({ ...f, geometry: shape(f.geometry) })) };
}
function flatFeatures(key) {
  if (!flatCache.has(key)) flatCache.set(key, flatten(DATA[key].geo.features, stretchOf(key)));
  return flatCache.get(key);
}
/** Borders drawn instead of each area's outline (Mexico City: boroughs over a data grid). */
function flatOutlines(key) {
  if (!DATA[key].outlines) return null;
  if (!outlineCache.has(key)) outlineCache.set(key, flatten(DATA[key].outlines.features, stretchOf(key)));
  return outlineCache.get(key);
}

/** The scored areas of a city, used to frame its maps (all areas if none are scored). */
function scoredFrame(key) {
  const collection = flatFeatures(key);
  const scored = collection.features.filter(f => f.properties.reliable);
  return scored.length ? { type: "FeatureCollection", features: scored } : collection;
}
/** Draw a city as two riso plates: green halftone (the index) and a blue outline plate, slightly off register. */
function drawPlates(svg, key, width, height, pad) {
  const collection = flatFeatures(key);
  // Frame the scored areas: big hatched outskirts (forests, rural districts) may run off the edge
  // instead of shrinking the city into a corner of white space.
  const projection = d3.geoIdentity().reflectY(true).fitExtent([[pad, pad], [width - pad, height - pad]], scoredFrame(key));
  const path = d3.geoPath(projection);
  const green = svg.append("g").attr("class", "plate-g");
  const shapes = green.selectAll("path").data(collection.features).join("path")
    .attr("d", path).attr("fill", f => screenFill(f.properties));
  const blue = svg.append("g").attr("class", "plate-b").attr("transform", "translate(1.6,1.1)")
    .style("mix-blend-mode", "multiply").attr("pointer-events", "none");
  // Outlines on scored areas only; a grid city (Mexico City) gets its borough borders instead.
  const outlines = flatOutlines(key);
  blue.selectAll("path").data(outlines ? outlines.features : collection.features.filter(f => f.properties.reliable)).join("path")
    .attr("d", path).attr("fill", "none").attr("stroke", INK.blue).attr("stroke-width", outlines ? 1 : 0.7).attr("stroke-opacity", 0.75);
  const pick = svg.append("g").attr("pointer-events", "none").style("mix-blend-mode", "multiply");
  return { path, shapes, green, blue, pick, collection };
}

/** The signature move: the green plate slides into register. Content is visible from the first frame. */
function register(plate, dx = 14, dy = -10) {
  if (REDUCED) return;
  plate.attr("transform", `translate(${dx},${dy})`).transition().duration(MOTION_MS * 1.3).ease(EASE).attr("transform", "translate(0,0)");
}

/* ---------- Hero ---------- */
let heroCity = "bcn";
let heroTimer = null;
function drawHero() {
  const art = document.getElementById("hero-art");
  art.innerHTML = "";
  const width = art.clientWidth, height = art.clientHeight;
  if (!width || !height) return;
  const svg = d3.select(art).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("aria-hidden", "true");
  const plates = drawPlates(svg, heroCity, width, height, 12);
  register(plates.green, 22, -16);
  const tape = document.createElement("span");
  tape.className = "tape";
  const top = ranked(heroCity)[0];
  tape.textContent = `${DATA[heroCity].name}: ${shortName(top.properties.name)} ${pct(top.properties.index)}`;
  art.append(tape);
  art.setAttribute("aria-label", `Open the ${DATA[heroCity].name} map`);
  d3.selectAll("#hero-cities .pill").attr("aria-pressed", function () { return String(this.dataset.city === heroCity); });
}
function startHeroCycle() {
  if (REDUCED) return;
  clearInterval(heroTimer);
  heroTimer = setInterval(() => {
    heroCity = CITY_KEYS[(CITY_KEYS.indexOf(heroCity) + 1) % CITY_KEYS.length];
    drawHero();
  }, HERO_CYCLE_MS);
}
function setupHero() {
  const total = d3.sum(CITY_KEYS, key => DATA[key].n_reliable);
  const places = d3.sum(CITY_KEYS, key => DATA[key].n_trend + DATA[key].n_traditional);
  document.getElementById("hero-count").textContent = `${CITY_KEYS.length} cities, ${fmt(total)} areas, ${fmt(places)} places scored.`;
  d3.select("#hero-cities").selectAll("button").data(CITY_KEYS).join("button")
    .attr("class", "pill").attr("type", "button").attr("data-city", d => d).text(d => DATA[d].name)
    .on("click", (_, key) => openCity(key))
    .on("pointerenter", (_, key) => { clearInterval(heroTimer); if (heroCity !== key) { heroCity = key; drawHero(); } })
    .on("pointerleave", startHeroCycle);
  const art = document.getElementById("hero-art");
  art.addEventListener("click", () => openCity(heroCity));
  art.addEventListener("pointerenter", () => clearInterval(heroTimer));
  art.addEventListener("pointerleave", startHeroCycle);
  drawHero();
  startHeroCycle();
}

/* ---------- Search ---------- */
const SEARCH_LIMIT = 7;
let searchIndex = [];
function buildSearchIndex() {
  searchIndex = CITY_KEYS.flatMap(key => reliableAreas(key).map(feature => {
    const p = feature.properties;
    const words = [p.name, shortName(p.name), ...(p.aliases || []), p.group].filter(Boolean);
    return { key, feature, label: shortName(p.name), hay: words.map(fold), city: DATA[key].name };
  }));
}
function searchAreas(query) {
  const needle = fold(query.trim());
  if (!needle) return [];
  const scored = [];
  for (const entry of searchIndex) {
    let best = Infinity;
    entry.hay.forEach((text, i) => {
      const at = text.indexOf(needle);
      if (at >= 0) best = Math.min(best, (at === 0 ? 0 : 1) + (i < 2 ? 0 : 0.5));
    });
    if (best < Infinity) scored.push({ ...entry, score: best });
  }
  return scored.sort((a, b) => a.score - b.score || b.feature.properties.index - a.feature.properties.index).slice(0, SEARCH_LIMIT);
}
function setupSearch() {
  const input = document.getElementById("q");
  const list = document.getElementById("q-list");
  let results = [], active = -1;
  const close = () => { list.classList.remove("open"); input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); };
  const render = () => {
    list.innerHTML = "";
    if (!input.value.trim()) { close(); return; }
    if (!results.length) {
      const empty = document.createElement("li");
      empty.className = "empty";
      empty.setAttribute("role", "option");
      empty.setAttribute("aria-disabled", "true");
      empty.textContent = `Nothing called “${input.value.trim()}” with 30+ places. Try a district or a city.`;
      list.append(empty);
    }
    results.forEach((r, i) => {
      const item = document.createElement("li");
      item.setAttribute("role", "option");
      item.id = `q-opt-${i}`;
      item.setAttribute("aria-selected", String(i === active));
      const name = document.createElement("span"), meta = document.createElement("small");
      name.textContent = r.label;
      meta.textContent = `${r.city} · ${pct(r.feature.properties.index)}`;
      item.append(name, meta);
      item.addEventListener("pointerdown", event => { event.preventDefault(); choose(i); });
      list.append(item);
    });
    list.classList.add("open");
    input.setAttribute("aria-expanded", "true");
    if (active >= 0) input.setAttribute("aria-activedescendant", `q-opt-${active}`);
  };
  const choose = i => {
    const r = results[i];
    if (!r) return;
    input.value = r.label;
    close();
    input.blur();
    openCity(r.key, r.feature);
  };
  input.addEventListener("input", () => { results = searchAreas(input.value); active = results.length ? 0 : -1; render(); });
  input.addEventListener("keydown", event => {
    if (event.key === "ArrowDown") { active = Math.min(active + 1, results.length - 1); render(); event.preventDefault(); }
    else if (event.key === "ArrowUp") { active = Math.max(active - 1, 0); render(); event.preventDefault(); }
    else if (event.key === "Enter") { choose(Math.max(active, 0)); event.preventDefault(); }
    else if (event.key === "Escape") close();
  });
  input.addEventListener("blur", close);
}


/* ---------- Shared bits ---------- */
const TOUR_STEP_MARGIN = "-45% 0px -45% 0px"; // a step drives the map while it crosses the middle
const VIEW_THRESHOLD = 0.3;
/** Run `start` once, the first time `element` is at least 30% on screen. */
function onView(element, start, threshold = VIEW_THRESHOLD) {
  const watcher = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    watcher.disconnect();
    start();
  }, { threshold });
  watcher.observe(element);
}
const allScored = () => CITY_KEYS.flatMap(key => reliableAreas(key).map(feature => ({ key, feature })));
const totalPlaces = () => d3.sum(CITY_KEYS, key => DATA[key].n_trend + DATA[key].n_traditional);
const totalTrend = () => d3.sum(CITY_KEYS, key => DATA[key].n_trend);
const placeName = (key, feature) => `${shortName(feature.properties.name)}, ${DATA[key].name}`;
function countUp(element, to, format = fmt, duration = MOTION_MS * 2) {
  if (REDUCED) { element.textContent = format(to); return; }
  d3.select(element).transition().duration(duration).ease(d3.easeCubicOut)
    .tween("text", () => { const i = d3.interpolateNumber(0, to); return t => { element.textContent = format(i(t)); }; });
}

/* ---------- The joke: sort every place into two piles ---------- */
const SORTER_DOTS = 640;
const SORTER_GAP = 9; // px between dot centres in a pile
function drawSorter() {
  const root = document.getElementById("sorter");
  root.innerHTML = "";
  const width = root.clientWidth, narrow = width < NARROW;
  const radius = narrow ? 2.6 : 3.3, gap = narrow ? 7 : SORTER_GAP;
  const trendDots = Math.round(SORTER_DOTS * totalTrend() / totalPlaces());
  const columns = Math.floor((width / 2 - gap * 2) / gap);
  const rows = Math.ceil((SORTER_DOTS - trendDots) / columns);
  const height = rows * gap + gap * 2;
  root.style.height = `${height}px`;
  const svg = d3.select(root).append("svg").attr("width", width).attr("height", height).attr("aria-hidden", "true");
  const random = d3.randomLcg(42);
  const dots = d3.range(SORTER_DOTS).map(i => ({ trend: i < trendDots, x0: random() * width, y0: random() * height }));
  // Piles grow from the bottom: green on the left half, blue on the right half.
  let trendSlot = 0, tradSlot = 0;
  dots.forEach(dot => {
    const slot = dot.trend ? trendSlot++ : tradSlot++;
    const column = slot % columns, row = Math.floor(slot / columns);
    dot.x1 = (dot.trend ? gap : width / 2 + gap) + column * gap;
    dot.y1 = height - gap - row * gap;
  });
  const marks = svg.append("g").style("mix-blend-mode", "multiply").selectAll("circle").data(d3.shuffle(dots.slice(), random)).join("circle")
    .attr("r", radius).attr("fill", d => (d.trend ? INK.green : INK.blue))
    .attr("cx", d => (REDUCED ? d.x1 : d.x0)).attr("cy", d => (REDUCED ? d.y1 : d.y0));
  const counters = () => {
    countUp(document.getElementById("pile-trend"), totalTrend());
    countUp(document.getElementById("pile-trad"), totalPlaces() - totalTrend());
  };
  if (REDUCED) { counters(); return; }
  onView(root, () => {
    marks.transition().delay((_, i) => i * 2).duration(MOTION_MS * 2).ease(d3.easeCubicInOut)
      .attr("cx", d => d.x1).attr("cy", d => d.y1);
    counters();
  });
}

/** The index, said with squares: 10 places in the most matcha neighbourhood and in the
 * median one, then every neighbourhood on one line so the two can be told apart. */
const STRIP_MAX = 0.5;
function drawFormula() {
  const root = document.getElementById("formula");
  root.innerHTML = "";
  // Every scored area counts here, named or not (Mexico City has a few unnamed cells).
  const scored = CITY_KEYS.flatMap(key => DATA[key].geo.features.filter(f => f.properties.reliable).map(feature => ({ key, feature })));
  const leader = scored.reduce((a, b) => (b.feature.properties.index > a.feature.properties.index ? b : a));
  const median = d3.median(scored, s => s.feature.properties.index);
  const rows = [
    { tag: "The max", kind: "max", label: placeName(leader.key, leader.feature), value: leader.feature.properties.index, note: "the most matcha neighbourhood of all eight cities" },
    { tag: "The median", kind: "median", label: "The middle neighbourhood", value: median, note: `half of the ${fmt(scored.length)} neighbourhoods score less, half more` },
  ];
  const intro = document.createElement("p");
  intro.className = "formula-intro";
  intro.innerHTML = "The <b>Matcha Index</b> is the green share: out of every 10 places, how many are trend.";
  root.append(intro);
  rows.forEach(row => {
    const line = document.createElement("div");
    line.className = `waffle-row ${row.kind}`;
    const tag = document.createElement("span");
    tag.className = "waffle-tag";
    tag.textContent = row.tag;
    const cells = document.createElement("div");
    cells.className = "waffle";
    const green = Math.round(row.value * 10);
    for (let i = 0; i < 10; i += 1) {
      const cell = document.createElement("i");
      cell.className = i < green ? "on" : "";
      cell.style.transitionDelay = `${i * 60}ms`;
      cells.append(cell);
    }
    const text = document.createElement("p");
    text.innerHTML = "<b></b> <span></span><small></small>";
    text.children[0].textContent = pct(row.value);
    text.children[1].textContent = row.label;
    text.children[2].textContent = row.note;
    line.append(tag, cells, text);
    root.append(line);
  });
  // Every neighbourhood on one line: the median sits in the crowd, the max far out on its own.
  const strip = document.createElement("div");
  strip.className = "strip";
  root.append(strip);
  const width = strip.clientWidth, height = 86, plotTop = 26, plotBottom = 62;
  const x = d3.scaleLinear().domain([0, STRIP_MAX]).range([6, width - 6]);
  const svg = d3.select(strip).append("svg").attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", `All ${scored.length} neighbourhoods by Matcha Index: median ${pct(median)}, maximum ${pct(leader.feature.properties.index)}.`);
  const jitter = d3.randomLcg(11);
  const dots = svg.append("g").style("mix-blend-mode", "multiply").selectAll("circle").data(scored).join("circle")
    .attr("r", 2.6).attr("fill", INK.green).attr("fill-opacity", 0.45)
    .attr("cy", () => plotTop + 6 + jitter() * (plotBottom - plotTop - 12))
    .attr("cx", s => x(s.feature.properties.index));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${plotBottom + 6})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat(d3.format(".0%")).tickSize(0)).call(g => g.select(".domain").remove());
  svg.append("line").attr("x1", x(median)).attr("x2", x(median)).attr("y1", plotTop - 6).attr("y2", plotBottom)
    .attr("stroke", INK.blue).attr("stroke-width", 3);
  svg.append("text").attr("class", "lab-name").attr("x", x(median)).attr("y", plotTop - 10).attr("text-anchor", "middle").attr("fill", INK.blue).text(`median ${pct(median)}`);
  const maxX = x(leader.feature.properties.index);
  svg.append("circle").attr("cx", maxX).attr("cy", (plotTop + plotBottom) / 2).attr("r", 7).attr("fill", INK.pink);
  svg.append("text").attr("class", "lab-name").attr("x", maxX).attr("y", plotTop - 10).attr("text-anchor", "middle").text(`max ${pct(leader.feature.properties.index)}`);
  const reveal = () => {
    root.classList.add("shown");
    if (!REDUCED) dots.attr("cx", x(0)).transition().delay((_, i) => i).duration(MOTION_MS * 1.5).ease(EASE).attr("cx", s => x(s.feature.properties.index));
  };
  if (REDUCED) root.classList.add("shown"); else onView(root, reveal);
}

/* ---------- City map (inside the tour) ---------- */
const FADE_MS = 380;
let mapCity = "bcn";
let pinned = null, pinnedKey = null; // the area the visitor picked (search, click, twin, tab)
let scrollDrivenAfter = 0; // ignore scroll-driven city changes during a programmatic scroll
/** Show a city (and optionally one of its areas): scroll the tour to that city's step. */
function openCity(key, feature = null) {
  pinned = feature;
  pinnedKey = feature ? key : null;
  const step = document.querySelector(`#tour-steps .step[data-city="${key}"]`);
  const changed = key !== mapCity;
  mapCity = key;
  drawMap(changed);
  if (!step) return;
  scrollDrivenAfter = performance.now() + (REDUCED ? 0 : 1100);
  const top = step.getBoundingClientRect().top + window.scrollY - tourFocusY() + step.offsetHeight / 2;
  window.scrollTo({ top, behavior: REDUCED ? "auto" : "smooth" });
}
function setupTabs() {
  d3.select("#tabs").selectAll("button").data(CITY_KEYS).join("button")
    .attr("class", "pill").attr("type", "button").attr("role", "tab").text(d => DATA[d].name)
    .on("click", (_, key) => openCity(key));
}
/** Redraw the tour map. `crossfade`: the old city fades out under the new one. */
function drawMap(crossfade = false) {
  const root = document.getElementById("map");
  const leaving = [...root.children];
  if (crossfade && !REDUCED) {
    leaving.forEach(el => { el.classList.add("leaving"); setTimeout(() => el.remove(), FADE_MS); });
  } else {
    leaving.forEach(el => el.remove());
  }
  const city = DATA[mapCity];
  const top = ranked(mapCity);
  d3.selectAll("#tabs .pill").attr("aria-selected", d => String(d === mapCity));
  d3.selectAll("#tour-steps .step").classed("active", function () { return this.dataset.city === mapCity; });
  const width = root.clientWidth, height = root.clientHeight;
  if (!width || !height) return;
  const svg = d3.select(root).append("svg").attr("width", width).attr("height", height).attr("role", "img")
    .attr("aria-label", `Map of ${city.name}: denser green dots mean a higher Matcha Index. Highest: ${top.slice(0, 3).map(f => `${f.properties.name} ${pct(f.properties.index)}`).join(", ")}.`);
  const plates = drawPlates(svg, mapCity, width, height, 8);
  if (crossfade) register(plates.green);
  svg.append("text").attr("class", "map-city").attr("x", 8).attr("y", 34).text(city.name);

  const pin = pinnedKey === mapCity ? pinned : null;
  const flatOf = feature => plates.collection.features[city.geo.features.indexOf(feature)];
  const originalOf = flat => city.geo.features[plates.collection.features.indexOf(flat)];
  const rankOf = new Map(top.map((f, i) => [f, i + 1]));
  const resting = () => (pinnedKey === mapCity && pinned) || top[0];
  const highlight = flat => {
    plates.pick.selectAll("path").data(flat ? [flat] : []).join("path")
      .attr("d", plates.path).attr("fill", INK.pink).attr("fill-opacity", 0.55).attr("stroke", INK.black).attr("stroke-width", 1.4);
  };
  plates.shapes
    .style("cursor", "pointer")
    .on("pointerenter", (_, flat) => { highlight(flat); renderCard(originalOf(flat), rankOf.get(originalOf(flat))); })
    .on("pointerleave", () => { highlight(pinnedKey === mapCity && pinned ? flatOf(pinned) : null); renderCard(resting(), rankOf.get(resting())); })
    .on("click", (_, flat) => {
      pinned = originalOf(flat);
      pinnedKey = mapCity;
      highlight(flat);
      renderCard(pinned, rankOf.get(pinned));
    });
  highlight(pin ? flatOf(pin) : null);
  renderCard(resting(), rankOf.get(resting()));
  const stickered = top.slice(0, width < NARROW ? 1 : TOP_STICKERS);
  if (pin && pin.properties.reliable && !stickered.includes(pin)) stickered.unshift(pin);
  placeStickers(root, plates, stickered.map(flatOf), pin ? flatOf(pin) : null);
}

/** Tape stickers on the top areas: try above, below, right, left of the area; skip if all collide. */
function placeStickers(root, plates, features, mine) {
  const layer = document.createElement("div");
  layer.className = "stickers";
  root.append(layer);
  const placed = [];
  const tilts = [-3, 2.5, -1.5];
  features.forEach((feature, i) => {
    const [x, y] = plates.path.centroid(feature);
    const tape = document.createElement("span");
    tape.className = `tape${REDUCED ? "" : " in"}${feature === mine ? " mine" : ""}`;
    tape.style.animationDelay = `${300 + i * 120}ms`;
    tape.textContent = `${shortName(feature.properties.name)} ${pct(feature.properties.index)}`;
    layer.append(tape);
    const w = tape.offsetWidth, h = tape.offsetHeight, pad = STICKER_PAD;
    const fit = (left, top) => ({
      left: Math.min(Math.max(left, 0), root.clientWidth - w),
      top: Math.min(Math.max(top, 0), root.clientHeight - h),
    });
    const candidates = [fit(x - w / 2, y - h - 8), fit(x - w / 2, y + 8), fit(x + 10, y - h / 2), fit(x - w - 10, y - h / 2)];
    // Rotation (up to 3 degrees) grows the box by a few px; the padding covers it.
    const spot = candidates.find(c => !placed.some(r =>
      c.left - pad < r.right && c.left + w + pad > r.left && c.top - pad < r.bottom && c.top + h + pad > r.top));
    if (!spot && feature !== mine) { tape.remove(); return; }
    const { left, top } = spot || candidates[0];
    tape.style.left = `${left}px`;
    tape.style.top = `${top}px`;
    tape.style.rotate = `${tilts[i % tilts.length]}deg`;
    placed.push({ left, right: left + w, top, bottom: top + h });
  });
}

/** Closest Matcha Index in each other city; the three closest overall. */
const TWIN_COUNT = 3;
function twinsOf(key, feature) {
  const value = feature.properties.index;
  return CITY_KEYS.filter(other => other !== key).map(other => {
    const best = reliableAreas(other).reduce((a, b) =>
      (Math.abs(b.properties.index - value) < Math.abs(a.properties.index - value) ? b : a));
    return { key: other, feature: best, gap: Math.abs(best.properties.index - value) };
  }).sort((a, b) => a.gap - b.gap).slice(0, TWIN_COUNT);
}

function renderCard(feature, rank) {
  const card = document.getElementById("card");
  const p = feature.properties, city = DATA[mapCity];
  card.innerHTML = "";
  const add = (tag, className, text, parent = card) => {
    const el = document.createElement(tag);
    el.className = className;
    if (text !== undefined) el.textContent = text;
    parent.append(el);
    return el;
  };
  add("div", "name", p.name ? shortName(p.name) : `A ${city.unit} in ${city.name}`);
  add("div", "group", [p.group, city.name].filter(Boolean).join(" · "));
  if (!p.reliable) { add("div", "none", `Only ${p.trend + p.traditional} places here, too few to score.`); return; }
  const big = add("div", "big", pct(p.index));
  add("small", "", " matcha", big);
  const split = add("div", "split");
  const trendBar = add("i", "", undefined, split), tradBar = add("i", "", undefined, split);
  trendBar.style.flex = String(p.trend);
  tradBar.style.flex = String(p.traditional);
  const counts = add("div", "counts");
  add("span", "", `${fmt(p.trend)} trend`, counts);
  add("span", "", `${fmt(p.traditional)} traditional`, counts);
  if (rank) add("div", "rank", `#${rank} of ${city.n_reliable} in ${city.name}`);
  if (!p.name) return;
  const twins = add("div", "twins");
  add("span", "twins-label", "Its twins", twins);
  twinsOf(mapCity, feature).forEach(twin => {
    const button = add("button", "twin", undefined, twins);
    button.type = "button";
    button.textContent = `${shortName(twin.feature.properties.name)}, ${DATA[twin.key].name} ${pct(twin.feature.properties.index)}`;
    button.addEventListener("click", () => openCity(twin.key, twin.feature));
  });
}

function drawMapKey() {
  const key = d3.select("#map-key").html("");
  const ends = key.append("div").attr("class", "ends");
  ends.append("span").text("Corner bars");
  const svg = ends.append("svg").attr("width", DOT_RADII.length * 22).attr("height", 22).attr("aria-hidden", "true");
  DOT_RADII.forEach((r, i) => svg.append("circle").attr("cx", 11 + i * 22).attr("cy", 11).attr("r", r * 2.2).attr("fill", INK.green));
  ends.append("span").text("Matcha");
  key.append("span").text("Bigger dots, more trend places. Hatched: too few places to score.");
}

/* ---------- Tour: one step per city drives the map ---------- */
function cityFact(key) {
  const tests = DATA[key].tests || {};
  if (tests.expat?.verdict === "holds") return "More expats, more matcha, and not just because both sit in the centre.";
  if (tests.foreign?.verdict === "opposite") return "Twist: neighbourhoods with more foreign residents have less matcha.";
  if (tests.airbnb?.verdict === "holds") return "Where tourist flats go, matcha follows, in the centre and beyond it.";
  if (tests.airbnb?.verdict === "centre") return "Matcha and tourist flats both crowd the centre. Outside it, no link.";
  return "No tourist-flat or resident data here: just the map.";
}
/** Where on screen a step must sit to drive the map: mid-screen on desktop; on a phone,
 * the middle of the free area under the sticky map. */
function tourFocusY() {
  return window.innerHeight * (window.innerWidth < NARROW ? 0.8 : 0.5);
}
function buildTour() {
  const steps = d3.select("#tour-steps");
  steps.selectAll("*").remove();
  CITY_KEYS.forEach(key => {
    const city = DATA[key], leader = ranked(key)[0].properties;
    const step = steps.append("article").attr("class", "step").attr("data-city", key);
    step.append("h3").text(city.name);
    const lead = step.append("p").attr("class", "lead");
    lead.append("b").text(shortName(leader.name));
    lead.append("span").text(` leads: ${pct(leader.index)} of its places are trend.`);
    step.append("p").text(`The typical ${city.unit}: ${pct(city.median_index)}.`);
    step.append("p").attr("class", "fact").text(cityFact(key));
  });
  const last = steps.append("article").attr("class", "step final").attr("id", "tour-explore");
  last.append("h3").text("Your turn");
  last.append("p").text("Tap any neighbourhood, pick a city below, or search yours at the top.");
  // The step closest to the focus line drives the map; one check per frame while scrolling.
  const nodes = [...document.querySelectorAll("#tour-steps .step[data-city]")];
  let queued = false;
  const update = () => {
    queued = false;
    if (performance.now() < scrollDrivenAfter) return;
    const focus = tourFocusY();
    let best = null, bestDistance = Infinity;
    for (const node of nodes) {
      const box = node.getBoundingClientRect();
      const distance = focus < box.top ? box.top - focus : focus > box.bottom ? focus - box.bottom : 0;
      if (distance < bestDistance) { best = node; bestDistance = distance; }
    }
    const tour = document.getElementById("map-section").getBoundingClientRect();
    if (!best || tour.bottom < 0 || tour.top > window.innerHeight) return;
    const key = best.dataset.city;
    if (key === mapCity) return;
    mapCity = key;
    drawMap(true);
  };
  window.addEventListener("scroll", () => {
    if (!queued) { queued = true; requestAnimationFrame(update); }
  }, { passive: true });
}

/* ---------- Timeline: tourist flats arriving, year by year ---------- */
const TIMELINE_FIRST = 2010;
const TIMELINE_LAST = 2026;
const YEAR_MS = 520;
const PANDEMIC_YEAR = 2020;
let timeline = null, timelineCity = "bcn", timelineYear = TIMELINE_LAST, timelinePlaying = null;
function loadTimeline() {
  if (window.TIMELINE) return Promise.resolve(window.TIMELINE);
  return fetch("timeline.json").then(response => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  });
}
function setupTimeline() {
  const section = document.getElementById("timeline");
  onView(section, () => {
    loadTimeline().then(data => {
      timeline = data;
      const keys = CITY_KEYS.filter(key => timeline[key]);
      d3.select("#timeline-cities").selectAll("button").data(keys).join("button")
        .attr("class", "pill").attr("type", "button").text(key => DATA[key].name)
        .on("click", (_, key) => { timelineCity = key; stopTimeline(); renderTimelineChrome(); playTimeline(); });
      document.getElementById("timeline-play").addEventListener("click", () => (timelinePlaying ? stopTimeline() : playTimeline()));
      renderTimelineChrome();
      if (REDUCED) drawTimelineFrame(TIMELINE_LAST); else playTimeline();
    }).catch(() => {
      document.getElementById("timeline-caption").textContent = "The timeline could not be loaded. Reload the page to try again.";
    });
  }, 0.2);
}
function timelineProjection(key, width, height) {
  return d3.geoIdentity().reflectY(true).fitExtent([[10, 10], [width - 10, height - 10]], scoredFrame(key));
}
function renderTimelineChrome() {
  const series = timeline[timelineCity], city = DATA[timelineCity];
  d3.selectAll("#timeline-cities .pill").attr("aria-pressed", key => String(key === timelineCity));
  document.getElementById("timeline-caption").textContent =
    `All ${fmt(series.total)} entire-home Airbnbs listed in ${city.name} today, by the year of their first review. Flats that closed before 2026 are not in the data, so early years look smaller.`;
  const years = d3.range(TIMELINE_FIRST, TIMELINE_LAST + 1);
  const max = d3.max(years, year => series.per_year[year] || 0);
  d3.select("#timeline-years").selectAll("button").data(years).join("button")
    .attr("type", "button").attr("class", year => `yr${year === PANDEMIC_YEAR ? " covid" : ""}`)
    .attr("aria-label", year => `${year}: ${fmt(series.per_year[year] || 0)} new`)
    .html(year => `<i style="height:${Math.max(2, (series.per_year[year] || 0) / max * 100)}%"></i><span>${String(year).slice(2)}</span>`)
    .on("click", (_, year) => { stopTimeline(); drawTimelineFrame(year); });
  drawTimelineFrame(timelineYear);
}
function drawTimelineFrame(yearFloat) {
  timelineYear = yearFloat;
  const canvas = document.getElementById("timeline-canvas");
  const series = timeline[timelineCity];
  const width = canvas.clientWidth, height = canvas.clientHeight, ratio = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); }
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  const projection = timelineProjection(timelineCity, width, height);
  const path = d3.geoPath(projection, context);
  // Base plate: the matcha map as a pale green wash, outlines in blue.
  const outlines = flatOutlines(timelineCity);
  flatFeatures(timelineCity).features.forEach(feature => {
    context.beginPath();
    path(feature);
    context.fillStyle = feature.properties.reliable ? `rgba(0,169,92,${Math.min(0.55, feature.properties.index * 1.3)})` : "rgba(0,120,191,0.05)";
    context.fill();
    if (outlines) return; // grid cells: no borders, the boroughs are drawn below
    context.strokeStyle = "rgba(0,120,191,0.35)";
    context.lineWidth = 0.6;
    context.stroke();
  });
  (outlines ? outlines.features : []).forEach(feature => {
    context.beginPath();
    path(feature);
    context.strokeStyle = "rgba(0,120,191,0.55)";
    context.lineWidth = 0.9;
    context.stroke();
  });
  const stretch = stretchOf(timelineCity);
  const whole = Math.floor(yearFloat), fraction = yearFloat - whole;
  const dotRadius = Math.max(1.1, Math.min(2.4, 900 / Math.sqrt(series.points.length) / 18));
  context.globalCompositeOperation = "multiply";
  for (const [lon, lat, year] of series.points) {
    if (year > whole + 1) break; // points are sorted by year
    const fresh = year === whole + 1;
    if (fresh && fraction <= 0) break;
    const [x, y] = projection([lon * stretch, lat]);
    context.beginPath();
    context.arc(x, y, fresh ? dotRadius * (1 + 2 * (1 - fraction)) : dotRadius, 0, Math.PI * 2);
    context.fillStyle = fresh ? `rgba(255,72,176,${0.25 + 0.6 * fraction})` : "rgba(255,72,176,0.78)";
    context.fill();
  }
  context.globalCompositeOperation = "source-over";
  const shownYear = Math.min(TIMELINE_LAST, fraction > 0.5 ? whole + 1 : whole);
  const cumulative = d3.sum(Object.entries(series.per_year), ([year, n]) => (+year <= shownYear ? n : 0));
  document.getElementById("timeline-year").textContent = shownYear;
  document.getElementById("timeline-count").textContent = `${fmt(cumulative)} flats${shownYear === PANDEMIC_YEAR ? " · the pandemic pause" : ""}`;
  d3.selectAll("#timeline-years .yr").classed("active", year => year <= shownYear).classed("now", year => year === shownYear);
}
function playTimeline() {
  stopTimeline();
  const start = performance.now(), from = TIMELINE_FIRST - 1;
  document.getElementById("timeline-play").textContent = "Pause";
  const frame = now => {
    const year = from + (now - start) / YEAR_MS;
    if (year >= TIMELINE_LAST) { drawTimelineFrame(TIMELINE_LAST); stopTimeline(); return; }
    drawTimelineFrame(year);
    timelinePlaying = requestAnimationFrame(frame);
  };
  timelinePlaying = requestAnimationFrame(frame);
}
function stopTimeline() {
  if (timelinePlaying) cancelAnimationFrame(timelinePlaying);
  timelinePlaying = null;
  document.getElementById("timeline-play").textContent = "Play";
}

/* ---------- Verdict board ---------- */
const CLAIMS = [
  { id: "airbnb", claim: "Matcha follows the tourist flats", question: "does matcha follow the tourist flats?", most: "the most tourist flats", least: "the fewest" },
  { id: "expat", claim: "Matcha follows wealthy expats", question: "does matcha follow wealthy expats?", most: "the most expats", least: "the fewest" },
  { id: "foreign", claim: "Matcha follows foreigners in general", question: "does matcha follow foreigners in general?", most: "the most foreign residents", least: "the fewest" },
  { id: "south", claim: "Matcha follows immigrants from poorer countries", question: "does matcha follow immigrants from poorer countries?", most: "the most of them", least: "the fewest" },
];
const STAMPS = {
  holds: { word: "True", note: "Still true when central areas are only compared with central ones, outer with outer." },
  centre: { word: "Just the centre", note: "Both simply crowd the centre. Compare like for like and the link disappears." },
  opposite: { word: "The opposite", note: "Like for like, more of them means less matcha." },
  none: { word: "No link", note: "No clear difference, like for like." },
};
const VERDICT_ORDER = ["holds", "centre", "none", "opposite"];
let evidence = { key: "bcn", claim: "expat" };
function claimSummary(claim, results) {
  const by = verdict => results.filter(r => r.test.verdict === verdict).map(r => DATA[r.key].name);
  const holds = by("holds"), opposite = by("opposite");
  if (holds.length && !opposite.length) return `True in ${holds.length} of ${results.length} cities.`;
  if (holds.length) return `True in ${listJoin(holds)}. The opposite in ${listJoin(opposite)}.`;
  if (opposite.length) return `The opposite in ${listJoin(opposite)}.`;
  return "No city shows it once the centre is taken out.";
}
function drawBoard() {
  const board = d3.select("#board");
  board.selectAll("*").remove();
  CLAIMS.forEach(claim => {
    const results = CITY_KEYS.filter(key => DATA[key].tests?.[claim.id])
      .map(key => ({ key, test: DATA[key].tests[claim.id] }))
      .sort((a, b) => VERDICT_ORDER.indexOf(a.test.verdict) - VERDICT_ORDER.indexOf(b.test.verdict));
    const row = board.append("div").attr("class", "claim").attr("role", "row");
    const head = row.append("div").attr("class", "claim-head");
    head.append("h3").text(claim.claim);
    head.append("p").text(claimSummary(claim, results));
    const stamps = row.append("div").attr("class", "stamps");
    results.forEach((result, i) => {
      stamps.append("button").attr("type", "button").attr("role", "gridcell")
        .attr("class", `stamp ${result.test.verdict}`).attr("data-key", result.key).attr("data-claim", claim.id)
        .style("--tilt", `${[-4, 3, -2, 5, -3, 2, -5][i % 7]}deg`)
        .style("--delay", `${i * 90}ms`)
        .html(`<span>${DATA[result.key].name}</span><b>${STAMPS[result.test.verdict].word}</b>`)
        .on("click", () => { evidence = { ...evidence, key: result.key, claim: claim.id }; drawEvidence(); });
    });
  });
  const root = document.getElementById("board");
  if (REDUCED) root.classList.add("stamped"); else onView(root, () => root.classList.add("stamped"));
  drawEvidence();
}
/** Rings glyph: the city split into an inner and an outer band. */
const RINGS_SVG = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="20" cy="20" r="11" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="20" cy="20" r="3.5" fill="currentColor"/></svg>`;
const EVIDENCE_VIEWS = [
  { view: "overall", title: "Across the whole city", note: "Top quarter against bottom quarter." },
  { view: "same_distance", title: "Like for like", note: "Central against central, outer against outer. Trend shops, expats and tourist flats all crowd the centre; this view checks whether the link survives without that." },
];
function drawEvidence() {
  const claim = CLAIMS.find(c => c.id === evidence.claim);
  const test = DATA[evidence.key].tests[evidence.claim];
  d3.selectAll("#board .stamp").classed("selected", function () {
    return this.dataset.key === evidence.key && this.dataset.claim === evidence.claim;
  });
  const root = d3.select("#evidence");
  if (root.select(".views").empty()) {
    root.html("");
    root.append("h3");
    root.append("p").attr("class", "definition");
    const views = root.append("div").attr("class", "views");
    EVIDENCE_VIEWS.forEach(({ view, title, note }) => {
      const block = views.append("div").attr("class", `view ${view}`);
      const head = block.append("div").attr("class", "view-head");
      if (view === "same_distance") head.append("span").attr("class", "rings").html(RINGS_SVG);
      head.append("b").text(title);
      block.append("p").attr("class", "view-note").text(note);
      ["high", "low"].forEach(side => {
        const bar = block.append("div").attr("class", `bar ${side}`);
        bar.append("span").attr("class", "bar-label");
        bar.append("div").attr("class", "track").append("i");
        bar.append("b").attr("class", "bar-value");
      });
    });
    root.append("p").attr("class", "verdict-note");
  }
  root.select("h3").text(`${DATA[evidence.key].name}: ${claim.question}`);
  root.select(".definition").text(test.definition ? `Here that means ${test.definition}. ${test.n} neighbourhoods.` : `${test.n} neighbourhoods compared.`);
  const scale = Math.max(test.overall.high, test.overall.low, test.same_distance.high, test.same_distance.low, 0.3);
  EVIDENCE_VIEWS.forEach(({ view }) => {
    const values = test[view];
    [["high", `With ${claim.most}`], ["low", `With ${claim.least}`]].forEach(([side, label]) => {
      const bar = root.select(`.view.${view} .bar.${side}`);
      bar.select(".bar-label").text(label);
      bar.select(".track i").transition().duration(REDUCED ? 0 : MOTION_MS * 1.4).ease(EASE).style("width", `${values[side] / scale * 100}%`);
      bar.select(".bar-value").text(pct(values[side]));
    });
  });
  root.select(".verdict-note").attr("class", `verdict-note ${test.verdict}`).text(`${STAMPS[test.verdict].word}. ${STAMPS[test.verdict].note}`);
}

/* ---------- Barcelona: residents vs tourists ---------- */
const BCN_VIEWS = {
  expat: { label: "Expat residents", field: "expat_share_2026", prefix: "Global North expat", axis: "Global North expats, share of residents", scale: () => d3.scaleLinear(), format: d3.format(".0%") },
  airbnb: { label: "Tourist flats", field: "airbnb_entire_per_km2", prefix: "Entire-home Airbnbs", axis: "Entire-home Airbnbs per km²", scale: () => d3.scaleSqrt(), format: d3.format(",.0f") },
};
let bcnView = "expat";
const LEADER_MIN = 14; // px a label must move before it gets a leader line
function drawBcn() {
  const root = document.getElementById("bcn");
  const expat = correlation("bcn", BCN_VIEWS.expat.prefix), airbnb = correlation("bcn", BCN_VIEWS.airbnb.prefix);
  const residentsWin = expat.partial_rho_ctrl_distance > airbnb.partial_rho_ctrl_distance;
  const title = document.getElementById("bcn-title");
  title.textContent = "In Barcelona it’s the ";
  const em = document.createElement("em");
  em.textContent = residentsWin ? "residents" : "tourist flats";
  title.append(em, `, not the ${residentsWin ? "tourists" : "residents"}.`);

  d3.select("#bcn-switch").selectAll("button").data(Object.keys(BCN_VIEWS)).join("button")
    .attr("class", "pill").attr("type", "button").text(d => BCN_VIEWS[d].label)
    .on("click", (_, view) => { bcnView = view; update(); });

  root.innerHTML = "";
  const width = root.clientWidth, height = root.clientHeight;
  const plot = { left: 46, right: width - 16, top: 22, bottom: height - 44 };
  const svg = d3.select(root).append("svg").attr("width", width).attr("height", height).attr("role", "img");
  const points = reliableAreas("bcn").map(f => f.properties);
  const y = d3.scaleLinear().domain([0, d3.max(points, p => p.index)]).nice().range([plot.bottom, plot.top]);
  svg.append("g").attr("class", "axis").attr("transform", `translate(${plot.left},0)`)
    .call(d3.axisLeft(y).ticks(5).tickFormat(d3.format(".0%")).tickSize(-(plot.right - plot.left)))
    .call(g => g.select(".domain").remove())
    .call(g => g.selectAll(".tick line").attr("stroke-dasharray", "2 4"));
  svg.append("text").attr("class", "lab").attr("x", 0).attr("y", plot.top - 10).text("Matcha Index ↑");
  const xAxis = svg.append("g").attr("class", "axis").attr("transform", `translate(0,${plot.bottom})`);
  const xLabel = svg.append("text").attr("class", "lab").attr("x", plot.right).attr("y", height - 6).attr("text-anchor", "end");
  const dots = svg.append("g").style("mix-blend-mode", "multiply").selectAll("circle").data(points).join("circle")
    .attr("r", 7).attr("fill-opacity", 0.8).attr("cy", p => y(p.index))
    .on("pointermove", (event, p) => showTip(event, shortName(p.name), `${pct(p.index)} matcha · ${BCN_VIEWS.expat.format(p.expat_share_2026)} expats · ${BCN_VIEWS.airbnb.format(p.airbnb_entire_per_km2)} Airbnbs/km²`))
    .on("pointerleave", hideTip);
  const labelled = points.slice().sort((a, b) => b.index - a.index).slice(0, 3);
  const leaders = svg.append("g").selectAll("line").data(labelled).join("line").attr("stroke", INK.soft).attr("stroke-width", 1);
  const names = svg.append("g").selectAll("text").data(labelled).join("text").attr("class", "lab-name")
    .attr("y", p => y(p.index) - 12).attr("text-anchor", "middle").text(p => shortName(p.name));
  let first = true;

  function update() {
    const view = BCN_VIEWS[bcnView];
    d3.selectAll("#bcn-switch .pill").attr("aria-pressed", d => String(d === bcnView));
    const x = view.scale().domain([0, d3.max(points, p => p[view.field])]).nice().range([plot.left, plot.right]);
    const t = svg.transition().duration(REDUCED || first ? 0 : MOTION_MS * 1.4).ease(EASE);
    first = false;
    xAxis.transition(t).call(d3.axisBottom(x).ticks(5).tickFormat(view.format)).call(g => g.select(".domain").attr("stroke", INK.rule));
    xLabel.text(`${view.axis} →`);
    dots.transition(t).attr("cx", p => x(p[view.field])).attr("fill", bcnView === "expat" ? INK.green : INK.blue);
    // Each label tries above, left, right and below its dot (boxes from approximate text width);
    // only when all three collide is it stacked upward, with a leader line back to the dot.
    const boxes = [];
    const overlaps = c => boxes.some(b => c.x0 < b.x1 + 4 && c.x1 > b.x0 - 4 && Math.abs(b.y - c.y) < 15);
    const spots = new Map(labelled.map(p => {
      const dx = x(p[view.field]), dy = y(p.index), w = shortName(p.name).length * 7.2;
      const box = (lx, ly, anchor) => {
        const x0 = anchor === "middle" ? lx - w / 2 : anchor === "end" ? lx - w : lx;
        return { lx, ly, anchor, x0, x1: x0 + w, y: ly };
      };
      const candidates = [box(dx, dy - 12, "middle"), box(dx - 11, dy + 4, "end"), box(dx + 11, dy + 4, "start"), box(dx, dy + 22, "middle")]
        .filter(c => c.x0 >= 0 && c.x1 <= plot.right);
      let spot = candidates.find(c => !overlaps(c));
      if (!spot) {
        spot = box(Math.min(Math.max(dx, plot.left + w / 2), plot.right - w / 2), dy - 12, "middle");
        while (overlaps(spot)) spot = box(spot.lx, spot.ly - 15, "middle");
        spot.stacked = true;
      }
      boxes.push(spot);
      return [p, spot];
    }));
    names.attr("text-anchor", p => spots.get(p).anchor)
      .transition(t).attr("x", p => spots.get(p).lx).attr("y", p => spots.get(p).ly);
    leaders.transition(t)
      .attr("x1", p => x(p[view.field])).attr("y1", p => y(p.index) - 7)
      .attr("x2", p => spots.get(p).lx).attr("y2", p => spots.get(p).ly + 3)
      .attr("stroke-opacity", p => (spots.get(p).stacked && y(p.index) - 12 - spots.get(p).ly > LEADER_MIN ? 1 : 0));
    const row = correlation("bcn", view.prefix), strong = row.partial_p_value < P_SIGNIFICANT;
    const rho = document.getElementById("bcn-rho");
    const value = document.createElement("span"), label = document.createElement("span");
    value.className = "value";
    label.className = "label";
    value.textContent = signed(row.partial_rho_ctrl_distance);
    value.style.color = strong ? INK.green : INK.blue;
    label.textContent = strong
      ? `Strong link, even at equal distance from Plaça Catalunya. Spearman ρ, ${row.n} barris.`
      : `No link once distance from Plaça Catalunya is removed. Spearman ρ, ${row.n} barris.`;
    rho.replaceChildren(value, label);
    svg.attr("aria-label", `Barcelona barris: Matcha Index against ${view.axis}. Correlation at equal distance from the centre ${row.partial_rho_ctrl_distance.toFixed(2)}.`);
  }
  update();
}
// Barcelona's official barri names are long; show the name locals use.
const SHORT_NAMES = {
  "Sant Pere, Santa Caterina i la Ribera": "El Born",
  "la Dreta de l'Eixample": "Dreta de l’Eixample",
  "l'Antiga Esquerra de l'Eixample": "Antiga Esquerra",
  "la Nova Esquerra de l'Eixample": "Nova Esquerra",
  "el Camp de l'Arpa del Clot": "Camp de l’Arpa",
  "la Vila Olímpica del Poblenou": "Vila Olímpica",
  "Sant Gervasi - Galvany": "Galvany",
  "Sant Gervasi - la Bonanova": "La Bonanova",
  "el Parc i la Llacuna del Poblenou": "Parc i la Llacuna",
};
const shortName = name => SHORT_NAMES[name] || name;

/* ---------- Game: which is more matcha? ---------- */
const GAME_ROUNDS = 10;
const GAME_MIN_PLACES = 60; // well-known, well-measured neighbourhoods only
const GAME_MIN_GAP = 0.04; // no coin flips
const GAME_TITLES = [
  [3, "Corner-bar loyalist"],
  [6, "Flat-white curious"],
  [8, "Oat-milk regular"],
  [10, "Matcha sommelier"],
];
const game = { round: 0, score: 0, pair: null, answered: false, random: d3.randomLcg(Date.now() % 1e9) };
function gamePool() {
  // Mexico City's grid cells are squares named after nearby colonias: not fair game.
  return allScored().filter(({ key, feature }) => DATA[key].unit !== "1.5 km cell"
    && feature.properties.trend + feature.properties.traditional >= GAME_MIN_PLACES);
}
function nextPair() {
  const pool = gamePool();
  const pick = () => pool[Math.floor(game.random() * pool.length)];
  for (let tries = 0; tries < 200; tries += 1) {
    const a = pick(), b = pick();
    if (a.key !== b.key && Math.abs(a.feature.properties.index - b.feature.properties.index) >= GAME_MIN_GAP) return [a, b];
  }
  return [pool[0], pool[1]];
}
function silhouette(container, entry, reveal) {
  const size = 150;
  const svg = d3.select(container).append("svg").attr("viewBox", `0 0 ${size} ${size}`).attr("aria-hidden", "true");
  const flat = flatFeatures(entry.key).features[DATA[entry.key].geo.features.indexOf(entry.feature)];
  const path = d3.geoPath(d3.geoIdentity().reflectY(true).fitExtent([[8, 8], [size - 8, size - 8]], flat));
  svg.append("path").attr("d", path(flat)).attr("fill", reveal ? screenFill(entry.feature.properties) : "none")
    .attr("stroke", INK.blue).attr("stroke-width", 1.4);
}
function startGame() {
  game.round = 0;
  game.score = 0;
  playRound();
}
function playRound() {
  game.round += 1;
  game.pair = nextPair();
  game.answered = false;
  renderDuel();
}
function renderDuel(choice = null) {
  const duel = document.getElementById("duel");
  duel.innerHTML = "";
  const [a, b] = game.pair;
  const winner = a.feature.properties.index > b.feature.properties.index ? 0 : 1;
  game.pair.forEach((entry, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `contender${game.answered ? (i === winner ? " won" : " lost") : ""}${choice === i ? " chosen" : ""}`;
    button.disabled = game.answered;
    const shape = document.createElement("div");
    shape.className = "shape";
    silhouette(shape, entry, game.answered);
    const name = document.createElement("b");
    name.textContent = shortName(entry.feature.properties.name);
    const city = document.createElement("span");
    city.textContent = DATA[entry.key].name;
    button.append(shape, name, city);
    if (game.answered) {
      const value = document.createElement("strong");
      value.className = "reveal";
      countUp(value, entry.feature.properties.index, pct, MOTION_MS * 1.6);
      button.append(value);
      if (i === winner) {
        const stamp = document.createElement("em");
        stamp.className = "stamp-won";
        stamp.textContent = "More matcha";
        button.append(stamp);
      }
    }
    button.addEventListener("click", () => answer(i));
    duel.append(button);
    if (i === 0) {
      const versus = document.createElement("span");
      versus.className = "versus";
      versus.textContent = "or";
      duel.append(versus);
    }
  });
  renderGameChrome(choice !== null && choice === winner);
}
function answer(choice) {
  if (game.answered) return;
  game.answered = true;
  const [a, b] = game.pair;
  const winner = a.feature.properties.index > b.feature.properties.index ? 0 : 1;
  if (choice === winner) game.score += 1;
  renderDuel(choice);
}
function gameTitle(score) {
  return GAME_TITLES.find(([max]) => score <= max)[1];
}
function renderGameChrome(correct) {
  const score = document.getElementById("game-score");
  const actions = document.getElementById("game-actions");
  actions.innerHTML = "";
  score.textContent = game.answered
    ? `${correct ? "Yes!" : "Nope."} ${game.score} of ${game.round}`
    : `Round ${game.round} of ${GAME_ROUNDS} · ${game.score} right`;
  if (!game.answered) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "pill primary";
  if (game.round < GAME_ROUNDS) {
    button.textContent = "Next pair";
    button.addEventListener("click", playRound);
    actions.append(button);
    return;
  }
  const result = `I scored ${game.score}/${GAME_ROUNDS} on The Matcha Index: ${gameTitle(game.score)}.`;
  score.textContent = `${game.score}/${GAME_ROUNDS}: ${gameTitle(game.score)}`;
  button.textContent = "Play again";
  button.addEventListener("click", startGame);
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "pill";
  copy.textContent = "Copy my score";
  copy.addEventListener("click", () => {
    navigator.clipboard.writeText(result)
      .then(() => { copy.textContent = "Copied"; })
      .catch(() => { copy.textContent = result; copy.classList.add("fallback"); });
  });
  actions.append(button, copy);
}

/* ---------- Colophon ---------- */
function writeCaveat() {
  const cities = CITY_KEYS.map(k => `${DATA[k].name} ${DATA[k].n_reliable}`).join(", ");
  document.getElementById("caveat").textContent =
    "These are links between neighbourhoods: they show where trend shops, residents and tourist flats meet, not which one brings the other. " +
    "Nationality detail exists for Barcelona (Global North vs the rest) and Berlin (EU vs non-EU); Madrid and Paris publish foreign vs national only; Lisbon, Bogotá and Mexico City have tourist flats only, Medellín neither. " +
    `Neighbourhoods scored: ${cities}.`;
}

/* ---------- Tooltip ---------- */
const tip = document.getElementById("tip");
function showTip(event, title, body) {
  const heading = document.createElement("b"), text = document.createElement("span");
  heading.textContent = title;
  text.textContent = body;
  tip.replaceChildren(heading, text);
  tip.style.opacity = 1;
  const box = tip.getBoundingClientRect();
  const left = event.clientX + 16 + box.width > window.innerWidth ? event.clientX - box.width - 12 : event.clientX + 16;
  const top = event.clientY + 16 + box.height > window.innerHeight ? event.clientY - box.height - 12 : event.clientY + 16;
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}
function hideTip() { tip.style.opacity = 0; }

/* ---------- Boot ---------- */
function drawCharts() {
  drawSorter();
  drawMap();
  drawBcn();
  if (timeline) renderTimelineChrome();
}
buildInks();
buildSearchIndex();
setupHero();
setupSearch();
document.getElementById("joke-count").textContent = fmt(totalPlaces());
drawSorter();
drawFormula();
buildTour();
setupTabs();
drawMapKey();
drawMap();
setupTimeline();
drawBoard();
drawBcn();
startGame();
writeCaveat();
let resizeTimer = null;
let lastWidth = window.innerWidth;
window.addEventListener("resize", () => {
  if (window.innerWidth === lastWidth) return; // a mobile URL bar changes the height only
  lastWidth = window.innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { drawHero(); drawCharts(); }, 150);
});
