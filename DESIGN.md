---
name: The Matcha Index
description: A fluoro risograph zine that maps trend shops against traditional ones, neighbourhood by neighbourhood.
colors:
  stock: "#fdfdfb"
  ink-green: "#00a95c"
  ink-blue: "#0078bf"
  ink-pink: "#ff48b0"
  ink-black: "#1d1d1b"
  ink-soft: "#4b4d55"
  rule: "#d7d9e0"
  pink-wash: "#fecee8"
  green-wash: "#cfeede"
typography:
  display:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "clamp(72px, 12.5vw, 210px)"
    fontWeight: 800
    lineHeight: 0.8
    letterSpacing: "-0.04em"
    fontVariation: "'wdth' 75"
  headline:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "clamp(36px, 5.6vw, 76px)"
    fontWeight: 800
    lineHeight: 0.95
    letterSpacing: "-0.03em"
    fontVariation: "'wdth' 78"
  numeral:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "84px"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "-0.03em"
    fontVariation: "'wdth' 75"
  hook:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "clamp(21px, 2.3vw, 30px)"
    fontWeight: 600
    lineHeight: 1.2
    fontVariation: "'wdth' 90"
  title:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 80"
  body:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "'tnum' 1"
  label:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    fontVariation: "'wdth' 90"
  tape:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    fontVariation: "'wdth' 85"
  chart-label:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
rounded:
  bar: "6px"
  chip: "12px"
  panel: "18px"
  card: "22px"
  pill: "999px"
spacing:
  pill-gap: "8px"
  stage-gap: "24px"
  gutter: "clamp(18px, 5vw, 72px)"
  measure: "1240px"
  spread: "clamp(72px, 14vh, 150px)"
components:
  search-input:
    backgroundColor: "{colors.ink-green}"
    textColor: "{colors.ink-black}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 22px"
    height: "58px"
  pill:
    backgroundColor: "transparent"
    textColor: "{colors.ink-black}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
  pill-hover:
    backgroundColor: "{colors.green-wash}"
    textColor: "{colors.ink-black}"
  pill-active:
    backgroundColor: "{colors.ink-black}"
    textColor: "{colors.stock}"
  card:
    backgroundColor: "{colors.pink-wash}"
    textColor: "{colors.ink-black}"
    rounded: "{rounded.card}"
    padding: "22px 22px 20px"
    width: "300px"
  tape:
    backgroundColor: "{colors.ink-pink}"
    textColor: "{colors.ink-black}"
    typography: "{typography.tape}"
    padding: "3px 10px 4px"
  tape-mine:
    backgroundColor: "{colors.ink-black}"
    textColor: "{colors.stock}"
  tooltip:
    backgroundColor: "{colors.ink-black}"
    textColor: "{colors.stock}"
    rounded: "{rounded.chip}"
    padding: "8px 12px"
  search-option-active:
    backgroundColor: "{colors.pink-wash}"
    textColor: "{colors.ink-black}"
    rounded: "{rounded.chip}"
    padding: "9px 14px"
---

# Design System: The Matcha Index

## Overview

**Creative North Star: "The Neighbourhood Riso Zine"**

The page is a risograph zine printed on bright white stock with three fluorescent inks and a black key plate. Every mark behaves like ink on paper: colour plates overprint with multiply, they land slightly off register, and magnitude is printed as a halftone screen rather than a flat choropleth. Labels are strips of tape stuck onto the print; controls are hand-cut pills that sit a degree or two off square.

Density is low and the voice is loud: one giant claim per spread, set as a computed sentence, with a single chart under it. Display type is condensed and heavy; running text stays at normal width so it reads easily. Colour carries meaning before words do, so the ink roles are fixed across every chart and component.

The build rejects the dark newsroom scrollytelling page (sticky map, paragraphs scrolling past it). The zine is light, flat, and spread-based.

**Key Characteristics:**
- White stock, three riso inks, black key plate.
- Multiply overprint everywhere inks meet.
- Halftone dot size encodes the Matcha Index.
- Plate misregistration as the signature, animated once as "registration".
- Tape stickers for labels, tilted pills for controls.

## Colors

Three fluorescent riso inks with fixed meanings, a black key plate, and a bright white stock.

### Primary
- **Riso Green** (ink-green): Trend. The halftone screen on every map, beeswarm dots, positive correlation bars, the "holds up" dot in the Airbnb chart, the search sticker, and the emphasis word (`em`) inside headlines. Green text is used only at display and headline sizes.

### Secondary
- **Riso Blue** (ink-blue): Traditional amenities and structure. The outline plate on maps, the hatch on unscored areas, the traditional share in the card split bar, negative correlation bars, the open "before control" ring in the Airbnb chart, the focus ring, and the alternate emphasis word in headlines (`.blue`).

### Tertiary
- **Fluorescent Pink** (ink-pink): The visitor's pick and the highlight. The picked area on the map (pink fill under a black outline), the median tick in the league chart, tape stickers, the misregistered pink plate in the hero title, and text selection. Never used as a text colour.
- **Pink Wash** (pink-wash): Pink at 26% on stock (canonical `color-mix(in srgb, ink-pink 26%, stock)`; the search list hover uses 30%). Background of the area card and the active search option.
- **Green Wash** (green-wash): Green at 18% on stock (canonical `color-mix`). Pill hover only.

### Neutral
- **Key Black** (ink-black): The key plate. All body text, headline text that is not an emphasis word, pill borders, active pill fill, tooltip fill, the "mine" sticker, zero lines in charts, and the colophon step rules.
- **Soft Ink** (ink-soft): Secondary text (captions, card group line, keys, axis labels, sources) at 8.1:1 on stock. Also the "link fades" bar in the Airbnb chart.
- **Rule Grey** (rule): Axis gridlines and the hairline ring around the search list.
- **White Stock** (stock): The paper. Page background and the knock-out colour on black fills.

### Named Rules
**The Fixed Inks Rule.** Green always means trend, blue always means traditional or structure, pink always means "yours" or "typical". A chart that needs a fourth meaning uses Soft Ink, not a new hue.

**The Multiply Rule.** Wherever two inks can meet (map plates, beeswarm dots, bars, the median tick, tape, green headline words), the top ink uses `mix-blend-mode: multiply`. Inks darken where they overlap; they never cover each other opaquely.

**The Key Plate Rule.** Black is the text and chrome ink. Fluorescent inks carry data and emphasis; they do not set paragraphs, captions, or small labels.

## Typography

**Display Font:** Bricolage Grotesque (with system-ui, sans-serif), self-hosted from `story/fonts/` under the SIL OFL, variable weight 200-800 and width 75-100%.
**Body Font:** the same family at normal width.

**Character:** One variable grotesque does everything. Width is the hierarchy lever: display squeezes to 75-80% at weight 800, labels sit at 85-90%, body runs at 100%. All figures are tabular.

### Hierarchy
- **Display** (800, clamp(72px, 12.5vw, 210px), line-height 0.8, width 75%, uppercase): the overprinted hero title only.
- **Headline** (800, clamp(36px, 5.6vw, 76px), line-height 0.95, width 78%, max 20ch, balanced wrap): one per spread, written as the finding, with one emphasis word in an ink.
- **Numeral** (800, 84px in the card; clamp(90px, 10vw, 140px) for the correlation readout, 88px on mobile; width 75%): the single number a panel exists to show.
- **Hook** (600, clamp(21px, 2.3vw, 30px), line-height 1.2, width 90%, max 30ch): the hero's one-line hook, with a 0.7em Soft Ink sub-line.
- **Title** (800, 26px, width 80%): the area name in the card.
- **Body** (400, 17px, line-height 1.5): default text; the caveat runs at 19px / 1.45 with a 68ch measure.
- **Label** (600, 16px, width 90%): pills and the search input (19px there).
- **Chart labels** (13px; 400 Soft Ink for axes and notes, 600 Key Black for direct point labels, 700 16px at 85% width for row names).

### Named Rules
**The Squeeze Rule.** Hierarchy comes from width and weight, not from a second family. Bigger means narrower and heavier.

**The Headline Is The Finding Rule.** Spread headlines are computed claims from the data, not section names. The number or group that proves the claim is the emphasis word.

## Layout

The hero is a two-column grid (1.15fr / 1fr) at full viewport height, max 1600px wide: the overprinted title spans both columns, the hook and search sit left, the halftone city fills the right column, and the city pills run along the bottom. Below it, `main` holds spreads at a 1240px measure with a fluid gutter. Each spread opens with generous top space (the spread token) and stacks headline, controls, then chart.

Chart stages pair the chart with a fixed side panel: map plus a 300px sticky card, Barcelona scatter plus a 260px correlation readout, 24px apart. The colophon lays its method steps in an auto-fit grid (min 210px columns, 14px gap).

At 860px and below everything stacks to one column: title, halftone city, hook, search, pills; the card loses its stickiness and halves its tilt. Charts redraw at their container width and switch to a narrow grammar below 640px (smaller dots, shorter rows, narrower label column, no outlier names in the league). Map height follows the city's own aspect ratio, clamped between 300px, 75% of the viewport, and 700px.

## Elevation & Depth

Depth comes from ink and paper, not from layers. Surfaces are flat; overprint and misregistration provide the only sense of stacked material. Shadows are soft, low, and tied to objects that are physically stuck on or lifted off the page.

### Shadow Vocabulary
- **Sticker lift** (`box-shadow: 0 10px 24px -12px rgba(0, 120, 70, .55)`): the green search sticker at rest. On focus it is replaced by a stock-and-blue double ring.
- **Dropdown sheet** (`box-shadow: 0 18px 40px -18px rgba(29, 29, 27, .45), 0 0 0 1px` rule): the search results list.
- **Tape edge** (`box-shadow: 0 2px 4px rgba(29, 29, 27, .12)`): tape stickers.

### Named Rules
**The Off-Register Rule.** The signature depth cue is a second plate shifted a few pixels: the pink title plate sits at (0.035em, 0.028em) behind the green, and the blue map outline sits at (1.6px, 1.1px) over the green screen. Keep the offset small enough that it reads as print, not as a drop shadow.

## Shapes

Round and hand-cut. Interactive things are full pills (999px); the card is a soft 22px slab; the search list is 18px with 12px options; the tooltip is 12px; the card's split bar is 6px and the Barcelona group bars are fully rounded (rx 13 on a 26px bar). Chart strokes use round line caps.

Paper objects are tilted, never square: search sticker -1.2deg, card 1.2deg (0.6deg on mobile), pill hover -2deg, active pill -1.5deg, map stickers cycling -3 / 2.5 / -1.5deg. Focused inputs straighten to 0.

**The Hand-Cut Rule.** Anything stuck onto the page (stickers, pills, the card, the search) carries a small tilt between 0.6 and 3 degrees. Charts, type, and the grid stay square.

## Components

### Halftone Map (signature)
The map is two plates. The green plate fills each area with a rotated halftone screen: 6px cells at 15 degrees, one dot per cell, eight dot radii (0.45 to 2.85px) stepped at 5-point bins of the Matcha Index from 5% to 35%+. Areas with fewer than 30 places get a 5px blue hatch at 45 degrees (0.7px, 35% opacity) instead of dots. The blue plate draws outlines only on scored areas (0.7px, 75% opacity), offset off register and multiplied. The picked area is a pink fill at 55% opacity with a 1.4px Key Black outline. The key under the map shows the eight dots in a row between the two category names.

### Search Sticker
- **Style:** solid Riso Green pill, 58px tall, Key Black 600 19px text, dark-green placeholder, tilted -1.2deg with the sticker lift.
- **Focus:** straightens to 0deg; the shadow becomes a 3px stock ring inside a 3px blue ring.
- **Results:** a stock sheet with the dropdown shadow; options show the name left and "City · %" in Soft Ink right; the active option takes the pink wash. Empty state is a disabled Soft Ink option that suggests a district or a city.

### Pills (city tabs, view switch)
- **Style:** transparent, 2px Key Black border, 600 16px at 90% width, 8px 16px padding, 8px gaps, wrapping rows.
- **Hover:** tilts -2deg and fills with the green wash.
- **Pressed / selected:** Key Black fill, stock text, -1.5deg tilt.
- **Transition:** 0.2s on background, transform, and colour.

### Area Card
- **Style:** pink-wash slab, 22px corners, 22px padding, tilted 1.2deg, sticky 24px from the top on desktop.
- **Content order:** area name (Title), group and city in Soft Ink, the index as a Numeral with a 20px "matcha" suffix, a 12px green/blue split bar of trend vs traditional counts, the two counts, then the rank. Unscored areas show one line explaining too few places.

### Tape Stickers
- **Style:** pink at 78% opacity, multiplied, 700 15px at 85% width, no corner radius, tape edge shadow. Text is Key Black.
- **Placement:** above the area centroid, clamped inside the map and nudged down until it does not collide; the top three areas get one each, plus the visitor's pick.
- **Mine:** the visitor's pick is a Key Black tape with stock text, not multiplied, on top.
- **Entry:** drops in from 14px above at 1.15 scale, staggered 120ms.

### Tooltip
Key Black, 12px corners, 8px 12px padding, 15px / 1.35 stock text with a 17px bold first line, max 260px. Follows the pointer, flips at viewport edges, fades in 0.12s.

### Charts
- **Axes:** no domain line; five ticks; gridlines are full-height dashed hairlines (2 4) in Rule Grey; tick labels in 13px Soft Ink; percentages for the index, signed one-decimal values for correlations.
- **Zero line:** 1.5px Key Black, with a short Soft Ink note ("no link", "more of them, more matcha", "less").
- **Direct labels:** row names in the left label column, values next to their marks; no legends inside the plot. Where a key is needed it sits above or below as inline swatches and Soft Ink text.
- **Marks:** league beeswarm of green dots (85% opacity) with a pink 4px median tick; Airbnb dumbbells from an open blue ring (before control) to a solid green dot (after control), grey when the link fades; Barcelona scatter of 7px dots, green for residents and blue for tourist flats; diverging fully rounded bars, green positive and blue negative. All marks multiply.
- **Accessibility:** every chart SVG carries an `aria-label` that states the data it shows.

### Motion
- **Easing:** one curve, expo ease-out (`cubic-bezier(.16, 1, .3, 1)` in CSS, `d3.easeExpOut` in charts). Base duration 650ms; charts use 1.3x to 1.6x of it.
- **Plate registration:** the green map plate slides into register from (14, -10)px (hero: 22, -16) over 845ms. The hero pink title plate settles from (0.14em, -0.06em) to its resting offset over 1.4s after 0.15s.
- **Data entry:** dots and bars grow from the axis origin or from their "before" value, staggered per row (60-90ms).
- **Hero cycle:** the halftone city changes every 3.6s and pauses on hover over the art or a pill.
- **Reduced motion:** registration, data entry, sticker drops, the hero cycle, and smooth scrolling are all off. Content is fully visible from the first frame in every mode.

## Do's and Don'ts

### Do:
- **Do** keep the ink roles fixed: green trend, blue traditional or structure, pink the visitor's pick or the typical value, black for text and chrome.
- **Do** multiply every ink that can overlap another, and print magnitude on maps as the 6px, 15-degree halftone screen.
- **Do** write each spread headline as a computed finding with one emphasis word in green (or blue for the opposing value).
- **Do** tilt stuck-on objects (pills, stickers, card, search) by 0.6-3 degrees and keep charts square.
- **Do** run every animation on the expo ease-out and gate it behind `prefers-reduced-motion`, with content visible from frame one.

### Don't:
- **Don't** introduce a fourth hue for a new category; use Soft Ink for "neither" or "fades".
- **Don't** set body text, captions, or small labels in a fluorescent ink.
- **Don't** fill an area flat by value; use the halftone screen, with the blue hatch for areas under 30 places.
- **Don't** shift a plate far enough to read as a drop shadow; misregistration stays within a few pixels (about 0.035em on type).
- **Don't** move the page to a dark background or pin a map behind scrolling paragraphs.
