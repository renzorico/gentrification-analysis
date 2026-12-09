"""Export the per-city tables into story/data.js for the scroll-story page.

Geometries are simplified and coordinates rounded so the page stays small.
Usage: python src/export_story.py
"""

import json
import re
from pathlib import Path

import sys

import geopandas as gpd
import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from story_tests import city_tests, timeline  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
PROCESSED_DIR = ROOT / "data" / "processed"
OUTPUTS_DIR = ROOT / "outputs"
STORY_DIR = ROOT / "story"

MIN_CLASSIFIED_PLACES = 30  # same threshold as src/analyze.py
SIMPLIFY_TOLERANCE_DEG = 0.0004  # ~40 m; invisible at page scale
COORD_DECIMALS = 4

AIRBNB = "airbnb_entire_per_km2"
# Page order: Europe, then Latin America, then Africa (Medellín last: it has no tests).
CITIES = {
    "bcn": {
        "name": "Barcelona",
        "file": "bcn_barris.gpkg",
        "unit": "barri",
        "label": "nom_barri",
        "group": "nom_districte",
        "extra": ["expat_share_2026", "foreign_share_2026", "income_2023", AIRBNB],
    },
    "madrid": {
        "name": "Madrid",
        "file": "madrid_areas.gpkg",
        "unit": "barrio",
        "extra": [AIRBNB, "foreign_share"],
    },
    "lisbon": {
        "name": "Lisbon",
        "file": "lisbon_areas.gpkg",
        "unit": "freguesia",
        "group": None,  # every freguesia is in the Lisboa municipality
    },
    "paris": {
        "name": "Paris",
        "file": "paris_areas.gpkg",
        "unit": "quartier",
        "group": None,
        "extra": [AIRBNB, "foreign_share"],
    },
    "berlin": {
        "name": "Berlin",
        "file": "berlin_areas.gpkg",
        "unit": "area",
        "extra": [AIRBNB, "foreign_share", "eu_foreign_share"],
    },
    "cdmx": {
        "name": "Mexico City",
        "file": "cdmx_cells.gpkg",
        "unit": "1.5 km cell",
        "group": None,
        "aliases": "aliases",
        "extra": ["airbnb_per_100_dwellings", "schooling_years", "pop_2020"],
        # Grid cells carry the data; borough borders carry the shape of the city.
        "outlines": "cdmx_alcaldias.gpkg",
    },
    "bogota": {
        "name": "Bogotá",
        "file": "bogota_areas.gpkg",
        "unit": "UPZ",
        "group": None,
    },
    "capetown": {
        "name": "Cape Town",
        "file": "capetown_areas.gpkg",
        "unit": "ward",
    },
    "medellin": {
        "name": "Medellín",
        "file": "medellin_areas.gpkg",
        "unit": "comuna",
        "group": None,
        "extra": [],
    },
}
# Display names: "UPZ Chapinero" -> "Chapinero", "Comuna 14 - El Poblado" -> "El Poblado".
NAME_PREFIX = re.compile(r"^(UPZ |Comuna \d+ - )")
DEFAULTS = {"outlines": None, "label": "name", "group": "group", "aliases": None, "extra": [AIRBNB]}


def clean_number(value: float) -> float | None:
    if value is None or (isinstance(value, float) and not np.isfinite(value)):
        return None
    return round(float(value), 4)


def optional_text(row: pd.Series, column: str | None) -> str | None:
    if not column or column not in row or pd.isna(row[column]):
        return None
    return str(row[column])


def city_payload(key: str, spec: dict) -> dict:
    spec = DEFAULTS | spec
    table = gpd.read_file(PROCESSED_DIR / spec["file"]).to_crs(4326)
    table["geometry"] = table.geometry.simplify(
        SIMPLIFY_TOLERANCE_DEG, preserve_topology=True
    )
    table["reliable"] = (
        table["n_trend"] + table["n_traditional"]
    ) >= MIN_CLASSIFIED_PLACES
    if key == "cdmx":  # same population rule as src/analyze.py
        table["reliable"] &= table["pop_2020"].fillna(0) >= 2000

    features = []
    for _, row in table.iterrows():
        geometry = json.loads(gpd.GeoSeries([row.geometry]).to_json())["features"][0][
            "geometry"
        ]
        properties = {
            "name": NAME_PREFIX.sub("", optional_text(row, spec["label"]) or "") or None,
            "group": optional_text(row, spec["group"]),
            "aliases": (optional_text(row, spec["aliases"]) or "").split("|")[1:] or None,
            "index": clean_number(row["matcha_index"]),
            "trend": int(row["n_trend"]),
            "traditional": int(row["n_traditional"]),
            "reliable": bool(row["reliable"]),
        }
        properties.update(
            {column: clean_number(row[column]) for column in spec["extra"]}
        )
        features.append(
            {"type": "Feature", "geometry": geometry, "properties": properties}
        )

    correlations_path = OUTPUTS_DIR / f"{key}_correlations.csv"
    correlations = (
        pd.read_csv(correlations_path).replace({np.nan: None}).to_dict("records")
        if correlations_path.exists()
        else []
    )
    return {
        "name": spec["name"],
        "unit": spec["unit"],
        "n_areas": len(table),
        "n_reliable": int(table["reliable"].sum()),
        "n_trend": int(table["n_trend"].sum()),
        "n_traditional": int(table["n_traditional"].sum()),
        "median_index": clean_number(table.loc[table["reliable"], "matcha_index"].median()),
        "correlations": correlations,
        "tests": city_tests(key, pd.DataFrame(table[table["reliable"]].drop(columns="geometry"))),
        "geo": {"type": "FeatureCollection", "features": features},
        "outlines": outline_layer(spec["outlines"]),
    }


def outline_layer(file_name: str | None) -> dict | None:
    """Optional borders drawn instead of each area's own outline (Mexico City's grid)."""
    if not file_name:
        return None
    layer = gpd.read_file(PROCESSED_DIR / file_name).to_crs(4326)
    layer["geometry"] = layer.geometry.simplify(SIMPLIFY_TOLERANCE_DEG, preserve_topology=True)
    return json.loads(layer[["name", "geometry"]].to_json(drop_id=True))


def round_coordinates(text: str) -> str:
    """Round every float in the JSON text to COORD_DECIMALS places."""
    data = json.loads(
        text, parse_float=lambda value: round(float(value), COORD_DECIMALS)
    )
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def main() -> None:
    STORY_DIR.mkdir(exist_ok=True)
    payload = {key: city_payload(key, spec) for key, spec in CITIES.items()}
    text = round_coordinates(json.dumps(payload, ensure_ascii=False))
    target = STORY_DIR / "data.js"
    target.write_text(f"window.DATA = {text};\n", encoding="utf-8")
    print(f"saved {target} ({target.stat().st_size / 1024:.0f} KB)")

    # Tourist-flat timeline: a separate file, fetched only when its section is reached.
    timelines = {}
    for key in CITIES:
        bounds = gpd.read_file(PROCESSED_DIR / (DEFAULTS | CITIES[key])["file"]).total_bounds
        result = timeline(key, tuple(bounds))
        if result:
            timelines[key] = result
    target = STORY_DIR / "timeline.json"
    target.write_text(json.dumps(timelines, separators=(",", ":")), encoding="utf-8")
    print(f"saved {target} ({target.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
