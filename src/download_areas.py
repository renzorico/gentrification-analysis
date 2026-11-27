"""Download neighbourhood polygons from Overture divisions (+ Inside Airbnb when available).

For cities without an open, reachable neighbourhood layer (Medellin, Bogota).
Usage: python src/download_areas.py medellin|bogota
Idempotent: skips files that exist.
"""

import sys
from dataclasses import dataclass
from pathlib import Path

import duckdb
import requests

OVERTURE_RELEASE = "2026-11-18.0"
DIVISIONS_PATH = f"s3://overturemaps-us-west-2/release/{OVERTURE_RELEASE}/theme=divisions/type=division_area/*"
RAW_DIR = Path(__file__).resolve().parents[1] / "data" / "raw"
TIMEOUT_SECONDS = 600
CHUNK_BYTES = 1 << 20


@dataclass(frozen=True)
class AreaSource:
    bbox: tuple[float, float, float, float]  # xmin, ymin, xmax, ymax (WGS84)
    subtype: str  # Overture division subtype
    name_prefix: str | None  # keep only areas whose name starts with this
    airbnb_url: str | None


AREA_SOURCES = {
    # 16 comunas (Overture macrohoods). No Inside Airbnb snapshot for Medellin.
    "medellin": AreaSource((-75.66, 6.16, -75.52, 6.33), "macrohood", None, None),
    # UPZ (Unidades de Planeamiento Zonal) are Overture microhoods named "UPZ ...".
    "bogota": AreaSource(
        (-74.23, 4.47, -73.99, 4.84),
        "microhood",
        "UPZ ",
        "https://data.insideairbnb.com/colombia/dc/bogot%C3%A1/2026-09-14/data/listings.csv.gz",
    ),
}


def download_areas(city: str, source: AreaSource) -> None:
    target = RAW_DIR / city / "areas.parquet"
    if target.exists():
        print(f"skip  {target}")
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


def main(city: str) -> None:
    source = AREA_SOURCES[city]
    (RAW_DIR / city).mkdir(parents=True, exist_ok=True)
    download_areas(city, source)
    if source.airbnb_url:
        download_airbnb(city, source.airbnb_url)


if __name__ == "__main__":
    main(sys.argv[1])
