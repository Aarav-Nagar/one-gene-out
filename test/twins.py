"""Run from the repository with Python Playwright and Chromium installed."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1] / "docs"
with ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=root)) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 320, "height": 850})
    page.goto(f"http://127.0.0.1:{server.server_port}/twins.html")
    page.click("button")
    expect(page.locator("#verdict")).to_contain_text("325 quiet links in common, 0 differing")
    page.click("#mystery details summary")
    expect(page.locator("#key tr")).to_have_count(9)
    for i, gene in enumerate(["unc-25","unc-47","eat-4","cha-1","unc-17","tph-1","cat-2","tdc-1","tbh-1"]):
        page.select_option("#case", str(i))
        for level in range(3):
            page.select_option("#clue", index=level)
            tied = (i in [0,1,3,4] and level < 2) or (i in [7,8] and level == 0)
            page.select_option("#prediction", "many" if tied else gene)
            expect(page.locator("#explanation")).to_contain_text("Correct.")
            expect(page.locator("#explanation a")).to_have_count(2 if tied else 1)
    page.select_option("#a","0")
    page.select_option("#b", "0")
    expect(page.locator("button").first).to_be_disabled()
    for a in range(9):
        for b in range(a + 1, 9):
            page.select_option("#a", str(a))
            page.select_option("#b", str(b))
            page.click("button")
            assert page.locator('#result a[href^="https:"]').count() >= 2
            page.evaluate("""() => {
              const sender = document.querySelector('#sender');
              for (const option of sender.options) {
                sender.value = option.value;
                sender.dispatchEvent(new Event('change'));
                const names = document.querySelector('#targets').textContent.split(', ');
                if (names.length !== Number(option.text.split(' · ')[1]) || names.includes('undefined'))
                  throw Error('Bad link count or target');
              }
            }""")
    expect(page.locator("#result")).to_contain_text("different partial losses")
    expect(page.locator("#trace")).to_contain_text("partial loss")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    browser.close()
    server.shutdown()
