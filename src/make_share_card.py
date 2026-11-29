"""Make story/og.png, the 1200x630 card shown when the site link is shared.

Screenshots the hero of the web build (run `python src/build_story.py --web` first).
Optional dev tool: needs Playwright (`pip install playwright && playwright install chromium`),
which is not in requirements.txt because nothing else in the pipeline uses it.
Usage: python src/make_share_card.py
"""

import functools
import http.server
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WEB_DIR = ROOT / "web"
TARGET = ROOT / "story" / "og.png"
CARD_SIZE = {"width": 1200, "height": 630}
PORT = 8793
SETTLE_MS = 2500  # fonts, data and the title's registration animation


def main() -> None:
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=WEB_DIR)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            page = browser.new_page(viewport=CARD_SIZE, device_scale_factor=1)
            page.goto(f"http://127.0.0.1:{PORT}/index.html")
            page.wait_for_timeout(SETTLE_MS)
            page.screenshot(path=str(TARGET))
            browser.close()
    finally:
        server.shutdown()
    print(f"saved {TARGET}")


if __name__ == "__main__":
    main()
