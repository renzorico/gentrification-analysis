"""Barcelona: correlate the Matcha Index with demographics, controlling for centrality.

Outputs (committed, small): outputs/bcn_correlations.csv, outputs/bcn_map.png,
outputs/bcn_scatter.png.
"""

from pathlib import Path

import geopandas as gpd
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib.colors import LinearSegmentedColormap
from scipy import stats

ROOT = Path(__file__).resolve().parents[1]
TABLE_PATH = ROOT / "data" / "processed" / "bcn_barris.gpkg"
OUT_DIR = ROOT / "outputs"

MIN_CLASSIFIED_PLACES = 30  # below this the ratio is too noisy to rank a barri
INDEX = "matcha_index"
CONTROL = "dist_centre_km"
PREDICTORS = {
    "expat_share_2026": "Global North expat share (2026)",
    "eu_share_2026": "Rest-of-EU share (2026)",
    "rest_world_share_2026": "Rest-of-world share (2026)",
    "foreign_share_2026": "Any foreign share (2026)",
    "income_2023": "Disposable income per person (2023)",
    "expat_share_change": "Change in expat share 2015-2026",
    "income_growth": "Income growth 2015-2023",
    "dist_centre_km": "Distance to Placa Catalunya (km)",
}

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


def partial_spearman(
    frame: pd.DataFrame, x: str, y: str, control: str
) -> tuple[float, float]:
    """Spearman correlation of x and y after removing the linear effect of `control` on ranks."""
    ranks = frame[[x, y, control]].rank()
    residuals = {}
    for column in (x, y):
        slope, intercept = np.polyfit(ranks[control], ranks[column], 1)
        residuals[column] = ranks[column] - (slope * ranks[control] + intercept)
    rho, _ = stats.pearsonr(residuals[x], residuals[y])
    # one degree of freedom lost to the control variable
    dof = len(frame) - 3
    t_stat = rho * np.sqrt(dof / (1 - rho**2))
    p_value = 2 * stats.t.sf(abs(t_stat), dof)
    return rho, p_value


def correlation_table(frame: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for column, label in PREDICTORS.items():
        rho, p_value = stats.spearmanr(frame[INDEX], frame[column])
        row = {"variable": label, "spearman_rho": rho, "p_value": p_value}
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


def plot_map(table: gpd.GeoDataFrame, reliable: pd.Series) -> None:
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
    axes.set_title(
        f"Barcelona: Matcha Index by barri\n(grey: fewer than {MIN_CLASSIFIED_PLACES} "
        "classified places)",
        fontsize=12,
        color=INK_PRIMARY,
        loc="left",
    )
    figure.savefig(OUT_DIR / "bcn_map.png", dpi=160, bbox_inches="tight")
    plt.close(figure)


def plot_scatter(frame: pd.DataFrame) -> None:
    figure, axes = plt.subplots(figsize=(8, 5.5))
    sizes = np.clip(frame["n_trend"] + frame["n_traditional"], 30, 700) / 4
    axes.scatter(
        frame["expat_share_2026"] * 100,
        frame[INDEX],
        s=sizes,
        color=MARK_COLOR,
        alpha=0.75,
        edgecolor="white",
        linewidth=1,
    )
    for _, row in frame.nlargest(5, "expat_share_2026").iterrows():
        axes.annotate(
            row["nom_barri"],
            (row["expat_share_2026"] * 100, row[INDEX]),
            fontsize=8,
            color=INK_MUTED,
            xytext=(5, 3),
            textcoords="offset points",
        )
    rho, _ = stats.spearmanr(frame[INDEX], frame["expat_share_2026"])
    style_axes(axes)
    axes.set_xlabel("Global North expat share of residents, 2026 (%)", color=INK_MUTED)
    axes.set_ylabel("Matcha Index", color=INK_MUTED)
    axes.set_title(
        f"More expats, more matcha (Spearman rho = {rho:.2f}, n = {len(frame)})",
        fontsize=12,
        color=INK_PRIMARY,
        loc="left",
    )
    figure.savefig(OUT_DIR / "bcn_scatter.png", dpi=160, bbox_inches="tight")
    plt.close(figure)


def main() -> None:
    OUT_DIR.mkdir(exist_ok=True)
    table = gpd.read_file(TABLE_PATH)
    reliable = (table["n_trend"] + table["n_traditional"]) >= MIN_CLASSIFIED_PLACES
    frame = table[reliable]

    correlations = correlation_table(frame)
    correlations.to_csv(OUT_DIR / "bcn_correlations.csv", index=False)
    print(
        f"n = {len(frame)} barris with >= {MIN_CLASSIFIED_PLACES} classified places\n"
    )
    print(correlations.to_string(index=False))

    plot_map(table, reliable)
    plot_scatter(frame)
    print(f"\nsaved figures -> {OUT_DIR}")


if __name__ == "__main__":
    main()
