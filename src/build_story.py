"""Assemble the story page.

Default: story/index.html, one self-contained file (styles, fonts, D3, data and code inline).
--artifact: story/artifact/{index.html,data.json,fonts/} for the Claude artifact viewer,
which wraps the page in its own <head>, only loads scripts from allowed CDNs and prefers
datasets and fonts as files beside the page.
--web: web/ for Vercel: the full page with share-card meta tags, D3 served from the site,
data and fonts as files (story/og.png is the share card, made by src/make_share_card.py).

Usage: python src/export_story.py && python src/build_story.py [--artifact]
"""

import base64
import json
import sys
from pathlib import Path

STORY_DIR = Path(__file__).resolve().parents[1] / "story"
SRC_DIR = STORY_DIR / "src"
ARTIFACT_DIR = STORY_DIR / "artifact"
WEB_DIR = STORY_DIR.parent / "web"
SITE_URL = "https://matcha-index-theta.vercel.app"
SHARE_CARD = STORY_DIR / "og.png"
WEB_CSP = (
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; "
    "font-src 'self'; img-src 'self' data:; connect-src 'self'"
)
FONT_DIR = STORY_DIR / "fonts"
PARTS = {
    "/*CSS*/": SRC_DIR / "zine.css",
    "/*D3*/": STORY_DIR / "vendor" / "d3.min.js",
    "/*DATA*/": STORY_DIR / "data.js",
    "/*APP*/": SRC_DIR / "app.js",
}
# Bricolage Grotesque (SIL OFL, story/fonts/OFL.txt), variable width and weight.
FONT_FILES = {
    "bricolage-latin.woff2": "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    "bricolage-latin-ext.woff2": "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
}

D3_CDN_URL = "https://cdnjs.cloudflare.com/ajax/libs/d3/7.9.0/d3.min.js"
DATA_PREFIX, DATA_SUFFIX = "window.DATA = ", ";"
# The hero must clear the phone's safe area inside the viewer.
ARTIFACT_CSS = """
.hero { padding-top: calc(clamp(28px, 6vh, 64px) + env(safe-area-inset-top, 0px)); }
"""
ARTIFACT_BOOT = """"use strict";
fetch("data.json")
  .then(response => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
  .then(data => { window.DATA = data; startStory(); })
  .catch(() => {
    document.querySelector(".hook").textContent = "The data for this page could not be loaded. Reload the page to try again.";
  });
function startStory() {
/*APP*/
}
"""


def replace_once(text: str, old: str, new: str) -> str:
    """Replace exactly one occurrence; fail loudly if the template changed."""
    if text.count(old) != 1:
        raise ValueError(f"expected exactly one occurrence of {old[:60]!r}")
    return text.replace(old, new, 1)


def font_faces(source: str) -> str:
    """@font-face rules; source is 'inline' (data URIs) or 'files' (fonts/ beside the page)."""
    rules = []
    for name, unicode_range in FONT_FILES.items():
        if source == "inline":
            encoded = base64.b64encode((FONT_DIR / name).read_bytes()).decode("ascii")
            url = f"data:font/woff2;base64,{encoded}"
        else:
            url = f"fonts/{name}"
        rules.append(
            '@font-face { font-family: "Bricolage Grotesque"; font-style: normal; '
            "font-weight: 200 800; font-stretch: 75% 100%; font-display: swap; "
            f'src: url("{url}") format("woff2"); unicode-range: {unicode_range}; }}'
        )
    return "\n".join(rules)


def fill(page: str, placeholders: list[str]) -> str:
    for placeholder in placeholders:
        page = replace_once(
            page, placeholder, PARTS[placeholder].read_text(encoding="utf-8")
        )
    return page


def build_standalone() -> None:
    page = fill((SRC_DIR / "page.html").read_text(encoding="utf-8"), list(PARTS))
    page = replace_once(page, "/*FONTS*/", font_faces("inline"))
    timeline = (STORY_DIR / "timeline.json").read_text(encoding="utf-8")
    page = replace_once(page, "/*TIMELINE*/", f"window.TIMELINE = {timeline};")
    target = STORY_DIR / "index.html"
    target.write_text(page, encoding="utf-8")
    print(f"saved {target} ({target.stat().st_size / 1024:.0f} KB)")


def app_with_fetched_data(page: str) -> str:
    """Data and timeline come from files beside the page instead of inline scripts."""
    page = replace_once(page, "<script>\n/*DATA*/\n</script>\n", "")
    # The timeline is fetched from timeline.json beside the page when its section is reached.
    page = replace_once(page, "<script>\n/*TIMELINE*/\n</script>\n", "")
    page = replace_once(page, '"use strict";\n/*APP*/\n', ARTIFACT_BOOT)
    page = fill(page, ["/*CSS*/", "/*APP*/"])
    return replace_once(page, "/*FONTS*/", font_faces("files"))


def write_assets(target: Path) -> None:
    """data.json, timeline.json and fonts/ beside a page that fetches them."""
    data_text = (STORY_DIR / "data.js").read_text(encoding="utf-8").strip()
    if not (data_text.startswith(DATA_PREFIX) and data_text.endswith(DATA_SUFFIX)):
        raise ValueError(
            "story/data.js does not have the expected 'window.DATA = {...};' shape"
        )
    data = json.loads(data_text[len(DATA_PREFIX) : -len(DATA_SUFFIX)])
    (target / "fonts").mkdir(parents=True, exist_ok=True)
    for name in [*FONT_FILES, "OFL.txt"]:
        (target / "fonts" / name).write_bytes((FONT_DIR / name).read_bytes())
    (target / "data.json").write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (target / "timeline.json").write_bytes((STORY_DIR / "timeline.json").read_bytes())


def report(target: Path, names: list[str]) -> None:
    for name in names:
        print(f"saved {target / name} ({(target / name).stat().st_size / 1024:.0f} KB)")


def build_artifact() -> None:
    page = (SRC_DIR / "page.html").read_text(encoding="utf-8")
    # The viewer supplies doctype, <head> and charset; keep only our <title> and <style>.
    title_start, style_start = page.index("<title>"), page.index("<style>")
    title = page[title_start : page.index("</title>") + len("</title>")]
    page = title + "\n" + page[style_start:]
    page = replace_once(page, "</style>\n</head>\n<body>", ARTIFACT_CSS + "</style>")
    page = replace_once(page, "</body>\n</html>", "")
    page = replace_once(
        page, "<script>\n/*D3*/\n</script>", f'<script src="{D3_CDN_URL}"></script>'
    )
    page = app_with_fetched_data(page)
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    (ARTIFACT_DIR / "index.html").write_text(page, encoding="utf-8")
    write_assets(ARTIFACT_DIR)
    report(ARTIFACT_DIR, ["index.html", "data.json", "timeline.json"])


def share_meta(page: str) -> str:
    """Open Graph / Twitter tags so a shared link shows the card, title and description."""
    description = page[page.index('<meta name="description" content="') :].split('"')[3]
    tags = [
        f'<link rel="canonical" href="{SITE_URL}/">',
        '<meta property="og:type" content="website">',
        '<meta property="og:title" content="The Matcha Index">',
        f'<meta property="og:description" content="{description}">',
        f'<meta property="og:url" content="{SITE_URL}/">',
        f'<meta property="og:image" content="{SITE_URL}/og.png">',
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta name="author" content="Renzo Rico">',
    ]
    return replace_once(page, "<style>", "\n".join(tags) + "\n<style>")


def build_web() -> None:
    page = (SRC_DIR / "page.html").read_text(encoding="utf-8")
    start = page.index('<meta http-equiv="Content-Security-Policy" content="')
    end = page.index(">", start) + 1
    page = page[:start] + f'<meta http-equiv="Content-Security-Policy" content="{WEB_CSP}">' + page[end:]
    page = share_meta(page)
    page = replace_once(page, "<script>\n/*D3*/\n</script>", '<script src="d3.min.js"></script>')
    page = app_with_fetched_data(page)
    WEB_DIR.mkdir(parents=True, exist_ok=True)
    (WEB_DIR / "index.html").write_text(page, encoding="utf-8")
    write_assets(WEB_DIR)
    for name in ("d3.min.js", "d3.LICENSE"):
        (WEB_DIR / name).write_bytes((STORY_DIR / "vendor" / name).read_bytes())
    if SHARE_CARD.exists():
        (WEB_DIR / "og.png").write_bytes(SHARE_CARD.read_bytes())
    report(WEB_DIR, ["index.html", "data.json", "timeline.json"])


if __name__ == "__main__":
    if "--artifact" in sys.argv[1:]:
        build_artifact()
    elif "--web" in sys.argv[1:]:
        build_web()
    else:
        build_standalone()
