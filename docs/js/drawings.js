// Simple drawings of two published behaviours. They are illustrations, not data or
// recordings, and each says so. Genes whose behaviour can't be drawn honestly have none.

const INK = '#15252b', MARK = '#a61152';

/** A tapered worm along a wavy midline, head at the left. swing bends only the head. */
function worm(x, y, length, thick, waves, amp, swing = 0) {
  const top = [], bottom = [];
  for (let s = 0; s <= 60; s++) {
    const t = s / 60;
    const head = Math.max(0, 1 - t / 0.28) ** 2;
    const mid = y + Math.sin(t * Math.PI * 2 * waves) * amp + head * swing;
    const half = thick / 2 * (t < 0.09 ? Math.sqrt(Math.max(0.03, 1 - (1 - t / 0.09) ** 2)) : 1) * (t > 0.6 ? Math.max(0.05, 1 - ((t - 0.6) / 0.4) ** 1.4) : 1);
    top.push(`${(x + t * length).toFixed(1)} ${(mid - half).toFixed(1)}`);
    bottom.unshift(`${(x + t * length).toFixed(1)} ${(mid + half).toFixed(1)}`);
  }
  return `M${top.join('L')}L${bottom.join('L')}Z`;
}

const DEFS = `<defs><linearGradient id="worm3d" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fff8e6"/><stop offset="35%" stop-color="#e4d8bd"/><stop offset="100%" stop-color="#b9aa87"/></linearGradient></defs>`;
const body = d => `<path d="${d}" fill="url(#worm3d)" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`;
const ghost = d => `<path d="${d}" fill="none" stroke="${MARK}" stroke-width="1.2" stroke-dasharray="3 2.5"/>`;
const text = (x, y, words, extra = '') => `<text x="${x}" y="${y}" font-size="12" fill="${INK}" ${extra}>${words}</text>`;
const arrow = (d, color = INK) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;

const DRAWINGS = {
  'unc-25': {
    label: 'Two drawn worms. The normal one is long. The unc-25 mutant is shorter and thicker because muscles on both sides have tightened.',
    caption: 'Drawing, not data: an unc-25 mutant shortens as both sides tighten.',
    svg: [
      text(2, 26, 'normal'), body(worm(84, 22, 244, 17, 1.25, 8)),
      text(2, 77, 'unc-25', 'font-style="italic"'), body(worm(124, 73, 160, 25, 0.75, 2.5)),
      arrow('M90 73h24m-7-6 7 6-7 6'), arrow('M322 73h-28m7-6-7 6 7 6'),
    ].join(''),
  },
  'tdc-1': {
    label: 'Two drawn worms touched near the head. The normal one holds its head still. The tdc-1 mutant keeps swinging its head.',
    caption: 'Drawing, not data: touched near the front, a normal worm holds its head still; tdc-1 mutants have trouble doing this.',
    svg: [
      text(2, 28, 'normal'), body(worm(92, 24, 190, 16, 1.25, 6)),
      arrow('M112 3v12m-4-4 4 4 4-4'),
      text(2, 82, 'tdc-1', 'font-style="italic"'),
      ghost(worm(92, 76, 190, 16, 1.25, 6, -15)), ghost(worm(92, 76, 190, 16, 1.25, 6, 15)), body(worm(92, 76, 190, 16, 1.25, 6)),
      arrow('M112 52v10m-4-4 4 4 4-4'),
      arrow('M84 62q-13 14 0 28m-7-3 7 3 1-8M77 65l7-3 1 8', MARK),
    ].join(''),
  },
};

export function drawing(gene) {
  const d = DRAWINGS[gene];
  if (!d) return null;
  const figure = document.createElement('figure');
  figure.className = 'drawing';
  figure.innerHTML = `<svg viewBox="0 0 332 100" role="img" aria-label="${d.label}">${DEFS}${d.svg}</svg><figcaption>${d.caption}</figcaption>`;
  return figure;
}
