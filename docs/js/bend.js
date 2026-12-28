// Shared by the big worm and by Elle: a body described in its own coordinates (u along,
// v towards the back, s to the side), bent along a moving spine on the graphics card.
import * as THREE from '../vendor/three.module.min.js';

export const NOSE = -362, TAIL = 480, LONG = TAIL - NOSE, JOINTS = 72;

/** lift(t) raises the body's axis, so a thin nose or tail can rest on the ground. */
export function makeSpine(thick = 1, lift = () => 0) {
  const points = Array.from({ length: JOINTS + 1 }, () => new THREE.Vector4());
  const uniforms = { uSpine: { value: points }, uThick: { value: thick },
    uLift: { value: Float32Array.from(points, (_, i) => lift(i / JOINTS)) } };
  /** angle(t) is the heading at t (0 nose, 1 tail); fat(t) scales the thickness. */
  function pose(angle, length, fat = () => 1, still = null) {
    const step = length / JOINTS;
    let x = 0, z = 0, mx = 0, mz = 0;
    for (let i = 0; i <= JOINTS; i++) {
      const a = angle(i / JOINTS);
      if (i) { const half = (a + points[i - 1].z) / 2; x += Math.cos(half) * step; z += Math.sin(half) * step; }
      points[i].set(x, z, a, fat(i / JOINTS));
      mx += x; mz += z;
    }
    const n = JOINTS + 1, [ox, oz] = still ? still(points) : [mx / n, mz / n];
    for (const p of points) { p.x -= ox; p.y -= oz; }
  }
  /** The same bend as the shader, for picking and for labels. */
  function toWorld([u, v, s], out = new THREE.Vector3()) {
    const t = Math.max(0, Math.min(1, (u - NOSE) / LONG)) * JOINTS, i = Math.min(JOINTS - 1, Math.floor(t)), f = t - i;
    const p = points[i], q = points[i + 1], mix = k => p[k] + (q[k] - p[k]) * f;
    const a = mix('z'), k = mix('w') * uniforms.uThick.value;
    const rise = uniforms.uLift.value, y = rise[i] + (rise[i + 1] - rise[i]) * f;
    return out.set(mix('x') + Math.sin(a) * v * k, s * k + y, mix('y') - Math.cos(a) * v * k);
  }
  return { points, uniforms, pose, toWorld };
}

export const GLSL = `
uniform vec4 uSpine[${JOINTS + 1}];
uniform float uThick, uLift[${JOINTS + 1}];
vec4 spineAt(float u) {
  float t = clamp((u - (${NOSE}.0)) / ${LONG}.0, 0.0, 1.0) * ${JOINTS}.0;
  int i = int(min(floor(t), ${JOINTS - 1}.0));
  return mix(uSpine[i], uSpine[i + 1], t - float(i));
}
float liftAt(float u) {
  float t = clamp((u - (${NOSE}.0)) / ${LONG}.0, 0.0, 1.0) * ${JOINTS}.0;
  int i = int(min(floor(t), ${JOINTS - 1}.0));
  return mix(uLift[i], uLift[i + 1], t - float(i));
}
vec3 toWorld(vec3 b) {
  vec4 p = spineAt(b.x); float k = p.w * uThick;
  return vec3(p.x + sin(p.z) * b.y * k, b.z * k + liftAt(b.x), p.y - cos(p.z) * b.y * k);
}
vec3 turn(vec3 n, float u) {
  float a = spineAt(u).z, c = cos(a), d = sin(a);
  return vec3(c * n.x + d * n.y, n.z, d * n.x - c * n.y);
}
`;

/** Makes a three.js material follow the spine. more(shader) can add to it. */
export function bend(material, uniforms, more) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = GLSL + 'varying vec3 vBody;\n' + shader.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = turn(normal, position.x);')
      .replace('#include <begin_vertex>', 'vBody = position; vec3 transformed = toWorld(position);');
    shader.fragmentShader = 'varying vec3 vBody;\n' + shader.fragmentShader;
    more?.(shader);
  };
  material.customProgramCacheKey = () => material.name;
  return material;
}

/** A closed tube in body coordinates. half(u) is its thickness, middle(u) its centre [v, s]. */
export function tube(from, to, half, { rings = 90, sides = 28, middle = () => [0, 0], squash = 1 } = {}) {
  const position = [], normal = [], index = [], e = 0.5;
  for (let i = 0; i <= rings; i++) {
    const u = from + (to - from) * i / rings, r = half(u), [cv, cs] = middle(u);
    const slope = (half(Math.min(to, u + e)) - half(Math.max(from, u - e))) / (2 * e);
    for (let j = 0; j <= sides; j++) {
      const a = 2 * Math.PI * j / sides, c = Math.cos(a), s = Math.sin(a), n = Math.hypot(slope, 1);
      position.push(u, cv + r * c * squash, cs + r * s);
      normal.push(-slope / n, c / n, s / n);
      if (i < rings && j < sides) {
        const k = i * (sides + 1) + j, l = k + sides + 1;
        index.push(k, k + 1, l, k + 1, l + 1, l);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}

/** Ellipsoids merged into one body-coordinate mesh. Each: {at, size, roll}. */
export function blobs(list, detail = 10) {
  const ball = new THREE.SphereGeometry(1, detail * 2, detail);
  const bp = ball.attributes.position, position = [], normal = [], id = [], index = [];
  list.forEach(({ at, size, roll = 0 }, n) => {
    const c = Math.cos(roll), d = Math.sin(roll), base = position.length / 3;
    for (let i = 0; i < bp.count; i++) {
      const p = [bp.getX(i), bp.getY(i), bp.getZ(i)];
      const v = p[1] * size[1], s = p[2] * size[2];
      position.push(at[0] + p[0] * size[0], at[1] + v * c - s * d, at[2] + v * d + s * c);
      const m = p.map((x, k) => x / size[k]), l = Math.hypot(...m) || 1;
      normal.push(m[0] / l, (m[1] * c - m[2] * d) / l, (m[1] * d + m[2] * c) / l);
      id.push(n);
    }
    for (const i of ball.index.array) index.push(base + i);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  g.userData.id = id;
  return g;
}

/** Soft boxes around the subject, so wet surfaces have something real to reflect. */
export function studio(renderer, lights) {
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 12), new THREE.MeshBasicMaterial({ color: lights.room, side: THREE.BackSide })));
  for (const [color, power, size, at] of lights.boxes) {
    const box = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    box.position.set(...at); box.lookAt(0, 0, 0); room.add(box);
  }
  const maker = new THREE.PMREMGenerator(renderer);
  const texture = maker.fromScene(room, 0.03).texture;
  maker.dispose();
  return texture;
}

export function hasWebGL() {
  try { return Boolean(document.createElement('canvas').getContext('webgl2')); } catch { return false; }
}
