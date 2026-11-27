"""Export the per-city tables into story/data.js for the scroll-story page.

Geometries are simplified and coordinates rounded so the page stays small.
Usage: python src/export_story.py
"""

import json
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
PROCESSED_DIR = ROOT / "data" / "processed"
OUTPUTS_DIR = ROOT / "outputs"
STORY_DIR = ROOT / "story"

MIN_CLASSIFIED_PLACES = 30  # same threshold as src/analyze.py
SIMPLIFY_TOLERANCE_DEG = 0.0004  # ~40 m; invisible at page scale
COORD_DECIMALS = 4

CITIES = {
    "bcn": {
        "name": "Barcelona",
        "file": "bcn_barris.gpkg",
        "unit": "barri",
        "label": "nom_barri",
        "extra": ["expat_share_2026", "foreign_share_2026", "income_2023"],
    },
    "cdmx": {
        "name": "Mexico City",
        "file": "cdmx_cells.gpkg",
        "unit": "1.5 km cell",
        "label": None,
        "extra": ["airbnb_per_100_dwellings", "schooling_years", "pop_2020"],
    },
    "bogota": {
        "name": "Bogotá",
        "file": "bogota_areas.gpkg",
        "unit": "UPZ",
        "label": "name",
        "extra": ["airbnb_entire_per_km2"],
    },
    "medellin": {
        "name": "Medellín",
        "file": "medellin_areas.gpkg",
        "unit": "comuna",
        "label": "name",
        "extra": [],
    },
}


def clean_number(value: float) -> float | None:
    if value is None or (isinstance(value, float) and not np.isfinite(value)):
        return None
    return round(float(value), 4)


def city_payload(key: str, spec: dict) -> dict:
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
            "name": row[spec["label"]] if spec["label"] else None,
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
        "correlations": correlations,
        "geo": {"type": "FeatureCollection", "features": features},
    }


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


if __name__ == "__main__":
    main()
