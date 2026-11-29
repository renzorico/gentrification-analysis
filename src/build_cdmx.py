"""Build the Mexico City per-cell table: Matcha Index + census proxies + Airbnb + centrality.

Unit: 1.5 km square grid cells (2.25 km2, close to Barcelona's mean barri size).
INEGI publishes no colonia layer and the census has no foreign-born counts below the
municipality, so "wealthy outsiders" are proxied by Airbnb density and affluence.
Output: data/processed/cdmx_cells.gpkg and cdmx_cells.csv.
"""

import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
from shapely.geometry import box

sys.path.insert(0, str(Path(__file__).resolve().parent))
from categories import TRADITIONAL, TREND, classify_place  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw" / "cdmx"
OUT_DIR = ROOT / "data" / "processed"
CENSUS_CSV = (
    RAW_DIR
    / "ageb_mza_urbana_09_cpv2020"
    / "conjunto_de_datos"
    / "conjunto_de_datos_ageb_urbana_09_cpv2020.csv"
)
AGEB_SHP = RAW_DIR / "marcogeo" / "conjunto_de_datos" / "09a.shp"
BOROUGH_SHP = RAW_DIR / "marcogeo" / "conjunto_de_datos" / "09mun.shp"  # 16 alcaldias
AIRBNB_CSV = RAW_DIR / "airbnb_listings_2026-09-23.csv.gz"

WGS84 = 4326
CELL_SIZE_M = 1500
# Angel de la Independencia: centre of the Reforma / Roma / Condesa / Juarez business core.
CITY_CENTRE_LONLAT = (-99.1677, 19.4270)

AGEB_TOTAL_BLOCK = "000"  # MZA code of the AGEB-total row
COUNT_COLUMNS = [
    "POBTOT",
    "P_5YMAS",
    "PRESOE15",
    "PNACOE",
    "VIVTOT",
    "VIVPAR_HAB",
    "VIVPAR_DES",
    "VPH_AUTOM",
    "VPH_INTER",
    "VPH_PC",
]
SCHOOLING_COLUMN = "GRAPROES"  # average years of schooling (age 15+)


def load_census() -> gpd.GeoDataFrame:
    """AGEB-level census rows joined to AGEB polygons. '*' / 'N/D' (suppressed) -> NaN."""
    census = pd.read_csv(CENSUS_CSV, dtype=str)
    census = census[
        (census["MZA"] == AGEB_TOTAL_BLOCK) & (census["AGEB"] != "0000")
    ].copy()
    census["CVEGEO"] = (
        census["ENTIDAD"] + census["MUN"] + census["LOC"] + census["AGEB"]
    )
    numeric = COUNT_COLUMNS + [SCHOOLING_COLUMN]
    census[numeric] = census[numeric].apply(pd.to_numeric, errors="coerce")
    agebs = gpd.read_file(AGEB_SHP)[["CVEGEO", "geometry"]]
    return agebs.merge(census[["CVEGEO"] + numeric], on="CVEGEO", how="inner")


def make_grid(agebs: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    """Square grid covering the urban AGEBs, clipped to cells that touch them."""
    xmin, ymin, xmax, ymax = agebs.total_bounds
    cells = [
        box(x, y, x + CELL_SIZE_M, y + CELL_SIZE_M)
        for x in np.arange(xmin, xmax, CELL_SIZE_M)
        for y in np.arange(ymin, ymax, CELL_SIZE_M)
    ]
    grid = gpd.GeoDataFrame(geometry=cells, crs=agebs.crs)
    grid = grid[grid.intersects(agebs.union_all())].reset_index(drop=True)
    grid["cell_id"] = grid.index
    return grid


def census_by_cell(agebs: gpd.GeoDataFrame, grid: gpd.GeoDataFrame) -> pd.DataFrame:
    """Assign each AGEB to the cell holding its representative point; sum counts."""
    points = agebs.copy()
    points["geometry"] = agebs.representative_point()
    joined = points.sjoin(grid[["cell_id", "geometry"]], predicate="within")
    joined["schooling_x_pop"] = joined[SCHOOLING_COLUMN] * joined["POBTOT"]
    sums = joined.groupby("cell_id")[COUNT_COLUMNS + ["schooling_x_pop"]].sum(
        min_count=1
    )
    weights = (
        joined.dropna(subset=[SCHOOLING_COLUMN]).groupby("cell_id")["POBTOT"].sum()
    )
    return pd.DataFrame(
        {
            "pop_2020": sums["POBTOT"],
            "dwellings_occupied": sums["VIVPAR_HAB"],
            "schooling_years": sums["schooling_x_pop"] / weights,
            "car_share": sums["VPH_AUTOM"] / sums["VIVPAR_HAB"],
            "internet_share": sums["VPH_INTER"] / sums["VIVPAR_HAB"],
            "computer_share": sums["VPH_PC"] / sums["VIVPAR_HAB"],
            "vacant_share": sums["VIVPAR_DES"] / sums["VIVTOT"],
            "newcomer_share": sums["PRESOE15"] / sums["P_5YMAS"],
            "born_other_state_share": sums["PNACOE"] / sums["POBTOT"],
        }
    )


def points_in_cells(
    frame: pd.DataFrame, grid: gpd.GeoDataFrame, lon: str, lat: str
) -> gpd.GeoDataFrame:
    points = gpd.GeoDataFrame(
        frame, geometry=gpd.points_from_xy(frame[lon], frame[lat]), crs=WGS84
    ).to_crs(grid.crs)
    return points.sjoin(grid[["cell_id", "geometry"]], predicate="within")


def amenity_counts(grid: gpd.GeoDataFrame) -> pd.DataFrame:
    places = pd.read_parquet(RAW_DIR / "overture_places.parquet")
    places = places[places["operating_status"].fillna("open") == "open"].copy()
    places["class"] = [
        classify_place(category, name, brand)
        for category, name, brand in zip(
            places["category"], places["name"], places["brand"]
        )
    ]
    joined = points_in_cells(places.dropna(subset=["class"]), grid, "lon", "lat")
    counts = joined.groupby(["cell_id", "class"]).size().unstack(fill_value=0)
    return counts.rename(columns={TREND: "n_trend", TRADITIONAL: "n_traditional"})


def airbnb_counts(grid: gpd.GeoDataFrame) -> pd.DataFrame:
    listings = pd.read_csv(
        AIRBNB_CSV, usecols=["id", "latitude", "longitude", "room_type"]
    )
    joined = points_in_cells(listings, grid, "longitude", "latitude")
    joined["entire_home"] = joined["room_type"] == "Entire home/apt"
    return joined.groupby("cell_id").agg(
        n_airbnb=("id", "size"), n_airbnb_entire=("entire_home", "sum")
    )


MAX_ALIASES = 12  # colonia names kept per cell for search


def cell_names(grid: gpd.GeoDataFrame) -> pd.DataFrame:
    """Name each cell after the colonias inside it (macrohoods such as Roma first)."""
    path = RAW_DIR / "colonias.parquet"
    if not path.exists():
        return pd.DataFrame(index=grid["cell_id"], columns=["name", "aliases"])
    colonias = pd.read_parquet(path)
    colonias["name"] = colonias["name"].str.replace(r"^Colonia ", "", regex=True)
    joined = points_in_cells(colonias, grid, "lon", "lat")
    centroids = grid.set_index("cell_id").centroid
    joined["dist"] = joined.geometry.distance(
        gpd.GeoSeries(centroids.loc[joined["cell_id"]].values, index=joined.index)
    )
    joined["rank"] = (joined["subtype"] != "macrohood").astype(int)
    joined = joined.sort_values(["cell_id", "rank", "dist"])
    unique_names = joined.drop_duplicates(["cell_id", "name"])
    return unique_names.groupby("cell_id").agg(
        name=("name", "first"),
        aliases=("name", lambda names: "|".join(names.iloc[:MAX_ALIASES])),
    )


def build() -> gpd.GeoDataFrame:
    agebs = load_census()
    grid = make_grid(agebs)
    centre = gpd.GeoSeries(
        gpd.points_from_xy(*[[c] for c in CITY_CENTRE_LONLAT]), crs=WGS84
    )
    grid["dist_centre_km"] = (
        grid.centroid.distance(centre.to_crs(grid.crs).iloc[0]) / 1e3
    )

    table = (
        grid.set_index("cell_id")
        .join(census_by_cell(agebs, grid))
        .join(amenity_counts(grid))
        .join(airbnb_counts(grid))
        .join(cell_names(grid))
    )
    count_columns = ["n_trend", "n_traditional", "n_airbnb", "n_airbnb_entire"]
    table[count_columns] = table[count_columns].fillna(0)
    table["matcha_index"] = table["n_trend"] / (
        table["n_trend"] + table["n_traditional"]
    )
    table["airbnb_per_100_dwellings"] = (
        table["n_airbnb_entire"] / table["dwellings_occupied"] * 100
    )
    # cells with zero dwellings give x/0 = inf; treat as missing
    table = table.replace([np.inf, -np.inf], np.nan)
    # Statistics use whole cells; the drawn shape is clipped to the urban area so the map
    # edge follows the city instead of a staircase of squares.
    table = table.set_geometry(table.geometry.intersection(agebs.union_all()))
    table = table[~table.geometry.is_empty]
    return table.reset_index().to_crs(WGS84)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    table = build()
    table.to_file(OUT_DIR / "cdmx_cells.gpkg", driver="GPKG")
    table.drop(columns="geometry").to_csv(OUT_DIR / "cdmx_cells.csv", index=False)
    print(f"saved {len(table)} cells -> {OUT_DIR / 'cdmx_cells.gpkg'}")
    boroughs = gpd.read_file(BOROUGH_SHP)[["NOMGEO", "geometry"]].to_crs(WGS84)
    boroughs.rename(columns={"NOMGEO": "name"}).to_file(
        OUT_DIR / "cdmx_alcaldias.gpkg", driver="GPKG"
    )


if __name__ == "__main__":
    main()
