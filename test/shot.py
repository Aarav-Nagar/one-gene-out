"""Serve docs/ and save screenshots at desktop and phone widths to video/review/."""
import functools
import http.server
import pathlib
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(ROOT / "docs"))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_address[1]}/"


def main():
    out = ROOT / "video" / "review"
    out.mkdir(parents=True, exist_ok=True)
    server, url = serve()
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for width, height in ((1440, 900), (390, 844)):
            page = browser.new_page(viewport={"width": width, "height": height})
            page.on("console", lambda m: errors.append(m.text) if m.type in ("error", "warning") else None)
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(url)
            page.wait_for_selector("body[data-ready]")
            page.wait_for_timeout(1700)
            page.screenshot(path=out / f"first-screen-{width}.png")
            page.screenshot(path=out / f"full-page-{width}.png", full_page=True)
            print(width, "overflow", page.evaluate("document.documentElement.scrollWidth - innerWidth"))
            page.close()
        browser.close()
    server.shutdown()
    print("errors:", errors)


if __name__ == "__main__":
    main()
