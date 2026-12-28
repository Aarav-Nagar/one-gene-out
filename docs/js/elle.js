// Elle, the cartoon worm who says what each mutant is like. She is a character, not data.
// Only unc-25 and tdc-1 act something out, because only those behaviours can be shown honestly.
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
  happy: { mouth: 'smile', brow: [6, -0.1], lid: 1, look: [0.15, 0.05] },
  ouch: { mouth: 'grit', brow: [-3, 0.5], lid: 0.62, look: [0, -0.1] },
  worried: { mouth: 'frown', brow: [6, -0.42], lid: 1.05, look: [0.3, 0.1] },
  sad: { mouth: 'frown', brow: [2, -0.5], lid: 0.8, look: [0.1, -0.45] },
  sleepy: { mouth: 'flat', brow: [0, -0.08], lid: 0.42, look: [0.1, -0.3] },
  thinking: { mouth: 'small', brow: [9, 0.16], lid: 1, look: [0.5, 0.55] },
};
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const TALL = 470, HEAD_AT = 0.2;

function build(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  // Drawn on the card's own mint, which keeps her outline clean.
  renderer.setClearColor('#c9ece3');
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.environment = studio(renderer, { room: '#6f8f90', boxes: [
    ['#fffaf0', 7, [9, 9], [-9, 12, 11]], ['#d8f6ff', 3, [4, 14], [15, 4, 5]], ['#ffd9a8', 2, [12, 4], [0, -12, 8]]] });
  const camera = new THREE.PerspectiveCamera(24, 1, 100, 4000);
  const spine = makeSpine(1), body = new THREE.Group();
  body.rotation.x = Math.PI / 2;   // the bend lies in a plane, turned here to face the viewer
  scene.add(body);

  // A round head, a soft neck and a tail that thins out, with shallow rings all the way down.
  const half = u => {
    const t = (u - NOSE) / LONG, cap = 0.17;
    const wide = 92 - 26 * smooth((t - 0.24) / 0.16) + 10 * smooth((t - 0.42) / 0.2) - 62 * smooth((t - 0.62) / 0.38);
    const ring = 1 - 0.035 * Math.exp(-(((t * 17) % 1 - 0.5) ** 2) / 0.012) * smooth((t - 0.32) / 0.06);
    const nose = t < cap ? Math.sqrt(Math.max(0, 1 - (1 - t / cap) ** 2)) : 1, tip = t > 0.95 ? Math.sqrt(Math.max(0, 1 - ((t - 0.95) / 0.05) ** 2)) : 1;
    return Math.max(0.05, wide * ring * nose * tip);
  };
  const shape = tube(NOSE, TAIL, half, { rings: 230, sides: 48 });
  const skin = new THREE.Mesh(shape, bend(new THREE.MeshPhysicalMaterial({
    name: 'elle', color: '#ff8c0a', roughness: 0.38, clearcoat: 0.75, clearcoatRoughness: 0.22, sheen: 0.4, sheenColor: '#ffd0a0', envMapIntensity: 0.75,
  }), spine.uniforms, shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      float girth = atan(vBody.y, vBody.z), along = (vBody.x + 362.0) / 842.0;
      float belly = smoothstep(0.9, 0.76, abs(girth)) * smoothstep(0.36, 0.385, along - 0.07 * girth * girth);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.72, 0.36), belly);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.12, 0.05, 0.02);');
  }));
  skin.castShadow = skin.receiveShadow = true; skin.frustumCulled = false;
  skin.customDepthMaterial = bend(new THREE.MeshDepthMaterial({ name: 'elle-depth', depthPacking: THREE.RGBADepthPacking }), spine.uniforms);
  body.add(skin);

  // The face rides on the head.
  const face = new THREE.Group(); face.matrixAutoUpdate = false; body.add(face);
  const gloss = (color, more) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.18, clearcoat: 1, envMapIntensity: 0.7, ...more });
  const ball = new THREE.SphereGeometry(1, 32, 24), ink = gloss('#1d1420');
  const part = (geometry, material, at, size, parent = face) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(...at); if (size) m.scale.set(...size); parent.add(m); return m;
  };
  const eyes = [-1, 1].map(side => {
    const eye = new THREE.Group(); eye.position.set(side * 33, 12, 70); eye.rotation.y = side * 0.24; face.add(eye);
    part(ball, gloss('#ffffff', { roughness: 0.12 }), [0, 0, 0], [26, 31, 20], eye);
    const pupil = part(ball, ink, [0, 0, 14], [13, 16, 8.5], eye);
    part(ball, new THREE.MeshBasicMaterial({ color: '#ffffff' }), [-0.36, 0.42, 0.8], [0.27, 0.25, 0.2], pupil);
    const brow = part(new THREE.CapsuleGeometry(4.2, 24, 6, 14), gloss('#a3480e'), [side * 33, 54, 84]);
    return { side, eye, pupil, brow };
  });
  for (const side of [-1, 1]) part(ball, gloss('#ff7a4d', { roughness: 0.6, clearcoat: 0.2 }), [side * 62, -24, 66], [13, 9, 6]).rotation.y = side * 0.8;
  const arc = (r, sweep, turn, y, thick = 3.6) => {
    const g = new THREE.TorusGeometry(r, thick, 12, 32, sweep); g.rotateZ(turn);
    const m = new THREE.Mesh(g, ink); m.position.set(0, y, 91); face.add(m); return m;
  };
  const mouths = {
    smile: arc(19, 2.3, Math.PI + 0.42, -23), frown: arc(16, 1.9, 0.62, -51),
    flat: part(new THREE.CapsuleGeometry(3.4, 20, 6, 12).rotateZ(Math.PI / 2), ink, [0, -36, 91]),
    small: part(ball, ink, [4, -37, 89], [7, 8, 6]), grit: new THREE.Group(),
  };
  face.add(mouths.grit); mouths.grit.position.set(0, -38, 90);
  part(new THREE.CapsuleGeometry(10, 28, 8, 16).rotateZ(Math.PI / 2), ink, [0, 0, 0], [1, 1, 0.5], mouths.grit);
  for (const x of [-15, -5, 5, 15]) part(new THREE.BoxGeometry(8.4, 12, 4), gloss('#ffffff'), [x, 0, 4], null, mouths.grit);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2400, 1400), new THREE.ShadowMaterial({ color: '#0b4a4a', opacity: 0.34 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const lamp = new THREE.DirectionalLight('#fff2dc', 2.6); lamp.position.set(-260, 620, 420); lamp.castShadow = true;
  Object.assign(lamp.shadow.camera, { left: -340, right: 340, top: 340, bottom: -340, near: 50, far: 1500 });
  lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.radius = 6; lamp.shadow.bias = -0.002; lamp.shadow.normalBias = 2;
  scene.add(lamp, new THREE.HemisphereLight('#ffffff', '#ffd9a8', 0.75));

  let mood = MOODS.happy, act = null, since = 0, w = 0, h = 0, seen = true;
  const now = { brow: [6, -0.1], lid: 1, look: [0, 0] }, at = new THREE.Vector3(), basis = new THREE.Matrix4();
  // With reduced motion there is one draw, often before the figure is on the page. Draw again when it is.
  let last = null, skip = false;
  const again = () => { if (last) draw(...last); };
  new IntersectionObserver(entries => { seen = entries.at(-1).isIntersecting; again(); }).observe(canvas);
  new ResizeObserver(again).observe(canvas);
  function size() {
    const box = canvas.getBoundingClientRect();
    if (Math.abs(box.width - w) < 1 && Math.abs(box.height - h) < 1) return;
    w = box.width; h = box.height;
    if (!w) return;
    renderer.setPixelRatio(2); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  function draw(clock, still) {
    last = [clock, still];
    if (!still && (skip = !skip)) return;   // half the frames are plenty for a cartoon
    if (!seen || !canvas.isConnected) return;
    size();
    if (!w) return;
    const age = still ? 9 : clock - since, rate = still ? 1 : 0.16, t = still ? 0 : clock;
    const tight = act === 'unc-25' ? smooth((age - 0.35) / 0.35) * (still ? 1 : 0.86 + 0.14 * Math.cos(age * 2.4)) : 0;
    const swing = act === 'tdc-1' ? (still ? 0.42 : Math.sin(age * 4.4) * 0.5 * smooth(age / 0.5)) : 0;
    const sway = Math.sin(t * 1.5) * 0.035;
    // She stands up from a tail that rests along the floor.
    spine.pose(s => Math.PI / 2 + (0.2 + sway) * Math.sin(s * 6.4 - 0.4) * (1 - tight * 0.8)
      - 1.75 * smooth((s - 0.62) / 0.24) + 0.5 * smooth((s - 0.86) / 0.14) + swing * Math.max(0, 1 - s / 0.5),
    TALL * (1.2 - 0.34 * tight) * (1 + 0.012 * Math.sin(t * 2.1)), s => 1 + tight * 0.24 * (1 - 0.5 * s));
    let low = -Infinity;
    for (let i = 0; i < spine.points.length; i++) { const p = spine.points[i], u = NOSE + LONG * i / (spine.points.length - 1); low = Math.max(low, p.y + half(u) * p.w * Math.abs(Math.cos(p.z))); }
    body.position.y = low;
    // A little pop when her mood changes.
    const pop = still ? 1 : 1 - 0.22 * Math.exp(-age * 7) * Math.cos(age * 17);
    body.scale.set(2 - pop, 1, pop);

    const n = Math.round(HEAD_AT * (spine.points.length - 1)), a = spine.points[n].z, fat = spine.points[n].w;
    spine.toWorld([NOSE + LONG * HEAD_AT, 0, 0], at);
    basis.set(Math.sin(a), -Math.cos(a), 0, at.x, 0, 0, 1, at.y, -Math.cos(a), -Math.sin(a), 0, at.z, 0, 0, 0, 1);
    face.matrix.copy(basis).scale(new THREE.Vector3(fat, fat, fat)); face.matrixWorldNeedsUpdate = true;
    now.lid += (mood.lid - now.lid) * rate;
    for (const k of [0, 1]) { now.brow[k] += (mood.brow[k] - now.brow[k]) * rate; now.look[k] += (mood.look[k] - now.look[k]) * rate; }
    const beat = t % 3.7, blink = still ? 1 : 1 - 0.92 * Math.exp(-(((beat - 0.12) / 0.055) ** 2));
    for (const { side, eye, pupil, brow } of eyes) {
      eye.scale.y = Math.max(0.07, now.lid * blink);
      pupil.position.set(now.look[0] * 9, now.look[1] * 11, 14 - Math.hypot(...now.look) * 1.6);
      brow.position.y = 49 + now.brow[0] - (1 - now.lid) * 14; brow.rotation.z = Math.PI / 2 + side * now.brow[1];
    }
    for (const [name, m] of Object.entries(mouths)) m.visible = name === mood.mouth;

    const middle = 222, far = Math.max(530 / 2 / Math.tan(camera.fov * Math.PI / 360), 330 / 2 / Math.tan(camera.fov * Math.PI / 360) / camera.aspect);
    camera.position.set(-far * 0.2, middle + far * 0.15, far * 0.97); camera.lookAt(16, middle, 0);
    renderer.render(scene, camera);
  }
  return { draw, feel(name, gene, clock) { mood = MOODS[name]; act = gene; since = clock; } };
}

/** The card with Elle and her speech bubble, or null when the browser has no WebGL. */
export function createElle() {
  if (!hasWebGL()) return null;
  const figure = document.createElement('figure');
  figure.className = 'drawing elle';
  figure.innerHTML = '<canvas role="img" aria-label="Elle, a cartoon worm"></canvas><div><p class="says"></p><figcaption>Elle is a cartoon, not data. Real worms have no eyes.</figcaption></div>';
  const model = build(figure.querySelector('canvas')), says = figure.querySelector('.says');
  let was = null;
  return {
    figure,
    show(gene, guessing, clock) {
      const key = `${gene}${guessing}`;
      if (key === was) return;
      was = key;
      const [mood, line] = guessing ? GUESS : LINES[gene];
      says.textContent = line;
      says.style.animation = 'none'; void says.offsetWidth; says.style.animation = '';
      model.feel(mood, guessing ? null : gene, clock);
    },
    draw: model.draw,
  };
}
