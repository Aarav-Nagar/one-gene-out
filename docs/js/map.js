// Draws the worm and its wiring on a canvas, and finds the neuron under a click.

const INK = '#14242b', LOST = '#970d54', PART = '#744600', BORROW = '#12536d';

// The model's body bends up and down. These points trace its midline (head to tail,
// micrometres) so that it can be drawn straight; the second list is the body radius.
const MIDLINE = [[-290, 47], [-273, 46], [-230, 30], [-150, -5], [-68, -40], [40, -25], [190, 20], [300, 16], [380, 12], [425, 8]];
const RADIUS = [[-298, 3], [-290, 12], [-273, 19], [-230, 29], [-150, 33], [-68, 35], [190, 33], [300, 25], [380, 14], [425, 6], [440, 1]];
const HEAD = [-294, -196];
const WHOLE = [-302, 444];

function lerp(points, u) {
  if (u <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [u1, v1] = points[i], [u0, v0] = points[i - 1];
    if (u <= u1) return v0 + (v1 - v0) * (u - u0) / (u1 - u0);
  }
  return points[points.length - 1][1];
}

/** Body coordinates [along, across] for every neuron and muscle; across > 0 is dorsal. */
export function bodyPositions(data) {
  const neurons = data.neurons.map(n => {
    const [along, z, side] = n.pos;
    const r = lerp(RADIUS, along);
    const across = z - lerp(MIDLINE, along) + side * 0.3;
    return [along, Math.max(-0.88 * r, Math.min(0.88 * r, across))];
  });
  const muscles = data.muscles.map(name => {
    const [, dv, lr, number] = name.match(/^([dv])BWM([LR])(\d+)$/);
    const along = -262 + (Number(number) - 1) * 27 + (lr === 'R' ? 9 : 0);
    const r = lerp(RADIUS, along) * (lr === 'L' ? 0.96 : 0.86);
    return [along, dv === 'd' ? r : -r];
  });
  return neurons.concat(muscles);
}

export function createMap(canvas, data, { kind, onPick }) {
  const body = bodyPositions(data);
  const nN = data.neurons.length;
  const range = kind === 'head' ? HEAD : WHOLE;
  const inRange = i => body[i][0] >= range[0] && body[i][0] <= range[1];
  let w = 0, h = 0, vertical = false, xy = [], toScreen;

  function layout() {
    const box = canvas.getBoundingClientRect();
    if (!box.width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = box.width; h = box.height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
    vertical = kind === 'head' && h > w;  // on a phone the head is drawn nose up
    const long = vertical ? h : w, short = vertical ? w : h;
    const su = (long - 16) / (range[1] - range[0]);
    const sv = (short - 20) / 72;
    toScreen = (u, v) => {
      const a = 8 + (u - range[0]) * su;
      const b = short / 2 - v * sv;
      return vertical ? [w - b, a] : [a, b];
    };
    xy = body.map(([u, v]) => toScreen(u, v));
    spread(kind === 'head' ? (w < 500 ? 8 : 12) : 0);
  }

  // Push overlapping neuron dots apart, keeping each near its true place.
  function spread(gap) {
    if (!gap) return;
    const ids = [];
    for (let i = 0; i < nN; i++) if (inRange(i)) ids.push(i);
    const home = xy.map(p => p.slice());
    for (let pass = 0; pass < 60; pass++) {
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
        xy[i][0] = Math.max(6, Math.min(w - 6, xy[i][0] + (home[i][0] - xy[i][0]) * 0.02));
        xy[i][1] = Math.max(6, Math.min(h - 6, xy[i][1] + (home[i][1] - xy[i][1]) * 0.02));
      }
    }
  }

  function outline(ctx) {
    ctx.beginPath();
    const steps = 80, u0 = RADIUS[0][0], u1 = RADIUS[RADIUS.length - 1][0];
    for (let side = 1; side >= -1; side -= 2) {
      for (let s = 0; s <= steps; s++) {
        const u = side > 0 ? u0 + (u1 - u0) * s / steps : u1 - (u1 - u0) * s / steps;
        const [x, y] = toScreen(u, side * (lerp(RADIUS, u) + 1.5));
        ctx.lineTo(x, y);
      }
    }
    ctx.closePath();
  }

  function line(ctx, a, b) {
    const [x1, y1] = xy[a], [x2, y2] = xy[b];
    ctx.moveTo(x1, y1);
    // A gentle bow toward the midline separates connections that run along the body.
    const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
    const bend = a < b ? 0.09 : -0.09;
    ctx.quadraticCurveTo(mx - (y2 - y1) * bend, my + (x2 - x1) * bend, x2, y2);
  }

  /** state: {effects, selected, showGaps, progress (0..1 while connections go quiet)} */
  function draw(state) {
    const ctx = canvas.getContext('2d');
    if (!w || !state.effects.length) return;
    const { effects, selected, showGaps, progress = 1 } = state;
    ctx.clearRect(0, 0, w, h);

    // Body, lit from the upper left like a DIC image.
    ctx.save();
    ctx.shadowColor = 'rgba(20,36,43,.38)'; ctx.shadowBlur = 8; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 5;
    outline(ctx); ctx.fillStyle = '#e3e9e7'; ctx.fill();
    ctx.shadowColor = 'rgba(255,255,255,.95)'; ctx.shadowOffsetX = -3; ctx.shadowOffsetY = -3;
    ctx.fill();
    ctx.restore();

    const small = kind === 'whole';
    const nodes = nN + data.muscles.length;
    const groups = { quiet: [], lost: [], partial: [], borrows: [] };
    for (const [a, b] of data.chem) {
      if (b >= nodes || a >= nodes || a === b) continue;
      const e = a < nN ? effects[a] : 'none';
      groups[e === 'none' ? 'quiet' : e].push([a, b]);
    }
    const stroke = (edges, color, alpha, width, dash = []) => {
      ctx.beginPath();
      for (const [a, b] of edges) line(ctx, a, b);
      ctx.strokeStyle = color; ctx.globalAlpha = alpha; ctx.lineWidth = width; ctx.setLineDash(dash);
      ctx.stroke();
    };
    const fade = selected == null ? 1 : 0.25;
    stroke(groups.quiet, '#3d5960', (small ? 0.035 : 0.06) * fade, 0.7);
    const weight = n => Math.max(small ? 0.07 : 0.13, Math.min(0.75, (small ? 45 : 130) / Math.max(1, n)));
    const hitCount = groups.lost.length + groups.partial.length + groups.borrows.length;
    const styles = { lost: [LOST, [], 1.3], partial: [PART, [6, 4], 1.2], borrows: [BORROW, [2, 3], 0.9] };
    for (const [name, [color, dash, width]] of Object.entries(styles)) {
      if (!groups[name].length) continue;
      // While going quiet, a connection is drawn in full ink and drains into its new style.
      if (progress < 1) stroke(groups[name], INK, weight(hitCount) * (1 - progress), 1.6);
      stroke(groups[name], color, weight(hitCount) * progress * fade * (name === 'borrows' ? 0.55 : 1), small ? 0.8 : width, dash);
    }
    if (progress < 1) {
      ctx.globalAlpha = 1 - progress; ctx.setLineDash([]); ctx.fillStyle = INK;
      for (const list of [groups.lost, groups.partial, groups.borrows]) {
        const step = Math.max(1, Math.floor(list.length / 160));
        for (let i = 0; i < list.length; i += step) {
          const [a, b] = list[i];
          const t = progress * (1 - progress * 0.3);
          ctx.beginPath();
          ctx.arc(xy[a][0] + (xy[b][0] - xy[a][0]) * t, xy[a][1] + (xy[b][1] - xy[a][1]) * t, 2.6 * (1 - progress) + 0.6, 0, 7);
          ctx.fill();
        }
      }
    }
    if (showGaps) {
      stroke(data.gap.filter(([a, b]) => a < nodes && b < nodes && a !== b), '#1f3d46', small ? 0.14 : 0.3, 0.9);
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1;

    // Muscles: small bars along the back (top) and belly (bottom).
    const hitMuscle = new Map();
    for (const list of ['borrows', 'partial', 'lost']) for (const [, b] of groups[list]) if (b >= nN) hitMuscle.set(b, list);
    const len = small ? 6 : 15, thick = small ? 2.5 : 5;
    for (let i = nN; i < nodes; i++) {
      const [x, y] = xy[i], hit = hitMuscle.get(i);
      ctx.fillStyle = hit ? styles[hit][0] : '#7f9290';
      if (vertical) ctx.fillRect(x - thick / 2, y - len / 2, thick, len);
      else ctx.fillRect(x - len / 2, y - thick / 2, len, thick);
    }

    let partners = null;
    if (selected != null) {
      const mine = data.chem.filter(([a, b]) => (a === selected || b === selected) && a < nodes && b < nodes);
      stroke(mine.filter(([a]) => a === selected), INK, 0.85, small ? 0.9 : 1.6);
      stroke(mine.filter(([a]) => a !== selected), INK, 0.7, small ? 0.8 : 1.3, [9, 3, 2, 3]);
      ctx.setLineDash([]); ctx.globalAlpha = 1;
      partners = new Set(mine.flatMap(([a, b]) => [a, b]));
    }

    const r = small ? 1.6 : (w < 500 ? 3 : 4);
    for (let i = 0; i < nN; i++) neuron(ctx, xy[i], effects[i], r, small, progress);

    if (selected != null) {
      const [x, y] = xy[selected];
      ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 7); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
    }
    if (kind === 'head') {
      ctx.font = '700 12px Atkinson, sans-serif'; ctx.fillStyle = '#43535a'; ctx.textBaseline = 'alphabetic';
      if (vertical) { ctx.fillText('belly', 8, h - 8); ctx.fillText('back', w - 38, h - 8); ctx.fillText('nose ↑', 8, 16); }
      else { ctx.fillText('back', w - 38, 16); ctx.fillText('belly', w - 38, h - 8); ctx.fillText('← nose', 8, 16); }
      labels(ctx, effects, selected, partners);
    }
    if (kind === 'whole') {
      const [x1, y1] = toScreen(HEAD[0], 37), [x2, y2] = toScreen(HEAD[1], -37);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]);
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1); ctx.setLineDash([]);
    }
  }

  function neuron(ctx, [x, y], effect, r, small, progress) {
    ctx.globalAlpha = 1;
    ctx.beginPath();
    if (effect === 'none') {
      ctx.arc(x, y, r * 0.8, 0, 7); ctx.fillStyle = '#4d6269'; ctx.fill();
      return;
    }
    const color = { lost: LOST, partial: PART, borrows: BORROW }[effect];
    const big = r * (small ? 1.5 : 1.35) * (1 + 0.6 * (1 - progress));
    ctx.arc(x, y, big, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = small ? 1.3 : 2;
    ctx.setLineDash(effect === 'borrows' ? [2.5, 2] : []); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath();
    if (effect === 'lost') { ctx.moveTo(x - big * 0.7, y + big * 0.7); ctx.lineTo(x + big * 0.7, y - big * 0.7); ctx.stroke(); }
    if (effect === 'partial') { ctx.arc(x, y, big, -Math.PI / 2, Math.PI / 2); ctx.fillStyle = color; ctx.fill(); }
  }

  function labels(ctx, effects, selected, partners) {
    const boxes = [];
    ctx.font = '700 12px Atkinson, sans-serif';
    ctx.textBaseline = 'middle';
    const place = (i, color) => {
      if (!inRange(i)) return;
      const text = data.neurons[i].name, width = ctx.measureText(text).width;
      const [x, y] = xy[i];
      for (const [dx, dy] of [[8, -9], [8, 9], [-width - 8, -9], [-width - 8, 9]]) {
        const box = [x + dx - 2, y + dy - 7, x + dx + width + 2, y + dy + 7];
        if (box[0] < 0 || box[2] > w || box[1] < 0 || box[3] > h) continue;
        if (boxes.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
        boxes.push(box);
        ctx.fillStyle = 'rgba(238,242,240,.92)';
        ctx.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
        ctx.fillStyle = color; ctx.fillText(text, x + dx, y + dy);
        return;
      }
    };
    if (selected != null) {
      place(selected, INK);
      for (const i of partners) if (i < nN && i !== selected && boxes.length < 26) place(i, INK);
    } else {
      const max = w < 500 ? 8 : 22;
      data.neurons.forEach((n, i) => {
        if (effects[i] === 'lost' && /L$|D$|^AVL|^RIS/.test(n.name) && boxes.length < max) place(i, LOST);
      });
    }
  }

  function nearest(event) {
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left, y = event.clientY - box.top;
    let best = null, bestD = event.pointerType === 'touch' ? 18 : 12;
    for (let i = 0; i < nN; i++) {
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
