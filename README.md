# gentrification-analysis

Social data analysis: does the density of "trend" amenities (specialty coffee, matcha, pilates, organic shops, brunch) relative to traditional ones track the share of foreign/wealthy residents in a neighbourhood? Cities: Barcelona, Mexico City. Next: Medellín.

## Setup
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## Run
```bash
python src/download_bcn.py      # boundaries + demographics (Open Data BCN)
python src/download_cdmx.py     # INEGI census 2020 by AGEB + AGEB polygons + Inside Airbnb
python src/download_pois.py bcn # POIs from Overture Maps (also: cdmx)
python src/download_pois.py cdmx
python src/build_bcn.py         # per-barri table: Matcha Index + demographics
python src/build_cdmx.py        # per-1.5 km cell table
python src/analyze.py bcn       # correlations + figures -> outputs/ (also: cdmx)
python src/analyze.py cdmx
```

## Method
- **Matcha Index** = trend places / (trend + traditional places) per barri. Rules in `src/categories.py`.
- **Expat share** = non-Spanish nationals from Northern/Western/Southern Europe, Northern America, Australia/NZ.
- Barris with < 30 classified places are excluded from correlations (noisy ratio).
- Partial Spearman controls for distance to the centre (centrality confounder).

### Mexico City differences
- The census has no foreign-born counts below municipality level, so "wealthy outsiders" are proxied by entire-home Airbnb density (2026) and affluence (schooling, car, internet, computer; census 2020).
- Unit: 1.5 km grid cells (no open colonia layer was reachable); AGEBs assigned to cells by representative point. Cells need >= 30 classified places and >= 2,000 residents.
- Centre: Angel de la Independencia (Reforma / Roma / Condesa business core).

## Env vars
None required yet (see `.env.example`).

## Data
Raw and processed data are not committed (`data/` is gitignored); scripts re-download them.
