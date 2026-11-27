"""Classify places (Overture taxonomy + name) as 'trend', 'traditional' or neither.

Rules, in priority order:
1. Category is a trend category                          -> trend
2. Food/drink place whose name contains a trend keyword  -> trend   (e.g. "Otto Specialty Coffee")
3. Category is a traditional category (unbranded only)   -> traditional
4. Cafe / coffee shop / wine bar / generic restaurant with a traditional name -> traditional
   (e.g. "Cafeteria El Quiosco", "Fonda Oaxaquena", "Taqueria los Papitos")
5. Anything else                                         -> None (not counted)

Overture's `coffee_shop` mixes specialty places, chains (Starbucks, McCafe) and plain
cafeterias, so it is never trend by category alone; only the name decides.
Branded chains (Condis, Dia, Starbucks...) are excluded from 'traditional': they are
neither local culture nor the trend we measure.
"""

import math
import re

TREND = "trend"
TRADITIONAL = "traditional"

TREND_CATEGORIES = {
    "yoga_studio",
    "pilates_studio",
    "breakfast_and_brunch_restaurant",
    "health_food_store",
    "health_food_restaurant",
    "health_market",
    "organic_grocery_store",
    "vegan_restaurant",
    "vegetarian_restaurant",
    "poke_restaurant",
    "bagel_shop",
    "coworking_space",
}

TRADITIONAL_CATEGORIES = {
    "bar",
    "tapas_bar",
    "cafeteria",
    "bakery",
    "butcher_shop",
    "fishmonger",
    "seafood_market",
    "produce_store",
    "delicatessen",
    "dairy_store",
    "grocery_store",
    "convenience_store",
    "public_market",
    "market",
    "hardware_store",
    "key_and_locksmith",
    "sewing_and_alterations",
    "tailor",
    "shoe_repair",
    "tobacco_shop",
    "lottery_vendor",
    # Mexico City
    "taco_restaurant",
}

# Categories where the name may flip a place to trend or traditional.
FOOD_DRINK_CATEGORIES = {
    "cafe",
    "coffee_shop",
    "bakery",
    "bar",
    "wine_bar",
    "restaurant",
    "cafeteria",
    "tea_room",
    "juice_bar",
    "grocery_store",
    "delicatessen",
    "mexican_restaurant",
    "smoothie_juice_bar",
}
# In Mexico City juice bars and boxing gyms are mostly traditional/working-class, so juice
# bars are decided by name and boxing/cycling classes are not counted at all.
NAME_ONLY_CATEGORIES = {
    "cafe",
    "coffee_shop",
    "wine_bar",
    "restaurant",
    "mexican_restaurant",
    "smoothie_juice_bar",
}

TREND_NAME_PATTERN = re.compile(
    r"matcha|specialty|especialidad|especialitat|roaster|roast|coffee|brunch|"
    r"kombucha|a[cç]a[ií]|poke|sourdough|masa madre|natural wine|vins? naturals?|"
    r"vinos? naturales?|plant[- ]based|vegan|smoothie|juice|cold[- ]press",
    re.IGNORECASE,
)
TRADITIONAL_NAME_PATTERN = re.compile(
    r"\bbar\b|cafeter[ií]a|granja|bodega|celler|taverna|xurrer|churrer|\bforn\b|"
    r"\bmes[oó]n\b|cervecer[ií]a|cerveseria|"
    # Mexico City
    r"taquer[ií]a|\btacos\b|\bfonda\b|cocina econ[oó]mica|antojitos|tamales|carnitas|"
    r"pancita|barbacoa|quesadillas|abarrotes|miscel[aá]nea|tortiller[ií]a|cantina|pulquer[ií]a|\bjugos\b|juguer[ií]a",
    re.IGNORECASE,
)


def _is_missing(value: object) -> bool:
    return value is None or (isinstance(value, float) and math.isnan(value))


def classify_place(
    category: str | None, name: str | None, brand: str | None
) -> str | None:
    """Return TREND, TRADITIONAL or None for one place.

    Missing values may arrive as None or NaN (pandas), so check with `_is_missing`.
    """
    if _is_missing(category):
        return None
    name = "" if _is_missing(name) else name
    if category in TREND_CATEGORIES:
        return TREND
    if category in FOOD_DRINK_CATEGORIES and TREND_NAME_PATTERN.search(name):
        return TREND
    if not _is_missing(brand):
        return None
    if category in TRADITIONAL_CATEGORIES:
        return TRADITIONAL
    if category in NAME_ONLY_CATEGORIES and TRADITIONAL_NAME_PATTERN.search(name):
        return TRADITIONAL
    return None
