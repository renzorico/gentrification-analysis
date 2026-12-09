"""Plain-language tests of the joke, and the tourist-flat timeline, for the story page.

Each test compares neighbourhoods with a lot of something (expats, foreign residents,
tourist flats) against neighbourhoods with little of it, two ways:
- overall: median Matcha Index of the top quarter vs the bottom quarter;
- same distance: inside each third of the city by distance to the centre, the half with
  more vs the half with less, averaged. This is the readable twin of the partial
  correlation that src/analyze.py reports, and the verdict uses that correlation.
"""

import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parent))
from analyze import CONTROL, INDEX, partial_spearman  # noqa: E402

RAW_DIR = Path(__file__).resolve().parents[1] / "data" / "raw"
QUARTER = 0.25
DISTANCE_BANDS = 3
P_SIGNIFICANT = 0.05
TIMELINE_MAX_POINTS = (
    5000  # per city, so the page stays light; counts use every listing
)
TIMELINE_FIRST_YEAR = 2010
TIMELINE_SEED = 7
COORD_DECIMALS = 4

# (test id, label) -> column per city. Test ids are shared across cities so the page can
# line cities up claim by claim.
TESTS = {
    "airbnb": {
        "label": "tourist flats",
        "columns": {
            "bcn": "airbnb_entire_per_km2",
            "madrid": "airbnb_entire_per_km2",
            "lisbon": "airbnb_entire_per_km2",
            "paris": "airbnb_entire_per_km2",
            "berlin": "airbnb_entire_per_km2",
            "cdmx": "airbnb_per_100_dwellings",
            "bogota": "airbnb_entire_per_km2",
            "capetown": "airbnb_entire_per_km2",
        },
    },
    "foreign": {
        "label": "foreign residents",
        "columns": {
            "bcn": "foreign_share_2026",
            "madrid": "foreign_share",
            "paris": "foreign_share",
            "berlin": "foreign_share",
        },
    },
    "expat": {
        "label": "Global North expats",
        "columns": {"bcn": "expat_share_2026", "berlin": "eu_foreign_share"},
    },
    "south": {
        "label": "immigrants from poorer countries",
        "columns": {"bcn": "rest_world_share_2026", "berlin": "non_eu_foreign_share"},
    },
}
# What the expat test actually measures in each city (shown on the page).
EXPAT_DEFINITIONS = {
    "bcn": "non-Spanish Europeans, North Americans, Australians",
    "berlin": "EU citizens (Berlin publishes EU vs non-EU only)",
}
SOUTH_DEFINITIONS = {
    "bcn": "nationals of Africa, Asia and Latin America",
    "berlin": "non-EU citizens",
}


def pct(value: float) -> float:
    return round(float(value), 4)


def compare(table: pd.DataFrame, column: str) -> dict | None:
    data = table[[INDEX, column, CONTROL]].dropna()
    if len(data) < 10:
        return None
    low_cut, high_cut = data[column].quantile([QUARTER, 1 - QUARTER])
    overall_high = data.loc[data[column] >= high_cut, INDEX].median()
    overall_low = data.loc[data[column] <= low_cut, INDEX].median()

    bands = pd.qcut(data[CONTROL], DISTANCE_BANDS, labels=False, duplicates="drop")
    highs, lows, weights = [], [], []
    for _, band in data.groupby(bands):
        split = band[column].median()
        high, low = (
            band.loc[band[column] > split, INDEX],
            band.loc[band[column] <= split, INDEX],
        )
        if len(high) and len(low):
            highs.append(high.median())
            lows.append(low.median())
            weights.append(len(band))
    rho, p_value = stats.spearmanr(data[column], data[INDEX])
    partial, partial_p = partial_spearman(data, column, INDEX, CONTROL)
    return {
        "n": len(data),
        "overall": {"high": pct(overall_high), "low": pct(overall_low)},
        "same_distance": {
            "high": pct(np.average(highs, weights=weights)),
            "low": pct(np.average(lows, weights=weights)),
        },
        "rho": round(float(rho), 3),
        "p": round(float(p_value), 4),
        "partial": round(float(partial), 3),
        "partial_p": round(float(partial_p), 4),
    }


def verdict(result: dict) -> str:
    """holds | centre | opposite | none: the sentence the page writes for each test."""
    if result["partial_p"] < P_SIGNIFICANT:
        return "holds" if result["partial"] > 0 else "opposite"
    if result["p"] < P_SIGNIFICANT and result["rho"] > 0:
        return "centre"  # true across the city, gone at equal distance from the centre
    return "none"


def city_tests(key: str, table: pd.DataFrame) -> dict:
    tests = {}
    for test_id, spec in TESTS.items():
        column = spec["columns"].get(key)
        if column is None or column not in table:
            continue
        result = compare(table, column)
        if result is None:
            continue
        result["verdict"] = verdict(result)
        if test_id == "expat":
            result["definition"] = EXPAT_DEFINITIONS[key]
        if test_id == "south":
            result["definition"] = SOUTH_DEFINITIONS[key]
        tests[test_id] = result
    return tests


AIRBNB_FILES = {
    "bcn": "bcn/airbnb_listings.csv.gz",
    "madrid": "madrid/airbnb_listings.csv.gz",
    "lisbon": "lisbon/airbnb_listings.csv.gz",
    "paris": "paris/airbnb_listings.csv.gz",
    "berlin": "berlin/airbnb_listings.csv.gz",
    "cdmx": "cdmx/airbnb_listings_2026-09-23.csv.gz",
    "bogota": "bogota/airbnb_listings.csv.gz",
    "capetown": "capetown/airbnb_listings.csv.gz",
}


def timeline(key: str, bbox: tuple[float, float, float, float]) -> dict | None:
    """Today's entire-home listings by the year of their first review (a proxy for when
    they started hosting; listings that closed before 2026 are not in the snapshot)."""
    path = RAW_DIR / AIRBNB_FILES.get(key, "")
    if key not in AIRBNB_FILES or not path.exists():
        return None
    listings = pd.read_csv(
        path, usecols=["room_type", "first_review", "latitude", "longitude"]
    )
    listings = listings[listings["room_type"] == "Entire home/apt"].copy()
    listings["year"] = pd.to_datetime(listings["first_review"], errors="coerce").dt.year
    listings = listings.dropna(subset=["year"])
    xmin, ymin, xmax, ymax = bbox
    inside = listings["longitude"].between(xmin, xmax) & listings["latitude"].between(
        ymin, ymax
    )
    listings = listings[inside & (listings["year"] >= TIMELINE_FIRST_YEAR)]
    counts = listings["year"].astype(int).value_counts().sort_index()
    sample = listings.sample(
        min(TIMELINE_MAX_POINTS, len(listings)), random_state=TIMELINE_SEED
    ).sort_values("year")
    points = [
        [round(lon, COORD_DECIMALS), round(lat, COORD_DECIMALS), int(year)]
        for lon, lat, year in zip(
            sample["longitude"], sample["latitude"], sample["year"]
        )
    ]
    return {
        "total": int(len(listings)),
        "per_year": {int(year): int(n) for year, n in counts.items()},
        "points": points,
        "sample_share": round(len(sample) / max(len(listings), 1), 4),
    }
