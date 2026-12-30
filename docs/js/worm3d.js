// The whole worm as a solid body you can turn. Neurons sit where the data puts them, on
// all three axes. The skin, organs, crawling and colors are drawn around them.
import * as THREE from '../vendor/three.module.min.js';
import { bend, blobs, GLSL, hasWebGL, LONG, makeSpine, NOSE, studio, TAIL, tube } from './bend.js';
import { midline, pharynx, radius } from './map.js';

const THICK = 1.15;
const GOLD = '#ffc65c', LOST = '#ff2f8e', PART = '#ff9436', BORROW = '#5cc8f2', WHITE = '#ffffff';
const CODE = { none: 0, lost: 1, partial: 2, borrows: 3 };
// Glows, but settles on its own color where many lines cross instead of burning to white.
const GLOW = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

export function createWorm3D(canvas, data, { onPick }) {
  if (!hasWebGL()) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#062a33');
  scene.environment = studio(renderer, { room: '#0b2a31', boxes: [
    ['#fff4dc', 9, [14, 5], [-4, 14, -8]], ['#bfeaff', 5, [4, 14], [16, 7, 4]], ['#ffb27a', 3.2, [10, 3], [-14, 4, 9]]] });
  const camera = new THREE.PerspectiveCamera(26, 2, 10, 6000);

  const spine = makeSpine(THICK, t => (radius(NOSE + LONG * t) - 36) * THICK * 0.8), { uniforms } = spine;
  const clock = { value: 0 }, turned = { value: 1 }, travel = { value: 1 }, drift = { value: 0 }, focus = { value: 0 };
  const nN = data.neurons.length, nodes = nN + data.muscles.length;

  // Neurons at their measured places, held just inside the skin.
  const cells = data.neurons.map(n => {
    const [u, z, side] = n.pos, limit = 0.84 * radius(u);
    let v = z - midline(u), s = side;
    const d = Math.hypot(v, s);
    if (d > limit) { v *= limit / d; s *= limit / d; }
    return [u, v, s];
  });
  // Body-wall muscles: four strips along the body, placed by rule.
  const strips = data.muscles.map(name => {
    const [, dv, lr, number] = name.match(/^([dv])BWM([LR])(\d+)$/);
    const u = -318 + (Number(number) - 1) * 28.5 + (lr === 'R' ? 10 : 0);
    const a = (dv === 'd' ? 1 : -1) * 0.72, r = Math.min(radius(u - 13), radius(u + 13)) * 0.88;
    const v = Math.cos(a) * r * (dv === 'd' ? 1 : -1), s = Math.abs(Math.sin(a)) * r * (lr === 'L' ? 1 : -1);
    return { at: [u, v, s], size: [15, Math.max(0.8, r * 0.07), Math.max(1.6, r * 0.24)], roll: Math.atan2(s, v) };
  });
  const place = cells.concat(strips.map(m => m.at));

  const add = (geometry, material, order = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; mesh.renderOrder = order; scene.add(mesh);
    return mesh;
  };

  // Skin: thin and wet, clear when you look straight through it and milky at the edges.
  const skinShape = tube(NOSE, TAIL, radius, { rings: 260, sides: 48 });
  const skin = (name, side, inside) => bend(new THREE.MeshPhysicalMaterial({
    name, side, transparent: true, depthWrite: false, color: inside ? '#5f8f8c' : '#d9f0e4', roughness: 0.3,
    clearcoat: inside ? 0 : 1, clearcoatRoughness: 0.16, envMapIntensity: inside ? 0.4 : 1.15,
  }), uniforms, shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float girth = atan(vBody.z, vBody.y);
        float ring = sin(vBody.x * 1.15) * 0.5 + 0.5;
        float ridge = exp(-pow((abs(abs(girth) - 1.5708) - 0.07) / 0.028, 2.0));   // the alae, ridges along each side
        float detail = 1.0 - smoothstep(0.35, 1.6, fwidth(vBody.x * 1.15));
        normal = normalize(normal + vec3(dFdx(ring), dFdy(ring), 0.0) * 0.2 * detail + vec3(dFdx(ridge), dFdy(ridge), 0.0) * 0.35);`)
      .replace('#include <opaque_fragment>', `
        float facing = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
        float rim = pow(1.0 - facing, 2.1);
        float shine = max(0.0, max(reflectedLight.directSpecular.g, reflectedLight.indirectSpecular.g));
        outgoingLight += ${inside ? 'vec3(0.02, 0.09, 0.09)' : 'mix(vec3(1.0, 0.86, 0.62), vec3(0.7, 1.0, 0.95), facing) * rim * 0.85'};
        diffuseColor.a = ${inside ? '0.3 + 0.3 * rim' : 'clamp(0.13 + 0.7 * rim + shine * 0.95 + ridge * 0.05, 0.0, 0.96)'};
        #include <opaque_fragment>`);
  });
  add(skinShape, skin('skin-inside', THREE.BackSide, true), 1);
  add(skinShape, skin('skin', THREE.FrontSide, false), 9);
  // The skin is clear, so its shadow comes from an unseen solid copy.
  const caster = add(skinShape, bend(new THREE.MeshBasicMaterial({ name: 'caster', colorWrite: false, depthWrite: false }), uniforms));
  caster.castShadow = true;
  caster.customDepthMaterial = bend(new THREE.MeshDepthMaterial({ name: 'depth', depthPacking: THREE.RGBADepthPacking }), uniforms);

  // Organs, drawn by hand in muted bone and olive so magenta stays reserved for neurons.
  const flesh = (name, color, opacity, pattern) => bend(new THREE.MeshPhysicalMaterial({
    name, color, transparent: true, opacity, depthWrite: false, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.4, envMapIntensity: 0.8,
  }), uniforms, shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      ${pattern}`).replace('void main() {', `
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
      float grain(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main() {`);
  });
  add(tube(-359, -231, pharynx, { rings: 120, sides: 30 }), flesh('pharynx', '#b9a98a', 0.42, `
      float stripe = sin(atan(vBody.z, vBody.y) * 14.0) * 0.5 + 0.5;
      diffuseColor.rgb *= 0.74 + 0.34 * stripe;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.16, 0.1), smoothstep(5.0, 1.0, abs(vBody.x + 249.0)) * 0.7);`), 2);
  const gutHalf = u => radius(u) * (0.47 + 0.045 * Math.sin(u * 0.07) + 0.02 * Math.sin(u * 0.17)) * smooth((u + 231) / 14) * smooth((392 - u) / 40) + 0.3;
  add(tube(-230, 392, gutHalf, { rings: 220, sides: 28, middle: u => [radius(u) * 0.16 * Math.sin(u * 0.018), radius(u) * 0.1 * Math.sin(u * 0.011 + 1)] }), flesh('gut', '#7f8a63', 0.42, `
      float lumps = grain(vBody * 0.32), fine = grain(vBody * 1.1);
      diffuseColor.rgb *= 0.45 + 0.75 * lumps + 0.4 * fine * fine;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.2, 0.06), smoothstep(0.62, 0.8, grain(vBody * 0.55 + 7.0)) * 0.6);`), 2);
  const eggs = [-28, 8, 45, 83, 120].map((u, i) => ({ at: [u, -radius(u) * 0.42, (i % 2 ? 1 : -1) * 5], size: [16, 11, 11], roll: 0 }));
  add(blobs(eggs, 14), flesh('eggs', '#dfe3cf', 0.45, 'diffuseColor.rgb *= 0.72 + 0.5 * grain(vBody * 0.45);'), 3);

  // Muscles.
  const strap = blobs(strips, 8), strapId = strap.userData.id;
  const strapColor = new THREE.Float32BufferAttribute(new Float32Array(strapId.length * 3), 3);
  strap.setAttribute('color', strapColor);
  add(strap, bend(new THREE.MeshPhysicalMaterial({ name: 'muscle', vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false, roughness: 0.4, clearcoat: 0.6 }), uniforms), 4);

  // Neurons.
  const ball = new THREE.SphereGeometry(1, 18, 12), cellShape = new THREE.InstancedBufferGeometry();
  cellShape.index = ball.index; cellShape.setAttribute('position', ball.attributes.position); cellShape.setAttribute('normal', ball.attributes.normal);
  cellShape.instanceCount = nN;
  const at = new THREE.InstancedBufferAttribute(new Float32Array(cells.flat()), 3);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(nN * 4), 4);   // color, size
  const off = new THREE.InstancedBufferAttribute(new Float32Array(nN), 1);       // 1 when the cell has gone quiet
  cellShape.setAttribute('iAt', at); cellShape.setAttribute('iTint', tint); cellShape.setAttribute('iOff', off);
  const color = c => ({ value: new THREE.Color().setStyle(c, THREE.LinearSRGBColorSpace) });
  const cellSkin = new THREE.MeshPhysicalMaterial({ name: 'cells', roughness: 0.25, clearcoat: 1 });
  cellSkin.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms, { uTurned: turned, uGold: color(GOLD) });
    shader.vertexShader = GLSL + 'attribute vec3 iAt; attribute vec4 iTint; attribute float iOff; varying vec3 vTint; varying float vOff;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', 'vTint = iTint.rgb; vOff = iOff; vec3 transformed = toWorld(iAt) + position * iTint.w;');
    shader.fragmentShader = 'varying vec3 vTint; varying float vOff; uniform float uTurned; uniform vec3 uGold;\n' + shader.fragmentShader
      // A working cell is lit from inside. A quiet one loses its light and turns a flat, solid color.
      .replace('#include <color_fragment>', `float quiet = vOff * uTurned; vec3 lit = mix(vTint, uGold, vOff * (1.0 - uTurned));
        diffuseColor.rgb = mix(lit, vTint * 0.75, quiet);`)
      .replace('#include <emissivemap_fragment>', `float edge = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 1.6);
        totalEmissiveRadiance += mix(lit * 0.72, vTint * (0.38 + edge), quiet);`);
  };
  add(cellShape, cellSkin);
  const haloShape = new THREE.BufferGeometry();
  haloShape.setAttribute('position', new THREE.Float32BufferAttribute(cells.flat(), 3));
  const haloTint = new THREE.Float32BufferAttribute(new Float32Array(nN * 4), 4);
  const haloOff = new THREE.Float32BufferAttribute(new Float32Array(nN), 1);
  haloShape.setAttribute('aTint', haloTint); haloShape.setAttribute('aOff', haloOff);
  const pixels = { value: 1 };
  const halos = new THREE.Points(haloShape, new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uPixels: pixels, uClock: clock, uTurned: turned }, transparent: true, depthWrite: false, ...GLOW,
    vertexShader: `${GLSL} attribute vec4 aTint; attribute float aOff; varying vec4 vTint; uniform float uPixels, uTurned, uClock;
      void main() { vTint = aTint; vTint.a *= (1.0 - aOff * uTurned) * (0.85 + 0.15 * sin(uClock * 2.6 + position.x * 0.05)); vec4 m = modelViewMatrix * vec4(toWorld(position), 1.0); gl_Position = projectionMatrix * m; gl_PointSize = 34.0 * uPixels / -m.z; }`,
    fragmentShader: `varying vec4 vTint; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = vTint.a * pow(max(0.0, 1.0 - d), 2.4); gl_FragColor = vec4(vTint.rgb * a, a * 0.7); }`,
  }));
  halos.frustumCulled = false; halos.renderOrder = 7; scene.add(halos);

  // Connections: soft fibres that face the viewer, with signals running along them.
  const fibre = { position: [], aDir: [], aEdge: [], aSide: [], index: [], edges: [] };
  data.chem.forEach(([a, b], e) => {
    if (a >= nodes || b >= nodes || a === b) return;
    const p = place[a], q = place[b], du = Math.abs(q[0] - p[0]);
    const steps = clamp(Math.ceil(du / 60) + 2, 3, 10), seed = e * 0.6180339887 % 1;
    const bow = Math.min(6, 1.5 + du * 0.03), swing = seed * 6.283, line = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, k = Math.sin(Math.PI * t) * bow, u = p[0] + (q[0] - p[0]) * t;
      let v = p[1] + (q[1] - p[1]) * t + Math.cos(swing) * k, w = p[2] + (q[2] - p[2]) * t + Math.sin(swing) * k;
      const d = Math.hypot(v, w), limit = radius(u) * 0.9;
      if (d > limit) { v *= limit / d; w *= limit / d; }
      line.push([u, v, w]);
    }
    const length = Math.hypot(...q.map((x, k) => x - p[k])), base = fibre.position.length / 3;
    line.forEach((c, s) => {
      const n = line[Math.min(steps, s + 1)], o = line[Math.max(0, s - 1)];
      for (const side of [-1, 1]) {
        fibre.position.push(...c); fibre.aDir.push(n[0] - o[0], n[1] - o[1], n[2] - o[2]);
        fibre.aSide.push(side, s / steps, seed, Math.max(length, 1)); fibre.edges.push(e);
      }
      if (s < steps) { const k = base + s * 2; fibre.index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    });
  });
  const threads = new THREE.BufferGeometry();
  threads.setAttribute('position', new THREE.Float32BufferAttribute(fibre.position, 3));
  threads.setAttribute('aDir', new THREE.Float32BufferAttribute(fibre.aDir, 3));
  threads.setAttribute('aSide', new THREE.Float32BufferAttribute(fibre.aSide, 4));
  const kind = new THREE.Float32BufferAttribute(new Float32Array(fibre.edges.length), 1);
  threads.setAttribute('aKind', kind);
  threads.setIndex(fibre.index);
  const strength = { value: 0.16 }, hush = { value: 0.05 };
  add(threads, new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uClock: clock, uTurned: turned, uTravel: travel, uFocus: focus, uStrength: strength, uHush: hush,
      cGold: color(GOLD), cLost: color(LOST), cPart: color(PART), cBorrow: color(BORROW), cWhite: color(WHITE) },
    transparent: true, depthWrite: false, ...GLOW, side: THREE.DoubleSide,
    vertexShader: `${GLSL} attribute vec3 aDir; attribute vec4 aSide; attribute float aKind; varying vec4 vSide; varying float vKind; uniform float uFocus;
      void main() {
        vSide = aSide; vKind = aKind;
        vec4 m = modelViewMatrix * vec4(toWorld(position), 1.0);
        vec3 d = (modelViewMatrix * vec4(turn(aDir, position.x), 0.0)).xyz;
        vec2 across = length(d.xy) > 0.001 ? normalize(vec2(-d.y, d.x)) : vec2(0.0, 1.0);
        float w = aKind < 0.5 ? 0.75 : aKind > 3.5 ? 1.7 : 1.25;
        m.xy += across * aSide.x * w;
        gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: `varying vec4 vSide; varying float vKind;
      uniform float uClock, uTurned, uTravel, uFocus, uStrength, uHush; uniform vec3 cGold, cLost, cPart, cBorrow, cWhite;
      void main() {
        float soft = 1.0 - vSide.x * vSide.x, f = vSide.y, seed = vSide.z, len = vSide.w;
        float run = fract(uClock * 0.32 + seed * 7.0), d = (f - run) * len;
        float spark = exp(-d * d / 30.0) * step(0.82, fract(seed * 13.7));
        vec3 c; float a;
        if (vKind > 3.5) {
          c = vKind > 4.5 ? cBorrow : cWhite; float p = exp(-pow((f - fract(uClock * 0.5)) * len / 9.0, 2.0)); a = 0.5 + p;
        } else if (vKind < 0.5) {
          c = cGold; a = uHush + spark * 0.8 * (1.0 - uFocus);
        } else {
          vec3 own = vKind < 1.5 ? cLost : vKind < 2.5 ? cPart : cBorrow;
          c = mix(cGold, own, uTurned);
          float stop = 0.25 + 0.5 * fract(seed * 5.3), q = (f - stop * uTravel) * len;
          float last = exp(-q * q / 34.0) * (1.0 - uTurned);
          a = uStrength * (vKind > 2.5 ? 0.45 : 1.0) * (vKind < 1.5 ? 0.9 : 0.86 + 0.14 * sin(uClock * 2.0 + seed * 40.0)) + last;
          if (vKind > 1.5) a *= 0.55 + 0.45 * step(0.4, fract(f * len / 9.0));   // dashes, so color is not the only cue
        }
        if (uFocus > 0.5 && vKind < 3.5) a *= 0.16;
        a = clamp(a, 0.0, 1.0) * soft;
        gl_FragColor = vec4(c * a, a * 0.92);
      }`,
  }), 6);

  // The agar plate the worm lies on.
  const plate = new THREE.MeshPhysicalMaterial({ name: 'plate', color: '#0a4450', roughness: 0.85, specularIntensity: 0.35, envMapIntensity: 0.12 });
  plate.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 vAt;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position.xy;');
    shader.uniforms.uDrift = drift;
    shader.fragmentShader = `varying vec2 vAt; uniform float uDrift;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
      ` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec2 spot = vAt - vec2(uDrift, 0.0);
        float lawn = n2(spot * 0.009) * 0.55 + n2(spot * 0.031) * 0.3 + n2(spot * 0.11) * 0.15;
        diffuseColor.rgb *= 0.84 + 0.28 * smoothstep(0.2, 0.85, lawn);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 wet = vAt - vec2(uDrift, 0.0);
        float bump = n2(wet * 0.016) * 7.0 + n2(wet * 0.06) * 0.8;
        normal = normalize(normal + vec3(dFdx(bump), dFdy(bump), 0.0) * 0.4);`)
      .replace('#include <opaque_fragment>', `float pool = length(vAt * vec2(0.62, 1.25));   // lit from under the dish, as on a microscope
        outgoingLight = outgoingLight * mix(1.0, 0.16, smoothstep(120.0, 620.0, pool)) + vec3(0.02, 0.1, 0.1) * exp(-pool * pool / 52000.0);
        #include <opaque_fragment>`);
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4200, 4200), plate);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -36 * THICK - 1; ground.receiveShadow = true;
  scene.add(ground);

  // The groove a crawling worm leaves in the agar behind it.
  const TRACK = 90, groove = new THREE.BufferGeometry();
  const rut = new THREE.Float32BufferAttribute(new Float32Array((TRACK + 1) * 6), 3), edge = [], links = [];
  for (let i = 0; i <= TRACK; i++) { edge.push(-1, i / TRACK, 1, i / TRACK); if (i < TRACK) { const k = i * 2; links.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  groove.setAttribute('position', rut); groove.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 2)); groove.setIndex(links);
  const rutShown = { value: 1 };
  const track = new THREE.Mesh(groove, new THREE.ShaderMaterial({ uniforms: { uShown: rutShown }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute vec2 aEdge; varying vec2 vEdge; void main() { vEdge = aEdge; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vEdge; uniform float uShown; void main() {
      float x = vEdge.x, lit = exp(-pow((x - 0.55) / 0.22, 2.0)), dark = exp(-pow((x + 0.25) / 0.5, 2.0));
      float a = (lit * 0.3 + dark * 0.42) * pow(1.0 - vEdge.y, 1.3) * smoothstep(0.0, 0.04, vEdge.y) * uShown;
      gl_FragColor = vec4(mix(vec3(0.0, 0.07, 0.09), vec3(0.42, 0.72, 0.7), lit / (lit + dark + 0.001)), a); }` }));
  track.frustumCulled = false; scene.add(track);

  const lamp = new THREE.DirectionalLight('#fff0d4', 3.4);
  lamp.position.set(-230, 560, -230); lamp.castShadow = true;
  Object.assign(lamp.shadow.camera, { left: -520, right: 520, top: 420, bottom: -420, near: 50, far: 1200 });
  lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.radius = 5; lamp.shadow.bias = -0.0006; lamp.shadow.intensity = 0.85;
  const fill = new THREE.DirectionalLight('#7fdcff', 1.1);
  fill.position.set(420, 180, 330);
  scene.add(lamp, fill, new THREE.HemisphereLight('#bfe9ea', '#08333b', 0.55));

  // Camera: drag to turn it, buttons to move between the whole body and the head.
  const view = { yaw: -0.12, pitch: 0.86, zoom: 0, wantYaw: -0.12, wantPitch: 0.86, wantZoom: 0 };
  let w = 0, h = 0, last = null, seen = true, slow = 0, stamp = 0;
  const target = new THREE.Vector3(), headAt = new THREE.Vector3();
  let pulled = 0;
  function aim(rate) {
    for (const [now, want] of [['yaw', 'wantYaw'], ['pitch', 'wantPitch'], ['zoom', 'wantZoom']]) view[now] += (view[want] - view[now]) * rate;
    const flat = camera.aspect, tall = Math.tan(camera.fov * Math.PI / 360);
    const whole = Math.max(LONG * (0.87 - 0.09 * pulled) / (2 * tall * flat), 300 / (2 * tall));
    const near = Math.max(235 / (2 * tall * flat), 150 / (2 * tall));
    const far = whole + (near - whole) * view.zoom;
    spine.toWorld([-262, 0, 0], headAt);
    target.set(0, 0, 16).lerp(headAt, view.zoom);
    camera.position.set(Math.sin(view.yaw) * Math.cos(view.pitch), Math.sin(view.pitch), Math.cos(view.yaw) * Math.cos(view.pitch)).multiplyScalar(far).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  // Crawling, and the two published behaviours that can be acted out honestly.
  let act = null, actFrom = 0, phase = 0.1, drawn = 0.1, before = 0;
  function move(state, still) {
    const t = still ? 0.9 : state.clock, id = state.gene?.id ?? null;
    if (act !== id) { act = id; actFrom = t; }
    const age = still ? 9 : t - actFrom;
    // A shrinker pulls short, holds, and lets go a little before pulling again.
    const tight = id === 'unc-25' ? smooth((age - 0.9) / 0.7) * (still ? 1 : 0.8 + 0.2 * Math.cos(age * 1.7)) : 0;
    const wag = id === 'tdc-1' ? smooth(age / 0.8) : 0;
    pulled = tight;
    const wave = 0.86 * (1 - 0.45 * tight), swing = still ? 0.5 : Math.sin(t * 4.2) * 0.8;
    // The wave runs from nose to tail, which pushes the worm forwards over the plate.
    const length = LONG * (1 - 0.27 * tight), HZ = 0.11, WAVES = 1.18;
    phase += still ? 0 : Math.min(0.1, Math.max(0, t - before)) * HZ * (1 - 0.8 * tight);
    const step = still ? 0 : (phase - drawn) / WAVES * length * 0.87;
    before = t; drawn = phase; drift.value += step;
    const crawl = s => wave * Math.sin(2 * Math.PI * (WAVES * s - phase) + 0.4) * (0.75 + 0.25 * Math.min(1, s));
    spine.pose(s => crawl(s) + wag * swing * Math.max(0, 1 - s / 0.24) ** 1.5, length, () => 1 + 0.2 * tight);
    const end = spine.points[spine.points.length - 1], dx = length / 72;
    let x = end.x, z = end.y;
    for (let i = 0; i <= TRACK; i++) {
      const a = crawl(1 + i / 72), wide = 26, floor = ground.position.y + 0.8;
      rut.setXYZ(i * 2, x + Math.sin(a) * wide, floor, z - Math.cos(a) * wide);
      rut.setXYZ(i * 2 + 1, x - Math.sin(a) * wide, floor, z + Math.cos(a) * wide);
      x += Math.cos(a) * dx; z += Math.sin(a) * dx;
    }
    rut.needsUpdate = true; rutShown.value = 1 - tight;
  }

  let known = null, knownPick;
  function dress(state) {
    const { effects } = state.overlay;
    const { selected } = state;
    if (known === effects && knownPick === selected) return;
    known = effects; knownPick = selected;
    const count = [0, 0, 0, 0], hit = new Map(), codes = new Float32Array(data.chem.length);
    data.chem.forEach(([a, b], e) => {
      const code = CODE[state.overlay.links[e]];
      codes[e] = selected === a ? 4 : selected === b ? 5 : code;
      count[code] += 1;
      if (code && b >= nN && hit.get(b) !== 1) hit.set(b, code);
    });
    fibre.edges.forEach((e, i) => { kind.array[i] = codes[e]; });
    kind.needsUpdate = true;
    const knocked = count[1] + count[2] + count[3];
    strength.value = clamp(26 / Math.max(1, knocked), 0.018, 0.16);
    hush.value = knocked ? 0.022 : 0.035;
    focus.value = selected == null ? 0 : 1;
    const colors = [GOLD, LOST, PART, BORROW].map(c => new THREE.Color(c));
    const partner = new Set();
    if (selected != null) for (const [a, b] of data.chem) { if (a === selected) partner.add(b); if (b === selected) partner.add(a); }
    cells.forEach((_, i) => {
      const code = CODE[effects[i]], main = i === selected, c = main ? new THREE.Color(WHITE) : colors[code];
      const dim = selected == null || main || partner.has(i) ? 1 : 0.3;
      const quiet = code === 1 && !main ? 1 : 0, glow = quiet ? colors[0] : c;
      off.setX(i, quiet); haloOff.setX(i, quiet);
      tint.setXYZW(i, c.r * dim, c.g * dim, c.b * dim, main ? 6.5 : code ? 4.8 : 3.3);
      haloTint.setXYZW(i, glow.r, glow.g, glow.b, (main ? 0.9 : code > 1 ? 0.4 : 0.3) * dim);
    });
    tint.needsUpdate = haloTint.needsUpdate = off.needsUpdate = haloOff.needsUpdate = true;
    // Muscles that lose a messenger only darken: pink is kept for nerve cells.
    const rest = new THREE.Color('#9fa79b'), slack = new THREE.Color('#4a3350');
    strapId.forEach((m, i) => { const code = hit.get(nN + m), c = code === 1 ? slack : rest; strapColor.setXYZ(i, c.r, c.g, c.b); });
    strapColor.needsUpdate = true;
  }

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  renderer.shadowMap.autoUpdate = false;
  let tired = false, shade = false, sharp = Math.min(2, window.devicePixelRatio || 1);
  const resting = () => calm.matches || tired;
  function rest() {
    if (tired) return;
    tired = true;
    if (sharp > 0.75) { sharp = 0.75; layout(); }
  }
  function draw(state) {
    last = state;
    if (!w || !seen || !state.effects.length) return;
    const { progress = 1 } = state, still = resting(), now = performance.now(), took = stamp ? now - stamp : 0;
    stamp = now;
    clock.value = still ? 0.9 : state.clock;
    turned.value = clamp((progress - 0.3) / 0.6, 0, 1);
    travel.value = 1 - (1 - clamp(progress / 0.62, 0, 1)) ** 3;
    move(state, still);
    dress(state);
    aim(still ? 1 : 1 - Math.exp(-Math.min(took, 500) / 140));
    // The shadow is soft and slow, so every second frame is enough for it.
    renderer.shadowMap.needsUpdate = still || (shade = !shade);
    renderer.render(scene, camera);
    label(state.selected);
    // Repeated quarter-second stalls get a faster fallback even on a CPU renderer.
    if (still || document.hidden) return;
    slow = took > 42 ? slow + (took > 250 ? 3 : 1) : Math.max(0, slow - 2);
    if (slow < 10) return;
    if (sharp <= 0.75) { tired = took > 120; slow = 0; }
    else {
      sharp = took > 250 ? 0.75 : Math.max(0.75, sharp * 0.7);
      renderer.setPixelRatio(sharp); renderer.setSize(w, h, false); slow = 0;
      pixels.value = h * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
    }
  }
  const again = () => { if (last && resting()) draw(last); };

  const tag = Object.assign(document.createElement('span'), { className: 'tag3d', hidden: true });
  canvas.after(tag);
  const spot = new THREE.Vector3();
  function position(i) {
    spine.toWorld(place[i], spot).project(camera);
    return [(spot.x + 1) / 2 * w, (1 - spot.y) / 2 * h];
  }
  let over = null;
  function label(selected) {
    const i = over ?? selected;
    tag.hidden = i == null;
    if (i == null) return;
    const [x, y] = position(i);
    tag.textContent = data.neurons[i].name;
    tag.style.transform = `translate(${clamp(x + 12, 4, w - 70)}px, ${clamp(y - 34, 4, h - 34)}px)`;
  }
  function nearest(event, reach) {
    const box = canvas.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
    let best = null, bestD = reach;
    for (let i = 0; i < nN; i++) { const p = position(i), d = Math.hypot(p[0] - x, p[1] - y); if (d < bestD) { best = i; bestD = d; } }
    return best;
  }
  let grip = null;
  canvas.addEventListener('pointerdown', event => { grip = { x: event.clientX, y: event.clientY, yaw: view.wantYaw, pitch: view.wantPitch, far: 0 }; canvas.setPointerCapture(event.pointerId); });
  canvas.addEventListener('pointermove', event => {
    if (!grip) { over = event.pointerType === 'mouse' ? nearest(event, 10) : null; canvas.style.cursor = over == null ? 'grab' : 'pointer'; again(); return; }
    const dx = event.clientX - grip.x, dy = event.clientY - grip.y;
    grip.far = Math.max(grip.far, Math.hypot(dx, dy));
    if (grip.far < 5) return;
    canvas.style.cursor = 'grabbing';
    view.wantYaw = grip.yaw - dx * 0.006;
    view.wantPitch = clamp(grip.pitch + dy * 0.005, 0.16, 1.5);
    again();
  });
  canvas.addEventListener('pointerup', event => {
    if (grip && grip.far < 5) { const i = nearest(event, event.pointerType === 'touch' ? 20 : 12); if (i != null) onPick(i); }
    grip = null; canvas.style.cursor = 'grab';
  });
  canvas.addEventListener('pointercancel', () => { grip = null; });
  canvas.addEventListener('pointerleave', () => { over = null; again(); });
  new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (!seen) stamp = 0; else again(); }).observe(canvas);

  function layout() {
    const box = canvas.getBoundingClientRect();
    if (!box.width) return THICK;
    w = box.width; h = box.height;
    renderer.setPixelRatio(sharp);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    pixels.value = h * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
    return THICK;
  }
  return {
    draw, layout, position, resting, rest,
    look(where) { view.wantZoom = where === 'head' ? 1 : 0; view.wantYaw = -0.12; view.wantPitch = where === 'head' ? 0.95 : 0.86; again(); },
    turnBy(yaw, pitch) { view.wantYaw += yaw; view.wantPitch = clamp(view.wantPitch + pitch, 0.16, 1.5); again(); },
  };
}
