/* The Matcha Index story. Reads window.DATA (built by src/export_story.py). */

const SLOTS = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#008300", "#9085e9"];
const POSITIVE = "#3987e5", NEGATIVE = "#e66767";
const RAMP = ["#0d2444", "#104281", "#256abf", "#6da7ec", "#f2f8ff"];
const NO_DATA = "#1a1a19", GRID = "#2c2c2a", AXIS = "#383835", PAGE = "#0f0f0e";
const INK = "#f0efec", INK_2 = "#c3c2b7";
const INDEX_MAX = 0.35; // shared colour scale across cities
const CITY_ORDER = ["bcn", "cdmx", "bogota", "medellin"];
const CITY_COLOR = Object.fromEntries(CITY_ORDER.map((key, i) => [key, SLOTS[i]])); // entity, not rank
const fmt = d3.format(",");
const f2 = d3.format(".2f");
const signed = value => (value >= 0 ? "+" : "−") + f2(Math.abs(value));

const correlation = (city, variable) => DATA[city].correlations.find(row => row.variable === variable);
const reliableFeatures = city => DATA[city].geo.features.filter(f => f.properties.reliable && f.properties.index !== null);
const shortName = name => (name || "").replace(/^Comuna \d+ - /, "").replace(/^UPZ /, "");

const BCN_EXPAT = correlation("bcn", "Global North expat share (2026)");
const CDMX_AIRBNB = correlation("cdmx", "Entire-home Airbnbs per 100 dwellings (2026)");
const BOGOTA_AIRBNB = correlation("bogota", "Entire-home Airbnbs per km2 (2026)");

/* ---------- Shared SVG bits ---------- */
function newSvg(root, W, H, label) {
  return d3.select(root).append("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", label);
}
function haloText(selection) {
  return selection.attr("fill", INK_2).style("font-size", "13px").style("paint-order", "stroke")
    .style("stroke", PAGE).style("stroke-width", "4px").style("stroke-linejoin", "round");
}
/* Place labels next to points; skip candidates whose box overlaps an earlier label or leaves the plot. */
function placeLabels(group, items, bounds) {
  const placed = [];
  const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const candidates = [[1, -1], [-1, -1], [1, 1], [-1, 1]];
  items.forEach(item => {
    for (const [dx, dy] of candidates) {
      const text = haloText(group.append("text"))
        .attr("x", item.x + dx * (item.r + 4)).attr("y", item.y + dy * (item.r + 2) + (dy > 0 ? 10 : 0))
        .attr("text-anchor", dx > 0 ? "start" : "end").text(item.text);
      const box = text.node().getBBox();
      const inside = box.x >= bounds.left && box.x + box.width <= bounds.right && box.y >= bounds.top;
      if (inside && !placed.some(other => overlaps(box, other))) { placed.push(box); return; }
      text.remove();
    }
  });
}

/* ---------- Hero ---------- */
function drawHero() {
  const totalPlaces = d3.sum(CITY_ORDER, key => DATA[key].n_trend + DATA[key].n_traditional);
  const areasCompared = d3.sum(CITY_ORDER, key => DATA[key].n_reliable);
  document.getElementById("hero-title").textContent = `More expats, more matcha: ρ = ${f2(BCN_EXPAT.spearman_rho)}.`;
  document.getElementById("hero-lede").textContent =
    "Across Barcelona's barris, the share of Global North expats tracks the share of specialty coffee, pilates and brunch over bars, bakeries and markets. Then we tried Mexico City, Bogotá and Medellín.";
  document.getElementById("stats").innerHTML = [
    ["4", "cities"], [fmt(totalPlaces), "places classified"], [fmt(areasCompared), "neighbourhoods compared"],
    [f2(BCN_EXPAT.spearman_rho), "Barcelona expat correlation"],
  ].map(([value, label]) => `<div class="stat"><b>${value}</b><span>${label}</span></div>`).join("");
}

/* ---------- Map ---------- */
let mapCity = "bcn";
const colorOf = d3.scaleQuantize().domain([0, INDEX_MAX]).range(RAMP);

function drawCitySwitch() {
  const root = document.getElementById("city-switch");
  root.innerHTML = CITY_ORDER.map(key =>
    `<button type="button" data-city="${key}" aria-pressed="${key === mapCity}">${DATA[key].name}</button>`).join("");
  root.querySelectorAll("button").forEach(button => button.addEventListener("click", () => {
    mapCity = button.dataset.city;
    drawCitySwitch();
    drawMap();
  }));
}

function drawMap() {
  const root = document.getElementById("map");
  root.innerHTML = "";
  const city = DATA[mapCity];
  const W = widthOf(root), H = heightOf(root, 420), inset = insetOf();
  // Plate carree stretched by cos(latitude) so shapes keep their proportions without
  // depending on ring winding order (d3.geoPath on spherical coordinates does).
  const lat0 = d3.mean(city.geo.features, f => d3.geoCentroid(f)[1]) * Math.PI / 180;
  const flat = {
    type: "FeatureCollection",
    features: city.geo.features.map(f => ({ ...f, geometry: flattenGeometry(f.geometry, Math.cos(lat0)) })),
  };
  const projection = d3.geoIdentity().reflectY(true).fitExtent([[inset, 8], [W - inset, H - 8]], flat);
  const path = d3.geoPath(projection);
  const svg = newSvg(root, W, H, `Map of ${city.name} coloured by Matcha Index per ${city.unit}`);
  const shapes = svg.append("g").selectAll("path").data(flat.features).join("path")
    .attr("d", path)
    .attr("fill", f => (f.properties.reliable ? colorOf(f.properties.index) : NO_DATA))
    .attr("stroke", PAGE).attr("stroke-width", 0.8);
  if (isWaiting("map")) {
    shapes.attr("opacity", 0);
    revealOnView("map", root, () => shapes.transition().duration(MOTION_MS).delay((_, i) => i * 2).attr("opacity", 1));
  }
  shapes.on("pointermove", function (event, f) {
    const p = f.properties;
    shapes.attr("opacity", d => (d === f ? 1 : 0.25));
    d3.select(this).raise().attr("stroke", INK).attr("stroke-width", 1.5);
    const title = p.name ? shortName(p.name) : `${city.unit}`;
    const value = p.reliable ? `Matcha Index ${f2(p.index)}` : "Too few places to score";
    showTip(event, `<b>${title}</b>${value}<br>${fmt(p.trend)} trend · ${fmt(p.traditional)} traditional`);
  }).on("pointerleave", function () {
    shapes.attr("opacity", 1).attr("stroke", PAGE).attr("stroke-width", 0.8);
    hideTip();
  });

  const thresholds = colorOf.thresholds();
  const bins = RAMP.map((color, i) => {
    const low = i === 0 ? 0 : thresholds[i - 1], high = thresholds[i];
    const label = i === 0 ? `< ${f2(high)}` : i === RAMP.length - 1 ? `≥ ${f2(low)}` : `${f2(low)}–${f2(high)}`;
    return [label, color];
  });
  setLegend("map-legend", [...bins, ["too few places", NO_DATA]]);

  const scored = reliableFeatures(mapCity).map(f => f.properties);
  const top = d3.greatest(scored, p => p.index);
  const median = d3.median(scored, p => p.index);
  const who = top.name ? shortName(top.name) : `the top ${city.unit}`;
  document.getElementById("map-title").textContent =
    `${city.name}: ${who} scores ${f2(top.index)}, ${d3.format(".1f")(top.index / median)}x the median ${city.unit}.`;
}

function flattenGeometry(geometry, stretch) {
  const ring = coords => coords.map(([x, y]) => [x * stretch, y]);
  if (geometry.type === "Polygon") return { type: "Polygon", coordinates: geometry.coordinates.map(ring) };
  if (geometry.type === "MultiPolygon") return { type: "MultiPolygon", coordinates: geometry.coordinates.map(p => p.map(ring)) };
  return geometry;
}

/* ---------- Scatter (one dot per area) ---------- */
function drawScatter({ id, city, field, scaleX, xValue, xLabel, xTicks, xTickFormat, fallback }) {
  const root = document.getElementById(id);
  root.innerHTML = "";
  const W = widthOf(root), H = heightOf(root, fallback), inset = insetOf();
  const plot = { left: inset + 44, right: W - inset - 8, top: 30, bottom: H - 46 };
  const points = reliableFeatures(city).map(f => f.properties).filter(p => p[field] !== null)
    .map(p => ({ ...p, xv: xValue(p[field]) }));
  const x = scaleX.domain([d3.min(points, p => p.xv), d3.max(points, p => p.xv)]).range([plot.left, plot.right]).nice();
  const y = d3.scaleLinear().domain([0, d3.max(points, p => p.index)]).nice().range([plot.bottom, plot.top]);
  const r = d3.scaleSqrt().domain([30, d3.max(points, p => p.trend + p.traditional)])
    .range(W < 600 ? [2.5, 9] : [3, 15]).clamp(true);
  const svg = newSvg(root, W, H, `Scatter of Matcha Index against ${xLabel} in ${DATA[city].name}`);

  const grid = svg.append("g");
  y.ticks(5).forEach(tick => {
    grid.append("line").attr("x1", plot.left).attr("x2", plot.right).attr("y1", y(tick)).attr("y2", y(tick)).attr("stroke", GRID);
    grid.append("text").attr("x", inset).attr("y", y(tick) + 4).text(f2(tick));
  });
  const ticks = xTicks(x).filter((_, i, all) => W >= 480 || i % 2 === 0 || i === all.length - 1);
  ticks.forEach(tick => {
    grid.append("line").attr("x1", x(tick)).attr("x2", x(tick)).attr("y1", plot.top).attr("y2", plot.bottom).attr("stroke", GRID);
    grid.append("text").attr("x", x(tick)).attr("y", plot.bottom + 18).attr("text-anchor", "middle").text(xTickFormat(tick));
  });
  grid.append("text").attr("x", plot.right).attr("y", H - 8).attr("text-anchor", "end").text(xLabel);
  grid.append("text").attr("x", inset).attr("y", 12).text("↑ Matcha Index"); // top, so it never meets the x label

  const color = CITY_COLOR[city];
  const dots = svg.append("g").selectAll("circle").data(points.sort((a, b) => b.trend + b.traditional - (a.trend + a.traditional))).join("circle")
    .attr("cx", p => x(p.xv)).attr("cy", p => y(p.index))
    .attr("fill", color).attr("fill-opacity", 0.8).attr("stroke", PAGE).attr("stroke-width", 1)
    .attr("r", p => (isWaiting(id) ? 0 : r(p.trend + p.traditional)));
  if (isWaiting(id)) {
    revealOnView(id, root, () => dots.transition().duration(MOTION_MS / 2).delay(p => (x(p.xv) - plot.left) / (plot.right - plot.left) * 700)
      .ease(d3.easeBackOut.overshoot(1.4)).attr("r", p => r(p.trend + p.traditional)));
  }

  const labelled = points.filter(p => p.name).sort((a, b) => b.xv - a.xv).slice(0, W < 600 ? 2 : 5)
    .map(p => ({ x: x(p.xv), y: y(p.index), r: r(p.trend + p.traditional), text: shortName(p.name) }));
  placeLabels(svg.append("g").style("pointer-events", "none"), labelled, plot);

  dots.on("pointermove", function (event, p) {
    dots.attr("opacity", d => (d === p ? 1 : 0.25));
    d3.select(this).attr("stroke", INK).attr("stroke-width", 2);
    showTip(event, `<b>${p.name ? shortName(p.name) : DATA[city].unit}</b>Matcha Index ${f2(p.index)}<br>${xLabel}: ${xTickFormat(p.xv)}<br>${fmt(p.trend)} trend · ${fmt(p.traditional)} traditional`);
  }).on("pointerleave", function () {
    dots.attr("opacity", 1).attr("stroke", PAGE).attr("stroke-width", 1);
    hideTip();
  });
  setLegend(`${id.split("-")[0]}-legend`, [[`${DATA[city].name}, one dot per ${DATA[city].unit} (size = places)`, color]]);
}

function drawBcnScatter() {
  drawScatter({
    id: "bcn-scatter", city: "bcn", field: "expat_share_2026", scaleX: d3.scaleLinear(), xValue: v => v * 100,
    xLabel: "Global North expats, % of residents (2026)", xTicks: x => x.ticks(6), xTickFormat: v => `${d3.format(".0f")(v)}%`, fallback: 380,
  });
  document.getElementById("bcn-title").textContent =
    `In Barcelona, more Global North expats means more matcha: ρ = ${f2(BCN_EXPAT.spearman_rho)} across ${BCN_EXPAT.n} barris.`;
}

function drawCdmxScatter() {
  drawScatter({
    id: "cdmx-scatter", city: "cdmx", field: "airbnb_per_100_dwellings", scaleX: d3.scaleSymlog().constant(1), xValue: v => v,
    xLabel: "Entire-home Airbnbs per 100 homes (2026)", xTicks: () => [0, 1, 3, 10, 30], xTickFormat: v => d3.format(".1~f")(v), fallback: 380,
  });
  document.getElementById("cdmx-title").textContent =
    `In Mexico City, the index rises with Airbnb density: ρ = ${f2(CDMX_AIRBNB.spearman_rho)} across ${fmt(CDMX_AIRBNB.n)} cells.`;
}

/* ---------- Which foreigners (diverging bars) ---------- */
const GROUPS = [
  ["Global North expat share (2026)", "Global North expats"],
  ["Rest-of-EU share (2026)", "Rest of the EU"],
  ["Any foreign share (2026)", "All foreigners"],
  ["Rest-of-world share (2026)", "Rest of the world"],
];
function drawWho() {
  const root = document.getElementById("who");
  root.innerHTML = "";
  const W = widthOf(root), H = heightOf(root, 320), inset = insetOf();
  const rows = GROUPS.map(([variable, label]) => ({ label, ...correlation("bcn", variable) }));
  const value = row => row.partial_rho_ctrl_distance;
  const x = d3.scaleBand().domain(rows.map(row => row.label)).range([inset, W - inset]).padding(0.68);
  const y = d3.scaleLinear().domain([Math.min(-0.4, d3.min(rows, value)), Math.max(0.8, d3.max(rows, value))]).range([H - 40, 16]);
  const svg = newSvg(root, W, H, "Partial correlation of each nationality group with the Matcha Index in Barcelona");
  y.ticks(5).forEach(tick => {
    svg.append("line").attr("x1", inset).attr("x2", W - inset).attr("y1", y(tick)).attr("y2", y(tick)).attr("stroke", tick === 0 ? AXIS : GRID);
    svg.append("text").attr("x", inset).attr("y", y(tick) - 4).text(tick === 0 ? "0" : signed(tick));
  });
  const bars = svg.append("g").selectAll("rect").data(rows).join("rect")
    .attr("x", row => x(row.label)).attr("width", x.bandwidth()).attr("rx", 3)
    .attr("fill", row => (value(row) >= 0 ? POSITIVE : NEGATIVE));
  const finalY = row => y(Math.max(0, value(row))), finalH = row => Math.abs(y(value(row)) - y(0));
  if (isWaiting("who")) {
    bars.attr("y", y(0)).attr("height", 0);
    revealOnView("who", root, () => bars.transition().duration(MOTION_MS).delay((_, i) => i * 90).ease(d3.easeCubicOut).attr("y", finalY).attr("height", finalH));
  } else {
    bars.attr("y", finalY).attr("height", finalH);
  }
  rows.forEach(row => {
    svg.append("text").attr("x", x(row.label) + x.bandwidth() / 2).attr("y", H - 12).attr("text-anchor", "middle")
      .attr("fill", INK_2).style("font-size", "13px").text(row.label);
  });
  const best = d3.greatest(rows, value), worst = d3.least(rows, value);
  [best, worst].forEach(row => {
    const v = value(row);
    haloText(svg.append("text")).attr("x", x(row.label) + x.bandwidth() / 2).attr("y", v >= 0 ? y(v) - 8 : y(v) + 18)
      .attr("text-anchor", "middle").attr("fill", INK).style("font-weight", 600).text(signed(v));
  });
  bars.on("pointermove", function (event, row) {
    bars.attr("opacity", d => (d === row ? 1 : 0.25));
    showTip(event, `<b>${row.label}</b>Raw ρ ${signed(row.spearman_rho)}<br>Controlling for distance ${signed(value(row))}`);
  }).on("pointerleave", () => { bars.attr("opacity", 1); hideTip(); });
  setLegend("who-legend", [["more trend shops", POSITIVE], ["fewer trend shops", NEGATIVE]]);
  document.getElementById("who-title").textContent =
    `Not foreigners, wealthy foreigners: ${signed(value(best))} for ${best.label.toLowerCase().replace("global north", "Global North")}, ${signed(value(worst))} for the ${worst.label.toLowerCase()}.`;
}

/* ---------- Raw vs controlled (dumbbell) ---------- */
const CONTROL_ROWS = [
  { city: "bcn", what: "Global North expat share", row: () => BCN_EXPAT },
  { city: "cdmx", what: "Airbnbs per 100 homes", row: () => CDMX_AIRBNB },
  { city: "bogota", what: "Airbnbs per km²", row: () => BOGOTA_AIRBNB },
];
function drawControl() {
  const root = document.getElementById("control");
  root.innerHTML = "";
  const W = widthOf(root), H = heightOf(root, 300), inset = insetOf();
  const labelWidth = W < 600 ? 170 : 220; // fits "Global North expat share" at 13px
  const rows = CONTROL_ROWS.map(spec => ({ ...spec, raw: spec.row().spearman_rho, partial: spec.row().partial_rho_ctrl_distance, n: spec.row().n }));
  const x = d3.scaleLinear().domain([0, 0.8]).range([inset + labelWidth, W - inset - 24]);
  const y = d3.scalePoint().domain(rows.map(row => row.city)).range([24, H - 52]).padding(0.5);
  const svg = newSvg(root, W, H, "Raw and distance-controlled correlations for each city");
  x.ticks(4).forEach(tick => {
    svg.append("line").attr("x1", x(tick)).attr("x2", x(tick)).attr("y1", 8).attr("y2", H - 36).attr("stroke", tick === 0 ? AXIS : GRID);
    svg.append("text").attr("x", x(tick)).attr("y", H - 16).attr("text-anchor", "middle").text(f2(tick));
  });
  svg.append("text").attr("x", W - inset).attr("y", H - 2).attr("text-anchor", "end").text("Spearman ρ with the Matcha Index");
  const reveal = isWaiting("control");
  rows.forEach(row => {
    const g = svg.append("g").attr("transform", `translate(0,${y(row.city)})`);
    const color = CITY_COLOR[row.city];
    g.append("text").attr("x", inset).attr("y", -4).attr("fill", INK).style("font-size", "13px").style("font-weight", 600).text(DATA[row.city].name);
    g.append("text").attr("x", inset).attr("y", 13).attr("fill", INK_2).style("font-size", "13px").text(row.what);
    const line = g.append("line").attr("x1", x(row.raw)).attr("x2", reveal ? x(row.raw) : x(row.partial)).attr("stroke", color).attr("stroke-width", 2).attr("stroke-opacity", 0.6);
    g.append("circle").attr("cx", x(row.raw)).attr("r", 7).attr("fill", PAGE).attr("stroke", color).attr("stroke-width", 2);
    const solid = g.append("circle").attr("cx", reveal ? x(row.raw) : x(row.partial)).attr("r", 7).attr("fill", color);
    haloText(g.append("text")).attr("x", x(row.raw) + 12).attr("y", 4).text(f2(row.raw));
    const partialLabel = haloText(g.append("text")).attr("x", x(row.partial) - 12).attr("y", 4).attr("text-anchor", "end")
      .attr("fill", INK).style("font-weight", 600).attr("opacity", reveal ? 0 : 1).text(f2(row.partial));
    if (reveal) {
      revealOnView(`control-${row.city}`, root, () => {
        solid.transition().duration(MOTION_MS).ease(d3.easeCubicInOut).attr("cx", x(row.partial));
        line.transition().duration(MOTION_MS).ease(d3.easeCubicInOut).attr("x2", x(row.partial));
        partialLabel.transition().delay(MOTION_MS).duration(300).attr("opacity", 1);
      });
    }
    g.append("rect").attr("x", inset).attr("y", -20).attr("width", W - 2 * inset).attr("height", 40).attr("fill", "transparent")
      .on("pointermove", event => showTip(event, `<b>${DATA[row.city].name}: ${row.what}</b>Raw ρ ${f2(row.raw)}<br>Controlling for distance ${f2(row.partial)}<br>n = ${fmt(row.n)} ${DATA[row.city].unit}s`))
      .on("pointerleave", hideTip);
  });
  if (reveal) revealed.add("control");
  setLegend("control-legend", rows.map(row => [DATA[row.city].name, CITY_COLOR[row.city]]));
  const bog = rows.find(row => row.city === "bogota");
  document.getElementById("control-title").textContent =
    `Controlling for distance to the centre, Bogotá's Airbnb link falls from ${f2(bog.raw)} to ${f2(bog.partial)}.`;
}

/* ---------- Medellín ranking (horizontal bars) ---------- */
function drawMedellin() {
  const root = document.getElementById("med");
  root.innerHTML = "";
  const W = widthOf(root), H = heightOf(root, 520), inset = insetOf();
  const rows = reliableFeatures("medellin").map(f => f.properties).sort((a, b) => b.index - a.index);
  const labelWidth = W < 600 ? 120 : 170;
  const x = d3.scaleLinear().domain([0, d3.max(rows, row => row.index)]).range([inset + labelWidth, W - inset - 48]);
  const y = d3.scaleBand().domain(rows.map(row => row.name)).range([4, H - 8]).padding(0.3);
  const svg = newSvg(root, W, H, "Matcha Index of each Medellín comuna, highest first");
  const color = CITY_COLOR.medellin;
  const bars = svg.append("g").selectAll("rect").data(rows).join("rect")
    .attr("x", x(0)).attr("y", row => y(row.name)).attr("height", y.bandwidth()).attr("rx", 3).attr("fill", color)
    .attr("width", row => (isWaiting("med") ? 0 : x(row.index) - x(0)));
  if (isWaiting("med")) {
    revealOnView("med", root, () => bars.transition().duration(MOTION_MS).delay((_, i) => i * 50).ease(d3.easeCubicOut).attr("width", row => x(row.index) - x(0)));
  }
  rows.forEach(row => {
    svg.append("text").attr("x", inset).attr("y", y(row.name) + y.bandwidth() / 2 + 4).attr("fill", INK_2).style("font-size", "13px").text(shortName(row.name));
    svg.append("text").attr("x", x(row.index) + 6).attr("y", y(row.name) + y.bandwidth() / 2 + 4).text(f2(row.index));
  });
  bars.on("pointermove", function (event, row) {
    bars.attr("opacity", d => (d === row ? 1 : 0.25));
    showTip(event, `<b>${shortName(row.name)}</b>Matcha Index ${f2(row.index)}<br>${fmt(row.trend)} trend · ${fmt(row.traditional)} traditional`);
  }).on("pointerleave", () => { bars.attr("opacity", 1); hideTip(); });
  const top = rows[0], bottom = rows[rows.length - 1];
  document.getElementById("med-title").textContent =
    `In Medellín, ${shortName(top.name)}'s index is ${d3.format(".1f")(top.index / bottom.index)}x ${shortName(bottom.name)}'s.`;
}

/* ---------- Caveat ---------- */
function drawCaveat() {
  const kept = CITY_ORDER.map(key => `${DATA[key].name} ${fmt(DATA[key].n_reliable)} of ${fmt(DATA[key].n_areas)} ${DATA[key].unit}s`).join(", ");
  document.getElementById("caveat").textContent =
    `Areas kept: ${kept}. Mexico City and Bogotá use proxies (Airbnb density, census affluence), not expat counts; Bogotá's Airbnb density is per km², not per home. Overture categories are noisy, and the trend/traditional lists are a judgement call.`;
}

const drawCharts = () => { drawMap(); drawBcnScatter(); drawWho(); drawCdmxScatter(); drawControl(); drawMedellin(); };
drawHero();
drawCitySwitch();
drawCaveat();
drawAll(drawCharts);
redrawOnResize(drawCharts);
