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
const flatCache = new Map();
function flatFeatures(key) {
  if (flatCache.has(key)) return flatCache.get(key);
  const features = DATA[key].geo.features;
  const lat0 = d3.mean(features, f => d3.geoCentroid(f)[1]) * Math.PI / 180;
  const stretch = Math.cos(lat0);
  const ring = coords => coords.map(([x, y]) => [x * stretch, y]);
  const flatten = g => (g.type === "Polygon" ? { type: "Polygon", coordinates: g.coordinates.map(ring) }
    : g.type === "MultiPolygon" ? { type: "MultiPolygon", coordinates: g.coordinates.map(p => p.map(ring)) } : g);
  const collection = { type: "FeatureCollection", features: features.map(f => ({ ...f, geometry: flatten(f.geometry) })) };
  flatCache.set(key, collection);
  return collection;
}

/** Draw a city as two riso plates: green halftone (the index) and a blue outline plate, slightly off register. */
function drawPlates(svg, key, width, height, pad) {
  const collection = flatFeatures(key);
  const projection = d3.geoIdentity().reflectY(true).fitExtent([[pad, pad], [width - pad, height - pad]], collection);
  const path = d3.geoPath(projection);
  const green = svg.append("g").attr("class", "plate-g");
  const shapes = green.selectAll("path").data(collection.features).join("path")
    .attr("d", path).attr("fill", f => screenFill(f.properties));
  const blue = svg.append("g").attr("class", "plate-b").attr("transform", "translate(1.6,1.1)")
    .style("mix-blend-mode", "multiply").attr("pointer-events", "none");
  // Outlines only on scored areas: unscored ones stay a faint hatch (CDMX's empty grid cells).
  blue.selectAll("path").data(collection.features.filter(f => f.properties.reliable)).join("path")
    .attr("d", path).attr("fill", "none").attr("stroke", INK.blue).attr("stroke-width", 0.7).attr("stroke-opacity", 0.75);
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

/* ---------- City map ---------- */
let mapCity = "bcn";
let pinned = null; // the feature the visitor picked (search or click)
function openCity(key, feature = null) {
  mapCity = key;
  pinned = feature;
  drawMap();
  document.getElementById("map-section").scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "start" });
}
function setupTabs() {
  d3.select("#tabs").selectAll("button").data(CITY_KEYS).join("button")
    .attr("class", "pill").attr("type", "button").attr("role", "tab").text(d => DATA[d].name)
    .on("click", (_, key) => { mapCity = key; pinned = null; drawMap(); });
}
function drawMap() {
  const root = document.getElementById("map");
  root.innerHTML = "";
  const city = DATA[mapCity];
  const top = ranked(mapCity);
  d3.selectAll("#tabs .pill").attr("aria-selected", d => String(d === mapCity));
  const leader = top[0].properties;
  const title = document.getElementById("map-title");
  title.textContent = `${shortName(leader.name)} is ${city.name}’s most `;
  const em = document.createElement("em");
  em.textContent = "matcha";
  title.append(em, ` ${city.unit === "1.5 km cell" ? "corner" : "neighbourhood"}.`);

  // The box follows the city's shape, so wide cities leave no empty band on a phone.
  const [[x0, y0], [x1, y1]] = d3.geoPath(d3.geoIdentity().reflectY(true)).bounds(flatFeatures(mapCity));
  const width = root.clientWidth;
  const height = Math.round(Math.min(Math.max(width * (y1 - y0) / (x1 - x0), MAP_MIN_HEIGHT), window.innerHeight * 0.75, MAP_MAX_HEIGHT));
  root.style.height = `${height}px`;
  const svg = d3.select(root).append("svg").attr("width", width).attr("height", height).attr("role", "img")
    .attr("aria-label", `Map of ${city.name}: denser green dots mean a higher Matcha Index. Highest: ${top.slice(0, 3).map(f => `${f.properties.name} ${pct(f.properties.index)}`).join(", ")}.`);
  const plates = drawPlates(svg, mapCity, width, height, 6);
  register(plates.green);

  const flatOf = feature => plates.collection.features[city.geo.features.indexOf(feature)];
  const originalOf = flat => city.geo.features[plates.collection.features.indexOf(flat)];
  const rankOf = new Map(top.map((f, i) => [f, i + 1]));
  const resting = pinned || top[0];
  const highlight = flat => {
    plates.pick.selectAll("path").data(flat ? [flat] : []).join("path")
      .attr("d", plates.path).attr("fill", INK.pink).attr("fill-opacity", 0.55).attr("stroke", INK.black).attr("stroke-width", 1.4);
  };
  plates.shapes
    .style("cursor", "pointer")
    .on("pointerenter", (_, flat) => { highlight(flat); renderCard(originalOf(flat), rankOf.get(originalOf(flat))); })
    .on("pointerleave", () => { highlight(pinned ? flatOf(pinned) : null); renderCard(resting, rankOf.get(resting)); })
    .on("click", (_, flat) => { pinned = originalOf(flat); highlight(flat); renderCard(pinned, rankOf.get(pinned)); });
  highlight(pinned ? flatOf(pinned) : null);
  renderCard(resting, rankOf.get(resting));
  const stickered = top.slice(0, root.clientWidth < NARROW ? 1 : TOP_STICKERS);
  if (pinned && pinned.properties.reliable && !stickered.includes(pinned)) stickered.unshift(pinned);
  placeStickers(root, plates, stickered.map(flatOf), pinned ? flatOf(pinned) : null);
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
    const candidates = [
      fit(x - w / 2, y - h - 8), fit(x - w / 2, y + 8), fit(x + 10, y - h / 2), fit(x - w - 10, y - h / 2),
    ];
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

function renderCard(feature, rank) {
  const card = document.getElementById("card");
  const p = feature.properties, city = DATA[mapCity];
  card.innerHTML = "";
  const add = (tag, className, text) => {
    const el = document.createElement(tag);
    el.className = className;
    if (text !== undefined) el.textContent = text;
    card.append(el);
    return el;
  };
  add("div", "name", p.name ? shortName(p.name) : `A ${city.unit} in ${city.name}`);
  add("div", "group", [p.group, city.name].filter(Boolean).join(" · "));
  if (!p.reliable) { add("div", "none", `Only ${p.trend + p.traditional} places here, too few to score.`); return; }
  const big = add("div", "big", pct(p.index));
  const small = document.createElement("small");
  small.textContent = " matcha";
  big.append(small);
  const split = add("div", "split");
  const trendBar = document.createElement("i"), tradBar = document.createElement("i");
  trendBar.style.flex = String(p.trend);
  tradBar.style.flex = String(p.traditional);
  split.append(trendBar, tradBar);
  const counts = add("div", "counts");
  const trend = document.createElement("span"), traditional = document.createElement("span");
  trend.textContent = `${fmt(p.trend)} trend`;
  traditional.textContent = `${fmt(p.traditional)} traditional`;
  counts.append(trend, traditional);
  if (rank) add("div", "rank", `#${rank} of ${city.n_reliable} in ${city.name}`);
}

function drawMapKey() {
  const key = d3.select("#map-key").html("");
  const ends = key.append("div").attr("class", "ends");
  ends.append("span").text("Corner bars, bakeries, markets");
  const svg = ends.append("svg").attr("width", DOT_RADII.length * 22).attr("height", 22).attr("aria-hidden", "true");
  DOT_RADII.forEach((r, i) => svg.append("circle").attr("cx", 11 + i * 22).attr("cy", 11).attr("r", r * 2.2).attr("fill", INK.green));
  ends.append("span").text("Specialty coffee, pilates, brunch");
  key.append("span").text(`Dots grow from 0% to ${pct(BIN_EDGES.at(-1))}+ trend places. Hatched: fewer than 30 places.`);
}

/* ---------- League: which city brews most ---------- */
const LANE_STEP = 2.1; // lane spacing in dot radii
function dodge(values, radius) {
  // Deterministic beeswarm: each dot takes the nearest lane to the row centre that is free.
  const order = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const lastX = new Map(), out = new Array(values.length);
  for (const [x, i] of order) {
    let lane = 0;
    for (let step = 0; ; step += 1) {
      lane = step === 0 ? 0 : (step % 2 ? 1 : -1) * Math.ceil(step / 2);
      const last = lastX.get(lane);
      if (last === undefined || x - last >= radius * LANE_STEP) break;
    }
    lastX.set(lane, x);
    out[i] = lane;
  }
  return out;
}
function drawLeague() {
  const root = document.getElementById("league");
  root.innerHTML = "";
  const order = CITY_KEYS.slice().sort((a, b) => DATA[b].median_index - DATA[a].median_index);
  const [first, second] = order;
  const tie = Math.abs(DATA[first].median_index - DATA[second].median_index) < 0.005;
  document.getElementById("league-title").textContent =
    `${tie ? `${DATA[first].name} and ${DATA[second].name} brew` : `${DATA[first].name} brews`} strongest: their typical neighbourhood is ${pct(DATA[first].median_index)} matcha.`;

  const width = root.clientWidth, narrow = width < NARROW;
  const radius = narrow ? 3 : 4.2, minRowH = narrow ? 50 : 64, labelW = narrow ? 92 : 140;
  const x = d3.scaleLinear().domain([0, 0.5]).range([labelW, width - (narrow ? 14 : 170)]);
  // Each city's row is as tall as its swarm needs, so dense cities never pile into a bar.
  const rows = order.map(key => {
    const areas = DATA[key].geo.features.filter(f => f.properties.reliable);
    const lanes = dodge(areas.map(f => x(f.properties.index)), radius);
    const spread = (2 * d3.max(lanes, Math.abs) + 1) * radius * LANE_STEP;
    return { key, areas, lanes, h: Math.max(minRowH, spread + 16) };
  });
  let offset = 0;
  rows.forEach(r => { r.cy = offset + r.h / 2; offset += r.h; });
  const height = offset + AXIS_ROOM;
  const svg = d3.select(root).append("svg").attr("width", width).attr("height", height).attr("role", "img")
    .attr("aria-label", `Matcha Index of every neighbourhood by city, ordered by the typical value: ${order.map(k => `${DATA[k].name} ${pct(DATA[k].median_index)}`).join(", ")}.`);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${height - AXIS_ROOM + 16})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat(d3.format(".0%")).tickSize(-(height - AXIS_ROOM + 10)))
    .call(g => g.select(".domain").remove())
    .call(g => g.selectAll(".tick line").attr("stroke-dasharray", "2 4"));
  svg.append("text").attr("class", "lab").attr("x", x.range()[1]).attr("y", height - 2).attr("text-anchor", "end").text("share of trend places →");
  rows.forEach(({ key, areas, lanes, cy, h: rowH }, row) => {
    const g = svg.append("g");
    g.append("text").attr("class", "lab-strong").attr("x", 0).attr("y", cy).text(DATA[key].name);
    g.append("text").attr("class", "lab").attr("x", 0).attr("y", cy + 17).text(`${areas.length} areas`);
    const dots = g.append("g").style("mix-blend-mode", "multiply").selectAll("circle").data(areas).join("circle")
      .attr("cx", f => x(f.properties.index)).attr("cy", (_, i) => cy + lanes[i] * radius * LANE_STEP)
      .attr("r", radius).attr("fill", INK.green).attr("fill-opacity", 0.85).style("cursor", "pointer");
    if (!REDUCED) dots.attr("cx", x(0)).transition().duration(MOTION_MS * 1.6).delay(row * 60).ease(EASE).attr("cx", f => x(f.properties.index));
    dots.on("pointermove", (event, f) => showTip(event, shortName(f.properties.name) || `A ${DATA[key].unit}`, `${DATA[key].name} · ${pct(f.properties.index)} matcha`))
      .on("pointerleave", hideTip).on("click", (_, f) => { hideTip(); openCity(key, f); });
    const median = x(DATA[key].median_index);
    g.append("line").attr("x1", median).attr("x2", median).attr("y1", cy - rowH * 0.4).attr("y2", cy + rowH * 0.4)
      .attr("stroke", INK.pink).attr("stroke-width", 4).attr("stroke-linecap", "round").style("mix-blend-mode", "multiply");
    if (!narrow) {
      const best = ranked(key)[0].properties, label = shortName(best.name);
      g.append("text").attr("class", "lab-name").attr("x", x(best.index) + radius + 8).attr("y", cy + 4).text(label.length > 24 ? `${label.slice(0, 23)}…` : label);
    }
  });
}

/* ---------- Airbnb test ---------- */
function airbnbRows() {
  return CITY_KEYS.map(key => {
    const row = correlation(key, "Entire-home Airbnbs");
    return row ? { key, raw: row.spearman_rho, controlled: row.partial_rho_ctrl_distance, p: row.partial_p_value, n: row.n } : null;
  }).filter(Boolean).sort((a, b) => b.controlled - a.controlled);
}
const FADED_OPACITY = 0.35; // a link that fades after the control: blue ink at a light screen
const NEAR_ZERO = 0.05;
const holdsUp = r => r.p < P_SIGNIFICANT && r.controlled > 0;
function drawAirbnb() {
  const root = document.getElementById("airbnb");
  root.innerHTML = "";
  const rows = airbnbRows();
  const kept = rows.filter(holdsUp), fades = rows.filter(r => !holdsUp(r));
  const title = document.getElementById("airbnb-title");
  title.textContent = "Where the Airbnbs are, the matcha is. ";
  const em = document.createElement("em");
  em.textContent = `In ${kept.length} of ${rows.length} cities`;
  title.append(em, " it’s more than the city centre.");

  const key = d3.select("#airbnb-key").html("");
  const item = (swatch, text) => {
    const span = key.append("span").attr("class", "item");
    span.append("span").html(swatch);
    span.append("span").text(text);
  };
  item(`<svg width="18" height="18" aria-hidden="true"><circle cx="9" cy="9" r="6.5" fill="none" stroke="${INK.blue}" stroke-width="2.5"/></svg>`, "All neighbourhoods");
  item(`<svg width="18" height="18" aria-hidden="true"><circle cx="9" cy="9" r="8" fill="${INK.green}"/></svg>`, "At equal distance from the centre");
  item(`<svg width="18" height="18" aria-hidden="true"><circle cx="9" cy="9" r="8" fill="${INK.blue}" fill-opacity="${FADED_OPACITY}"/></svg>`, `The link fades: ${listJoin(fades.map(r => DATA[r.key].name))}`);

  const width = root.clientWidth, narrow = width < NARROW;
  const rowH = narrow ? 50 : 58, labelW = narrow ? 96 : 150;
  const height = rows.length * rowH + AXIS_ROOM;
  const x = d3.scaleLinear().domain([-0.2, 0.8]).range([labelW, width - (narrow ? 16 : 60)]);
  const svg = d3.select(root).append("svg").attr("width", width).attr("height", height).attr("role", "img")
    .attr("aria-label", `Correlation between entire-home Airbnbs and the Matcha Index, before and after controlling for distance to the centre: ${rows.map(r => `${DATA[r.key].name} ${r.raw.toFixed(2)} to ${r.controlled.toFixed(2)}`).join("; ")}.`);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${height - AXIS_ROOM + 16})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat(d3.format("+.1f")).tickSize(-(height - AXIS_ROOM + 10)))
    .call(g => g.select(".domain").remove())
    .call(g => g.selectAll(".tick line").attr("stroke-dasharray", "2 4"));
  svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", height - AXIS_ROOM + 16).attr("stroke", INK.black).attr("stroke-width", 1.5);
  svg.append("text").attr("class", "lab").attr("x", x(0) + 6).attr("y", height - AXIS_ROOM + 10).text("no link");
  svg.append("text").attr("class", "lab").attr("x", x.range()[1]).attr("y", height - 2).attr("text-anchor", "end").text("link strength, −1 to +1 →");
  rows.forEach((r, i) => {
    const cy = i * rowH + rowH / 2, good = holdsUp(r);
    const g = svg.append("g")
      .on("pointermove", event => showTip(event, DATA[r.key].name, `ρ ${signed(r.raw)} across the city, ${signed(r.controlled)} at equal distance from the centre (p ${r.p < 0.001 ? "< 0.001" : `= ${r.p.toFixed(3)}`}, n = ${r.n})`))
      .on("pointerleave", hideTip);
    g.append("rect").attr("x", 0).attr("y", cy - rowH / 2).attr("width", width).attr("height", rowH).attr("fill", "transparent");
    g.append("text").attr("class", "lab-strong").attr("x", 0).attr("y", cy).text(DATA[r.key].name);
    g.append("text").attr("class", "lab").attr("x", 0).attr("y", cy + 17).text(`${r.n} areas`);
    const bar = g.append("line").attr("y1", cy).attr("y2", cy).attr("x1", x(r.raw)).attr("x2", x(r.controlled))
      .attr("stroke", good ? INK.green : INK.blue).attr("stroke-width", 6).attr("stroke-linecap", "round").attr("stroke-opacity", 0.3);
    g.append("circle").attr("cx", x(r.raw)).attr("cy", cy).attr("r", 8).attr("fill", INK.stock).attr("stroke", INK.blue).attr("stroke-width", 2.5);
    const dot = g.append("circle").attr("cx", x(r.controlled)).attr("cy", cy).attr("r", 9).attr("fill", good ? INK.green : INK.blue).attr("fill-opacity", good ? 1 : FADED_OPACITY).style("mix-blend-mode", "multiply");
    // Near zero the label would sit on the zero rule: move it to the left of the rule.
    const nearZero = Math.abs(r.controlled) < NEAR_ZERO;
    g.append("text").attr("class", "lab-name").attr("y", cy - 15)
      .attr("x", nearZero ? x(0) - 6 : x(r.controlled)).attr("text-anchor", nearZero ? "end" : "middle").text(signed(r.controlled));
    if (!REDUCED) {
      bar.attr("x2", x(r.raw)).transition().delay(200 + i * 80).duration(MOTION_MS * 1.4).ease(EASE).attr("x2", x(r.controlled));
      dot.attr("cx", x(r.raw)).transition().delay(200 + i * 80).duration(MOTION_MS * 1.4).ease(EASE).attr("cx", x(r.controlled));
    }
  });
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

/* ---------- Who: not every newcomer ---------- */
const WHO_ROWS = [
  ["Global North expat", "Global North expats"],
  ["Rest-of-EU", "Other EU nationals"],
  ["Disposable income", "Household income"],
  ["Any foreign", "All foreign residents"],
  ["Rest-of-world", "Rest of the world"],
];
function drawWho() {
  const root = document.getElementById("who");
  root.innerHTML = "";
  const rows = WHO_ROWS.map(([prefix, label]) => ({ label, row: correlation("bcn", prefix) })).filter(r => r.row);
  const title = document.getElementById("who-title");
  title.textContent = "Not every newcomer: Global North expats ";
  const north = document.createElement("em"), rest = document.createElement("span");
  north.textContent = signed(rows[0].row.partial_rho_ctrl_distance);
  rest.className = "blue";
  rest.textContent = signed(rows.at(-1).row.partial_rho_ctrl_distance);
  title.append(north, ", the rest of the world ", rest, ".");

  const width = root.clientWidth, narrow = width < NARROW;
  const rowH = 52, labelW = narrow ? 150 : 230;
  const height = rows.length * rowH + 30;
  const x = d3.scaleLinear().domain([-0.6, 0.8]).range([labelW, width - 50]);
  const svg = d3.select(root).append("svg").attr("width", width).attr("height", height).attr("role", "img")
    .attr("aria-label", `Barcelona: correlation of each group's share with the Matcha Index at equal distance from the centre. ${rows.map(r => `${r.label} ${r.row.partial_rho_ctrl_distance.toFixed(2)}`).join(", ")}.`);
  svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", height - 20).attr("stroke", INK.black).attr("stroke-width", 1.5);
  rows.forEach((r, i) => {
    const value = r.row.partial_rho_ctrl_distance, cy = i * rowH + rowH / 2;
    svg.append("text").attr("class", "lab-strong").attr("x", 0).attr("y", cy + 5).text(r.label);
    const bar = svg.append("rect").attr("y", cy - 13).attr("height", 26).attr("rx", 13)
      .attr("fill", value >= 0 ? INK.green : INK.blue).style("mix-blend-mode", "multiply")
      .attr("x", x(Math.min(0, value))).attr("width", Math.abs(x(value) - x(0)));
    if (!REDUCED) bar.attr("x", x(0)).attr("width", 0).transition().delay(i * 90).duration(MOTION_MS * 1.3).ease(EASE)
      .attr("x", x(Math.min(0, value))).attr("width", Math.abs(x(value) - x(0)));
    svg.append("text").attr("class", "lab-name").attr("y", cy + 5)
      .attr("x", value >= 0 ? x(value) + 8 : x(value) - 8).attr("text-anchor", value >= 0 ? "start" : "end").text(signed(value));
  });
  svg.append("text").attr("class", "lab").attr("x", x(0) + 8).attr("y", height - 4).text(narrow ? "more matcha →" : "more of them, more matcha →");
  svg.append("text").attr("class", "lab").attr("x", x(0) - 8).attr("y", height - 4).attr("text-anchor", "end").text("← less");
}

/* ---------- Colophon ---------- */
function writeCaveat() {
  const cities = CITY_KEYS.map(k => `${DATA[k].name} ${DATA[k].n_reliable}`).join(", ");
  document.getElementById("caveat").textContent =
    "These are correlations between neighbourhoods: they show where trend shops and wealthy newcomers meet, not which one brings the other. " +
    "Resident nationality data exists only for Barcelona; elsewhere entire-home Airbnbs stand in for newcomers (per 100 homes in Mexico City, none in Medellín). " +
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
  drawMap();
  drawLeague();
  drawAirbnb();
  drawBcn();
  drawWho();
}
buildInks();
buildSearchIndex();
setupHero();
setupSearch();
setupTabs();
drawMapKey();
writeCaveat();
drawCharts();
let resizeTimer = null;
let lastWidth = window.innerWidth;
window.addEventListener("resize", () => {
  if (window.innerWidth === lastWidth) return; // a mobile URL bar changes the height only
  lastWidth = window.innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { drawHero(); drawCharts(); }, 150);
});
