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
        [("This is Elle. She stands in for a tiny real worm, C. elegans, with 302 mapped neurons.", "This is Elle. She stands in for a tiny real worm, C elegans, with three hundred and two mapped neurons.", None),
         ("Now switch off one gene: unc-25, which the worm needs to make GABA, a messenger.", "Now switch off one gene. Unc twenty five, which the worm needs to make gabba, a chemical messenger.", do.gene('unc-25'))],
        [("28 neurons lose their only known messenger.", None, None),
         ("Real mutants are shrinkers: back and belly muscles tighten at once. Elle acts it out.", "Real mutants are shrinkers. Back and belly muscles tighten at once. Elle acts it out.", None),
         ("325 of 4,879 chemical connections go quiet. That is 6.7 percent.", "Three hundred and twenty five of four thousand eight hundred and seventy nine chemical connections go quiet. That is six point seven percent.", do.scroll('#wiring')),
         ("Every pink cell has gone quiet. The neuron positions are real data.", None, None)],
        [("Here is the head, where most neurons are packed. Barred circles have lost their messenger.", None, do.scroll('#headFig')),
         ("Direct electrical links, called gap junctions, are not changed by this model.", None, do.check('#gaps')),
         ("Click a neuron to inspect it. RMED made GABA, so now it has no known messenger.", "Click a neuron to inspect it. R M E D made gabba, so now it has no known messenger.", do.pick('RMED'))],
        [("A second gene shows where the map falls short: tph-1, needed to make serotonin.", "A second gene shows where the map falls short. T P H one, needed to make serotonin.", do.gene('tph-1')),
         ("Only 21 wired connections go quiet. That is 0.4 percent.", "Only twenty one wired connections go quiet. That is zero point four percent.", do.scroll('#wiring')),
         ("Yet real mutants feed and lay eggs more slowly, and store much more fat.", None, None),
         ("Serotonin also drifts to cells with no synapse, and that route is not on this map.", None, None)],
        [("With tdc-1 off, the map predicts no quiet connection at all.", "With T D C one off, the map predicts no quiet connection at all.", do.gene('tdc-1')),
         ("But real mutants have trouble stopping their head swings when touched at the front.", None, None)],
        [("We asked one question and wrote the plan down before counting.", None, do.scroll('#analysis')),
         ("Does losing a messenger break more sensory-to-motor routes than losing random neurons of the same kind?", None, None),
         ("We compared each messenger with 10,000 random draws.", "We compared each messenger with ten thousand random draws.", do.scroll('#chart')),
         ("There is no clear evidence that any messenger breaks more.", None, None),
         ("Glutamate beats neurons picked from anywhere, but not neurons of its own kind.", None, None),
         ("It is not rock solid: acetylcholine clears the bar in 2 of 5 other checks.", "It is not rock solid. Acetylcholine clears the bar in two of five other checks.", None)],
        [("The limits matter. A wiring map is not activity.", None, do.heading('Limits')),
         ("It does not say whether a signal excites or inhibits, and some connections are estimates.", None, None),
         ("Signals that drift between cells are missing. This is a teaching model, not medicine.", None, None)],
        [("Wiring: Cook and others, 2019. Messengers: Wang and others, 2024. Positions: OpenWorm.", "The wiring is from Cook and others. The messengers are from Wang and others. The positions are from Open Worm.", do.heading('Data')),
         ("The wiring data belong to their authors. Our open licence covers only our code.", None, do.heading('Who the wiring data belong to')),
         ("Claude Code and OpenAI Codex wrote the code and text. Claude Code made this video.", None, do.top('unc-25')),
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
