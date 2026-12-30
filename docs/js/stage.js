// The first screen: Elle in a lit dish of agar, behind a box with one switch per gene.
// Elle is a cartoon, not data. Only unc-25 and tdc-1 act something out, because only
// those two behaviours can be shown honestly.
// The switches are ordinary radio buttons laid out by CSS; the 3D ones are drawn where they are.
import * as THREE from '../vendor/three.module.min.js';
import { bend, hasWebGL, LONG, makeSpine, NOSE, studio, TAIL, tube } from './bend.js';

const LINES = {
  none: ['happy', 'That’s me, all wired up. Switch off a gene.'],
  'unc-25': ['ouch', 'My back and belly tighten together. I shrink!'],
  'unc-47': ['worried', 'I still make GABA. I just can’t send it.'],
  'eat-4': ['sad', 'Weak nose touch, and I’m a bad eater.'],
  'cha-1': ['sad', 'I’m small, slow to grow and uncoordinated.'],
  'unc-17': ['sad', 'Lose this one completely and I don’t survive.'],
  'tph-1': ['sleepy', 'I eat slower, lay eggs slower and store fat.'],
  'cat-2': ['thinking', 'I may not slow down for food. Scientists disagree.'],
  'tdc-1': ['worried', 'Touch my front and my head keeps swinging.'],
  'tbh-1': ['thinking', 'A hunger signal in my SIA neurons can switch off.'],
};
const GUESS = ['thinking', 'How many connections go quiet? Guess.'];
// brow: height and tilt; lid: how open the eyes are; look: where the pupils point.
const MOODS = {
  happy: { mouth: 'smile', brow: [6, -0.1], lid: 1, look: [0.1, 0.05] },
  ouch: { mouth: 'grit', brow: [3, -0.46], lid: 0.7, look: [0, 0.1] },
  worried: { mouth: 'frown', brow: [6, -0.42], lid: 1, look: [0.25, 0.1] },
  sad: { mouth: 'frown', brow: [2, -0.5], lid: 0.78, look: [0.1, -0.4] },
  sleepy: { mouth: 'flat', brow: [-2, -0.08], lid: 0.5, look: [0.1, -0.3] },
  thinking: { mouth: 'small', brow: [9, 0.16], lid: 0.95, look: [0.45, 0.5] },
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const TALL = 500, HEAD_AT = 0.185, HEAD = 104, DISH = 390;

function picture(w, h, paint) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
let seed = 7;
const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function buildElle(scene, env) {
  const spine = makeSpine(1), body = new THREE.Group();
  body.rotation.x = Math.PI / 2;   // the bend lies in a plane, turned here to face the viewer
  scene.add(body);
  // A round head that runs straight into a plump body, then a tail that thins out.
  const half = u => {
    const t = (u - NOSE) / LONG, cap = 0.19;
    const wide = HEAD - 15 * smooth((t - 0.25) / 0.13) + 9 * smooth((t - 0.4) / 0.2) - 76 * smooth((t - 0.6) / 0.4);
    const ring = 1 - 0.028 * Math.exp(-(((t * 19) % 1 - 0.5) ** 2) / 0.01) * smooth((t - 0.34) / 0.06);
    const nose = t < cap ? Math.sqrt(Math.max(0, 1 - (1 - t / cap) ** 2)) : 1, tip = t > 0.95 ? Math.sqrt(Math.max(0, 1 - ((t - 0.95) / 0.05) ** 2)) : 1;
    return Math.max(0.05, wide * ring * nose * tip);
  };
  const skinned = { roughness: 0.36, clearcoat: 0.8, clearcoatRoughness: 0.2, sheen: 0.4, sheenColor: '#ffd0a0', envMapIntensity: 0.9 };
  const skin = new THREE.Mesh(tube(NOSE, TAIL, half, { rings: 230, sides: 56 }), bend(new THREE.MeshPhysicalMaterial({ name: 'elle', color: '#ff7a08', ...skinned }), spine.uniforms, shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      float girth = atan(vBody.y, vBody.z), along = (vBody.x + 362.0) / 842.0;
      float belly = smoothstep(0.92, 0.74, abs(girth)) * smoothstep(0.37, 0.4, along - 0.07 * girth * girth);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.66, 0.28), belly);`)
      // Light from the dish and the lamp behind soaks through her edges.
      .replace('#include <emissivemap_fragment>', `
      float edge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.6);
      totalEmissiveRadiance += diffuseColor.rgb * vec3(0.10, 0.04, 0.015) + vec3(1.0, 0.33, 0.07) * edge * 0.55;`);
  }));
  skin.castShadow = skin.receiveShadow = true; skin.frustumCulled = false;
  skin.customDepthMaterial = bend(new THREE.MeshDepthMaterial({ name: 'elle-depth', depthPacking: THREE.RGBADepthPacking }), spine.uniforms);
  body.add(skin);

  const face = new THREE.Group(); face.matrixAutoUpdate = false; body.add(face);
  const gloss = (color, more) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.18, clearcoat: 1, ...more });
  const ball = new THREE.SphereGeometry(1, 40, 28), dome = new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2);
  const ink = gloss('#1b1018'), white = gloss('#fffdf6', { roughness: 0.1, emissive: '#fff4e0', emissiveIntensity: 0.16 });
  const part = (geometry, material, at, size, parent = face) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(...at); if (size) m.scale.set(...size); parent.add(m); return m;
  };
  const shine = new THREE.MeshBasicMaterial({ color: '#ffffff' }), lidSkin = new THREE.MeshPhysicalMaterial({ color: '#ee6804', ...skinned, side: THREE.DoubleSide });
  const eyes = [-1, 1].map(side => {
    const eye = new THREE.Group(); eye.position.set(side * 31, 13, 70); eye.rotation.y = side * 0.2; face.add(eye);
    part(ball, white, [0, 0, 0], [29, 35, 22], eye);
    const iris = new THREE.Group(); eye.add(iris);
    part(ball, gloss('#0c8f97', { roughness: 0.3, emissive: '#0a5f6a', emissiveIntensity: 0.4 }), [0, 0, 0], [17, 19.5, 7], iris);
    part(ball, ink, [0, 0, 2.6], [10.5, 12.5, 6], iris);
    part(ball, shine, [-5.5, 7, 7], [4.6, 5, 2.4], iris); part(ball, shine, [5, -6, 7], [2, 2.2, 1.4], iris);
    // Real lids: a dome that slides down over the eye.
    const socket = new THREE.Group(); socket.scale.set(30.6, 36.8, 25.5); eye.add(socket);
    const lid = part(dome, lidSkin, [0, 0, 0], null, socket);
    const brow = part(new THREE.CapsuleGeometry(5, 27, 6, 16), gloss('#7d2f08', { roughness: 0.4 }), [side * 33, 58, 80]);
    return { side, iris, lid, brow };
  });
  for (const side of [-1, 1]) part(ball, gloss('#ff5a3c', { roughness: 0.7, clearcoat: 0.1 }), [side * 63, -25, 62], [14, 9.5, 2.6]).rotation.y = side * 0.8;
  const arc = (r, sweep, turn, y, thick = 4) => {
    const g = new THREE.TorusGeometry(r, thick, 12, 32, sweep); g.rotateZ(turn);
    const m = new THREE.Mesh(g, ink); m.position.set(0, y, 95); face.add(m); return m;
  };
  const mouths = { smile: new THREE.Group(), frown: arc(16, 1.9, 0.62, -54),
    flat: part(new THREE.CapsuleGeometry(3.6, 22, 6, 12).rotateZ(Math.PI / 2), ink, [0, -40, 95]),
    small: part(ball, ink, [4, -41, 93], [7.5, 9, 6]), grit: new THREE.Group() };
  const grin = new THREE.Shape(); grin.moveTo(-25, 0); grin.quadraticCurveTo(0, -7, 25, 0); grin.bezierCurveTo(21, -30, -21, -30, -25, 0);
  const cut = new THREE.ExtrudeGeometry(grin, { depth: 5, bevelSize: 2.5, bevelThickness: 2.5, bevelSegments: 4, curveSegments: 20 });
  part(cut, gloss('#4a0d16'), [0, -29, 82], null, mouths.smile); part(ball, gloss('#ff6b74', { roughness: 0.45 }), [0, -46, 89], [12, 6, 3.4], mouths.smile);
  mouths.grit.position.set(0, -42, 84);
  part(new THREE.CapsuleGeometry(12, 31, 10, 18).rotateZ(Math.PI / 2), ink, [0, 0, 0], [1, 1, 0.5], mouths.grit);
  part(new THREE.CapsuleGeometry(8.4, 31, 10, 18).rotateZ(Math.PI / 2), white, [0, 0, 3.4], [1, 1, 0.5], mouths.grit);
  part(new THREE.BoxGeometry(46, 1.7, 1), ink, [0, 0, 7.5], null, mouths.grit);
  for (const x of [-15, -5, 5, 15]) part(new THREE.BoxGeometry(1.5, 15.5, 1), ink, [x, 0, 7.4], null, mouths.grit);
  face.add(mouths.smile, mouths.grit);
  return { spine, body, face, half, eyes, mouths };
}

function buildDish(scene) {
  // Agar, lit from below. Worms leave wavy tracks in it, so it is covered in them.
  const agar = picture(1024, 1024, (g, n) => {
    const glow = g.createRadialGradient(n / 2, n * 0.52, 30, n / 2, n / 2, n / 2);
    glow.addColorStop(0, '#ffd98c'); glow.addColorStop(0.45, '#f2a63e'); glow.addColorStop(0.8, '#b8621a'); glow.addColorStop(1, '#6d300d');
    g.fillStyle = glow; g.fillRect(0, 0, n, n);
    g.filter = 'blur(14px)'; g.fillStyle = 'rgb(255 238 190 / .4)'; g.beginPath();
    for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, r = 215 + 22 * Math.sin(a * 3 + 1) + 14 * Math.sin(a * 5); g.lineTo(n * 0.5 + Math.cos(a) * r, n * 0.5 + Math.sin(a) * r); }
    g.fill(); g.filter = 'none';
    for (let k = 0; k < 24; k++) {
      let x = n * (0.14 + 0.72 * chance()), y = n * (0.14 + 0.72 * chance()), a = chance() * 6.3, turn = (chance() - 0.5) * 0.018;
      const wide = 5 + chance() * 3, steps = 90 + chance() * 150, path = new Path2D(); path.moveTo(x, y);
      for (let i = 0; i < steps; i++) { a += turn; const b = a + 0.85 * Math.sin(i * 0.23); x += Math.cos(b) * 3.4; y += Math.sin(b) * 3.4; path.lineTo(x, y); }
      g.lineCap = g.lineJoin = 'round';
      g.lineWidth = wide; g.strokeStyle = 'rgb(112 48 8 / .34)'; g.stroke(path);
      g.save(); g.translate(1.6, 2.2); g.lineWidth = wide * 0.45; g.strokeStyle = 'rgb(255 232 170 / .42)'; g.stroke(path); g.restore();
    }
  });
  const jelly = new THREE.Mesh(new THREE.CircleGeometry(DISH - 8, 96), new THREE.MeshPhysicalMaterial({ map: agar, emissiveMap: agar, emissive: '#ffffff', emissiveIntensity: 0.5, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.25 }));
  jelly.rotation.x = -Math.PI / 2; jelly.receiveShadow = true; scene.add(jelly);
  const side = new THREE.Mesh(new THREE.CylinderGeometry(DISH - 8, DISH - 14, 34, 96, 1, true), new THREE.MeshStandardMaterial({ color: '#c96a18', emissive: '#c25c10', emissiveIntensity: 0.75, roughness: 0.35 }));
  side.position.y = -17; scene.add(side);
  const glass = new THREE.MeshPhysicalMaterial({ color: '#d6f3f2', transparent: true, opacity: 0.16, roughness: 0.05, clearcoat: 1, envMapIntensity: 2.4, depthWrite: false, side: THREE.DoubleSide });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(DISH + 4, DISH, 92, 96, 1, true), glass); wall.position.y = 8; wall.renderOrder = 3; scene.add(wall);
  const lip = new THREE.MeshPhysicalMaterial({ color: '#e8ffff', transparent: true, opacity: 0.6, roughness: 0.06, clearcoat: 1, envMapIntensity: 2.6 });
  for (const [r, y, thick] of [[DISH + 4, 54, 4.5], [DISH, -38, 5.5]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, thick, 12, 128), lip); ring.rotation.x = Math.PI / 2; ring.position.y = y; ring.renderOrder = 4; scene.add(ring);
  }
  // The warm pool it throws on the bench.
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(DISH * 5.4, DISH * 5.4), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: picture(512, 512, (g, n) => {
    const s = g.createRadialGradient(n / 2, n / 2, n * 0.17, n / 2, n / 2, n / 2);
    s.addColorStop(0, 'rgb(255 150 50 / .8)'); s.addColorStop(0.12, 'rgb(214 104 26 / .42)'); s.addColorStop(0.45, 'rgb(110 52 20 / .16)'); s.addColorStop(1, 'rgb(40 20 10 / 0)');
    g.fillStyle = s; g.fillRect(0, 0, n, n);
  }) }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = -44; pool.renderOrder = -1; scene.add(pool);
  return { jelly, side, pool };
}

/** The switchbox. One unit is one CSS pixel at z = 0, so it lines up with the real radio buttons. */
function buildBox(env) {
  const scene = new THREE.Scene(); scene.environment = env;
  const camera = new THREE.PerspectiveCamera(30, 1, 10, 6000);
  const lamp = new THREE.DirectionalLight('#ffe3b8', 2.5); lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 1024); lamp.shadow.bias = -0.002; lamp.shadow.radius = 4;
  scene.add(lamp, lamp.target, new THREE.HemisphereLight('#a9dbe0', '#2a1608', 0.55));
  const grain = picture(1024, 256, (g, w, h) => {
    g.fillStyle = '#7a3a17'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      const y = chance() * h, sway = 3 + chance() * 6, at = chance() * 6;
      g.strokeStyle = chance() < 0.6 ? `rgb(48 18 5 / ${0.08 + chance() * 0.3})` : `rgb(196 112 52 / ${0.06 + chance() * 0.16})`;
      g.lineWidth = 0.6 + chance() * 1.8; g.beginPath();
      for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.006 + at) * sway);
      g.stroke();
    }
  });
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(1 / 900, 1 / 230);
  const pits = picture(256, 256, (g, n) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 900; i++) { const v = chance() < 0.5 ? 40 : 215; g.fillStyle = `rgb(${v} ${v} ${v} / .3)`; g.beginPath(); g.ellipse(chance() * n, chance() * n, 3 + chance() * 7, 3 + chance() * 6, chance() * 3, 0, 7); g.fill(); }
  });
  pits.wrapS = pits.wrapT = THREE.RepeatWrapping; pits.repeat.set(1 / 150, 1 / 150); pits.colorSpace = THREE.NoColorSpace;
  const wood = new THREE.MeshPhysicalMaterial({ map: grain, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.2 });
  const paint = new THREE.MeshPhysicalMaterial({ color: '#0d4a52', bumpMap: pits, bumpScale: 2.4, roughness: 0.36, metalness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.3 });
  const brass = new THREE.MeshStandardMaterial({ color: '#d99a3a', metalness: 1, roughness: 0.27 });
  const steel = new THREE.MeshStandardMaterial({ color: '#e9eef0', metalness: 1, roughness: 0.14 });
  const enamel = new THREE.MeshPhysicalMaterial({ color: '#fbf0d8', emissive: '#f3dcae', emissiveIntensity: 0.32, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 });
  const pressed = new THREE.MeshPhysicalMaterial({ color: '#ff5a9d', emissive: '#ff2f86', emissiveIntensity: 0.45, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 });
  const slab = (w, h, r, depth, material, edge = 3) => {
    const s = new THREE.Shape(), a = w / 2 - edge, b = h / 2 - edge; r = Math.min(r, a, b);
    s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2);
    s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5);
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelSize: edge, bevelThickness: edge, bevelSegments: 4, curveSegments: 10 }), material);
    m.castShadow = m.receiveShadow = true; return m;
  };
  const lathe = points => new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), 28);
  const bat = lathe([[0.1, 0], [0.105, 0.2], [0.13, 0.5], [0.185, 0.82], [0.2, 0.95], [0.18, 1.06], [0.11, 1.13], [0, 1.15]]);
  const collar = lathe([[0.34, 0], [0.34, 0.1], [0.3, 0.13], [0.24, 0.14], [0.24, 0.22], [0.13, 0.2], [0.1, 0.12]]);
  const nut = new THREE.CylinderGeometry(0.47, 0.5, 0.12, 6), bezel = new THREE.TorusGeometry(0.2, 0.05, 12, 32), bulb = new THREE.SphereGeometry(0.17, 24, 16), cap = lathe([[0.62, 0], [0.62, 0.26], [0.58, 0.36], [0.48, 0.41], [0.2, 0.37], [0, 0.36]]), well = lathe([[0.86, 0], [0.84, 0.12], [0.78, 0.17], [0.7, 0.13], [0.66, 0]]);
  const spill = picture(128, 128, (g, n) => { const s = g.createRadialGradient(n / 2, n / 2, 2, n / 2, n / 2, n / 2); s.addColorStop(0, 'rgb(255 255 255 / .8)'); s.addColorStop(0.3, 'rgb(255 255 255 / .25)'); s.addColorStop(1, 'rgb(255 255 255 / 0)'); g.fillStyle = s; g.fillRect(0, 0, n, n); });
  let root = null, keys = [], moving = true;
  function layout(w, h, panel, cells) {
    if (root) { scene.remove(root); root.traverse(o => { if (o.geometry && o.userData.own) o.geometry.dispose(); }); }
    root = new THREE.Group(); scene.add(root);
    const far = h / 2 / Math.tan(camera.fov * Math.PI / 360);
    camera.aspect = w / h; camera.position.set(0, 0, far); camera.updateProjectionMatrix();
    const X = x => x - w / 2, Y = y => h / 2 - y, cx = X(panel.x + panel.w / 2), cy = Y(panel.y + panel.h / 2);
    const own = m => { m.userData.own = true; root.add(m); return m; };
    own(slab(panel.w, panel.h, 16, 150, wood, 7)).position.set(cx, cy, -180);
    const lip = Math.min(12, panel.w * 0.024);
    own(slab(panel.w - lip * 2, panel.h - lip * 2, 9, 4, paint, 2)).position.set(cx, cy, -22);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const screw = new THREE.Mesh(new THREE.SphereGeometry(lip * 0.42, 16, 10), brass); screw.scale.z = 0.5; own(screw).position.set(cx + sx * (panel.w / 2 - lip * 1.9), cy + sy * (panel.h / 2 - lip * 1.9), -14);
    }
    const old = keys;
    keys = cells.map((cell, i) => {
      const x = X(cell.x + cell.w / 2), plateH = cell.plate.h, py = Y(cell.plate.y + plateH / 2), top = Y(cell.y), bottom = Y(cell.plate.y);
      const plate = own(slab(cell.w - 4, plateH, 6, 5, enamel, 2)); plate.receiveShadow = false; plate.position.set(x, py, -14);
      const room = top - bottom, size = Math.min(cell.w * 0.56, room * 0.41), y = bottom + room * (i ? 0.42 : 0.5), unit = new THREE.Group();
      unit.position.set(x, y, -14); unit.scale.setScalar(size); root.add(unit);
      const add = (g, m, at = [0, 0, 0], turn = true) => { const o = new THREE.Mesh(g, m); o.position.set(...at); if (turn) o.rotation.x = Math.PI / 2; o.castShadow = o.receiveShadow = true; unit.add(o); return o; };
      const key = { plate, up: old[i]?.up ?? 1 };
      if (i) {
        add(nut, brass, [0, 0, 0.05]); add(collar, steel, [0, 0, 0.1]);
        key.bat = new THREE.Group(); key.bat.position.z = 0.24; unit.add(key.bat);
        const stick = new THREE.Mesh(bat, steel); stick.castShadow = true; stick.rotation.x = Math.PI / 2; key.bat.add(stick);
        const lampY = (top - y - room * 0.13) / size;
        add(bezel, brass, [0, lampY, 0.04], false);
        key.light = new THREE.MeshPhysicalMaterial({ color: '#5a3208', roughness: 0.15, clearcoat: 1 });
        add(bulb, key.light, [0, lampY, 0.04], false).castShadow = false;
        key.halo = new THREE.MeshBasicMaterial({ map: spill, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
        const halo = add(new THREE.PlaneGeometry(1.7, 1.7), key.halo, [0, lampY, 0.23], false); halo.castShadow = halo.receiveShadow = false;
      } else {
        add(well, brass, [0, 0, 0.02]); key.cap = add(cap, new THREE.MeshPhysicalMaterial({ color: '#ffb21f', roughness: 0.25, clearcoat: 1, emissive: '#ff8a00', emissiveIntensity: 0.2 }), [0, 0, 0.05]);
      }
      return key;
    });
    lamp.position.set(cx - 420, cy + 620, 620); lamp.target.position.set(cx, cy, 0);
    Object.assign(lamp.shadow.camera, { left: -panel.w / 2 - 60, right: panel.w / 2 + 60, top: panel.h, bottom: -panel.h, near: 100, far: 2200 }); lamp.shadow.camera.updateProjectionMatrix();
    moving = true;
  }
  const gold = new THREE.Color('#ffb52e'), pink = new THREE.Color('#ff2f86'), mix = new THREE.Color();
  function pose(off, rate, flicker) {
    let any = moving; moving = false;
    keys.forEach((key, i) => {
      const want = i ? (off === i ? 0 : 1) : (off ? 1 : 0);
      if (Math.abs(want - key.up) > 0.002) { key.up += (want - key.up) * rate; any = true; } else key.up = want;
      key.plate.material = i && off === i ? pressed : enamel;
      if (key.cap) { key.cap.position.z = 0.05 - 0.2 * (1 - key.up); return; }
      key.bat.rotation.x = -(key.up * 2 - 1) * 0.82;
      mix.copy(pink).lerp(gold, key.up);
      key.light.emissive.copy(mix); key.light.emissiveIntensity = (off === i ? 2.2 : 1.35) * flicker;
      key.halo.color.copy(mix); key.halo.opacity = (off === i ? 0.95 : 0.42) * flicker;
    });
    return any;
  }
  return { scene, camera, layout, pose };
}

/** Takes over the first screen, or returns null when the browser has no WebGL. */
export function createStage(hero, genes) {
  if (!hasWebGL()) return null;
  const canvas = hero.querySelector('#elle'), says = hero.querySelector('.says'), space = hero.querySelector('.perch');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0, 0); renderer.autoClear = false;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  const env = studio(renderer, { room: '#10292e', boxes: [
    ['#ffe6bd', 9, [7, 9], [-10, 12, 9]], ['#3fd6e0', 5, [3, 16], [15, 5, -3]], ['#ff9a3c', 2.4, [16, 10], [0, -13, 4]], ['#fff6e6', 5, [10, 1.2], [3, 14, 12]]] });
  const scene = new THREE.Scene(); scene.environment = env;
  const camera = new THREE.PerspectiveCamera(26, 1, 100, 8000);
  const elle = buildElle(scene, env), dish = buildDish(scene), box = buildBox(env);
  const lamp = new THREE.DirectionalLight('#ffe2b4', 2.7); lamp.position.set(-420, 760, 560); lamp.castShadow = true;
  Object.assign(lamp.shadow.camera, { left: -430, right: 430, top: 460, bottom: -430, near: 50, far: 2200 });
  lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.radius = 6; lamp.shadow.bias = -0.002; lamp.shadow.normalBias = 2;
  const rim = new THREE.DirectionalLight('#35d6e6', 3.4); rim.position.set(560, 380, -520);
  const under = new THREE.HemisphereLight('#7fb6c0', '#ff8a24', 1.1);
  scene.add(lamp, rim, under);

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let mood = MOODS.happy, act = null, since = 0, poked = -9, off = 0, w = 0, h = 0, seen = true, last = 0, stale = true;
  let sharp = Math.min(1.5, window.devicePixelRatio || 1), slow = 0, stamp = 0, tired = false, skip = false, far = 1, side = 0;
  const now = { brow: [6, -0.1], lid: 1, look: [0, 0], lean: 0 }, aim = { x: 0, y: 0, on: 0 };
  const at = new THREE.Vector3(), basis = new THREE.Matrix4(), size3 = new THREE.Vector3(), head = { x: 0, y: 0, r: 1 };
  const resting = () => calm.matches || tired;
  const again = () => { if (resting()) draw(last); };

  function layout() {
    const r = hero.getBoundingClientRect(); w = r.width; h = r.height; stale = false;
    if (!w) return;
    renderer.setPixelRatio(sharp); renderer.setSize(w, h, false);
    const rect = e => { const b = e.getBoundingClientRect(); return { x: b.x - r.x, y: b.y - r.y, w: b.width, h: b.height }; };
    box.layout(w, h, rect(genes), [...genes.querySelectorAll('label')].map(l => ({ ...rect(l), plate: rect(l.querySelector('span')) })));
    // Fit Elle and her dish into the space the page leaves for them; the scene runs on past it.
    const s = rect(space), tan = Math.tan(camera.fov * Math.PI / 360);
    far = Math.max(650 / 2 / tan, 500 / 2 / tan / (s.w / s.h)); side = s.w / s.h < 1.15 ? 42 : 0;
    camera.aspect = s.w / s.h; camera.setViewOffset(s.w, s.h, -s.x, -s.y, w, h); camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(() => { stale = true; again(); }); ro.observe(hero); ro.observe(genes); ro.observe(space);
  new IntersectionObserver(entries => { seen = entries.at(-1).isIntersecting; again(); }).observe(hero);

  function draw(clock) {
    last = clock;
    const still = resting();
    if (!still && (skip = !skip)) return;   // half the frames are plenty for a cartoon
    if (!seen) { stamp = 0; return; }
    if (stale) layout();
    if (!w) return;
    const t = still ? 0 : clock, age = still ? 9 : clock - since, rate = still ? 1 : 0.18;
    const tight = act === 'unc-25' ? smooth((age - 0.35) / 0.35) * (still ? 1 : 0.86 + 0.14 * Math.cos(age * 2.4)) : 0;
    const swing = act === 'tdc-1' ? (still ? 0.42 : Math.sin(age * 4.4) * 0.5 * smooth(age / 0.5)) : 0;
    const sway = Math.sin(t * 1.5) * 0.035;
    elle.spine.pose(s => Math.PI / 2 + (0.2 + sway) * Math.sin(s * 6.4 - 0.4) * (1 - tight * 0.8)
      - 1.75 * smooth((s - 0.6) / 0.24) + 0.5 * smooth((s - 0.86) / 0.14) + (swing + now.lean) * Math.max(0, 1 - s / 0.5),
    TALL * (1.2 - 0.3 * tight) * (1 + 0.012 * Math.sin(t * 2.1)), s => 1 + tight * 0.2 * (1 - 0.5 * s));
    let low = -Infinity; const { points } = elle.spine;
    for (let i = 0; i < points.length; i++) { const p = points[i]; low = Math.max(low, p.y + elle.half(NOSE + LONG * i / (points.length - 1)) * p.w * Math.abs(Math.cos(p.z))); }
    elle.body.position.y = low - 3;
    // A little pop when her mood changes or somebody pokes her.
    const hit = Math.min(age, clock - poked), pop = still ? 1 : 1 - 0.2 * Math.exp(-hit * 7) * Math.cos(hit * 17);
    elle.body.scale.set(2 - pop, 1, pop);

    const n = Math.round(HEAD_AT * (points.length - 1)), a = points[n].z, fat = points[n].w * HEAD / 92;
    elle.spine.toWorld([NOSE + LONG * HEAD_AT, 0, 0], at);
    basis.set(Math.sin(a), -Math.cos(a), 0, at.x, 0, 0, 1, at.y, -Math.cos(a), -Math.sin(a), 0, at.z, 0, 0, 0, 1);
    elle.face.matrix.copy(basis).scale(size3.setScalar(fat)); elle.face.matrixWorldNeedsUpdate = true;
    const follow = still ? 0 : aim.on;
    const wantX = mood.look[0] * (1 - follow) + aim.x * follow, wantY = mood.look[1] * (1 - follow) + aim.y * follow;
    now.look[0] += (wantX - now.look[0]) * rate; now.look[1] += (wantY - now.look[1]) * rate;
    now.lean += (-(follow * aim.x) * 0.1 - now.lean) * rate * 0.4;
    now.lid += (mood.lid - now.lid) * rate;
    for (const k of [0, 1]) now.brow[k] += (mood.brow[k] - now.brow[k]) * rate;
    const beat = t % 3.7, blink = still ? 1 : 1 - Math.exp(-(((beat - 0.12) / 0.06) ** 2)), squint = clock - poked < 0.45 && !still ? 0.1 : 1;
    const open = now.lid * blink * squint;
    for (const { side, iris, lid, brow } of elle.eyes) {
      const x = now.look[0] * 10, y = now.look[1] * 12;
      iris.position.set(x, y, 17.5 * Math.sqrt(Math.max(0.2, 1 - (x / 29) ** 2 - (y / 35) ** 2))); iris.rotation.set(-y / 40, x / 32, 0);
      lid.rotation.x = 1.45 - 2.3 * open;
      brow.position.y = 55 + now.brow[0] - (1 - now.lid) * 12; brow.rotation.z = Math.PI / 2 + side * now.brow[1];
    }
    for (const [name, m] of Object.entries(elle.mouths)) m.visible = name === mood.mouth;

    // Cutting a gene makes the lights stutter for a moment.
    const flicker = still || age > 0.6 || !off ? 1 : 0.45 + 0.55 * Math.abs(Math.sin(age * 34) * Math.sin(age * 13));
    dish.jelly.material.emissiveIntensity = 0.5 * flicker; dish.side.material.emissiveIntensity = 0.75 * flicker; dish.pool.material.opacity = flicker; under.intensity = 1.1 * flicker;

    const mid = 224, turnX = still ? 0 : now.look[0] * 18;
    camera.position.set(side - far * 0.06 + turnX, mid + far * 0.25, far * 0.965); camera.lookAt(side, mid, 0);
    renderer.clear();
    renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera);
    renderer.clearDepth();
    renderer.shadowMap.needsUpdate = box.pose(off, still ? 1 : 0.34, flicker) || still; renderer.render(box.scene, box.camera);
    speak();
    if (still) return;
    const time = performance.now(), took = stamp ? time - stamp : 0; stamp = time;
    if (document.hidden) return;
    // Reduce detail after sustained misses. A quarter-second stall costs three frames.
    slow = took > 60 ? slow + (took > 280 ? 3 : 1) : Math.max(0, slow - 2);
    if (slow < 10) return;
    slow = 0;
    if (sharp <= 0.75) { tired = took > 180; if (tired) draw(clock); } else { sharp = took > 300 ? 0.75 : Math.max(0.75, sharp * 0.75); stale = true; }
  }
  // Her words sit beside her head, wherever the camera puts it.
  function speak() {
    elle.body.updateMatrixWorld(); at.applyMatrix4(elle.body.matrixWorld);
    const y = at.y; at.project(camera); head.x = (at.x + 1) / 2 * w; head.y = (1 - at.y) / 2 * h;
    size3.set(0, y + HEAD, 0).project(camera); head.r = Math.abs((1 - size3.y) / 2 * h - head.y);
    const left = Math.round(head.x + head.r * 1.32), wide = Math.min(270, w - left - 12);
    says.style.left = `${left}px`; says.style.maxWidth = `${wide}px`; says.style.top = `${Math.round(head.y - head.r * 0.35)}px`;
  }
  window.addEventListener('pointermove', event => {
    const r = hero.getBoundingClientRect(), x = event.clientX - r.x - head.x, y = event.clientY - r.y - head.y, d = Math.hypot(x, y) || 1, reach = Math.min(1, d / 260);
    aim.x = x / d * reach; aim.y = -y / d * reach; aim.on = 0.85;
  }, { passive: true });
  document.addEventListener('pointerleave', () => { aim.on = 0; });
  hero.addEventListener('pointerdown', event => {
    const r = hero.getBoundingClientRect(), x = event.clientX - r.x, y = event.clientY - r.y;
    if (!event.target.closest('label, button, a, input') && Math.abs(x - head.x) < head.r * 1.3 && y > head.y - head.r * 1.3 && y < head.y + head.r * 3.6) poked = last;
  });

  let was = null;
  return {
    draw, resting, rest() { tired = true; },
    show(gene, guessing, clock) {
      const key = `${gene}${guessing}`;
      if (key === was) return;
      was = key;
      const [name, line] = guessing ? GUESS : LINES[gene];
      says.textContent = line;
      says.style.animation = 'none'; void says.offsetWidth; says.style.animation = '';
      mood = MOODS[name]; act = guessing || gene === 'none' ? null : gene; since = clock;
      off = [...genes.querySelectorAll('input')].findIndex(i => i.value === gene);
    },
  };
}
