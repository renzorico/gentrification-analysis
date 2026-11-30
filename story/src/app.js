/* The Matcha Index: riso-zine data story. Expects window.DATA (src/export_story.py) and d3. */

const INK = { green: "#00a95c", pink: "#ff48b0", blue: "#0078bf", black: "#1d1d1b", soft: "#4b4d55", rule: "#d7d9e0", stock: "#fdfdfb" };
const CITY_KEYS = Object.keys(DATA);
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const MOTION_MS = 650;
const EASE = d3.easeExpOut;

// Halftone screen: one dot per cell, dot radius grows with the Matcha Index.
const BIN_EDGES = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35];
const SCREEN_CELL = 6;
const SCREEN_ANGLE = 15; // riso green screen angle, degrees
const DOT_RADII = [0.45, 0.85, 1.2, 1.5, 1.8, 2.1, 2.45, 2.85];
const HERO_CYCLE_MS = 3600;
const TOP_STICKERS = 3;
const NARROW = 640; // px; below this charts drop secondary labels
const STICKER_PAD = 6;

const pct = value => `${Math.round(value * 100)}%`;
const fmt = d3.format(",");
const levelOf = value => d3.bisectRight(BIN_EDGES, value);
const fold = text => (text || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const reliableAreas = key => DATA[key].geo.features.filter(f => f.properties.reliable && f.properties.name);
const ranked = key => reliableAreas(key).slice().sort((a, b) => b.properties.index - a.properties.index);

/* ---------- Inks: halftone patterns shared by every map ---------- */
function buildInks() {
  const defs = d3.select("#inks");
  DOT_RADII.forEach((radius, level) => {
    const pattern = defs.append("pattern").attr("id", `screen-${level}`)
      .attr("width", SCREEN_CELL).attr("height", SCREEN_CELL)
      .attr("patternUnits", "userSpaceOnUse").attr("patternTransform", `rotate(${SCREEN_ANGLE})`);
    pattern.append("circle").attr("cx", SCREEN_CELL / 2).attr("cy", SCREEN_CELL / 2).attr("r", radius).attr("fill", INK.green);
  });
  // Rank screens in blue and pink, for maps compared side by side with the matcha one.
  [["blue", INK.blue], ["pink", INK.pink]].forEach(([name, colour]) => DOT_RADII.forEach((radius, level) => {
    const pattern = defs.append("pattern").attr("id", `screen-${name}-${level}`)
      .attr("width", SCREEN_CELL).attr("height", SCREEN_CELL)
      .attr("patternUnits", "userSpaceOnUse").attr("patternTransform", `rotate(${SCREEN_ANGLE})`);
    pattern.append("circle").attr("cx", SCREEN_CELL / 2).attr("cy", SCREEN_CELL / 2).attr("r", radius).attr("fill", colour);
  }));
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

/** Fit the scored areas to the box. Unscored rural fringes (El Pardo, Sumapaz, Medellín's
 * corregimientos) would otherwise shrink the city to a corner; they bleed off the edge instead. */
function cityProjection(key, width, height, pad) {
  const collection = flatFeatures(key);
  const scored = collection.features.filter(f => f.properties.reliable);
  const target = scored.length ? { type: "FeatureCollection", features: scored } : collection;
  return d3.geoIdentity().reflectY(true).fitExtent([[pad, pad], [width - pad, height - pad]], target);
}
/** Draw a city as two riso plates: green halftone (the index) and a blue outline plate, slightly off register. */
function drawPlates(svg, key, width, height, pad) {
  const collection = flatFeatures(key);
  const projection = cityProjection(key, width, height, pad);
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
  // Each pile spans exactly the text column under it (same gap as .piles), edge to edge.
  const columnGap = parseFloat(getComputedStyle(document.querySelector(".piles")).columnGap) || 0;
  const pileWidth = (width - columnGap) / 2;
  const columns = Math.floor((pileWidth - radius * 2) / gap) + 1;
  const step = (pileWidth - radius * 2) / (columns - 1);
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
    dot.x1 = (dot.trend ? 0 : pileWidth + columnGap) + radius + column * step;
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

/** The index, said with squares: 10 places in the median neighbourhood and in the most
 * matcha one, then every neighbourhood as one dot in a swarm so the two can be told apart. */
const SWARM_LABEL_ROOM = 40; // px above the swarm for the median and max tags
function dodge(items, position, radius) {
  // Beeswarm: each dot (in x order) takes the free spot closest to the middle line.
  const diameter2 = (radius * 2) ** 2, placed = [];
  return items.slice().sort((a, b) => position(a) - position(b)).map(item => {
    const cx = position(item);
    const near = placed.filter(q => Math.abs(q.cx - cx) < radius * 2);
    const candidates = [0, ...near.flatMap(q => { const dy = Math.sqrt(diameter2 - (q.cx - cx) ** 2); return [q.cy + dy, q.cy - dy]; })]
      .sort((m, n) => Math.abs(m) - Math.abs(n));
    const cy = candidates.find(y => near.every(q => (q.cx - cx) ** 2 + (q.cy - y) ** 2 >= diameter2 - 0.01));
    const dot = { ...item, cx, cy };
    placed.push(dot);
    return dot;
  });
}
let swarmCity = null;
function drawFormula() {
  const root = document.getElementById("formula");
  root.innerHTML = "";
  // Every scored area counts here, named or not (Mexico City has a few unnamed cells).
  const scored = CITY_KEYS.flatMap(key => DATA[key].geo.features.filter(f => f.properties.reliable)
    .map(feature => ({ key, feature, value: feature.properties.index })));
  const leader = scored.reduce((a, b) => (b.value > a.value ? b : a));
  const median = d3.median(scored, s => s.value);
  const intro = document.createElement("p");
  intro.className = "formula-intro";
  intro.innerHTML = "The <b>Matcha Index</b> is the green share: out of every 10 places, how many are trend.";
  root.append(intro);
  const cards = document.createElement("div");
  cards.className = "waffles";
  root.append(cards);
  [
    { tag: "Median", kind: "median", label: "The typical neighbourhood", value: median, note: `half of all ${fmt(scored.length)} score less, half more` },
    { tag: "Max", kind: "max", label: placeName(leader.key, leader.feature), value: leader.value, note: "the most matcha neighbourhood of all eight cities" },
  ].forEach(row => {
    const card = document.createElement("div");
    card.className = `waffle-card ${row.kind}`;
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
    text.innerHTML = "<b></b><span></span><small></small>";
    text.children[0].textContent = pct(row.value);
    text.children[1].textContent = row.label;
    text.children[2].textContent = row.note;
    card.append(tag, cells, text);
    cards.append(card);
  });

  // The swarm: one dot per neighbourhood; the median sits in the crowd, the max far out alone.
  const swarm = document.createElement("div");
  swarm.className = "swarm";
  root.append(swarm);
  const width = swarm.clientWidth, narrow = width < NARROW;
  const radius = narrow ? 2.4 : 4;
  // Dots run edge to edge: 0% on the text's left edge, the max on the right edge.
  const x = d3.scaleLinear().domain([0, leader.value]).range([radius, width - radius]);
  const dots = dodge(scored, s => x(s.value), radius + 0.4);
  const spread = d3.max(dots, d => Math.abs(d.cy)) + radius;
  const middle = SWARM_LABEL_ROOM + spread, axisY = middle + spread + 8;
  const height = axisY + 26;
  const svg = d3.select(swarm).append("svg").attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", `All ${scored.length} neighbourhoods by Matcha Index: median ${pct(median)}, maximum ${pct(leader.value)}.`);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${axisY})`)
    .call(d3.axisBottom(x).tickValues(d3.range(0, leader.value, narrow ? 0.1 : 0.05)).tickFormat(d3.format(".0%")).tickSize(0))
    .call(g => g.select(".domain").remove())
    .call(g => g.select(".tick text").attr("text-anchor", "start").attr("dx", -radius));
  const medianLine = svg.append("line").attr("x1", x(median)).attr("x2", x(median)).attr("y1", SWARM_LABEL_ROOM - 6).attr("y2", axisY - 4)
    .attr("stroke", INK.blue).attr("stroke-width", 3).attr("stroke-linecap", "round");
  const medianTag = svg.append("text").attr("class", "swarm-tag median").attr("x", x(median)).attr("y", SWARM_LABEL_ROOM - 14)
    .attr("text-anchor", "middle").text(`median ${pct(median)}`);
  const marks = svg.append("g").style("mix-blend-mode", "multiply").selectAll("circle").data(dots).join("circle")
    .attr("class", "swarm-dot").attr("r", radius).attr("cx", d => d.cx).attr("cy", d => middle + d.cy)
    .attr("fill", d => (d === dots.find(q => q.feature === leader.feature) ? INK.pink : INK.green))
    .on("pointerenter", function (event, d) {
      d3.select(this).raise().attr("r", radius * 2);
      showTip(event, d.feature.properties.name ? shortName(d.feature.properties.name) : `A ${DATA[d.key].unit}`, `${DATA[d.key].name} · ${pct(d.value)} matcha`);
    })
    .on("pointermove", (event, d) => showTip(event, d.feature.properties.name ? shortName(d.feature.properties.name) : `A ${DATA[d.key].unit}`, `${DATA[d.key].name} · ${pct(d.value)} matcha`))
    .on("pointerleave", function () { d3.select(this).attr("r", radius); hideTip(); })
    .on("click", (_, d) => openCity(d.key, d.feature));
  const maxDot = dots.find(d => d.feature === leader.feature);
  const maxTag = svg.append("text").attr("class", "swarm-tag max").attr("x", maxDot.cx).attr("y", SWARM_LABEL_ROOM - 14)
    .attr("text-anchor", "end").text(`max ${pct(leader.value)}`);
  const maxLeader = svg.append("line").attr("x1", maxDot.cx).attr("x2", maxDot.cx).attr("y1", SWARM_LABEL_ROOM - 6).attr("y2", middle + maxDot.cy - radius - 3)
    .attr("stroke", INK.pink).attr("stroke-width", 2).attr("stroke-dasharray", "3 3");

  // City chips: light up one city's neighbourhoods in the swarm.
  const chips = document.createElement("div");
  chips.className = "tabs swarm-cities";
  chips.setAttribute("role", "group");
  chips.setAttribute("aria-label", "Highlight a city");
  root.append(chips);
  const highlight = () => {
    marks.classed("faded", d => swarmCity !== null && d.key !== swarmCity);
    d3.select(chips).selectAll("button").attr("aria-pressed", key => String(key === swarmCity));
  };
  d3.select(chips).selectAll("button").data(CITY_KEYS).join("button")
    .attr("class", "pill").attr("type", "button").text(key => DATA[key].name)
    .on("click", (_, key) => { swarmCity = swarmCity === key ? null : key; highlight(); });
  highlight();

  const reveal = () => {
    root.classList.add("shown");
    if (REDUCED) return;
    // Dots rain down onto the line in a left-to-right wave, then the two markers land.
    const wave = MOTION_MS * 2.2;
    marks.attr("cy", d => middle + d.cy - 160 - Math.random() * 60).attr("opacity", 0)
      .transition().delay(d => (d.cx / width) * wave).duration(MOTION_MS * 1.3).ease(d3.easeBounceOut)
      .attr("cy", d => middle + d.cy).attr("opacity", 1);
    const after = wave + MOTION_MS;
    medianLine.attr("y2", SWARM_LABEL_ROOM - 6).transition().delay(after).duration(MOTION_MS).ease(EASE).attr("y2", axisY - 4);
    [medianTag, maxTag].forEach((tag, i) => tag.attr("opacity", 0).transition().delay(after + i * 250).duration(MOTION_MS).attr("opacity", 1));
    maxLeader.attr("opacity", 0).transition().delay(after + 250).duration(MOTION_MS).attr("opacity", 1);
  };
  if (REDUCED) root.classList.add("shown"); else onView(swarm, reveal);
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
  const who = add("div", "card-id");
  add("div", "name", p.name ? shortName(p.name) : `A ${city.unit} in ${city.name}`, who);
  add("div", "group", [p.group, city.name].filter(Boolean).join(" · "), who);
  if (rank) add("div", "rank", `#${rank} of ${city.n_reliable} in ${city.name}`, who);
  const score = add("div", "card-score");
  if (!p.reliable) { add("div", "none", `Only ${p.trend + p.traditional} places here, too few to score.`, score); return; }
  const big = add("div", "big", pct(p.index), score);
  add("small", "", " matcha", big);
  const split = add("div", "split", undefined, score);
  const trendBar = add("i", "", undefined, split), tradBar = add("i", "", undefined, split);
  trendBar.style.flex = String(p.trend);
  tradBar.style.flex = String(p.traditional);
  const counts = add("div", "counts", undefined, score);
  add("span", "trend", `${fmt(p.trend)} trend`, counts);
  add("span", "trad", `${fmt(p.traditional)} traditional`, counts);
  if (!p.name) return;
  const twins = add("div", "card-twins");
  add("span", "twins-label", "Same score elsewhere", twins);
  twinsOf(mapCity, feature).forEach(twin => {
    const button = add("button", "twin", undefined, twins);
    button.type = "button";
    const name = document.createElement("span"), value = document.createElement("b");
    name.textContent = `${shortName(twin.feature.properties.name)}, ${DATA[twin.key].name}`;
    value.textContent = pct(twin.feature.properties.index);
    button.append(name, value);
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
  if (tests.expat?.verdict === "holds") return "More expats, more matcha. And not just in the centre.";
  if (tests.foreign?.verdict === "opposite") return "Twist: more foreign residents, less matcha.";
  if (tests.airbnb?.verdict === "holds") return "Matcha and tourist flats move in together.";
  if (tests.airbnb?.verdict === "centre") return "Matcha and tourist flats both crowd the centre, and that's all.";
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
  return cityProjection(key, width, height, 10);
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

/* ---------- Verdict: claims down, cities across, one stamp per cell ---------- */
const CLAIMS = [
  { id: "airbnb", label: "Tourist flats", question: "does matcha follow the tourist flats?", most: "the most tourist flats", least: "the fewest" },
  { id: "expat", label: "Wealthy expats", question: "does matcha follow wealthy expats?", most: "the most expats", least: "the fewest" },
  { id: "foreign", label: "Foreigners overall", question: "does matcha follow foreigners in general?", most: "the most foreign residents", least: "the fewest" },
  { id: "south", label: "Migrants from poorer countries", question: "does matcha follow immigrants from poorer countries?", most: "the most of them", least: "the fewest" },
];
const STAMPS = {
  holds: { word: "True", key: "holds centre vs centre", note: "It holds even comparing centre with centre and outskirts with outskirts." },
  centre: { word: "Centre", key: "only because both crowd the centre", note: "Both simply crowd the centre. Compare centre with centre and the link disappears." },
  opposite: { word: "Opposite", key: "more of them, less matcha", note: "Comparing centre with centre, more of them means less matcha." },
  none: { word: "No link", key: "no clear difference", note: "No clear difference, in the centre or outside it." },
};
const VERDICT_ORDER = ["holds", "centre", "opposite", "none"];
const CITY_SHORT = { cdmx: "CDMX" };
let evidence = { key: "madrid", claim: "airbnb" };
function drawBoard() {
  const board = d3.select("#board").style("--cities", CITY_KEYS.length);
  board.selectAll("*").remove();
  board.append("div").attr("class", "corner").attr("role", "columnheader").text("Matcha follows…");
  CITY_KEYS.forEach(key => board.append("div").attr("class", "city-head").attr("role", "columnheader")
    .attr("title", DATA[key].name).text(CITY_SHORT[key] || DATA[key].name));
  CLAIMS.forEach(claim => {
    board.append("div").attr("class", "claim-label").attr("role", "rowheader").text(claim.label);
    CITY_KEYS.forEach((key, i) => {
      const test = DATA[key].tests?.[claim.id];
      if (!test) { board.append("div").attr("class", "cell empty").attr("role", "gridcell").attr("title", "No data for this city").text("·"); return; }
      board.append("button").attr("type", "button").attr("role", "gridcell")
        .attr("class", `cell stamp ${test.verdict}`).attr("data-key", key).attr("data-claim", claim.id)
        .attr("aria-label", `${DATA[key].name}, ${claim.label}: ${STAMPS[test.verdict].word}`)
        .style("--tilt", `${[-4, 3, -2, 5, -3, 2, -5, 4][i % 8]}deg`)
        .style("--delay", `${(CLAIMS.indexOf(claim) * CITY_KEYS.length + i) * 20}ms`)
        .text(STAMPS[test.verdict].word)
        .on("click", () => { evidence = { key, claim: claim.id }; drawEvidence(); });
    });
  });
  d3.select("#verdict-key").selectAll("li").data(VERDICT_ORDER).join("li")
    .html(v => `<span class="stamp ${v}">${STAMPS[v].word}</span> ${STAMPS[v].key}`);
  const root = document.getElementById("board");
  if (REDUCED) root.classList.add("stamped"); else onView(root, () => root.classList.add("stamped"));
  drawEvidence();
}
function drawEvidence() {
  const claim = CLAIMS.find(c => c.id === evidence.claim);
  const test = DATA[evidence.key].tests[evidence.claim];
  d3.selectAll("#board .stamp").classed("selected", function () {
    return this.dataset.key === evidence.key && this.dataset.claim === evidence.claim;
  });
  const root = d3.select("#evidence");
  if (root.select(".bars").empty()) {
    root.html("");
    root.append("p").attr("class", "evidence-city");
    root.append("h3");
    root.append("p").attr("class", "evidence-stamp");
    root.append("p").attr("class", "view-note").text("Centre vs centre: the gap left once central areas are compared only with central ones.");
    const bars = root.append("div").attr("class", "bars");
    ["high", "low"].forEach(side => {
      const bar = bars.append("div").attr("class", `bar ${side}`);
      bar.append("span").attr("class", "bar-label");
      bar.append("div").attr("class", "track").append("i");
      bar.append("b").attr("class", "bar-value");
    });
    root.append("p").attr("class", "whole-city");
  }
  root.select(".evidence-city").text(DATA[evidence.key].name);
  root.select("h3").text(claim.question.charAt(0).toUpperCase() + claim.question.slice(1));
  root.select(".evidence-stamp").attr("class", `evidence-stamp ${test.verdict}`).text(`${STAMPS[test.verdict].word}. ${STAMPS[test.verdict].note}`);
  const values = test.same_distance;
  const scale = Math.max(values.high, values.low, test.overall.high, test.overall.low, 0.3);
  [["high", `Areas with ${claim.most}`], ["low", `Areas with ${claim.least}`]].forEach(([side, label]) => {
    const bar = root.select(`.bar.${side}`);
    bar.select(".bar-label").text(label);
    bar.select(".track i").transition().duration(REDUCED ? 0 : MOTION_MS * 1.4).ease(EASE).style("width", `${values[side] / scale * 100}%`);
    bar.select(".bar-value").text(pct(values[side]));
  });
  root.select(".whole-city").text(`Whole city, before the fair fight: ${pct(test.overall.high)} vs ${pct(test.overall.low)} matcha. ${test.n} neighbourhoods${test.definition ? `; here “${claim.label.toLowerCase()}” means ${test.definition}` : ""}.`);
}

/* ---------- Barcelona: three maps of the same barris, side by side ---------- */
const BCN_MAPS = [
  { id: "index", title: "Matcha Index", ink: "green", field: "index", format: pct },
  { id: "expat", title: "Expat residents", ink: "blue", field: "expat_share_2026", format: d3.format(".0%"), test: "expat", unit: "of residents from rich countries" },
  { id: "airbnb", title: "Tourist flats", ink: "pink", field: "airbnb_entire_per_km2", format: d3.format(",.0f"), test: "airbnb", unit: "entire-home Airbnbs per km²" },
];
const RESEMBLANCE = {
  holds: "Same pattern, even centre vs centre.",
  centre: "Alike in the centre, nothing more.",
  opposite: "The reverse pattern.",
  none: "No resemblance.",
};
const BCN_LEVELS = DOT_RADII.length;
function drawBcn() {
  const root = document.getElementById("bcn");
  const tests = DATA.bcn.tests;
  const residentsWin = tests.expat.verdict === "holds" && tests.airbnb.verdict !== "holds";
  const title = document.getElementById("bcn-title");
  title.textContent = "In Barcelona it’s the ";
  const em = document.createElement("em");
  em.textContent = residentsWin ? "residents" : "tourist flats";
  title.append(em, `, not the ${residentsWin ? "tourists" : "residents"}.`);
  document.getElementById("bcn-caption").textContent =
    `Three maps of the same ${DATA.bcn.n_reliable} barris, each ranked from least (small dots) to most (big dots). Which one looks like the matcha map? Hover a barri to find it in all three.`;

  root.innerHTML = "";
  const collection = flatFeatures("bcn");
  const scored = collection.features.filter(f => f.properties.reliable);
  // Rank screens: every map uses the same eight dot sizes, so shapes can be compared by eye.
  const levelFor = BCN_MAPS.map(map => {
    const sorted = scored.map(f => f.properties[map.field]).sort(d3.ascending);
    return value => Math.min(BCN_LEVELS - 1, Math.floor(d3.bisectLeft(sorted, value) / sorted.length * BCN_LEVELS));
  });
  const panels = BCN_MAPS.map(map => {
    const panel = document.createElement("figure");
    panel.className = `trio-map ${map.ink}`;
    const caption = document.createElement("figcaption");
    const name = document.createElement("b");
    name.textContent = map.title;
    caption.append(name);
    if (map.test) {
      const verdict = tests[map.test].verdict;
      const badge = document.createElement("span");
      badge.className = `resembles ${verdict}`;
      badge.textContent = RESEMBLANCE[verdict];
      caption.append(badge);
    } else {
      const badge = document.createElement("span");
      badge.className = "resembles reference";
      badge.textContent = "The one to match.";
      caption.append(badge);
    }
    panel.append(caption);
    root.append(panel);
    return panel;
  });
  const width = panels[0].clientWidth;
  const projection = d3.geoIdentity().reflectY(true).fitWidth(width, { type: "FeatureCollection", features: scored });
  const path = d3.geoPath(projection);
  const [[, y0], [, y1]] = path.bounds({ type: "FeatureCollection", features: scored });
  const height = Math.ceil(y1 - y0) + 4;
  const svgs = panels.map((panel, i) => {
    const map = BCN_MAPS[i];
    const svg = d3.select(panel).append("svg").attr("viewBox", `0 ${y0 - 2} ${width} ${height}`)
      .attr("role", "img").attr("aria-label", `Barcelona barris by ${map.title.toLowerCase()}.`);
    const green = svg.append("g");
    green.selectAll("path").data(collection.features).join("path").attr("d", path)
      .attr("fill", f => (f.properties.reliable ? `url(#screen-${map.ink === "green" ? "" : `${map.ink}-`}${levelFor[i](f.properties[map.field])})` : "url(#screen-none)"))
      .attr("stroke", INK.blue).attr("stroke-width", 0.6).attr("stroke-opacity", f => (f.properties.reliable ? 0.55 : 0.15))
      .on("pointerenter", (event, f) => pick(event, f))
      .on("pointermove", (event, f) => pick(event, f))
      .on("pointerleave", () => pick(null, null));
    svg.append("g").attr("class", "trio-pick").attr("pointer-events", "none");
    if (!REDUCED) register(green, 10 + i * 4, -8);
    return svg;
  });
  function pick(event, feature) {
    svgs.forEach(svg => svg.select(".trio-pick").selectAll("path").data(feature ? [feature] : []).join("path")
      .attr("d", path).attr("fill", INK.pink).attr("fill-opacity", 0.35).attr("stroke", INK.black).attr("stroke-width", 1.6));
    if (!feature) { hideTip(); return; }
    const p = feature.properties;
    if (!p.reliable) { showTip(event, p.name ? shortName(p.name) : "Unscored area", "Too few places to score."); return; }
    showTip(event, shortName(p.name), BCN_MAPS.map(map => `${map.title}: ${map.format(p[map.field])}`).join(" · "));
  }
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
const SITE_URL = "https://matchaindex.vercel.app";
const game = { round: 0, score: 0, pair: null, answered: false, results: [], random: d3.randomLcg(Date.now() % 1e9) };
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
const DUEL_MAP = { width: 240, height: 180, pad: 6 };
const FLATS_RATIO_MIN = 2; // only mention tourist flats when one side has at least twice as many
/** The contender's whole city, its neighbourhood in pink: where it sits is the clue.
 * After the answer the city's matcha screen prints in. */
function duelMap(container, entry, reveal) {
  const { width, height, pad } = DUEL_MAP;
  const svg = d3.select(container).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("aria-hidden", "true");
  const collection = flatFeatures(entry.key);
  const path = d3.geoPath(cityProjection(entry.key, width, height, pad));
  const target = collection.features[DATA[entry.key].geo.features.indexOf(entry.feature)];
  const city = svg.append("g");
  city.selectAll("path").data(collection.features).join("path").attr("d", path)
    .attr("fill", f => (reveal ? screenFill(f.properties) : "none"))
    .attr("stroke", INK.blue).attr("stroke-width", 0.5).attr("stroke-opacity", 0.45);
  if (reveal) register(city, 10, -6);
  svg.append("path").attr("class", "duel-target").attr("d", path(target))
    .attr("fill", INK.pink).attr("fill-opacity", reveal ? 0.35 : 0.85).attr("stroke", INK.black).attr("stroke-width", 1.8);
  // Small areas vanish at this size: a ring marks the spot.
  const [cx, cy] = path.centroid(target);
  svg.append("circle").attr("class", `duel-ring${reveal ? "" : " pulse"}`).attr("cx", cx).attr("cy", cy).attr("r", 13)
    .attr("fill", "none").attr("stroke", INK.pink).attr("stroke-width", 3);
}
function startGame() {
  game.round = 0;
  game.score = 0;
  game.results = [];
  playRound();
}
function playRound() {
  game.round += 1;
  game.pair = nextPair();
  game.answered = false;
  renderDuel();
}
const winnerOf = pair => (pair[0].feature.properties.index > pair[1].feature.properties.index ? 0 : 1);
const areaLabel = entry => shortName(entry.feature.properties.name);
function cityRank(entry) {
  return ranked(entry.key).indexOf(entry.feature) + 1;
}
function renderDuel(choice = null) {
  const duel = document.getElementById("duel");
  duel.innerHTML = "";
  const winner = winnerOf(game.pair);
  game.pair.forEach((entry, i) => {
    const p = entry.feature.properties;
    const button = document.createElement("button");
    button.type = "button";
    button.className = `contender${game.answered ? (i === winner ? " won" : " lost") : ""}${choice === i ? " chosen" : ""}`;
    button.disabled = game.answered;
    button.setAttribute("aria-label", `${areaLabel(entry)}, ${DATA[entry.key].name}`);
    const key = document.createElement("kbd");
    key.textContent = i === 0 ? "←" : "→";
    const shape = document.createElement("div");
    shape.className = "shape";
    duelMap(shape, entry, game.answered);
    const name = document.createElement("b");
    name.textContent = areaLabel(entry);
    const city = document.createElement("span");
    city.textContent = DATA[entry.key].name;
    button.append(key, shape, name, city);
    if (game.answered) {
      const value = document.createElement("strong");
      value.className = "reveal";
      countUp(value, p.index, pct, MOTION_MS * 1.6);
      const split = document.createElement("div");
      split.className = "split";
      const trendBar = document.createElement("i"), tradBar = document.createElement("i");
      trendBar.style.flex = String(p.trend);
      tradBar.style.flex = String(p.traditional);
      split.append(trendBar, tradBar);
      const counts = document.createElement("small");
      counts.textContent = `${fmt(p.trend)} trend · ${fmt(p.traditional)} traditional · #${cityRank(entry)} of ${DATA[entry.key].n_reliable} in ${DATA[entry.key].name}`;
      button.append(value, split, counts);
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
function oneIn(value) {
  return value > 0 ? `1 in ${Math.max(1, Math.round(1 / value))}` : "none";
}
/** One or two sentences that say why the answer is what it is. */
function duelInsight() {
  const winner = winnerOf(game.pair);
  const won = game.pair[winner], lost = game.pair[1 - winner];
  const lines = [`${areaLabel(won)}: ${oneIn(won.feature.properties.index)} places is trend. ${areaLabel(lost)}: ${oneIn(lost.feature.properties.index)}.`];
  const flatsWon = won.feature.properties.airbnb_entire_per_km2, flatsLost = lost.feature.properties.airbnb_entire_per_km2;
  if (flatsWon > 0 && flatsLost > 0) {
    if (flatsWon / flatsLost >= FLATS_RATIO_MIN) lines.push(`It also has ${Math.round(flatsWon / flatsLost)}× the tourist flats per km².`);
    else if (flatsLost / flatsWon >= FLATS_RATIO_MIN) lines.push(`Yet ${areaLabel(lost)} has ${Math.round(flatsLost / flatsWon)}× the tourist flats per km².`);
  }
  return lines.join(" ");
}
function answer(choice) {
  if (game.answered) return;
  game.answered = true;
  const correct = choice === winnerOf(game.pair);
  if (correct) game.score += 1;
  game.results.push(correct);
  renderDuel(choice);
}
function gameTitle(score) {
  return GAME_TITLES.find(([max]) => score <= max)[1];
}
function renderPips() {
  d3.select("#game-pips").selectAll("i").data(d3.range(GAME_ROUNDS)).join("i")
    .attr("class", i => (i < game.results.length ? (game.results[i] ? "right" : "wrong") : i === game.round - 1 ? "current" : ""));
}
function renderGameChrome(correct) {
  const score = document.getElementById("game-score");
  const actions = document.getElementById("game-actions");
  const insight = document.getElementById("game-insight");
  actions.innerHTML = "";
  renderPips();
  insight.textContent = game.answered ? duelInsight() : "";
  insight.className = `game-insight${game.answered ? (correct ? " right" : " wrong") : ""}`;
  score.textContent = game.answered
    ? `${correct ? "Yes!" : "Nope."} ${game.score} of ${game.round}`
    : `Round ${game.round} of ${GAME_ROUNDS}`;
  if (!game.answered) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "pill primary";
  if (game.round < GAME_ROUNDS) {
    button.textContent = "Next pair →";
    button.addEventListener("click", playRound);
    actions.append(button);
    button.focus({ preventScroll: true });
    return;
  }
  const result = `I scored ${game.score}/${GAME_ROUNDS} on The Matcha Index: ${gameTitle(game.score)}. ${SITE_URL}`;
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
  button.focus({ preventScroll: true });
}
/** ← and → pick a side while the game is on screen. */
function setupGameKeys() {
  const section = document.getElementById("game");
  window.addEventListener("keydown", event => {
    if (game.answered || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof HTMLInputElement) return;
    const box = section.getBoundingClientRect();
    if (box.bottom < 0 || box.top > window.innerHeight) return;
    if (event.key === "ArrowLeft") { answer(0); event.preventDefault(); }
    if (event.key === "ArrowRight") { answer(1); event.preventDefault(); }
  });
}

/* ---------- Colophon: what data each city has ---------- */
const COVERAGE_COLUMNS = [
  { label: "Areas scored", value: key => `${DATA[key].n_reliable} ${DATA[key].unit.endsWith("cell") ? "grid cells" : `${DATA[key].unit}s`}` },
  { label: "Tourist flats", value: key => Boolean(DATA[key].tests?.airbnb) },
  { label: "Foreign residents", value: key => Boolean(DATA[key].tests?.foreign) },
  { label: "By origin", value: key => Boolean(DATA[key].tests?.expat || DATA[key].tests?.south) },
];
function drawCoverage() {
  document.getElementById("recipe-places").textContent = fmt(totalPlaces());
  const table = d3.select("#coverage").style("--columns", COVERAGE_COLUMNS.length);
  table.selectAll("*").remove();
  table.append("span").attr("class", "cov-head").attr("role", "columnheader").text("City");
  COVERAGE_COLUMNS.forEach(column => table.append("span").attr("class", "cov-head").attr("role", "columnheader").text(column.label));
  CITY_KEYS.forEach(key => {
    table.append("span").attr("class", "cov-city").attr("role", "rowheader").text(DATA[key].name);
    COVERAGE_COLUMNS.forEach(column => {
      const value = column.value(key);
      const cell = table.append("span").attr("role", "cell");
      if (typeof value === "string") cell.attr("class", "cov-n").text(value);
      else cell.attr("class", `cov-mark ${value ? "yes" : "no"}`).attr("aria-label", value ? "yes" : "no").text(value ? "✓" : "–");
    });
  });
}

/* ---------- Chapters: side index of the sections, current one highlighted ---------- */
const CHAPTER_FOCUS = 0.4; // a section is current once its top passes 40% of the screen
function setupChapters() {
  const nav = document.getElementById("chapters");
  const entries = [...document.querySelectorAll(".chapter")].map(mark => {
    const section = mark.closest("section, footer");
    const link = document.createElement("a");
    link.href = `#${section.id}`;
    const label = document.createElement("span"), number = document.createElement("i");
    label.textContent = mark.dataset.label;
    number.textContent = mark.querySelector("span").textContent;
    link.append(label, number);
    link.addEventListener("click", event => {
      event.preventDefault();
      mark.scrollIntoView({ block: "start" });
      history.replaceState(null, "", link.hash);
    });
    nav.append(link);
    return { section, mark, link };
  });
  // A shared link with a hash lands on the page break too, not on the padding above it.
  const target = entries.find(({ section }) => `#${section.id}` === location.hash);
  if (target) requestAnimationFrame(() => target.mark.scrollIntoView({ block: "start" }));
  const hero = document.querySelector(".hero");
  let queued = false;
  const update = () => {
    queued = false;
    const focus = window.innerHeight * CHAPTER_FOCUS;
    nav.classList.toggle("visible", hero.getBoundingClientRect().bottom < focus);
    let current = -1;
    entries.forEach(({ section }, i) => { if (section.getBoundingClientRect().top <= focus) current = i; });
    entries.forEach(({ link }, i) => {
      link.classList.toggle("current", i === current);
      link.classList.toggle("read", i < current);
      if (i === current) link.setAttribute("aria-current", "true"); else link.removeAttribute("aria-current");
    });
  };
  window.addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  update();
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
  drawFormula();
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
setupGameKeys();
drawCoverage();
setupChapters();
let resizeTimer = null;
let lastWidth = window.innerWidth;
window.addEventListener("resize", () => {
  if (window.innerWidth === lastWidth) return; // a mobile URL bar changes the height only
  lastWidth = window.innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { drawHero(); drawCharts(); }, 150);
});
