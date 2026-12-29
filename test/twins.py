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
    expect(page.locator(".card")).to_have_count(9)
    page.click("#same")
    expect(page.locator("#verdict")).to_contain_text("325 quiet links in common, 0 differing")
    page.click("#answer")
    expect(page.locator("#explanation")).to_contain_text("rule out more")
    expect(page.locator(".card span").first).to_be_empty()
    page.click("#hint")
    expect(page.locator(".card span").first).to_contain_text("quiet")
    page.click("#hint")
    genes = ["unc-25","unc-47","eat-4","cha-1","unc-17","tph-1","cat-2","tdc-1","tbh-1"]
    for index, i in enumerate([0, 7, 2, 4, 8, 1, 5, 3, 6]):  # the page's case order
        expect(page.locator("#title")).to_have_text(f"Case {index + 1} of 9")
        for level in range(3):
            twins = next((t for t in ([0, 1], [3, 4]) if i in t), None) if level < 2 else None
            twins = twins or ([7, 8] if i in [7, 8] and level == 0 else [i])
            for g, gene in enumerate(genes):
                page.set_checked(f"input[value={gene}]", g not in twins, force=True)
            expect(page.locator("#answer")).to_have_text(f"Name {genes[i]}" if len(twins) == 1 else "Can’t tell yet: 2 not crossed out")
            page.click("#answer")
            expect(page.locator("#explanation")).to_have_class("good")
            has_caveat = len(twins) == 1 and genes[i] in {"cha-1", "unc-17", "cat-2"}
            expect(page.locator("#explanation a")).to_have_count(len(twins) + int(has_caveat))
            if has_caveat:
                text = "30 to 40 percent" if genes[i] == "cat-2" else "hatching"
                expect(page.locator("#explanation")).to_contain_text(text)
            page.set_checked(f"input[value={genes[i]}]", True, force=True)
            if len(twins) == 2:
                page.click("#answer")
                expect(page.locator("#explanation")).to_contain_text("one that fits")
            if level < 2:
                page.click("#more")
        expect(page.locator("#more")).to_be_hidden()
        page.click("#nextCase")
    page.select_option("#a","0")
    page.select_option("#b", "0")
    expect(page.locator("#same")).to_be_disabled()
    for a in range(9):
        for b in range(a + 1, 9):
            page.select_option("#a", str(a))
            page.select_option("#b", str(b))
            page.click("#same")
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
