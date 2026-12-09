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
    "capetown": (18.4207, -33.9249),  # Greenmarket Square, City Bowl
}


def load_areas(city: str) -> gpd.GeoDataFrame:
    raw = pd.read_parquet(RAW_DIR / city / "areas.parquet")
    columns = ["id", "name"] + (["group"] if "group" in raw else [])
    areas = gpd.GeoDataFrame(
        raw[columns].rename(columns={"id": "area_id"}),
        geometry=shapely.from_wkb(raw["geometry_wkb"]),
        crs=WGS84,
    )
    if (RAW_DIR / city / "suburbs.parquet").exists():
        areas = name_by_suburb(city, areas)
    return areas


MIN_SUBURB_COVER = 0.5  # a ward inside a suburb it lost still borrows its name


def name_by_suburb(city: str, areas: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    """Name numbered units ("Ward 54") after the suburb that matches them best ("Camps Bay").

    Fit is overlap over union, so a big town that contains several wards does not name
    whichever ward happens to come first. Each suburb names only its best ward; another
    ward mostly inside it reads "Bellville (Ward 9)"; a ward with no suburb keeps its
    number. The official name moves to `group`.
    """
    raw = pd.read_parquet(RAW_DIR / city / "suburbs.parquet")
    suburbs = gpd.GeoDataFrame(
        raw[["name"]], geometry=shapely.from_wkb(raw["geometry_wkb"]), crs=WGS84
    ).dropna(subset=["name"])
    metric_crs = areas.estimate_utm_crs()
    metric_areas = areas[["area_id", "geometry"]].to_crs(metric_crs)
    metric_suburbs = suburbs.rename(columns={"name": "suburb"}).to_crs(metric_crs)
    metric_suburbs["suburb_km2"] = metric_suburbs.area
    pieces = gpd.overlay(metric_areas, metric_suburbs, how="intersection", keep_geom_type=True)
    ward_area = pieces["area_id"].map(metric_areas.set_index("area_id").area)
    overlap = pieces.area
    pieces["cover"] = overlap / ward_area
    pieces["fit"] = overlap / (ward_area + pieces["suburb_km2"] - overlap)
    pieces = pieces.sort_values("fit", ascending=False)

    names: dict[str, str] = {}
    used: set[str] = set()
    for area_id, suburb in zip(pieces["area_id"], pieces["suburb"]):
        if area_id not in names and suburb not in used:
            names[area_id] = suburb
            used.add(suburb)
    best = pieces.sort_values("cover", ascending=False).drop_duplicates("area_id")
    areas = areas.copy()
    areas["group"] = areas["name"]
    for area_id, suburb, cover in zip(best["area_id"], best["suburb"], best["cover"]):
        if area_id not in names and cover >= MIN_SUBURB_COVER:
            ward = areas.loc[areas["area_id"] == area_id, "group"].iloc[0]
            names[area_id] = f"{suburb} ({ward})"
    areas["name"] = areas["area_id"].map(names).fillna(areas["name"])
    return areas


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
