"""Assemble the story page.

Default: story/index.html, one self-contained file (styles, D3, data and code inline).
--artifact: story/artifact/{index.html,data.json} for the Claude artifact viewer, which
wraps the page in its own <head>, only loads scripts from allowed CDNs, prefers datasets
beside the page, and wants charts complete at rest (no scroll-triggered entrances).

Usage: python src/export_story.py && python src/build_story.py [--artifact]
"""

import json
import sys
from pathlib import Path

STORY_DIR = Path(__file__).resolve().parents[1] / "story"
SRC_DIR = STORY_DIR / "src"
ARTIFACT_DIR = STORY_DIR / "artifact"
PARTS = {
    "/*TOKENS*/": SRC_DIR / "tokens.css",
    "/*D3*/": STORY_DIR / "vendor" / "d3.min.js",
    "/*DATA*/": STORY_DIR / "data.js",
    "/*HELPERS*/": SRC_DIR / "helpers.js",
    "/*APP*/": SRC_DIR / "app.js",
}

D3_CDN_URL = "https://cdnjs.cloudflare.com/ajax/libs/d3/7.9.0/d3.min.js"
DATA_PREFIX, DATA_SUFFIX = "window.DATA = ", ";"
# The viewer's sticky bar and the band above it must clear the phone's safe area.
ARTIFACT_CSS = """
body::before { content: ""; position: fixed; inset: 0 0 auto; height: env(safe-area-inset-top, 0px); z-index: 10; background: var(--page); }
@media (min-width: 900px) and (min-height: 640px) { .banner { top: env(safe-area-inset-top, 0px); } }
"""
ARTIFACT_BOOT = """"use strict";
fetch("data.json")
  .then(response => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
  .then(data => { window.DATA = data; startStory(); })
  .catch(() => {
    document.querySelector("#banner .note").textContent = "The data for this page could not be loaded. Reload the page to try again.";
  });
function startStory() {
/*HELPERS*/
/*APP*/
}
"""


def replace_once(text: str, old: str, new: str) -> str:
    """Replace exactly one occurrence; fail loudly if the template changed."""
    if text.count(old) != 1:
        raise ValueError(f"expected exactly one occurrence of {old[:60]!r}")
    return text.replace(old, new, 1)


def fill(page: str, placeholders: list[str]) -> str:
    for placeholder in placeholders:
        page = replace_once(
            page, placeholder, PARTS[placeholder].read_text(encoding="utf-8")
        )
    return page


def build_standalone() -> None:
    page = fill((SRC_DIR / "page.html").read_text(encoding="utf-8"), list(PARTS))
    target = STORY_DIR / "index.html"
    target.write_text(page, encoding="utf-8")
    print(f"saved {target} ({target.stat().st_size / 1024:.0f} KB)")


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
    page = replace_once(page, "<script>\n/*DATA*/\n</script>\n", "")
    page = replace_once(page, '"use strict";\n/*HELPERS*/\n/*APP*/\n', ARTIFACT_BOOT)
    page = fill(page, ["/*TOKENS*/", "/*HELPERS*/", "/*APP*/"])
    # Complete at rest: every chart is drawn in its final state, no entrance waits on scroll.
    page = replace_once(
        page,
        "const isWaiting = key => !REDUCED && !revealed.has(key);",
        "const isWaiting = () => false; // artifact: charts complete at rest",
    )

    data_text = (STORY_DIR / "data.js").read_text(encoding="utf-8").strip()
    if not (data_text.startswith(DATA_PREFIX) and data_text.endswith(DATA_SUFFIX)):
        raise ValueError(
            "story/data.js does not have the expected 'window.DATA = {...};' shape"
        )
    data = json.loads(data_text[len(DATA_PREFIX) : -len(DATA_SUFFIX)])

    ARTIFACT_DIR.mkdir(exist_ok=True)
    (ARTIFACT_DIR / "index.html").write_text(page, encoding="utf-8")
    (ARTIFACT_DIR / "data.json").write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    for name in ("index.html", "data.json"):
        print(
            f"saved {ARTIFACT_DIR / name} ({(ARTIFACT_DIR / name).stat().st_size / 1024:.0f} KB)"
        )


if __name__ == "__main__":
    build_artifact() if "--artifact" in sys.argv[1:] else build_standalone()
