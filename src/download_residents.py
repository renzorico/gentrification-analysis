"""Download foreign-resident data for Madrid, Berlin and Paris.

- Madrid: municipal register (Padrón), Spanish vs foreign residents by census section.
- Berlin: Monitoring Soziale Stadtentwicklung 2025 context indicators per LOR Planungsraum
  (foreign share, non-EU share of foreigners), with polygons, from the city's WFS.
- Paris: INSEE census 2023, IRIS base (foreign and immigrant residents), plus the
  quartier layer used to group IRIS into quartiers.

Usage: python src/download_residents.py [madrid|berlin|paris ...]   (default: all three)
Idempotent: skips files that exist; writes to a .part file and renames.
"""

import json
import sys
from pathlib import Path

import requests

RAW_DIR = Path(__file__).resolve().parents[1] / "data" / "raw"
TIMEOUT_SECONDS = 600
CHUNK_BYTES = 1 << 20
USER_AGENT = {"User-Agent": "Mozilla/5.0 (matcha-index research script)"}

MADRID_PACKAGE_URL = (
    "https://datos.madrid.es/api/3/action/package_show?id=200076-0-padron"
)
BERLIN_WFS_URL = (
    "https://gdi.berlin.de/services/wfs/mss_2025?service=WFS&version=2.0.0&request=GetFeature"
    "&typeNames=mss_2025:mss2025_kontextind_542&outputFormat=application/json&srsName=EPSG:4326"
)
PARIS_IRIS_URL = "https://www.insee.fr/fr/statistiques/fichier/9054332/base_ic_population_2023_xlsx.zip"
PARIS_QUARTIERS_URL = "https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/quartier_paris/exports/geojson"


def download(url: str, target: Path) -> None:
    if target.exists():
        print(f"skip  {target}")
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(target.suffix + ".part")
    with requests.get(
        url, timeout=TIMEOUT_SECONDS, stream=True, headers=USER_AGENT
    ) as response:
        response.raise_for_status()
        if "text/html" in response.headers.get("content-type", ""):
            raise ValueError(f"{url} returned an HTML page, not data")
        with partial.open("wb") as handle:
            for chunk in response.iter_content(CHUNK_BYTES):
                handle.write(chunk)
    partial.rename(target)
    print(f"saved {target} ({target.stat().st_size / 1e6:.1f} MB)")


def madrid_csv_url() -> str:
    """The register CSV is re-issued monthly under a new name; ask the catalogue for it."""
    response = requests.get(
        MADRID_PACKAGE_URL, timeout=TIMEOUT_SECONDS, headers=USER_AGENT
    )
    response.raise_for_status()
    resources = json.loads(response.content)["result"]["resources"]
    return next(r["url"] for r in resources if r.get("format", "").upper() == "CSV")


def main(cities: list[str]) -> None:
    if "madrid" in cities:
        download(madrid_csv_url(), RAW_DIR / "madrid" / "padron.csv")
    if "berlin" in cities:
        download(BERLIN_WFS_URL, RAW_DIR / "berlin" / "mss_2025_context.geojson")
    if "paris" in cities:
        download(PARIS_IRIS_URL, RAW_DIR / "paris" / "insee_iris_population_2023.zip")
        download(PARIS_QUARTIERS_URL, RAW_DIR / "paris" / "quartiers.geojson")


if __name__ == "__main__":
    main(sys.argv[1:] or ["madrid", "berlin", "paris"])
