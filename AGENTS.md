# AGENTS.md

## Purpose
"Matcha Index": ratio of trend amenities to trend + traditional amenities per neighbourhood, correlated with demographics (foreign-born share, income, Airbnb density). Teaching project for Le Wagon data analytics students.

## Stack
Python 3.12, venv in `.venv/`, pandas/geopandas/duckdb. Data in `data/raw` and `data/processed` (gitignored, reproducible via `src/` scripts).

## Conventions
- One download script per source, idempotent (skip if file exists).
- Control for centrality (distance to centre) and tourism before claiming effects.
