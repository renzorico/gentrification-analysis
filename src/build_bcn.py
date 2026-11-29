"""Build the Barcelona per-barri table: Matcha Index + demographics + centrality.

Output: data/processed/bcn_barris.gpkg (with geometry) and bcn_barris.csv.
"""

import sys
from pathlib import Path

import geopandas as gpd
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_areas import airbnb_counts  # noqa: E402
from categories import TRADITIONAL, TREND, classify_place  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw" / "bcn"
OUT_DIR = ROOT / "data" / "processed"

WGS84 = 4326
METRIC_CRS = 25831  # ETRS89 / UTM 31N, metres
CITY_CENTRE_LONLAT = (2.1700, 41.3870)  # Placa de Catalunya

CURRENT_YEAR = 2026
BASELINE_YEAR = 2015
INCOME_CURRENT_YEAR = 2023

SPAIN = 1  # NACIONALITAT_G code
SOUTHERN_EUROPE = 17  # NACIONALITAT_REGIO code; includes Spain
# "Global North expats": non-Spanish nationals from these regions (pad_dimensions codes).
GLOBAL_NORTH_REGIONS = {
    9: "Northern America",
    16: "Northern Europe",
    18: "Western Europe",
    19: "Australia and New Zealand",
}
NATIONALITY_G_LABELS = {1: "spain", 2: "rest_eu", 3: "rest_world", 4: "unknown"}


def read_register(file_name: str) -> pd.DataFrame:
    """Read a register CSV; '..' marks suppressed small counts and becomes 0."""
    frame = pd.read_csv(RAW_DIR / file_name)
    frame["Valor"] = pd.to_numeric(frame["Valor"], errors="coerce").fillna(0)
    return frame


def load_barris() -> gpd.GeoDataFrame:
    raw = pd.read_csv(RAW_DIR / "BarcelonaCiutat_Barris.csv")
    barris = gpd.GeoDataFrame(
        raw[["codi_barri", "nom_barri", "nom_districte"]].astype({"codi_barri": int}),
        geometry=gpd.GeoSeries.from_wkt(raw["geometria_wgs84"]),
        crs=WGS84,
    )
    metric = barris.to_crs(METRIC_CRS)
    centre = gpd.GeoSeries(
        gpd.points_from_xy(*[[c] for c in CITY_CENTRE_LONLAT]), crs=WGS84
    )
    barris["area_km2"] = metric.area / 1e6
    barris["dist_centre_km"] = (
        metric.centroid.distance(centre.to_crs(METRIC_CRS).iloc[0]) / 1e3
    )
    return barris


def nationality_shares(year: int) -> pd.DataFrame:
    """Population and nationality shares per barri for one year."""
    by_group = (
        read_register(f"{year}_pad_mdbas_nacionalitat-g_sexe.csv")
        .groupby(["Codi_Barri", "NACIONALITAT_G"])["Valor"]
        .sum()
        .unstack(fill_value=0)
        .rename(columns=NATIONALITY_G_LABELS)
    )
    by_region = (
        read_register(f"{year}_pad_mdb_nacionalitat-regio_sexe.csv")
        .groupby(["Codi_Barri", "NACIONALITAT_REGIO"])["Valor"]
        .sum()
        .unstack(fill_value=0)
    )
    population = by_group.sum(axis=1)
    southern_europe_foreign = (by_region[SOUTHERN_EUROPE] - by_group["spain"]).clip(
        lower=0
    )
    global_north = (
        by_region[list(GLOBAL_NORTH_REGIONS)].sum(axis=1) + southern_europe_foreign
    )

    return pd.DataFrame(
        {
            f"pop_{year}": population,
            f"foreign_share_{year}": 1 - by_group["spain"] / population,
            f"eu_share_{year}": by_group["rest_eu"] / population,
            f"rest_world_share_{year}": by_group["rest_world"] / population,
            f"expat_share_{year}": global_north / population,
        }
    ).rename_axis("codi_barri")


def mean_income(year: int) -> pd.Series:
    """Unweighted mean of census-section disposable income per person, per barri."""
    income = pd.read_csv(RAW_DIR / f"{year}_renda_disponible_llars_per_persona.csv")
    return income.groupby("Codi_Barri")["Import_Euros"].mean().rename(f"income_{year}")


def amenity_counts(barris: gpd.GeoDataFrame) -> pd.DataFrame:
    places = pd.read_parquet(RAW_DIR / "overture_places.parquet")
    places = places[places["operating_status"].fillna("open") == "open"].copy()
    places["class"] = [
        classify_place(category, name, brand)
        for category, name, brand in zip(
            places["category"], places["name"], places["brand"]
        )
    ]
    places = places.dropna(subset=["class"])
    points = gpd.GeoDataFrame(
        places, geometry=gpd.points_from_xy(places["lon"], places["lat"]), crs=WGS84
    ).sjoin(barris[["codi_barri", "geometry"]], predicate="within")
    counts = points.groupby(["codi_barri", "class"]).size().unstack(fill_value=0)
    return counts.rename(columns={TREND: "n_trend", TRADITIONAL: "n_traditional"})


def build() -> gpd.GeoDataFrame:
    barris = load_barris()
    table = (
        barris.set_index("codi_barri")
        .join(amenity_counts(barris))
        .join(nationality_shares(CURRENT_YEAR))
        .join(nationality_shares(BASELINE_YEAR))
        .join(mean_income(INCOME_CURRENT_YEAR).rename_axis("codi_barri"))
        .join(mean_income(BASELINE_YEAR).rename_axis("codi_barri"))
        .join(
            airbnb_counts("bcn", barris.rename(columns={"codi_barri": "area_id"}))
            .rename_axis("codi_barri")
        )
    )
    table[["n_trend", "n_traditional"]] = table[["n_trend", "n_traditional"]].fillna(0)
    table["matcha_index"] = table["n_trend"] / (
        table["n_trend"] + table["n_traditional"]
    )
    table[["n_airbnb", "n_airbnb_entire"]] = table[
        ["n_airbnb", "n_airbnb_entire"]
    ].fillna(0)
    # Same definition as the other cities, so Barcelona joins the cross-city comparison.
    table["airbnb_entire_per_km2"] = table["n_airbnb_entire"] / table["area_km2"]
    table["trend_per_10k"] = table["n_trend"] / table[f"pop_{CURRENT_YEAR}"] * 1e4
    table["expat_share_change"] = (
        table[f"expat_share_{CURRENT_YEAR}"] - table[f"expat_share_{BASELINE_YEAR}"]
    )
    table["income_growth"] = (
        table[f"income_{INCOME_CURRENT_YEAR}"] / table[f"income_{BASELINE_YEAR}"] - 1
    )
    return table.reset_index()


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    table = build()
    table.to_file(OUT_DIR / "bcn_barris.gpkg", driver="GPKG")
    table.drop(columns="geometry").to_csv(OUT_DIR / "bcn_barris.csv", index=False)
    print(f"saved {len(table)} barris -> {OUT_DIR / 'bcn_barris.gpkg'}")


if __name__ == "__main__":
    main()
