# gentrification-analysis

Social data analysis: does the density of "trend" amenities (specialty coffee, matcha, pilates, organic shops, brunch) relative to traditional ones track the share of foreign/wealthy residents in a neighbourhood? Cities: Barcelona, Madrid, Lisbon, Paris, Berlin, Mexico City, Bogotá, Cape Town, Medellín (descriptive only).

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

# Medellín / Bogotá: Overture neighbourhood polygons (+ Inside Airbnb for Bogotá)
python src/download_areas.py medellin && python src/download_pois.py medellin
python src/download_areas.py bogota && python src/download_pois.py bogota
python src/build_areas.py medellin && python src/analyze.py medellin
python src/build_areas.py bogota && python src/analyze.py bogota

# Cape Town: Inside Airbnb wards + Overture suburb names
python src/download_areas.py capetown && python src/download_pois.py capetown
python src/build_areas.py capetown && python src/analyze.py capetown

# Madrid / Lisbon / Paris / Berlin: official neighbourhoods + Inside Airbnb
for c in madrid lisbon paris berlin; do
  python src/download_areas.py $c && python src/download_pois.py $c
  python src/build_areas.py $c && python src/analyze.py $c
done
python src/download_areas.py bcn   # Barcelona Inside Airbnb listings (rerun build_bcn.py after)

# Foreign residents (Madrid register, Berlin MSS 2025, Paris INSEE 2023), joined in build_areas.py
python src/download_residents.py
for c in madrid berlin paris; do python src/build_areas.py $c && python src/analyze.py $c; done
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

### Cape Town
- Units: the 116 municipal wards (Inside Airbnb, snapshot 2026-09-23). Each ward is named after the Overture suburb (macrohood or locality) that overlaps it best; a ward inside a suburb that already names another ward reads "Bellville (Ward 9)"; wards with no Overture suburb keep their number.
- 47 of 116 wards have 30+ classified places. Overture lists few places in the townships and Cape Flats, so most of those wards are left out: the Cape Town results describe the formal city, not the whole metro.
- Extra traditional name keywords: tavern, spaza, tuck shop, braai (they changed other cities' counts by at most 5 places).
- No resident data by ward was reachable, so Cape Town is tested on entire-home Airbnbs per km2 only. Centre: Greenmarket Square.

### Bogotá and Medellín
- Units: Overture divisions. Bogotá = 109 UPZs; Medellín = 16 comunas (Overture's Comuna 8 / Villa Hermosa polygon is wrong and tiny).
- No population or demographic data by unit was reachable, so Bogotá uses entire-home Airbnbs per km2 (2026), and Medellín is descriptive only (Inside Airbnb has no Medellín snapshot; foreign residents by barrio are not published).
- Centres: Calle 72 / Carrera 7 (Bogotá), Parque Berrío (Medellín).

### Madrid, Lisbon, Paris, Berlin
- Units: Madrid 128 barrios, Lisbon 24 freguesias, Berlin 140 Bezirksregionen (all from Inside Airbnb's official `neighbourhoods.geojson`), Paris 80 quartiers administratifs (Paris open data).
- Foreign residents: Madrid register (Spanish vs foreign, by barrio; San Andrés and Ambroz unmatched after the 2017 split), Berlin MSS 2025 (foreign share and EU vs non-EU per Planungsraum, resident-weighted onto the map areas), Paris INSEE census 2023 (IRIS grouped into quartiers). Lisbon has tourist flats only.
- Plain-language tests for the page (`src/story_tests.py`): top vs bottom quarter, and the same comparison inside distance-to-centre bands; verdicts use the partial correlation (p < 0.05).
- The classifier knows local traditional names and categories (tasca, pastelaria, Kneipe, Imbiss, Späti, bar-tabac, brasserie, bistrot).
- Centres: Puerta del Sol, Rossio, Unter den Linden / Friedrichstraße, Châtelet.

## Env vars
None required yet (see `.env.example`).

## Data
Raw and processed data are not committed (`data/` is gitignored); scripts re-download them.

## Data story page
`story/index.html` is a self-contained page (D3 7.9.2 vendored in `story/vendor/`, data and fonts inlined, no network requests).
```bash
python src/export_story.py   # data/processed -> story/data.js
python src/build_story.py    # story/src/* + vendor + data -> story/index.html
python -m http.server 8791 --directory story   # preview at http://localhost:8791
```
Artifact variant (D3 from cdnjs, `data.json` and `fonts/` beside the page): `python src/build_story.py --artifact` -> `story/artifact/`. Published privately at https://claude.ai/artifact/UmAeF4kMYn6xk5cYu6Es5a

Website: **https://matchaindex.vercel.app** (Vercel project `renzoricos-projects/matcha-index`).
```bash
python src/build_story.py --web            # -> web/ (gitignored): page, data, fonts, D3, og.png
python src/make_share_card.py              # optional: regenerate story/og.png (needs Playwright)
cd web && vercel deploy --prod --yes       # first time: vercel link --yes --project matcha-index
```

Design: "riso zine" (three overprinted inks, halftone maps, Bricolage Grotesque self-hosted from `story/fonts/`, SIL OFL). Product context in `PRODUCT.md`; direction contract in `.impeccable/surfaces/`.
