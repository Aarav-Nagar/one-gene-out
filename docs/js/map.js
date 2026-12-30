// Draws the worm and its wiring on a canvas, and finds the neuron under a click.
//
// Coordinates are body coordinates in micrometres: u runs from nose to tail, v across the
// body (positive towards the back). The neuron positions come from the data. The outline,
// pharynx and gut are drawn by hand around them.

const INK = '#15252b', LOST = '#a61152', PART = '#915200', BORROW = '#115872';

// The height of the body's midline above zero, nose to tail. It follows the gentle bend of
// the model the positions come from.
const MIDLINE = [[-362, 57], [-312, 53], [-282, 47], [-252, 37], [-225, 22], [-180, -6], [-120, -30],
  [-65, -40], [0, -36], [80, -17], [170, 3], [250, 1], [330, -4], [390, -3], [440, 5], [480, 11]];
// Half the body's thickness.
const RADIUS = [[-362, 0.5], [-357, 7], [-345, 12.5], [-320, 18], [-285, 23], [-240, 28], [-180, 32],
  [-90, 35], [60, 36], [180, 34], [260, 29], [330, 21], [385, 13], [420, 8], [450, 3.5], [480, 0.4]];
const NOSE = -362, TAIL = 480;
export const HEAD = [-364, -192];
const WHOLE = [-368, 486];

/** Smooth curve through the points (monotone cubic, so it never overshoots). */
function smooth(points) {
  const n = points.length;
  const slope = i => (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]);
  const m = points.map((_, i) => {
    if (i === 0) return slope(0);
    if (i === n - 1) return slope(n - 2);
    const a = slope(i - 1), b = slope(i);
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  });
  return u => {
    if (u <= points[0][0]) return points[0][1];
    if (u >= points[n - 1][0]) return points[n - 1][1];
    let i = 0;
    while (u > points[i + 1][0]) i += 1;
    const h = points[i + 1][0] - points[i][0], t = (u - points[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * points[i][1] + (t3 - 2 * t2 + t) * h * m[i]
      + (-2 * t3 + 3 * t2) * points[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}
export const midline = smooth(MIDLINE);
export const radius = smooth(RADIUS);
// Half the thickness of the feeding pump, drawn by hand: two bulbs with a narrow neck between.
export const pharynx = smooth([[-360, 2], [-340, 6], [-318, 7], [-300, 13], [-286, 11], [-276, 5.5], [-266, 5], [-252, 13], [-240, 12], [-231, 4]]);

/** Body coordinates [u, v] for every neuron and muscle. */
export function bodyPositions(data) {
  const neurons = data.neurons.map(n => {
    const [u, z, side] = n.pos;
    const limit = 0.84 * radius(u);
    const v = z - midline(u) + side * 0.3;
    return [u, Math.max(-limit, Math.min(limit, v))];
  });
  const muscles = data.muscles.map(name => {
    const [, dv, lr, number] = name.match(/^([dv])BWM([LR])(\d+)$/);
    const u = -318 + (Number(number) - 1) * 28.5 + (lr === 'R' ? 10 : 0);
    const v = radius(u) * (lr === 'L' ? 0.93 : 0.8);
    return [u, dv === 'd' ? v : -v];
  });
  return neurons.concat(muscles);
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = t => 1 - (1 - t) ** 3;

export function createMap(canvas, data, { kind, onPick }) {
  const body = bodyPositions(data);
  const nN = data.neurons.length;
  const nodes = nN + data.muscles.length;
  const whole = kind === 'whole';
  const range = whole ? WHOLE : HEAD;
  const inRange = i => body[i][0] >= range[0] && body[i][0] <= range[1];
  let w = 0, h = 0, vertical = false, xy = [], paths = [], toScreen, outline, scales = [1, 1];

  function layout() {
    const box = canvas.getBoundingClientRect();
    if (!box.width) return 1;
    const width = box.width;
    // The whole worm is drawn to scale unless that would make it too thin to read.
    if (whole) canvas.style.height = `${Math.round(Math.max(112, width * 176 / (WHOLE[1] - WHOLE[0])))}px`;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    layerDpr = dpr;
    layoutVer++;
    bodyLayer = null;
    quietLayer = null;
    gapsLayer = null;
    w = width; h = canvas.getBoundingClientRect().height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
    vertical = !whole && h > w;  // on a phone the head is drawn nose up
    const long = vertical ? h : w, short = vertical ? w : h;
    const su = (long - (whole ? 4 : 0)) / (range[1] - range[0]);
    // Whole worm: the curved body spans -77 to +80. Head: straightened, filling the height.
    const sv = whole ? (short - 10) / 158 : (short - 24) / 64;
    scales = [su, sv];
    toScreen = (u, v) => {
      const a = (u - range[0]) * su;
      const b = whole ? short / 2 - (v + midline(u) - 1) * sv : short / 2 - v * sv;
      return vertical ? [w - b, a] : [a, b];
    };
    xy = body.map(([u, v]) => toScreen(u, v));
    if (!whole) spread(w < 500 ? 8.5 : 12.5);
    traceOutline();
    tracePaths();
    return sv / su;
  }

  // Push overlapping neuron dots apart, keeping each near its true place and inside the body.
  function spread(gap) {
    const ids = [];
    for (let i = 0; i < nN; i++) if (inRange(i)) ids.push(i);
    const home = xy.map(p => p.slice());
    const along = vertical ? 1 : 0, across = vertical ? 0 : 1;
    const centre = (vertical ? w : h) / 2;
    for (let pass = 0; pass < 90; pass++) {
      for (let a = 0; a < ids.length; a++) {
        for (let b = a + 1; b < ids.length; b++) {
          const p = xy[ids[a]], q = xy[ids[b]];
          let dx = q[0] - p[0], dy = q[1] - p[1];
          let d = Math.hypot(dx, dy);
          if (d >= gap) continue;
          if (d < 0.01) { dx = Math.cos(a + b); dy = Math.sin(a + b); d = 1; }
          const push = (gap - d) / d / 2;
          p[0] -= dx * push; p[1] -= dy * push; q[0] += dx * push; q[1] += dy * push;
        }
      }
      for (const i of ids) {
        xy[i][0] += (home[i][0] - xy[i][0]) * 0.015;
        xy[i][1] += (home[i][1] - xy[i][1]) * 0.015;
        const u = range[0] + xy[i][along] / scales[0];
        const limit = Math.max(3, radius(u) * scales[1] - 6);
        xy[i][across] = clamp(xy[i][across], centre - limit, centre + limit);
      }
    }
  }

  function traceOutline() {
    outline = new Path2D();
    const steps = 260;
    for (const side of [1, -1]) {
      for (let s = 0; s <= steps; s++) {
        const t = side > 0 ? s / steps : 1 - s / steps;
        const u = NOSE + (TAIL - NOSE) * t;
        const [x, y] = toScreen(u, side * radius(u));
        outline.lineTo(x, y);
      }
    }
    outline.closePath();
  }

  // Each connection runs along the body, bowing a little, so it stays inside the worm.
  function tracePaths() {
    paths = data.chem.map(([a, b]) => {
      if (a >= nodes || b >= nodes || a === b) return null;
      const [u1, v1] = body[a], [u2, v2] = body[b];
      const steps = clamp(Math.ceil(Math.abs(u2 - u1) / 45), 3, 14);
      const bend = (a < b ? 1 : -1) * Math.min(7, 2 + Math.abs(u2 - u1) * 0.03);
      const [x1, y1] = xy[a], [x2, y2] = xy[b], [hx1, hy1] = toScreen(u1, v1), [hx2, hy2] = toScreen(u2, v2);
      const points = [];
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, u = u1 + (u2 - u1) * t;
        const [x, y] = toScreen(u, v1 + (v2 - v1) * t + Math.sin(Math.PI * t) * bend);
        // Follow any nudge given to the end points.
        points.push([x + (x1 - hx1) * (1 - t) + (x2 - hx2) * t, y + (y1 - hy1) * (1 - t) + (y2 - hy2) * t]);
      }
      return points;
    });
  }

  function drawBody(ctx) {
    // Rich 3D cylindrical worm body with oblique lighting, specular spine sheen, and subsurface edge depth.
    ctx.save();
    ctx.shadowColor = 'rgba(21,37,43,.34)'; ctx.shadowBlur = whole ? 12 : 20; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = whole ? 6 : 10;
    const grad = vertical
      ? ctx.createLinearGradient(w * 0.2, 0, w * 0.85, 0)
      : ctx.createLinearGradient(0, h * 0.12, 0, h * 0.88);
    grad.addColorStop(0, '#fff9eb');
    grad.addColorStop(0.28, '#f0e5cb');
    grad.addColorStop(0.68, '#dccca9');
    grad.addColorStop(1, '#bfb08d');
    ctx.fillStyle = grad;
    ctx.fill(outline);
    ctx.restore();

    ctx.save();
    ctx.clip(outline);
    // Volumetric cylinder highlight & inner cuticle depth shadow.
    const rim = (dx, dy, color, width, blur) => {
      ctx.save(); ctx.translate(dx, dy);
      ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.strokeStyle = color; ctx.lineWidth = width;
      ctx.stroke(outline); ctx.restore();
    };
    const k = whole ? 0.55 : 1.15;
    rim(-5 * k, -6 * k, 'rgba(34,58,64,.30)', 11 * k, 14 * k);
    rim(3.5 * k, 4.5 * k, 'rgba(255,252,240,.96)', 7 * k, 9 * k);

    // Subtle longitudinal ridge sheen along the midline for 3D roundness.
    ctx.beginPath();
    for (let s = 0; s <= 120; s++) {
      const u = NOSE + (TAIL - NOSE) * (s / 120);
      const [px, py] = toScreen(u, radius(u) * 0.32);
      if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = 'rgba(255,253,245,.55)';
    ctx.lineWidth = whole ? 3.5 : 8;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Pharynx: 3D sculpted muscular feeding pump with two warm brass-toned bulbs and inner lumen line.
    const half = pharynx;
    ctx.beginPath();
    for (const side of [1, -1]) {
      for (let s = 0; s <= 90; s++) {
        const u = side > 0 ? -360 + s * 129 / 90 : -231 - s * 129 / 90;
        ctx.lineTo(...toScreen(u, side * half(u)));
      }
    }
    ctx.closePath();
    const phxGrad = vertical
      ? ctx.createLinearGradient(w * 0.3, 0, w * 0.7, 0)
      : ctx.createLinearGradient(0, h * 0.3, 0, h * 0.7);
    phxGrad.addColorStop(0, 'rgba(210,164,92,.28)');
    phxGrad.addColorStop(0.5, 'rgba(244,218,162,.34)');
    phxGrad.addColorStop(1, 'rgba(130,98,52,.28)');
    ctx.fillStyle = phxGrad; ctx.fill();
    ctx.strokeStyle = 'rgba(72,58,38,.45)'; ctx.lineWidth = 1.4; ctx.stroke();

    // Central pharyngeal lumen channel.
    ctx.beginPath();
    ctx.moveTo(...toScreen(-356, 0));
    ctx.lineTo(...toScreen(-233, 0));
    ctx.strokeStyle = 'rgba(128,88,40,.35)';
    ctx.lineWidth = whole ? 1 : 2.2;
    ctx.stroke();

    // Gut: textured granular interior shading behind the nerve ring.
    for (let i = 0; i < (whole ? 420 : 120); i++) {
      const u = -226 + (i * 0.6180339887 % 1) * 590;
      const v = ((i * 0.7548776662) % 1 - 0.5) * radius(u) * 0.92 - radius(u) * 0.08;
      ctx.fillStyle = i % 3 ? 'rgba(116,102,76,.16)' : 'rgba(255,248,230,.28)';
      ctx.beginPath(); ctx.arc(...toScreen(u, v), (whole ? 0.9 : 1.5) * (1 + (i % 3) * 0.35), 0, 7); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = '#253940'; ctx.lineWidth = whole ? 1.5 : 2; ctx.stroke(outline);
  }

  function strokePaths(ctx, ids, color, alpha, width, dash = []) {
    if (!ids.length || alpha <= 0) return;
    ctx.beginPath();
    for (const i of ids) {
      const p = paths[i];
      ctx.moveTo(p[0][0], p[0][1]);
      for (let s = 1; s < p.length; s++) ctx.lineTo(p[s][0], p[s][1]);
    }
    ctx.strokeStyle = color; ctx.globalAlpha = alpha; ctx.lineWidth = width; ctx.setLineDash(dash);
    ctx.stroke();
    ctx.globalAlpha = 1; ctx.setLineDash([]);
  }

  /** Point and direction a fraction f of the way along a connection. */
  function along(path, f) {
    const s = clamp(f, 0, 0.999) * (path.length - 1), i = Math.floor(s), t = s - i;
    const [x1, y1] = path[i], [x2, y2] = path[i + 1];
    const d = Math.hypot(x2 - x1, y2 - y1) || 1;
    return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, (x2 - x1) / d, (y2 - y1) / d];
  }

  // Signals glide along active nerves and burst with Strike-style ripples where synapses are silenced.
  function signals(ctx, ids, color, progress, clock, activeIds) {
    const count = whole ? 72 : (w < 500 ? 74 : 138);
    const step = Math.max(1, ids.length / count);
    const travel = ease(clamp(progress / 0.62, 0, 1));
    const stopped = clamp((progress - 0.55) / 0.15, 0, 1);
    for (let n = 0; n < ids.length; n += step) {
      const i = ids[Math.floor(n)];
      const stop = 0.28 + (i * 0.6180339887 % 1) * 0.5;
      const phase = ((clock * 0.55 + (i * 0.381966 % 1)) % 1);
      const pos = stopped < 1 ? stop * travel : stop * Math.min(1, phase * 1.45);
      const [x, y, dx, dy] = along(paths[i], pos);
      const [bx, by, bdx, bdy] = along(paths[i], stop);
      if (stopped < 1 || phase < 0.72) {
        const a = stopped < 1 ? 1 - stopped : Math.sin(clamp(phase / 0.72, 0, 1) * Math.PI) * 0.92;
        ctx.globalAlpha = a;
        ctx.fillStyle = stopped < 1 ? INK : '#ffd975';
        ctx.beginPath(); ctx.arc(x, y, whole ? 2.1 : 3.5, 0, 7); ctx.fill();
        ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.stroke();
      }
      if (stopped > 0) {
        const len = whole ? 2.4 : 4.6;
        ctx.globalAlpha = stopped * 0.92; ctx.strokeStyle = color; ctx.lineWidth = whole ? 1.2 : 2;
        ctx.beginPath(); ctx.moveTo(bx - bdy * len, by + bdx * len); ctx.lineTo(bx + bdy * len, by - bdx * len); ctx.stroke();
        if (phase > 0.65 && !whole) {
          const rp = (phase - 0.65) / 0.35;
          ctx.globalAlpha = (1 - rp) * 0.65;
          ctx.strokeStyle = color; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(bx, by, 3 + rp * 11, 0, 7); ctx.stroke();
        }
      }
    }
    // Live glowing neural impulses flowing continuously along intact pathways.
    if (activeIds?.length && !whole) {
      const aStep = Math.max(1, activeIds.length / 44);
      for (let n = 0; n < activeIds.length; n += aStep) {
        const i = activeIds[Math.floor(n)];
        const f = (clock * 0.38 + (i * 0.754877 % 1)) % 1;
        const [x, y] = along(paths[i], f);
        ctx.globalAlpha = Math.sin(f * Math.PI) * 0.62;
        ctx.fillStyle = '#e0a43b';
        ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  let layerDpr = 1, layoutVer = 0;
  let bodyLayer = null, quietLayer = null, gapsLayer = null, quietKey = '';
  let cachedEffects = null, cachedChem = null;

  function makeLayer(paint) {
    const c = document.createElement('canvas');
    c.width = canvas.width;
    c.height = canvas.height;
    const cctx = c.getContext('2d');
    cctx.setTransform(layerDpr, 0, 0, layerDpr, 0, 0);
    paint(cctx);
    return c;
  }

  /** state: {effects, selected, showGaps, progress (0..1 while connections go quiet), clock} */
  function draw(state) {
    const ctx = canvas.getContext('2d');
    if (!w || !state.effects.length) return;
    const { selected, showGaps, progress = 1, clock = 0 } = state;
    const { effects, links } = whole ? state.overlay : state.k;
    ctx.clearRect(0, 0, w, h);
    if (!bodyLayer) bodyLayer = makeLayer(drawBody);
    ctx.drawImage(bodyLayer, 0, 0, w, h);

    if (cachedEffects !== effects) {
      cachedEffects = effects;
      const groups = { quiet: [], lost: [], partial: [], borrows: [] };
      const hitMuscle = new Map();
      data.chem.forEach(([a, b], i) => {
        if (!paths[i]) return;
        const e = links[i];
        groups[e === 'none' ? 'quiet' : e].push(i);
        if (e !== 'none' && b >= nN && hitMuscle.get(b) !== 'lost') hitMuscle.set(b, e);
      });
      cachedChem = { groups, hitMuscle, knocked: groups.lost.length + groups.partial.length + groups.borrows.length };
      quietKey = '';
    }
    const { groups, hitMuscle, knocked } = cachedChem;
    const fade = selected == null ? 1 : 0.22;
    // Lines take on their new colour while the signals on them come to a stop.
    const turned = clamp((progress - 0.3) / 0.6, 0, 1);
    const weight = n => clamp((whole ? 90 : 210) / Math.max(1, n), whole ? 0.1 : 0.2, 0.8);
    ctx.save();
    ctx.clip(outline);
    const quiet = whole ? (knocked ? 0.022 : 0.05) : (knocked ? 0.035 : 0.09);
    const qKey = `${layoutVer}:${selected != null ? 1 : 0}:${quiet}`;
    if (!quietLayer || quietKey !== qKey) {
      quietKey = qKey;
      quietLayer = makeLayer(qctx => {
        qctx.save();
        qctx.clip(outline);
        strokePaths(qctx, groups.quiet, '#47666c', quiet * fade, 0.7);
        qctx.restore();
      });
    }
    ctx.drawImage(quietLayer, 0, 0, w, h);
    const styles = [['borrows', BORROW, [2, 3], 0.9, 0.4], ['partial', PART, [6, 4], 1.4, 0.9], ['lost', LOST, [], 1.6, 1]];
    for (const [name, color, dash, width, strength] of styles) {
      const ids = groups[name];
      if (!ids.length) continue;
      strokePaths(ctx, ids, '#2c5560', weight(knocked) * (1 - turned) * fade * 0.8, 1.1);
      strokePaths(ctx, ids, color, weight(knocked) * strength * turned * fade,
        (whole ? 0.55 : 1) * width, dash);
    }
    const main = groups.lost.length ? ['lost', LOST] : ['partial', PART];
    if (selected == null && (groups[main[0]].length || groups.quiet.length)) {
      signals(ctx, groups[main[0]], main[1], progress, clock, groups.quiet);
    }
    if (showGaps) {
      if (!gapsLayer) gapsLayer = makeLayer(gctx => { gctx.save(); gctx.clip(outline); gaps(gctx); gctx.restore(); });
      ctx.drawImage(gapsLayer, 0, 0, w, h);
    }
    ctx.restore();

    // Sculpted 3D muscle spindles along back and belly.
    const len = whole ? Math.max(4, 9 * scales[0]) : 17, thick = whole ? 2.6 : 6;
    const colors = { lost: LOST, partial: PART, borrows: BORROW };
    for (let i = nN; i < nodes; i++) {
      if (!inRange(i)) continue;
      const [x, y] = xy[i], hit = turned > 0.5 && hitMuscle.get(i);
      const rw = vertical ? thick : len, rh = vertical ? len : thick;
      ctx.fillStyle = hit ? colors[hit] : '#768981';
      ctx.strokeStyle = INK; ctx.lineWidth = whole ? 0.6 : 1;
      ctx.beginPath();
      ctx.roundRect(x - rw / 2, y - rh / 2, rw, rh, 2);
      ctx.fill();
      if (!whole) {
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,250,235,.4)';
        ctx.fillRect(x - rw / 2 + 1.5, y - rh / 2 + 1, rw - 3, 1.5);
      }
    }

    let partners = null;
    if (selected != null) {
      const mine = [];
      data.chem.forEach(([a, b], i) => { if (paths[i] && (a === selected || b === selected)) mine.push(i); });
      strokePaths(ctx, mine.filter(i => data.chem[i][0] === selected), INK, 0.85, whole ? 0.9 : 1.7);
      strokePaths(ctx, mine.filter(i => data.chem[i][0] !== selected), INK, 0.65, whole ? 0.8 : 1.3, [9, 3, 2, 3]);
      partners = new Set(mine.flatMap(i => [data.chem[i][0], data.chem[i][1]]));
    }

    const r = whole ? clamp(2.2 * scales[0], 1, 2.2) : (w < 500 ? 3 : 4.2);
    for (const pass of ['none', 'hit']) {
      for (let i = 0; i < nN; i++) {
        if (inRange(i) && (effects[i] === 'none') === (pass === 'none')) neuron(ctx, xy[i], effects[i], r, progress);
      }
    }

    if (selected != null && inRange(selected)) {
      const [x, y] = xy[selected];
      ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 7); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
    }
    if (!whole) {
      ctx.font = '700 12px Atkinson, sans-serif'; ctx.fillStyle = '#3b4c53'; ctx.textBaseline = 'alphabetic';
      // The head runs on into the body here, so the drawing fades out instead of stopping at a hard edge.
      const fade = vertical ? ctx.createLinearGradient(0, h - 64, 0, h) : ctx.createLinearGradient(w - 80, 0, w, 0);
      fade.addColorStop(0, 'rgb(255 253 248 / 0)'); fade.addColorStop(1, '#fffdf8');
      ctx.save(); ctx.fillStyle = fade; ctx.fillRect(0, 0, w, h); ctx.restore();
      if (vertical) { ctx.fillText('belly', 14, h - 14); ctx.fillText('back', w - 42, h - 14); ctx.fillText('nose ↑', 14, 24); }
      else { ctx.fillText('back', w - 44, 24); ctx.fillText('belly', w - 44, h - 14); ctx.fillText('← nose', 14, 24); }
      labels(ctx, effects, selected, partners);
    } else {
      // The part shown enlarged.
      const [x1] = toScreen(NOSE - 4, 0), [x2] = toScreen(HEAD[1], 0);
      const [, top] = toScreen(HEAD[1], radius(HEAD[1]) + 6);
      const [, high] = toScreen(NOSE, 26);
      const [, low] = toScreen(HEAD[1], -radius(HEAD[1]) - 6);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.setLineDash([4, 3]);
      ctx.strokeRect(x1, Math.min(top, high), x2 - x1, low - Math.min(top, high)); ctx.setLineDash([]);
    }
  }

  function gaps(ctx) {
    ctx.beginPath();
    for (const [a, b] of data.gap) {
      if (a >= nodes || b >= nodes || a === b) continue;
      ctx.moveTo(...xy[a]); ctx.lineTo(...xy[b]);
    }
    ctx.strokeStyle = '#1f3d46'; ctx.globalAlpha = whole ? 0.14 : 0.3; ctx.lineWidth = 0.9; ctx.stroke(); ctx.globalAlpha = 1;
  }

  function neuron(ctx, [x, y], effect, r, progress) {
    ctx.beginPath();
    if (effect === 'none') {
      ctx.arc(x, y, r * 0.85, 0, 7);
      ctx.fillStyle = '#40565d'; ctx.fill();
      if (!whole) {
        ctx.beginPath();
        ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.28, 0, 7);
        ctx.fillStyle = 'rgba(255,252,240,.55)'; ctx.fill();
      }
      return;
    }
    const color = { lost: LOST, partial: PART, borrows: BORROW }[effect];
    const pulse = 1 + 0.7 * Math.max(0, Math.sin(Math.PI * clamp(progress / 0.45, 0, 1)));
    const big = r * 1.48 * pulse;
    if (!whole) {
      ctx.beginPath(); ctx.arc(x, y + 1.5, big + 0.8, 0, 7);
      ctx.fillStyle = 'rgba(21,37,43,.28)'; ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x, y, big, 0, 7); ctx.fillStyle = '#fff9ec'; ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = whole ? 1.2 : 2.2;
    ctx.setLineDash(effect === 'borrows' ? [2.5, 2] : []); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath();
    if (effect === 'lost') { ctx.moveTo(x - big * 0.68, y + big * 0.68); ctx.lineTo(x + big * 0.68, y - big * 0.68); ctx.stroke(); }
    if (effect === 'partial') { ctx.arc(x, y, big, -Math.PI / 2, Math.PI / 2); ctx.fillStyle = color; ctx.fill(); }
    if (!whole) {
      ctx.beginPath(); ctx.arc(x - big * 0.35, y - big * 0.35, Math.max(1.2, big * 0.25), 0, 7);
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fill();
    }
  }

  function labels(ctx, effects, selected, partners) {
    const boxes = [];
    ctx.font = '700 12px Atkinson, sans-serif';
    ctx.textBaseline = 'middle';
    const place = (i, color) => {
      if (!inRange(i)) return;
      const text = data.neurons[i].name, width = ctx.measureText(text).width;
      const [x, y] = xy[i];
      for (const [dx, dy] of [[9, -10], [9, 10], [-width - 9, -10], [-width - 9, 10]]) {
        const box = [x + dx - 2, y + dy - 7, x + dx + width + 2, y + dy + 7];
        if (box[0] < 0 || box[2] > w || box[1] < 0 || box[3] > h) continue;
        if (boxes.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
        boxes.push(box);
        ctx.fillStyle = 'rgba(251,245,230,.95)';
        ctx.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
        ctx.fillStyle = color; ctx.fillText(text, x + dx, y + dy);
        return;
      }
    };
    if (selected != null) {
      place(selected, INK);
      for (const i of partners) if (i < nN && i !== selected && boxes.length < 26) place(i, INK);
    } else {
      const max = w < 500 ? 8 : 18;
      data.neurons.forEach((n, i) => {
        if (effects[i] === 'lost' && /L$|D$|^AVL|^RIS/.test(n.name) && boxes.length < max) place(i, '#8c0048');
      });
    }
  }

  function nearest(event) {
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left, y = event.clientY - box.top;
    let best = null, bestD = event.pointerType === 'touch' ? 18 : 12;
    for (let i = 0; i < nN; i++) {
      if (!inRange(i)) continue;
      const d = Math.hypot(xy[i][0] - x, xy[i][1] - y);
      if (d < bestD) { best = i; bestD = d; }
    }
    return best;
  }
  canvas.addEventListener('click', event => {
    const i = nearest(event);
    if (i != null) onPick(i);
  });

  return { draw, layout, position: i => xy[i] };
}
