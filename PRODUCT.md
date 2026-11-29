# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
People who live in, move to or visit the eight cities covered, reached through a link shared on LinkedIn or social media. They give a page a few seconds before deciding to scroll, often on a phone. A second audience is Le Wagon data analytics students, who use the page as a worked example of an analysis.

## Product Purpose
"The Matcha Index": the share of trend amenities (specialty coffee, matcha, pilates, yoga, brunch, organic, vegan, coworking) among trend plus traditional amenities (bars, bakeries, markets, taquerias, tascas, Kneipen, bar-tabacs, hardware stores), per neighbourhood. The page shows where that share is high and tests whether it tracks wealthy newcomers (Global North expats, entire-home Airbnbs), after controlling for distance to the city centre. Success: a visitor finds their own neighbourhood, gets the finding without reading a paragraph, and shares it.

## Positioning
A measurable, open-data version of a joke everyone in these cities already makes about "matcha neighbourhoods", run the same way across Europe and Latin America, with a centrality control that the joke does not have.

## Operating Context
Static data story published as a Claude artifact. The page sits inside the artifact viewer, which supplies the document head. Scripts load only from allowed CDNs (cdnjs), and datasets over 100 KB sit beside the page as `data.json`. It is rebuilt from the repository's Python scripts (`src/export_story.py`, `src/build_story.py`).

## Capabilities and Constraints
- Cities: Barcelona, Madrid, Lisbon, Berlin, Paris, Mexico City, Bogotá, Medellín.
- Units:
  - official neighbourhoods (barris, barrios, freguesias, Bezirksregionen, quartiers, UPZ, comunas)
  - a 1.5 km grid in Mexico City
- Areas with fewer than 30 classified places are excluded from every statistic.
- The Airbnb measure:
  - entire-home Airbnbs per km² in 7 cities
  - per 100 dwellings in Mexico City
  - none in Medellín
- Real resident demographics exist only for Barcelona (nationality register, income) and Mexico City (census proxies).
- The results are correlations, never causation.

## Brand Commitments
The name "The Matcha Index" is kept.

## Evidence on Hand
- Results in `outputs/*_correlations.csv`.
- Per-area tables in `data/processed/`, reproducible from `src/`.
- Sources: Overture Maps 2026-11-18, Open Data BCN, INEGI Censo 2020, Inside Airbnb (September 2026 snapshots), Paris open data.
- No testimonials, press or user numbers exist; none may be invented.

## Product Principles
1. The map speaks first: colour and labels carry the meaning, text only confirms it.
2. The visitor's own neighbourhood is one tap away.
3. Every claim on the page is computed from the data and is honest about controls and sample size.
4. Playful in tone, rigorous in method.
