"""Correlate the Matcha Index with demographics per city, controlling for centrality.

Usage: python src/analyze.py bcn|cdmx|medellin|bogota|madrid|lisbon|berlin|paris|capetown
Outputs (committed, small): outputs/<city>_correlations.csv, <city>_map.png, <city>_scatter.png
"""

import sys
from dataclasses import dataclass, field, replace
from pathlib import Path

import geopandas as gpd
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib.colors import LinearSegmentedColormap
from scipy import stats

ROOT = Path(__file__).resolve().parents[1]
PROCESSED_DIR = ROOT / "data" / "processed"
OUT_DIR = ROOT / "outputs"

INDEX = "matcha_index"
LABELLED_POINTS = 5  # scatter: label the areas with the highest x value
CONTROL = "dist_centre_km"
MIN_CLASSIFIED_PLACES = 30  # below this the ratio is too noisy to rank an area

# Reference palette (dataviz skill, sequential blue ramp + text tokens).
SEQUENTIAL_BLUE = [
    "#cde2fb",
    "#9ec5f4",
    "#6da7ec",
    "#3987e5",
    "#256abf",
    "#184f95",
    "#0d366b",
]
MARK_COLOR = "#2a78d6"
INK_PRIMARY = "#1f1f1e"
INK_MUTED = "#6b6a66"
GRID_COLOR = "#e4e3df"
NO_DATA_COLOR = "#f0efec"


@dataclass(frozen=True)
class CityConfig:
    name: str
    table_file: str
    unit: str  # "barri", "cell", ...
    predictors: dict[str, str]  # empty -> descriptive only (no correlations)
    scatter_x: str | None = None  # None -> ranked bar chart instead of scatter
    scatter_x_label: str = ""
    scatter_x_scale: float = 1.0
    scatter_x_symlog: bool = False  # for heavily skewed predictors (many zeros)
    label_column: str | None = None
    min_population: int = 0
    population_column: str | None = None
    exclusion_note: str = field(default="")


CITIES = {
    "bcn": CityConfig(
        name="Barcelona",
        table_file="bcn_barris.gpkg",
        unit="barri",
        predictors={
            "expat_share_2026": "Global North expat share (2026)",
            "eu_share_2026": "Rest-of-EU share (2026)",
            "rest_world_share_2026": "Rest-of-world share (2026)",
            "foreign_share_2026": "Any foreign share (2026)",
            "income_2023": "Disposable income per person (2023)",
            "expat_share_change": "Change in expat share 2015-2026",
            "income_growth": "Income growth 2015-2023",
            "airbnb_entire_per_km2": "Entire-home Airbnbs per km2 (2026)",
            "dist_centre_km": "Distance to Placa Catalunya (km)",
        },
        scatter_x="expat_share_2026",
        scatter_x_label="Global North expat share of residents, 2026 (%)",
        scatter_x_scale=100,
        label_column="nom_barri",
    ),
    "cdmx": CityConfig(
        name="Mexico City",
        table_file="cdmx_cells.gpkg",
        unit="1.5 km cell",
        predictors={
            "airbnb_per_100_dwellings": "Entire-home Airbnbs per 100 dwellings (2026)",
            "schooling_years": "Average years of schooling (2020)",
            "car_share": "Homes with a car (2020)",
            "internet_share": "Homes with internet (2020)",
            "computer_share": "Homes with a computer (2020)",
            "newcomer_share": "Lived in another state in 2015 (2020)",
            "born_other_state_share": "Born in another state (2020)",
            "vacant_share": "Vacant dwellings (2020)",
            "dist_centre_km": "Distance to Angel de la Independencia (km)",
        },
        scatter_x="airbnb_per_100_dwellings",
        scatter_x_label="Entire-home Airbnb listings per 100 occupied dwellings (2026, symlog)",
        scatter_x_symlog=True,
        min_population=2000,
        population_column="pop_2020",
        exclusion_note="or < 2,000 residents",
    ),
    # No population, Airbnb or demographic data by comuna: descriptive ranking only.
    "medellin": CityConfig(
        name="Medellin",
        table_file="medellin_areas.gpkg",
        unit="comuna",
        predictors={},
        label_column="name",
    ),
    "bogota": CityConfig(
        name="Bogota",
        table_file="bogota_areas.gpkg",
        unit="UPZ",
        predictors={
            "airbnb_entire_per_km2": "Entire-home Airbnbs per km2 (2026)",
            "places_per_km2": "Classified places per km2 (commercial density)",
            "dist_centre_km": "Distance to Calle 72 / Carrera 7 (km)",
        },
        scatter_x="airbnb_entire_per_km2",
        scatter_x_label="Entire-home Airbnb listings per km2 (2026, symlog)",
        scatter_x_symlog=True,
        label_column="name",
    ),
}


RESIDENT_PREDICTORS = {
    "foreign_share": "Foreign residents share",
    "eu_foreign_share": "EU foreign residents share",
    "non_eu_foreign_share": "Non-EU foreign residents share",
}


def european_city(
    name: str, unit: str, centre: str, residents: tuple[str, ...] = ()
) -> CityConfig:
    """Cities with official neighbourhoods and Inside Airbnb; `residents` lists the
    foreign-resident columns this city has (src/residents.py)."""
    return CityConfig(
        name=name,
        table_file=f"{name.lower()}_areas.gpkg",
        unit=unit,
        predictors={
            **{column: RESIDENT_PREDICTORS[column] for column in residents},
            "airbnb_entire_per_km2": "Entire-home Airbnbs per km2 (2026)",
            "places_per_km2": "Classified places per km2 (commercial density)",
            "dist_centre_km": f"Distance to {centre} (km)",
        },
        scatter_x="airbnb_entire_per_km2",
        scatter_x_label="Entire-home Airbnb listings per km2 (2026, symlog)",
        scatter_x_symlog=True,
        label_column="name",
    )


CITIES |= {
    "madrid": european_city("Madrid", "barrio", "Puerta del Sol", ("foreign_share",)),
    "lisbon": european_city("Lisbon", "freguesia", "Rossio"),
    "berlin": european_city(
        "Berlin",
        "Bezirksregion",
        "Friedrichstrasse",
        ("foreign_share", "eu_foreign_share", "non_eu_foreign_share"),
    ),
    "paris": european_city("Paris", "quartier", "Chatelet", ("foreign_share",)),
}
# Same inputs as the European cities (official wards + Inside Airbnb), no resident data.
CITIES["capetown"] = replace(
    european_city("Cape Town", "ward", "Greenmarket Square"), table_file="capetown_areas.gpkg"
)


def partial_spearman(
    frame: pd.DataFrame, x: str, y: str, control: str
) -> tuple[float, float]:
    """Spearman correlation of x and y after removing the linear effect of `control` on ranks."""
    ranks = frame[[x, y, control]].dropna().rank()
    residuals = {}
    for column in (x, y):
        slope, intercept = np.polyfit(ranks[control], ranks[column], 1)
        residuals[column] = ranks[column] - (slope * ranks[control] + intercept)
    rho, _ = stats.pearsonr(residuals[x], residuals[y])
    dof = len(ranks) - 3  # one degree of freedom lost to the control variable
    t_stat = rho * np.sqrt(dof / (1 - rho**2))
    return rho, 2 * stats.t.sf(abs(t_stat), dof)


def correlation_table(frame: pd.DataFrame, predictors: dict[str, str]) -> pd.DataFrame:
    rows = []
    for column, label in predictors.items():
        pair = frame[[INDEX, column]].dropna()
        rho, p_value = stats.spearmanr(pair[INDEX], pair[column])
        row = {
            "variable": label,
            "n": len(pair),
            "spearman_rho": rho,
            "p_value": p_value,
        }
        if column != CONTROL:
            row["partial_rho_ctrl_distance"], row["partial_p_value"] = partial_spearman(
                frame, column, INDEX, CONTROL
            )
        rows.append(row)
    return pd.DataFrame(rows).round(3)


def style_axes(axes: plt.Axes) -> None:
    for side in ("top", "right"):
        axes.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        axes.spines[side].set_color(GRID_COLOR)
    axes.tick_params(colors=INK_MUTED, labelsize=9)
    axes.grid(color=GRID_COLOR, linewidth=0.6)
    axes.set_axisbelow(True)


def plot_map(
    city: str, config: CityConfig, table: gpd.GeoDataFrame, reliable: pd.Series
) -> None:
    cmap = LinearSegmentedColormap.from_list("seq_blue", SEQUENTIAL_BLUE)
    figure, axes = plt.subplots(figsize=(8, 8))
    table[~reliable].plot(
        ax=axes, color=NO_DATA_COLOR, edgecolor="white", linewidth=0.8
    )
    table[reliable].plot(
        ax=axes,
        column=INDEX,
        cmap=cmap,
        edgecolor="white",
        linewidth=0.8,
        legend=True,
        legend_kwds={
            "label": "Matcha Index (trend / trend + traditional)",
            "shrink": 0.6,
        },
    )
    axes.set_axis_off()
    note = f"fewer than {MIN_CLASSIFIED_PLACES} classified places {config.exclusion_note}".strip()
    axes.set_title(
        f"{config.name}: Matcha Index by {config.unit}\n(grey: {note})",
        fontsize=12,
        color=INK_PRIMARY,
        loc="left",
    )
    figure.savefig(OUT_DIR / f"{city}_map.png", dpi=160, bbox_inches="tight")
    plt.close(figure)


# Candidate label positions (offset in points, horizontal alignment), tried in order.
LABEL_CANDIDATES = [((6, 3), "left"), ((-6, 3), "right"), ((6, -11), "left"), ((-6, -11), "right")]


def place_labels(
    figure: plt.Figure, axes: plt.Axes, labels: list[tuple[str, float, float]]
) -> None:
    """Annotate points, picking for each label the first candidate position whose rendered
    box does not overlap a label already placed (falls back to the first candidate)."""
    # Autoscaling is applied lazily at draw time; draw once so data->pixel transforms are final.
    figure.canvas.draw()
    renderer = figure.canvas.get_renderer()
    placed_boxes = []
    for text, x_value, y_value in labels:
        for offset, alignment in LABEL_CANDIDATES:
            annotation = axes.annotate(
                text, (x_value, y_value), fontsize=8, color=INK_MUTED, xytext=offset,
                ha=alignment, textcoords="offset points",
            )
            box = annotation.get_window_extent(renderer).expanded(1.05, 1.15)
            if not any(box.overlaps(other) for other in placed_boxes):
                break
            annotation.remove()
        else:
            offset, alignment = LABEL_CANDIDATES[0]
            annotation = axes.annotate(
                text, (x_value, y_value), fontsize=8, color=INK_MUTED, xytext=offset,
                ha=alignment, textcoords="offset points",
            )
            box = annotation.get_window_extent(renderer)
        placed_boxes.append(box)


def plot_scatter(city: str, config: CityConfig, frame: pd.DataFrame) -> None:
    frame = frame.dropna(subset=[config.scatter_x])
    x_values = frame[config.scatter_x] * config.scatter_x_scale
    figure, axes = plt.subplots(figsize=(8, 5.5))
    sizes = np.clip(frame["n_trend"] + frame["n_traditional"], 30, 700) / 4
    axes.scatter(
        x_values,
        frame[INDEX],
        s=sizes,
        color=MARK_COLOR,
        alpha=0.75,
        edgecolor="white",
        linewidth=1,
    )
    rho, _ = stats.spearmanr(frame[INDEX], frame[config.scatter_x])
    style_axes(axes)
    if config.scatter_x_symlog:
        axes.set_xscale("symlog", linthresh=1)
    axes.set_xlabel(config.scatter_x_label, color=INK_MUTED)
    axes.set_ylabel("Matcha Index", color=INK_MUTED)
    # labels last: their collision check needs the final axis scale
    if config.label_column:
        top_indices = frame[config.scatter_x].nlargest(LABELLED_POINTS).index
        place_labels(
            figure,
            axes,
            [
                (frame.at[index, config.label_column].removeprefix("UPZ "),
                 x_values[index], frame.at[index, INDEX])
                for index in top_indices
            ],
        )
    axes.set_title(
        f"{config.name} (Spearman rho = {rho:.2f}, n = {len(frame)})",
        fontsize=12,
        color=INK_PRIMARY,
        loc="left",
    )
    figure.savefig(OUT_DIR / f"{city}_scatter.png", dpi=160, bbox_inches="tight")
    plt.close(figure)


def plot_ranking(city: str, config: CityConfig, frame: pd.DataFrame) -> None:
    """Horizontal bars, one per area, sorted by the index (for cities with few areas)."""
    ranked = frame.sort_values(INDEX)
    figure, axes = plt.subplots(figsize=(8, 0.35 * len(ranked) + 1.2))
    axes.barh(ranked[config.label_column], ranked[INDEX], color=MARK_COLOR, height=0.7)
    for position, value in enumerate(ranked[INDEX]):
        axes.text(value + 0.003, position, f"{value:.2f}", va="center", fontsize=8,
                  color=INK_MUTED)
    style_axes(axes)
    axes.grid(axis="y", visible=False)
    axes.set_xlabel("Matcha Index (trend / trend + traditional)", color=INK_MUTED)
    axes.set_title(f"{config.name}: Matcha Index by {config.unit} (n = {len(ranked)})",
                   fontsize=12, color=INK_PRIMARY, loc="left")
    figure.savefig(OUT_DIR / f"{city}_ranking.png", dpi=160, bbox_inches="tight")
    plt.close(figure)


def reliable_mask(config: CityConfig, table: pd.DataFrame) -> pd.Series:
    mask = (table["n_trend"] + table["n_traditional"]) >= MIN_CLASSIFIED_PLACES
    if config.population_column:
        mask &= table[config.population_column].fillna(0) >= config.min_population
    return mask


def run(city: str) -> None:
    config = CITIES[city]
    OUT_DIR.mkdir(exist_ok=True)
    table = gpd.read_file(PROCESSED_DIR / config.table_file)
    reliable = reliable_mask(config, table)
    frame = table[reliable]

    print(f"{config.name}: n = {len(frame)} of {len(table)} areas kept\n")
    if config.predictors:
        correlations = correlation_table(frame, config.predictors)
        correlations.to_csv(OUT_DIR / f"{city}_correlations.csv", index=False)
        print(correlations.to_string(index=False))

    plot_map(city, config, table, reliable)
    if config.scatter_x:
        plot_scatter(city, config, frame)
    else:
        plot_ranking(city, config, frame)
    print(f"\nsaved figures -> {OUT_DIR}")


if __name__ == "__main__":
    run(sys.argv[1] if len(sys.argv) > 1 else "bcn")
