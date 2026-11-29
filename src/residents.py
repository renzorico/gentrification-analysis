"""Foreign residents per map area for Madrid, Berlin and Paris (inputs: download_residents.py).

Each function returns a DataFrame indexed by area id (the `id` column of
data/raw/<city>/areas.parquet; names repeat in Berlin) with:
- pop_res: residents in the source
- foreign_share: residents without the country's citizenship, 0-1
Berlin also has eu_foreign_share and non_eu_foreign_share (both as shares of all residents).
"""

import re
import unicodedata
import zipfile
from pathlib import Path

import geopandas as gpd
import pandas as pd
import shapely

RAW_DIR = Path(__file__).resolve().parents[1] / "data" / "raw"
WGS84 = 4326
PERCENT = 100

# Madrid barrio names that differ between Inside Airbnb and the register beyond articles
# and the "Casco H." abbreviation. San Andres and Ambroz were split in 2017: no match.
MADRID_NAME_FIXES = {
    "fuentelareina": "fuentelarreina",
    "palosdemoguer": "palosdelafrontera",
}
MISSING_CODE = -9999  # Berlin MSS: value suppressed
# Berlin MSS context indicators (see MSS 2025 Indikatorenblaetter).
BERLIN_FOREIGN_PCT = "ki_16"  # K 16: foreign residents, % of residents
BERLIN_NON_EU_PCT = "ki_17"  # K 17: non-EU foreigners, % of foreigners
BERLIN_RESIDENTS = "ew"
# Paris IRIS sheet columns (labels as published by INSEE).
PARIS_IRIS_CODE = "Code géographique"
PARIS_POP = "Population (princ)"
PARIS_FOREIGN = "Pop Etrangers (princ)"
PARIS_IMMIGRANT = "Pop Immigrés (princ)"
PARIS_IRIS_SHEET = "IRIS_2023"
# Paris IRIS code = arrondissement (5 digits) + citywide quartier number 01-80 (2) + sequence (2).
PARIS_QUARTIER_DIGITS = slice(5, 7)


def fold(text: str) -> str:
    """Lowercase, strip accents and punctuation, for matching names across sources."""
    ascii_text = unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", ascii_text.lower())


def madrid_key(name: str) -> str:
    """Register writes 'LOS JERONIMOS' and 'CASCO H.VALLECAS'; Inside Airbnb writes
    'Jerónimos' and 'Casco Histórico de Vallecas'. Drop articles, expand the abbreviation."""
    text = re.sub(r"^(el|la|los|las)\s+", "", name.strip().lower())
    text = text.replace("casco h.", "casco histórico de ")
    return fold(text)


def area_names(city: str) -> pd.Series:
    """Area names indexed by area id."""
    areas = pd.read_parquet(RAW_DIR / city / "areas.parquet")
    return areas.set_index("id")["name"]


def madrid() -> pd.DataFrame:
    register = pd.read_csv(
        RAW_DIR / "madrid" / "padron.csv",
        sep=";",
        encoding="utf-8-sig",
        low_memory=False,
    )
    counts = [
        "ESPANOLESHOMBRES",
        "ESPANOLESMUJERES",
        "EXTRANJEROSHOMBRES",
        "EXTRANJEROSMUJERES",
    ]
    register[counts] = register[counts].fillna(0)
    register = register.dropna(subset=["DESC_BARRIO"])  # rows without a barrio ("no consta")
    register["key"] = register["DESC_BARRIO"].map(madrid_key)
    by_barrio = register.groupby("key")[counts].sum()
    foreign = by_barrio["EXTRANJEROSHOMBRES"] + by_barrio["EXTRANJEROSMUJERES"]
    total = by_barrio.sum(axis=1)
    table = pd.DataFrame({"pop_res": total, "foreign_share": foreign / total})

    names = area_names("madrid")
    keys = names.map(madrid_key).replace(MADRID_NAME_FIXES)
    matched = table.reindex(keys.to_numpy())
    matched.index = names.index
    missing = matched["pop_res"].isna()
    if missing.any():
        print(f"madrid: no register match for {list(names[missing])}")
    return matched


def berlin() -> pd.DataFrame:
    """Planungsraum values aggregated to the map areas, weighted by residents."""
    planning = gpd.read_file(RAW_DIR / "berlin" / "mss_2025_context.geojson").to_crs(
        WGS84
    )
    valid = (planning[BERLIN_FOREIGN_PCT] != MISSING_CODE) & (
        planning[BERLIN_NON_EU_PCT] != MISSING_CODE
    )
    planning = planning[valid & (planning[BERLIN_RESIDENTS] > 0)].copy()
    planning["foreign"] = (
        planning[BERLIN_RESIDENTS] * planning[BERLIN_FOREIGN_PCT] / PERCENT
    )
    planning["non_eu"] = planning["foreign"] * planning[BERLIN_NON_EU_PCT] / PERCENT
    raw = pd.read_parquet(RAW_DIR / "berlin" / "areas.parquet")
    areas = gpd.GeoDataFrame(
        raw[["id"]].rename(columns={"id": "area_id"}), geometry=shapely.from_wkb(raw["geometry_wkb"]), crs=WGS84
    )
    points = planning.copy()
    points["geometry"] = planning.to_crs(25833).representative_point().to_crs(WGS84)
    joined = points.sjoin(areas, predicate="within")
    sums = joined.groupby("area_id")[[BERLIN_RESIDENTS, "foreign", "non_eu"]].sum()
    table = pd.DataFrame(
        {
            "pop_res": sums[BERLIN_RESIDENTS],
            "foreign_share": sums["foreign"] / sums[BERLIN_RESIDENTS],
            "non_eu_foreign_share": sums["non_eu"] / sums[BERLIN_RESIDENTS],
        }
    )
    table["eu_foreign_share"] = table["foreign_share"] - table["non_eu_foreign_share"]
    unmatched = len(planning) - len(joined)
    if unmatched:
        print(f"berlin: {unmatched} Planungsraeume fall outside every map area")
    return table.reindex(area_names("berlin").index)


def paris() -> pd.DataFrame:
    with zipfile.ZipFile(
        RAW_DIR / "paris" / "insee_iris_population_2023.zip"
    ) as archive:
        sheet_name = next(n for n in archive.namelist() if n.endswith(".xlsx"))
        with archive.open(sheet_name) as handle:
            iris = pd.read_excel(
                handle,
                sheet_name=PARIS_IRIS_SHEET,
                usecols=[PARIS_IRIS_CODE, PARIS_POP, PARIS_FOREIGN, PARIS_IMMIGRANT],
                dtype={PARIS_IRIS_CODE: str},
            )
    iris = iris[iris[PARIS_IRIS_CODE].str.startswith("751")]
    iris["quartier"] = iris[PARIS_IRIS_CODE].str[PARIS_QUARTIER_DIGITS].astype(int)
    sums = iris.groupby("quartier")[[PARIS_POP, PARIS_FOREIGN, PARIS_IMMIGRANT]].sum()
    quartiers = gpd.read_file(RAW_DIR / "paris" / "quartiers.geojson")
    code_to_name = dict(zip(quartiers["c_qu"].astype(int), quartiers["l_qu"]))
    sums.index = sums.index.map(code_to_name)
    table = pd.DataFrame(
        {
            "pop_res": sums[PARIS_POP],
            "foreign_share": sums[PARIS_FOREIGN] / sums[PARIS_POP],
            "immigrant_share": sums[PARIS_IMMIGRANT] / sums[PARIS_POP],
        }
    )
    names = area_names("paris")  # Paris quartier names are unique
    return table.reindex(names.to_numpy()).set_axis(names.index)


RESIDENTS = {"madrid": madrid, "berlin": berlin, "paris": paris}


if __name__ == "__main__":
    for city, build in RESIDENTS.items():
        table = build()
        print(
            city,
            len(table),
            "areas,",
            table["foreign_share"].notna().sum(),
            "with data",
        )
        print(table.describe().round(3).loc[["mean", "min", "max"]].to_string())
