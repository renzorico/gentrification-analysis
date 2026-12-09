"""Download Overture Maps places (POIs) inside a city bounding box to GeoParquet.

Usage: python src/download_pois.py [city]   (default: bcn)
Idempotent: skips if the output file exists.
"""

import sys
from pathlib import Path

import duckdb

OVERTURE_RELEASE = "2026-11-18.0"
PLACES_PATH = (
    f"s3://overturemaps-us-west-2/release/{OVERTURE_RELEASE}/theme=places/type=place/*"
)
RAW_DIR = Path(__file__).resolve().parents[1] / "data" / "raw"

# city -> (xmin, ymin, xmax, ymax) in WGS84
CITY_BBOXES: dict[str, tuple[float, float, float, float]] = {
    "bcn": (2.052, 41.317, 2.229, 41.469),
    "cdmx": (-99.365, 19.048, -98.940, 19.593),
    "medellin": (-75.66, 6.16, -75.52, 6.33),
    "bogota": (-74.23, 4.47, -73.99, 4.84),
    "madrid": (-3.84, 40.31, -3.52, 40.56),
    "lisbon": (-9.235, 38.69, -9.085, 38.80),
    "berlin": (13.08, 52.33, 13.77, 52.68),
    "paris": (2.224, 48.815, 2.47, 48.903),
    "capetown": (18.30, -34.36, 19.01, -33.47),  # whole metro, the extent of its 116 wards
}


def download_places(city: str) -> Path:
    xmin, ymin, xmax, ymax = CITY_BBOXES[city]
    target = RAW_DIR / city / "overture_places.parquet"
    if target.exists():
        print(f"skip  {target}")
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    # Write then rename, so an interrupted run never leaves a file that looks complete.
    partial = target.with_suffix(".part")

    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;")
    con.execute("SET s3_region='us-west-2';")
    con.execute(
        f"""
        COPY (
            SELECT
                id,
                names.primary AS name,
                basic_category,
                taxonomy.primary AS category,
                taxonomy.hierarchy AS category_hierarchy,
                taxonomy.alternates AS alt_categories,
                brand.names.primary AS brand,
                operating_status,
                confidence,
                bbox.xmin AS lon,
                bbox.ymin AS lat
            FROM read_parquet('{PLACES_PATH}', hive_partitioning = 1)
            WHERE bbox.xmin BETWEEN ? AND ?
              AND bbox.ymin BETWEEN ? AND ?
        ) TO '{partial}' (FORMAT PARQUET)
        """,
        [xmin, xmax, ymin, ymax],
    )
    partial.rename(target)
    count = con.execute(f"SELECT count(*) FROM '{target}'").fetchone()[0]
    print(f"saved {target} ({count} places)")
    return target


if __name__ == "__main__":
    download_places(sys.argv[1] if len(sys.argv) > 1 else "bcn")
