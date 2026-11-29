"""Build per-area tables for cities without census units in this repo.

Medellin, Bogota (Overture divisions) and Madrid, Lisbon, Berlin, Paris (official
neighbourhood polygons).

No population data is available for these units, so Airbnb density is per km2, not per
dwelling (it partly measures how dense the area is; the distance control helps only partly).
Usage: python src/build_areas.py medellin|bogota|madrid|lisbon|berlin|paris
Output: data/processed/<city>_areas.gpkg and <city>_areas.csv
"""

import sys
from pathlib import Path

import geopandas as gpd
import pandas as pd
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
from categories import TRADITIONAL, TREND, classify_place  # noqa: E402
from residents import RESIDENTS  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw"
OUT_DIR = ROOT / "data" / "processed"

WGS84 = 4326

CITY_CENTRES = {
    "medellin": (-75.5684, 6.2518),  # Parque Berrio
    "bogota": (-74.0560, 4.6560),  # Calle 72 / Carrera 7, Chapinero financial core
    "madrid": (-3.7038, 40.4168),  # Puerta del Sol
    "lisbon": (-9.1393, 38.7139),  # Rossio
    "berlin": (13.3889, 52.5170),  # Unter den Linden / Friedrichstrasse
    "paris": (2.3470, 48.8589),  # Chatelet
}


def load_areas(city: str) -> gpd.GeoDataFrame:
    raw = pd.read_parquet(RAW_DIR / city / "areas.parquet")
    columns = ["id", "name"] + (["group"] if "group" in raw else [])
    return gpd.GeoDataFrame(
        raw[columns].rename(columns={"id": "area_id"}),
        geometry=shapely.from_wkb(raw["geometry_wkb"]),
        crs=WGS84,
    )


def points_in_areas(
    frame: pd.DataFrame, areas: gpd.GeoDataFrame, lon: str, lat: str
) -> gpd.GeoDataFrame:
    points = gpd.GeoDataFrame(
        frame, geometry=gpd.points_from_xy(frame[lon], frame[lat]), crs=WGS84
    )
    return points.sjoin(areas[["area_id", "geometry"]], predicate="within")


def amenity_counts(city: str, areas: gpd.GeoDataFrame) -> pd.DataFrame:
    places = pd.read_parquet(RAW_DIR / city / "overture_places.parquet")
    places = places[places["operating_status"].fillna("open") == "open"].copy()
    places["class"] = [
        classify_place(category, name, brand)
        for category, name, brand in zip(
            places["category"], places["name"], places["brand"]
        )
    ]
    joined = points_in_areas(places.dropna(subset=["class"]), areas, "lon", "lat")
    counts = joined.groupby(["area_id", "class"]).size().unstack(fill_value=0)
    return counts.rename(columns={TREND: "n_trend", TRADITIONAL: "n_traditional"})


def airbnb_counts(city: str, areas: gpd.GeoDataFrame) -> pd.DataFrame | None:
    path = RAW_DIR / city / "airbnb_listings.csv.gz"
    if not path.exists():
        return None
    listings = pd.read_csv(path, usecols=["id", "latitude", "longitude", "room_type"])
    joined = points_in_areas(listings, areas, "longitude", "latitude")
    joined["entire_home"] = joined["room_type"] == "Entire home/apt"
    return joined.groupby("area_id").agg(
        n_airbnb=("id", "size"), n_airbnb_entire=("entire_home", "sum")
    )


def build(city: str) -> gpd.GeoDataFrame:
    areas = load_areas(city)
    metric_crs = areas.estimate_utm_crs()  # metres, local UTM zone
    metric = areas.to_crs(metric_crs)
    centre = gpd.GeoSeries(
        gpd.points_from_xy(*[[c] for c in CITY_CENTRES[city]]), crs=WGS84
    )
    areas["area_km2"] = metric.area / 1e6
    areas["dist_centre_km"] = (
        metric.centroid.distance(centre.to_crs(metric_crs).iloc[0]) / 1e3
    )

    table = areas.set_index("area_id").join(amenity_counts(city, areas))
    count_columns = ["n_trend", "n_traditional"]
    airbnb = airbnb_counts(city, areas)
    if airbnb is not None:
        table = table.join(airbnb)
        count_columns += ["n_airbnb", "n_airbnb_entire"]
    table[count_columns] = table[count_columns].fillna(0)

    table["matcha_index"] = table["n_trend"] / (
        table["n_trend"] + table["n_traditional"]
    )
    table["places_per_km2"] = (table["n_trend"] + table["n_traditional"]) / table[
        "area_km2"
    ]
    if airbnb is not None:
        table["airbnb_entire_per_km2"] = table["n_airbnb_entire"] / table["area_km2"]
    if city in RESIDENTS:  # foreign residents (Madrid, Berlin, Paris)
        residents = RESIDENTS[city]()
        table = table.join(residents)  # both indexed by area id
    return table.reset_index()


def main(city: str) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    table = build(city)
    table.to_file(OUT_DIR / f"{city}_areas.gpkg", driver="GPKG")
    table.drop(columns="geometry").to_csv(OUT_DIR / f"{city}_areas.csv", index=False)
    print(f"saved {len(table)} areas -> {OUT_DIR / f'{city}_areas.gpkg'}")


if __name__ == "__main__":
    main(sys.argv[1])
