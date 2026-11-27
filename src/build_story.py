"""Assemble story/index.html: one self-contained file (styles, D3, data and code inline).

Usage: python src/export_story.py && python src/build_story.py
"""

from pathlib import Path

STORY_DIR = Path(__file__).resolve().parents[1] / "story"
PARTS = {
    "/*TOKENS*/": STORY_DIR / "src" / "tokens.css",
    "/*D3*/": STORY_DIR / "vendor" / "d3.min.js",
    "/*DATA*/": STORY_DIR / "data.js",
    "/*HELPERS*/": STORY_DIR / "src" / "helpers.js",
    "/*APP*/": STORY_DIR / "src" / "app.js",
}


def main() -> None:
    page = (STORY_DIR / "src" / "page.html").read_text(encoding="utf-8")
    for placeholder, path in PARTS.items():
        if placeholder not in page:
            raise ValueError(f"placeholder {placeholder} missing from page.html")
        # str.replace with a function-free literal: content may contain backslashes/'$'
        page = page.replace(placeholder, path.read_text(encoding="utf-8"), 1)
    target = STORY_DIR / "index.html"
    target.write_text(page, encoding="utf-8")
    print(f"saved {target} ({target.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
