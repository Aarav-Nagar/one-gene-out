"""Main path, neuron search, 320 px overflow and keyboard use.

    pip install -r requirements-test.txt && playwright install chromium
    python test/browser_test.py            # everything
    python test/browser_test.py path       # one part: path, screens, software, reduced or flat
"""
import sys

from playwright.sync_api import expect, sync_playwright

from shot import serve


def click(page, selector):
    target = page.locator(selector)
    target.scroll_into_view_if_needed()
    target.click()


def main_path(p, url, errors):
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1280, "height": 800}, reduced_motion="reduce")
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    page.wait_for_selector("body[data-ready]")

    # Opens with one gene already off and a one-sentence result.
    result = page.locator("#result")
    expect(result).to_contain_text("Without unc-25, 28 neurons lose their only known messenger.")
    expect(result).to_contain_text("325 of 4,879 chemical connections (6.7%) go quiet.")
    expect(page.locator("#real")).to_contain_text("shrinkers")
    finding = page.locator("#finding")
    expect(finding).to_contain_text("unc-25 325 vs eat-4 1,032")
    expect(page.locator("#intro a")).to_contain_text("unc-25 or eat-4")
    click(page, "#intro a")
    expect(page.locator("#recount")).to_contain_text("unc-25 182 vs eat-4 906")
    expect(page.locator("#pairBars b")).to_have_text(["325", "1,032"])
    click(page, "#muscleLinks")
    expect(page.locator("#recount")).to_contain_text("unc-25 43 vs eat-4 25. The reversal holds.")
    expect(page.locator("#recount")).to_contain_text("652 each")
    expect(page.locator("#pairBars b")).to_have_text(["145", "28"])
    expect(finding).to_contain_text("unc-25 145 vs eat-4 28 quiet out of 956")
    click(page, "#swap")
    expect(result).to_contain_text("Without eat-4")
    expect(finding).to_contain_text("eat-4 28 vs unc-25 145")
    click(page, "input[value='hypomorph']")
    expect(page.locator("#recount")).not_to_contain_text("652 each")
    expect(finding).to_contain_text("eat-4 3 vs unc-25 15")
    expect(page.locator("#recount")).to_contain_text("eat-4 2 vs unc-25 3")
    expect(result).to_contain_text("277 connections go quiet")
    expect(page.locator("#note")).to_contain_text("what-if rule")
    page.select_option("#otherGene", "cha-1")
    expect(finding).to_contain_text("eat-4 3 vs cha-1 83")
    click(page, "input[value='null']")
    click(page, "#everyLink")
    click(page, ".genes label.plain")
    expect(page.locator("#comparison")).to_be_hidden()

    click(page, ".genes label:has-text('eat-4')")
    expect(result).to_contain_text("1,032 of 4,879")
    expect(page.locator("#note")).to_contain_text("15 neurons lose glutamate but keep another messenger (302 connections)")
    click(page, ".genes label:has-text('tdc-1')")
    expect(result).to_contain_text("the map predicts no quiet connection")

    page.fill("#q", "dd01")
    click(page, "#find button")
    expect(page.locator("#selected h2")).to_have_text("DD1")
    expect(page.locator("#selected")).to_contain_text("motor neuron. Messenger: GABA")
    page.fill("#q", "nothing")
    click(page, "#find button")
    expect(page.locator("#selected")).to_contain_text("No neuron is called")

    # Clicking a dot on the map selects that neuron. The dot is found through the map itself.
    page.fill("#q", "RMED")
    click(page, "#find button")
    canvas = page.locator("#head")
    canvas.scroll_into_view_if_needed()
    spot = page.evaluate("window.oneGeneOut.spot('RMED')")
    click(page, "#selected button:has-text('Close neuron')")
    canvas.scroll_into_view_if_needed()
    canvas.click(position={"x": spot[0], "y": spot[1]})
    expect(page.locator("#selected h2")).to_have_text("RMED")
    page.keyboard.press("Escape")

    # The keyboard can step along the body.
    canvas.focus()
    page.keyboard.press("ArrowRight")
    first = page.locator("#selected h2").inner_text()
    page.keyboard.press("ArrowRight")
    expect(page.locator("#selected h2")).not_to_have_text(first)
    page.keyboard.press("Escape")
    expect(page.locator("#selected")).to_be_hidden()

    # Keyboard: change gene with arrow keys, open the table, pick a neuron.
    page.locator(".genes input:checked").focus()
    page.keyboard.press("ArrowRight")
    expect(result).to_contain_text("Without tbh-1")
    page.locator("#tableBox summary").focus()
    page.keyboard.press("Enter")
    expect(page.locator("#table tbody tr")).to_have_count(302)
    page.locator("#onlyHit").focus()
    page.keyboard.press("Space")
    expect(page.locator("#table tbody tr")).to_have_count(2)
    page.locator("#table tbody button").first.focus()
    page.keyboard.press("Enter")
    expect(page.locator("#selected h2")).to_have_text("RICL")
    expect(page.locator("#verdict")).to_contain_text("no clear evidence that losing any messenger breaks more routes")
    click(page, "#quizToggle")
    expect(page.locator("#real")).to_contain_text("Guess what")
    expect(page.locator("#comparison")).to_be_hidden()
    click(page, ".guess-btn >> nth=0")
    expect(page.locator("#comparison")).to_be_visible()
    expect(page.locator(".guess-feedback")).to_be_visible()
    click(page, "#quizToggle")
    browser.close()


def screens(p, url, errors):
    # The first screen: Elle, the switches and the finding on a laptop, in reading order on a phone.
    browser = p.chromium.launch()
    wide = browser.new_page(viewport={"width": 1440, "height": 900})
    wide.goto(url)
    wide.wait_for_selector("body[data-ready]")
    for selector in ("#elle", "#genes", "#result"):
        box = wide.locator(selector).bounding_box()
        assert box and box["y"] + box["height"] <= 900, f"{selector} is below the first screen: {box}"
    wide.close()  # Drawing several 3D pages at once without a graphics card starves the next one.
    phone = browser.new_page(viewport={"width": 390, "height": 844})
    phone.goto(url)
    phone.wait_for_selector("body[data-ready]")
    order = ["h1", "#result", "#genes", "#whole", "#real", "#head", "#intro"]
    tops = [phone.locator(s).bounding_box()["y"] for s in order]
    assert tops == sorted(tops), dict(zip(order, tops))
    phone.click("#quickCompare")
    phone.click("#muscleLinks")
    expect(phone.locator("#recount")).to_contain_text("43 vs eat-4 25")
    assert phone.evaluate("document.documentElement.scrollWidth <= innerWidth")
    phone.close()

    small = browser.new_page(viewport={"width": 320, "height": 640})
    small.on("pageerror", lambda e: errors.append(str(e)))
    small.goto(url)
    small.wait_for_selector("body[data-ready]")
    for summary in small.locator("summary").all():
        summary.scroll_into_view_if_needed()
        summary.click()
    small.fill("#q", "AVAL")
    click(small, "#find button")
    overflow = small.evaluate("document.documentElement.scrollWidth - innerWidth")
    assert overflow <= 0, f"page overflows 320 px by {overflow}"
    browser.close()


def software(p, url, errors, motion="no-preference"):
    # The solid worm and Elle, drawn without a graphics card. A computer this slow must come to rest.
    browser = p.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    deep = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion=motion)
    deep.on("pageerror", lambda e: errors.append(str(e)))
    deep.goto(url)
    deep.wait_for_selector("body[data-ready]")
    assert not deep.evaluate("document.body.classList.contains('flat')"), "no 3D worm"
    deep.wait_for_function("oneGeneOut.stage && oneGeneOut.stage.resting()", timeout=30000)
    expect(deep.locator("#elle")).to_be_visible()
    deep.wait_for_function("document.querySelector('#elle').width !== 300")
    expect(deep.locator(".says")).to_have_text("My back and belly tighten together. I shrink!")
    box = deep.locator(".says").bounding_box()
    assert box["y"] >= 0 and box["x"] + box["width"] <= 1440, f"speech bubble is cut off: {box}"
    deep.locator("#whole").scroll_into_view_if_needed()
    deep.wait_for_function("oneGeneOut.solid.resting()", timeout=30000)
    before = deep.evaluate("oneGeneOut.solid.position(0)")
    click(deep, "#lookHead")
    expect(deep.locator("#lookHead")).to_have_attribute("aria-pressed", "true")
    assert deep.evaluate("oneGeneOut.solid.position(0)") != before, "the camera did not move"
    deep.close()
    browser.close()


def flat(p, url, errors):
    # With no 3D at all the flat map stands in, without camera buttons.
    browser = p.chromium.launch(args=["--disable-gpu", "--disable-3d-apis"])
    plain = browser.new_page(viewport={"width": 1440, "height": 900})
    plain.on("pageerror", lambda e: errors.append(str(e)))
    plain.goto(url)
    plain.wait_for_selector("body[data-ready]")
    expect(plain.locator("#whole")).to_be_visible()
    expect(plain.locator("#lookHead")).to_be_hidden()
    expect(plain.locator("#real .drawing svg")).to_be_visible()
    browser.close()


PARTS = {"path": main_path, "screens": screens, "software": software,
         "reduced": lambda p, url, errors: software(p, url, errors, "reduce"), "flat": flat}


def main():
    names = sys.argv[1:] or list(PARTS)
    server, url = serve()
    errors = []
    with sync_playwright() as p:
        for name in names:
            PARTS[name](p, url, errors)
            assert not errors, (name, errors)
            print(name, "passed", flush=True)
    server.shutdown()
    print("browser test passed" if len(names) == len(PARTS) else "part passed")


if __name__ == "__main__":
    main()
