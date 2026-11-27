"""Download Barcelona boundaries, population by nationality and household income from Open Data BCN.

Idempotent: files already in data/raw/bcn are skipped.
"""

from pathlib import Path

import requests

CKAN_SEARCH_URL = (
    "https://opendata-ajuntament.barcelona.cat/data/api/3/action/package_search"
)
RAW_DIR = Path(__file__).resolve().parents[1] / "data" / "raw" / "bcn"
TIMEOUT_SECONDS = 60

# dataset name -> CSV resource names to download (None = latest year available)
DATASETS: dict[str, list[str] | None] = {
    "20170706-districtes-barris": [
        "BarcelonaCiutat_Barris.csv",
        "BarcelonaCiutat_Districtes.csv",
    ],
    "pad_mdbas_nacionalitat-g_sexe": None,
    "pad_mdbas_nacionalitat-continent_sexe": None,
    "pad_mdb_nacionalitat-regio_sexe": None,
    "renda-disponible-llars-bcn": None,
    "pad-dimensions": ["pad_dimensions.csv"],  # code dictionary for register datasets
}
# Baseline year for change-over-time comparisons (gentrification is a change, not a level).
BASELINE_YEAR = "2015"
BASELINE_DATASETS = [
    "pad_mdbas_nacionalitat-g_sexe",
    "pad_mdb_nacionalitat-regio_sexe",
    "renda-disponible-llars-bcn",
]


def get_csv_resources(dataset_name: str) -> dict[str, str]:
    """Return {resource_name: url} for every CSV resource of a dataset."""
    response = requests.get(
        CKAN_SEARCH_URL,
        params={"fq": f"name:{dataset_name}", "rows": 1},
        timeout=TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    results = response.json()["result"]["results"]
    if not results:
        raise ValueError(f"Dataset not found: {dataset_name}")
    return {
        resource["name"]: resource["url"]
        for resource in results[0]["resources"]
        if resource["format"].upper() == "CSV"
    }


def download(url: str, target: Path) -> None:
    if target.exists():
        print(f"skip  {target.name}")
        return
    response = requests.get(url, timeout=TIMEOUT_SECONDS)
    response.raise_for_status()
    target.write_bytes(response.content)
    print(f"saved {target.name} ({len(response.content) / 1024:.0f} KB)")


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    for dataset_name, wanted in DATASETS.items():
        resources = get_csv_resources(dataset_name)
        names = wanted or [
            max(resources)
        ]  # names start with the year, so max() = latest
        if dataset_name in BASELINE_DATASETS:
            names += [name for name in resources if name.startswith(BASELINE_YEAR)]
        for name in names:
            download(resources[name], RAW_DIR / name)


if __name__ == "__main__":
    main()
