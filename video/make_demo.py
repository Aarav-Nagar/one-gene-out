"""Record the narrated demo from the local page.

    python video/make_demo.py <output.mp4>    (Windows: uses the built-in computer voice)

Needs Playwright with Chromium, and imageio-ffmpeg. Numbers spoken here are the ones the page shows.
"""
import pathlib, re, subprocess, sys, tempfile, time, wave

from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'test'))
from shot import serve  # noqa: E402

W, H, ZOOM = 1920, 1080, 1
out = pathlib.Path(sys.argv[1]).resolve()
tmp = pathlib.Path(tempfile.mkdtemp())


def scenes(page, do):
    """Each scene is a list of (caption, spoken text if different, action at the start of the sentence)."""
    return [
        [("Which quiets more muscle links, unc-25 or eat-4?", "Which quiets more muscle links, Unc twenty five or Eat four?", None),
         ("Meet Elle. This cartoon stands in for a tiny worm with 302 mapped neurons.", "Meet Elle. This cartoon stands in for a tiny worm with three hundred and two mapped neurons.", None),
         ("Here unc-25 is off. That removes a messenger called GABA.", "Here Unc twenty five is off. That removes a messenger called gabba.", do.gene('unc-25'))],
        [("Start with the whole map.", None, do.scroll('#wiring')),
         ("The model predicts 1,032 quiet links for eat-4 and just 325 for unc-25.", "The model predicts one thousand and thirty two quiet links for Eat four, and just three hundred and twenty five for Unc twenty five.", None),
         ("Now count only the links to body-wall muscle. Watch the bars.", None, do.press('#muscleLinks', 'unc-25 43 vs eat-4 25')),
         ("The order flips. Now unc-25 leads, 145 to 28.", "The order flips. Now Unc twenty five leads, a hundred and forty five to twenty eight.", None),
         ("Real unc-25 worms shrink when their back and belly muscles tighten together.", "Real Unc twenty five worms shrink when their back and belly muscles tighten together.", do.scroll('#real')),
         ("The counts point us to muscle. They cannot tell us how it moves.", None, do.scroll('#wiring')),
         ("Some wiring is estimated. Could that alone explain the flip?", None, None),
         ("Keep only pairs the researchers also saw under a microscope.", None, do.press('#recountNote summary', 'The reversal holds.')),
         ("The gap shrinks to 43 versus 25. The same gene still leads.", "The gap shrinks to forty three versus twenty five. The same gene still leads.", None),
         ("Those images show connections. Silence is still a prediction.", None, do.press('#everyLink', 'unc-25 182 vs eat-4 906'))],
        [("Here is the head, where most neurons are packed. Barred circles have lost their messenger.", None, do.scroll('#headFig')),
         ("Direct electrical links, called gap junctions, are not changed by this model.", None, do.check('#gaps')),
         ("Click a neuron to inspect it. RMED made GABA, so now it has no known messenger.", "Click a neuron to inspect it. R M E D made gabba, so now it has no known messenger.", do.pick('RMED'))],
        [("Here is where this model fails. With tdc-1 off, it predicts zero quiet connections.", "Here is where this model fails. With T D C one off, it predicts zero quiet connections.", do.gene('tdc-1')),
         ("Yet real mutants have trouble stopping their head swings when touched at the front.", None, do.scroll('#real')),
         ("The map misses chemicals that drift between cells. It also leaves out signal strength and timing.", None, None)],
        [("One last question. Does losing one messenger damage short routes more than chance would?", None, do.scroll('#analysis')),
         ("We wrote down the test first. Then we compared each loss to 10,000 sets of similar neurons.", "We wrote down the test first. Then we compared each loss to ten thousand sets of similar neurons.", do.scroll('#chart')),
         ("No messenger clearly broke more routes in the main test. Changing the rules sometimes changed that answer.", None, None)],
        [("The map comes from very few worms. Even the microscope check uses the same study.", None, do.heading('Limits')),
         ("A connection on a map still needs an experiment.", None, None)],
        [("Wiring: Cook and others, 2019. Messengers: Wang and others, 2024. Positions: OpenWorm.", "The wiring is from Cook and others. The messengers are from Wang and others. The positions are from Open Worm.", do.heading('Data')),
         ("Only our own code carries our licence.", None, do.heading('Who the wiring data belong to')),
         ("Claude Code and OpenAI Codex helped write the code, text and video.", None, do.top('unc-25')),
         ("The voice is computer generated. One Gene Out: switch a gene off, then check the real worm.", "The voice is computer generated. One gene out. Switch a gene off, then check the real worm.", None)],
    ]


class Actions:
    def __init__(self, page):
        self.page = page

    def move(self, target):
        target.scroll_into_view_if_needed()
        box = target.bounding_box()
        self.point(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)

    def point(self, x, y):
        self.page.evaluate('([x, y]) => { const c = document.getElementById("cursor"); c.style.display = "block";'
                           ' c.style.left = x + "px"; c.style.top = y + "px"; }', [x / ZOOM, y / ZOOM])
        time.sleep(0.7)

    def click_gene(self, name):
        label = self.page.locator(f".genes label:has-text('{name}')")
        self.move(label)
        label.click()
        time.sleep(0.4)
        self.page.evaluate('document.getElementById("cursor").style.display = "none"')

    def gene(self, name):
        def run():
            self.page.evaluate("scrollTo({ top: 0, behavior: 'smooth' })")
            time.sleep(0.8)
            close = self.page.locator('#selected button', has_text='Close neuron')
            if close.count() and close.is_visible():
                close.evaluate('b => b.click()')
            self.click_gene(name)
        return run

    def top(self, name):
        return self.gene(name)

    def smooth(self, locator):
        locator.evaluate("e => e.scrollIntoView({ behavior: 'smooth', block: 'start' })")
        self.page.evaluate('document.getElementById("cursor").style.display = "none"')

    def scroll(self, selector):
        return lambda: self.smooth(self.page.locator(selector))

    def heading(self, text):
        return lambda: self.smooth(self.page.locator('#how h3', has_text=re.compile(f'^{text}$')))

    def press(self, selector, expected):
        def run():
            button = self.page.locator(selector)
            self.move(button)
            button.click()
            assert expected in self.page.locator('#recount').inner_text()
            self.page.evaluate('document.getElementById("cursor").style.display = "none"')
        return run

    def check(self, selector):
        def run():
            box = self.page.locator(selector)
            self.move(box)
            box.check()
        return run

    def pick(self, name):
        def run():
            self.page.locator('#gaps').uncheck()
            self.smooth(self.page.locator('#headFig'))
            time.sleep(1)
            canvas = self.page.locator('#head')
            spot = self.page.evaluate(f"window.oneGeneOut.spot('{name}')")
            box = canvas.bounding_box()
            x, y = box['x'] + spot[0] * ZOOM, box['y'] + spot[1] * ZOOM
            self.point(x, y)
            # Under the recording's CSS zoom the canvas reads clicks in its own unzoomed units.
            canvas.evaluate('(c, [x, y]) => { const r = c.getBoundingClientRect(); c.dispatchEvent(new PointerEvent('
                            '"click", { clientX: r.left + x, clientY: r.top + y, pointerType: "mouse", bubbles: true })); }', spot)
            assert self.page.locator('#selected h2').inner_text() == name, 'the click missed the neuron'
        return run


OVERLAY = """zoom => {
  document.documentElement.style.zoom = zoom;
  dispatchEvent(new Event('resize'));
  const cap = document.createElement('div'); cap.id = 'cap';
  cap.style.cssText = `position:fixed;left:50%;bottom:18px;transform:translateX(-50%);width:max-content;max-width:${1700 / zoom}px;
    background:#17242b;color:#fff;font-size:30px;line-height:1.35;padding:9px 18px;text-align:center;z-index:9;pointer-events:none`;
  const cur = document.createElement('div'); cur.id = 'cursor';
  cur.style.cssText = `position:fixed;display:none;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
    border:3px solid #17242b;box-shadow:0 0 0 2px #fff;z-index:10;pointer-events:none;transition:left .6s,top .6s`;
  document.body.append(cap, cur);
}"""


def narrate(sentences):
    ps = ['Add-Type -AssemblyName System.Speech', '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer', '$s.Rate = 1']
    for i, (caption, spoken, _) in enumerate(sentences):
        ps += [f"$s.SetOutputToWaveFile('{tmp / f'{i}.wav'}')", "$s.Speak('%s')" % (spoken or caption).replace("'", "''")]
    (tmp / 'say.ps1').write_text('\n'.join(ps + ['$s.Dispose()']), encoding='utf-8-sig')
    subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(tmp / 'say.ps1')], check=True)
    lengths = []
    for i in range(len(sentences)):
        with wave.open(str(tmp / f'{i}.wav')) as sound:
            lengths.append(sound.getnframes() / sound.getframerate())
    return lengths


server, url = serve()
with sync_playwright() as p:
    browser = p.chromium.launch(channel='chromium', args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    context = browser.new_context(viewport={'width': W, 'height': H}, record_video_dir=str(tmp / 'v'),
                                  record_video_size={'width': W, 'height': H})
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    do = Actions(page)
    plan = scenes(page, do)
    flat, gaps = [], []
    for scene in plan:
        for i, sentence in enumerate(scene):
            flat.append(sentence)
            gaps.append(0.8 if i == len(scene) - 1 else 0.3)
    lengths = narrate(flat)
    total = sum(lengths) + sum(gaps)
    print('narration', round(total, 1), 's', flush=True)
    assert 122 <= total <= 163, 'the video must be 2:00 to 2:45'

    page.goto(url)
    page.wait_for_selector('body[data-ready]')
    page.evaluate(OVERLAY, ZOOM)
    page.locator(".genes label:has-text('all on')").click()
    page.evaluate('text => { document.getElementById("cap").textContent = text; }', flat[0][0])
    time.sleep(3)
    # A short magenta flash marks, in the recording itself, where the narration starts.
    page.evaluate('() => { const f = document.createElement("div"); f.id = "flash"; f.style.cssText = '
                  '"position:fixed;inset:0;background:#ff00ff;z-index:99"; document.body.append(f); }')
    time.sleep(0.6)
    page.evaluate('() => document.getElementById("flash").remove()')
    start, at, starts = time.monotonic(), 0.0, []
    for (caption, _, action), length, gap in zip(flat, lengths, gaps):
        starts.append(time.monotonic() - start)
        page.evaluate('text => { document.getElementById("cap").textContent = text; }', caption)
        if action:
            action()
        at += length + gap
        late = time.monotonic() - start - at
        if late > 0.3:
            print('late by', round(late, 1), 's')
        time.sleep(max(0, -late))
    elapsed = time.monotonic() - start
    raw = page.video.path()
    context.close()
    browser.close()
server.shutdown()
assert not errors, errors
print('starts', [(i, round(t, 2), flat[i][0][:28]) for i, t in enumerate(starts)])

import imageio_ffmpeg

ff = imageio_ffmpeg.get_ffmpeg_exe()
# Keep a timed transcript alongside the burned-in captions for accessible re-use.
def stamp(seconds):
    minutes, ms = divmod(round(seconds * 1000), 60000)
    return f"00:{minutes:02}:{ms // 1000:02}.{ms % 1000:03}"

out.parent.mkdir(parents=True, exist_ok=True)
out.with_suffix('.vtt').write_text("WEBVTT\n\n" + "".join(
    f"{stamp(start)} --> {stamp(end)}\n{caption}\n\n"
    for start, end, (caption, _, _) in zip(starts, starts[1:] + [elapsed], flat)
), encoding='utf-8')
# Put each sentence exactly where its caption appeared.
inputs = [part for i in range(len(flat)) for part in ('-i', str(tmp / f'{i}.wav'))]
mix = ''.join(f'[{i}]adelay={int(starts[i] * 1000)}:all=1[a{i}];' for i in range(len(flat)))
mix += ''.join(f'[a{i}]' for i in range(len(flat))) + f'amix=inputs={len(flat)}:normalize=0,apad=whole_dur={elapsed:.2f}[a]'
subprocess.run([ff, '-y', '-loglevel', 'error', *inputs, '-filter_complex', mix, '-map', '[a]', '-ar', '44100',
                str(tmp / 'all.wav')], check=True)
# One pixel per frame: the video starts on the first frame after the flash.
pixels = subprocess.run([ff, '-loglevel', 'error', '-i', raw, '-vf', 'fps=25,scale=1:1', '-pix_fmt', 'rgb24',
                         '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
flash = [i // 3 for i in range(0, len(pixels), 3) if pixels[i] > 200 and pixels[i + 1] < 60 and pixels[i + 2] > 200]
assert flash, 'the start marker is not in the recording'
skip = (flash[-1] + 1) / 25
out.parent.mkdir(parents=True, exist_ok=True)
subprocess.run([ff, '-y', '-loglevel', 'error', '-ss', f'{skip:.2f}', '-i', raw, '-i', str(tmp / 'all.wav'),
                '-t', f'{elapsed:.2f}', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', '25', '-c:a', 'aac', '-shortest',
                '-movflags', '+faststart', str(out)], check=True)
print('saved', out, out.stat().st_size, 'trimmed', round(skip, 2), 'length', round(elapsed, 1))
