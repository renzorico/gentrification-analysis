"""Download neighbourhood polygons (+ Inside Airbnb listings when available).

Polygons come from an official GeoJSON when one is reachable (Inside Airbnb ships each
city's official neighbourhoods; Paris uses its 80 quartiers administratifs), otherwise
from Overture divisions (Medellin, Bogota).
Usage: python src/download_areas.py medellin|bogota|madrid|lisbon|berlin|paris|capetown
Idempotent: skips files that exist.
"""

import sys
from dataclasses import dataclass
from pathlib import Path

import duckdb
import geopandas as gpd
import pandas as pd
import requests
import shapely

OVERTURE_RELEASE = "2026-11-18.0"
DIVISIONS_PATH = f"s3://overturemaps-us-west-2/release/{OVERTURE_RELEASE}/theme=divisions/type=division_area/*"
RAW_DIR = Path(__file__).resolve().parents[1] / "data" / "raw"
INSIDE_AIRBNB = "https://data.insideairbnb.com"
TIMEOUT_SECONDS = 600
CHUNK_BYTES = 1 << 20


@dataclass(frozen=True)
class AreaSource:
    airbnb_url: str | None
    # Overture divisions
    bbox: tuple[float, float, float, float] | None = None  # xmin, ymin, xmax, ymax
    subtype: str | None = None  # Overture division subtype
    name_prefix: str | None = None  # keep only areas whose name starts with this
    # Official GeoJSON
    geojson_url: str | None = None
    name_field: str = "neighbourhood"
    group_field: str | None = None  # e.g. district, kept for labels
    keep_group: str | None = None  # keep only features of this group (Lisbon city)


def inside_airbnb(snapshot: str, file: str) -> str:
    return f"{INSIDE_AIRBNB}/{snapshot}/{file}"


AREA_SOURCES = {
    # 16 comunas (Overture macrohoods). No Inside Airbnb snapshot for Medellin.
    "medellin": AreaSource(None, (-75.66, 6.16, -75.52, 6.33), "macrohood"),
    # UPZ (Unidades de Planeamiento Zonal) are Overture microhoods named "UPZ ...".
    "bogota": AreaSource(
        inside_airbnb("colombia/dc/bogot%C3%A1/2026-09-14", "data/listings.csv.gz"),
        (-74.23, 4.47, -73.99, 4.84),
        "microhood",
        "UPZ ",
    ),
}
EUROPE_SNAPSHOTS = {
    "madrid": "spain/comunidad-de-madrid/madrid/2026-09-17",  # 128 barrios
    "lisbon": "portugal/lisbon/lisbon/2026-09-19",  # 24 freguesias of Lisboa
    "berlin": "germany/be/berlin/2026-09-19",  # 140 Bezirksregionen
    "paris": "france/ile-de-france/paris/2026-09-16",
}
for _city, _snapshot in EUROPE_SNAPSHOTS.items():
    AREA_SOURCES[_city] = AreaSource(
        inside_airbnb(_snapshot, "data/listings.csv.gz"),
        geojson_url=inside_airbnb(_snapshot, "visualisations/neighbourhoods.geojson"),
        group_field="neighbourhood_group",
        keep_group="Lisboa" if _city == "lisbon" else None,
    )
# Cape Town: 116 municipal wards ("Ward 1".."Ward 116"); suburb labels come from Overture.
AREA_SOURCES["capetown"] = AreaSource(
    inside_airbnb("south-africa/wc/cape-town/2026-09-23", "data/listings.csv.gz"),
    geojson_url=inside_airbnb("south-africa/wc/cape-town/2026-09-23", "visualisations/neighbourhoods.geojson"),
)
# Barcelona: barris come from Open Data BCN (download_bcn.py); only the listings here.
AREA_SOURCES["bcn"] = AreaSource(
    inside_airbnb("spain/catalonia/barcelona/2026-09-17", "data/listings.csv.gz")
)
# Paris: Inside Airbnb only has the 20 arrondissements; the 80 quartiers are finer.
AREA_SOURCES["paris"] = AreaSource(
    AREA_SOURCES["paris"].airbnb_url,
    geojson_url="https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/quartier_paris/exports/geojson",
    name_field="l_qu",
)


# Inside Airbnb's Lisbon file drops non-ASCII letters ("Belm"); restore the official names.
NAME_FIXES = {
    "Alcntara": "Alcântara",
    "Belm": "Belém",
    "Misericrdia": "Misericórdia",
    "Parque das Naes": "Parque das Nações",
    "Penha de Frana": "Penha de França",
    "Santo Antnio": "Santo António",
    "So Domingos de Benfica": "São Domingos de Benfica",
    "So Vicente": "São Vicente",
}


def download_geojson_areas(city: str, source: AreaSource, target: Path) -> None:
    areas = gpd.read_file(source.geojson_url)
    if source.keep_group:
        areas = areas[areas[source.group_field] == source.keep_group]
    table = pd.DataFrame(
        {
            "id": [f"{city}-{index}" for index in range(len(areas))],
            "name": areas[source.name_field].replace(NAME_FIXES).to_numpy(),
            "group": areas[source.group_field].to_numpy() if source.group_field else None,
            "geometry_wkb": shapely.to_wkb(areas.geometry.to_crs(4326).to_numpy()),
        }
    )
    table.to_parquet(target)
    print(f"saved {target} ({len(table)} areas)")


def download_areas(city: str, source: AreaSource) -> None:
    target = RAW_DIR / city / "areas.parquet"
    if not (source.geojson_url or source.subtype):
        return  # areas come from another script
    if target.exists():
        print(f"skip  {target}")
        return
    if source.geojson_url:
        download_geojson_areas(city, source, target)
        return
    xmin, ymin, xmax, ymax = source.bbox
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;")
    con.execute("SET s3_region='us-west-2';")
    name_filter = "AND starts_with(names.primary, ?)" if source.name_prefix else ""
    params = [source.subtype, xmin, xmax, ymin, ymax]
    if source.name_prefix:
        params.append(source.name_prefix)
    con.execute(
        f"""
        COPY (
            SELECT id, names.primary AS name, ST_AsWKB(geometry) AS geometry_wkb
            FROM read_parquet('{DIVISIONS_PATH}', hive_partitioning = 1)
            WHERE subtype = ?
              AND bbox.xmin > ? AND bbox.xmax < ?
              AND bbox.ymin > ? AND bbox.ymax < ?
              {name_filter}
        ) TO '{target}' (FORMAT PARQUET)
        """,
        params,
    )
    count = con.execute(f"SELECT count(*) FROM '{target}'").fetchone()[0]
    print(f"saved {target} ({count} areas)")


def download_airbnb(city: str, url: str) -> None:
    target = RAW_DIR / city / "airbnb_listings.csv.gz"
    if target.exists():
        print(f"skip  {target}")
        return
    with requests.get(url, timeout=TIMEOUT_SECONDS, stream=True) as response:
        response.raise_for_status()
        with target.open("wb") as handle:
            for chunk in response.iter_content(CHUNK_BYTES):
                handle.write(chunk)
    print(f"saved {target} ({target.stat().st_size / 1e6:.1f} MB)")


# Cities whose official units are numbered (Cape Town wards) also get Overture suburbs,
# used only to give each unit a readable name in src/build_areas.py.
SUBURB_SOURCES = {"capetown": (18.30, -34.36, 19.01, -33.47)}
# Overture "neighborhood" in Cape Town is the wards themselves; suburbs are macrohoods,
# outlying towns (Bellville, Durbanville) are localities.
SUBURB_SUBTYPES = ["macrohood", "locality"]


def download_suburbs(city: str, bbox: tuple[float, float, float, float]) -> None:
    target = RAW_DIR / city / "suburbs.parquet"
    if target.exists():
        print(f"skip  {target}")
        return
    xmin, ymin, xmax, ymax = bbox
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;")
    con.execute("SET s3_region='us-west-2';")
    con.execute(
        f"""
        COPY (
            SELECT names.primary AS name, ST_AsWKB(geometry) AS geometry_wkb
            FROM read_parquet('{DIVISIONS_PATH}', hive_partitioning = 1)
            WHERE list_contains(?, subtype)
              AND bbox.xmin > ? AND bbox.xmax < ?
              AND bbox.ymin > ? AND bbox.ymax < ?
        ) TO '{target}' (FORMAT PARQUET)
        """,
        [SUBURB_SUBTYPES, xmin, xmax, ymin, ymax],
    )
    count = con.execute(f"SELECT count(*) FROM '{target}'").fetchone()[0]
    print(f"saved {target} ({count} suburbs)")


def main(city: str) -> None:
    source = AREA_SOURCES[city]
    (RAW_DIR / city).mkdir(parents=True, exist_ok=True)
    download_areas(city, source)
    if source.airbnb_url:
        download_airbnb(city, source.airbnb_url)
    if city in SUBURB_SOURCES:
        download_suburbs(city, SUBURB_SOURCES[city])


if __name__ == "__main__":
    main(sys.argv[1])
