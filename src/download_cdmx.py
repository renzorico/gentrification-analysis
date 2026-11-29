"""Download Mexico City inputs: INEGI Census 2020 by AGEB, AGEB polygons, Inside Airbnb listings.

Idempotent: files already in data/raw/cdmx are skipped.
"""

import zipfile
from pathlib import Path

import requests

RAW_DIR = Path(__file__).resolve().parents[1] / "data" / "raw" / "cdmx"
TIMEOUT_SECONDS = 600
CHUNK_BYTES = 1 << 20

INEGI_CENSUS_URL = (
    "https://www.inegi.org.mx/contenidos/programas/ccpv/2020/datosabiertos/"
    "ageb_manzana/ageb_mza_urbana_09_cpv2020_csv.zip"
)
# Marco Geoestadistico 2020, entity 09 (Ciudad de Mexico). 09a = urban AGEB polygons.
INEGI_GEO_URL = (
    "https://www.inegi.org.mx/contenidos/productos/prod_serv/contenidos/espanol/bvinegi/"
    "productos/geografia/marcogeo/889463807469/09_ciudaddemexico.zip"
)
INSIDE_AIRBNB_SNAPSHOT = "2026-09-23"
INSIDE_AIRBNB_URL = (
    f"https://data.insideairbnb.com/mexico/df/mexico-city/{INSIDE_AIRBNB_SNAPSHOT}"
    "/data/listings.csv.gz"
)

DOWNLOADS = {
    "census_ageb_09.zip": INEGI_CENSUS_URL,
    "marcogeo_09.zip": INEGI_GEO_URL,
    f"airbnb_listings_{INSIDE_AIRBNB_SNAPSHOT}.csv.gz": INSIDE_AIRBNB_URL,
}
AGEB_LAYER_PREFIX = "conjunto_de_datos/09a."
BOROUGH_LAYER_PREFIX = "conjunto_de_datos/09mun."  # the 16 alcaldias, for map outlines


def download(url: str, target: Path) -> None:
    if target.exists():
        print(f"skip  {target.name}")
        return
    with requests.get(url, timeout=TIMEOUT_SECONDS, stream=True) as response:
        response.raise_for_status()
        with target.open("wb") as handle:
            for chunk in response.iter_content(CHUNK_BYTES):
                handle.write(chunk)
    print(f"saved {target.name} ({target.stat().st_size / 1e6:.1f} MB)")


def extract() -> None:
    """Unzip the census CSV and only the urban AGEB and borough layers of the geo package."""
    with zipfile.ZipFile(RAW_DIR / "census_ageb_09.zip") as archive:
        archive.extractall(RAW_DIR)
    with zipfile.ZipFile(RAW_DIR / "marcogeo_09.zip") as archive:
        members = [
            name
            for name in archive.namelist()
            if name.startswith((AGEB_LAYER_PREFIX, BOROUGH_LAYER_PREFIX))
        ]
        archive.extractall(RAW_DIR / "marcogeo", members=members)


COLONIA_SOURCE = "s3://overturemaps-us-west-2/release/2026-11-18.0/theme=divisions/type=division/*"
CDMX_BBOX = (-99.365, 19.048, -98.940, 19.593)  # same as src/download_pois.py


def download_colonias(target: Path) -> None:
    """Overture neighbourhood points (Condesa, Roma Norte...), used to name grid cells."""
    if target.exists():
        print(f"skip  {target}")
        return
    import duckdb  # only this step needs it

    xmin, ymin, xmax, ymax = CDMX_BBOX
    partial = target.with_suffix(".part")
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
    con.execute(
        f"""
        COPY (
            SELECT subtype, names.primary AS name, bbox.xmin AS lon, bbox.ymin AS lat
            FROM read_parquet('{COLONIA_SOURCE}', hive_partitioning = 1)
            WHERE subtype IN ('macrohood', 'neighborhood')
              AND bbox.xmin BETWEEN ? AND ? AND bbox.ymin BETWEEN ? AND ?
        ) TO '{partial}' (FORMAT PARQUET)
        """,
        [xmin, xmax, ymin, ymax],
    )
    partial.rename(target)
    print(f"saved {target}")


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    for file_name, url in DOWNLOADS.items():
        download(url, RAW_DIR / file_name)
    extract()
    download_colonias(RAW_DIR / "colonias.parquet")


if __name__ == "__main__":
    main()
