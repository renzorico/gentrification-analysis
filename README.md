# gentrification-analysis

Social data analysis: does the density of "trend" amenities (specialty coffee, matcha, pilates, organic shops, brunch) relative to traditional ones track the share of foreign/wealthy residents in a neighbourhood? Pilot: Barcelona. Next: CDMX, Medellín.

## Setup
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## Run
```bash
python src/download_bcn.py      # boundaries + demographics (Open Data BCN)
python src/download_pois.py     # POIs from Overture Maps
```

## Env vars
None required yet (see `.env.example`).

## Data
Raw and processed data are not committed (`data/` is gitignored); scripts re-download them.
