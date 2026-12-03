import * as THREE from 'three';

// Sky, clouds and the colours the sea shares with them.
// Everything reads the scene's fog / background colour, which the day, sunset and night presets already change,
// so the sea, the sky dome and the clouds all follow the time of day without any extra wiring.

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------ shared sky state */
export interface SkyState {
  horizon: THREE.Color;   // colour at the horizon = the scene fog colour
  zenith: THREE.Color;    // colour straight up
  sun: THREE.Color;       // colour of the sunlight (warm at sunset)
  sunDir: THREE.Vector3;  // unit vector toward the sun = the scene's directional light
  day: number;            // 1 = bright day, 0 = night
  warm: number;           // 0 = day, 1 = deep sunset
  fogNear: number;
  fogFar: number;
}

export function createSkyState(): SkyState {
  return {
    horizon: new THREE.Color(0.24, 0.62, 0.83),
    zenith: new THREE.Color(0.11, 0.31, 0.54),
    sun: new THREE.Color(1.0, 0.96, 0.85),
    sunDir: new THREE.Vector3(200, 300, 100).normalize(),
    day: 1,
    warm: 0,
    fogNear: 500,
    fogFar: 1500,
  };
}

const DEEP_SKY = new THREE.Color(0.04, 0.14, 0.45); // linear colour of a deep blue sky
const tmp = new THREE.Color();

/** Reads the colours of `root` (a scene) into `out`. Cheap: a few colour operations. */
export function readSky(root: THREE.Object3D | null, out: SkyState): SkyState {
  if (!root) return out;
  const scene = root as THREE.Scene;
  const fog = scene.fog as (THREE.Fog | THREE.FogExp2 | null | undefined);
  const bg = scene.background as THREE.Color | null | undefined;
  const base = fog && fog.color ? fog.color : bg && bg.isColor ? bg : null;
  if (base) out.horizon.copy(base);

  const h = out.horizon;
  const lum = 0.2126 * h.r + 0.7152 * h.g + 0.0722 * h.b;
  out.day = clamp(lum / 0.55, 0, 1);
  out.warm = clamp(((h.r - h.b) / Math.max(h.r, 0.001)) * 1.2, 0, 1);
  out.zenith.copy(h).lerp(tmp.copy(DEEP_SKY).multiplyScalar(out.day), 0.65);
  out.sun.set(1.0, 0.96, 0.85).lerp(tmp.copy(h).multiplyScalar(1 / Math.max(h.r, h.g, h.b, 0.0001)), out.warm * 0.8);
  if (fog && 'near' in fog) { out.fogNear = fog.near; out.fogFar = fog.far; }

  const light = scene.children.find((c) => (c as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight | undefined;
  if (light && light.position.length() > 0.001) out.sunDir.copy(light.position).normalize();
  return out;
}

/* ------------------------------------------------------------------ cloud puff texture */
function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = smooth(0, 1, x - ix), fy = smooth(0, 1, y - iy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
}
function fbm(x: number, y: number, seed: number): number {
  let v = 0, amp = 0.5, f = 1;
  for (let o = 0; o < 4; o++) { v += amp * valueNoise(x * f, y * f, seed + o * 17); amp *= 0.5; f *= 2.1; }
  return v / 0.9375;
}

/** RGBA pixels of one soft cloud puff: white, with a billowy transparent edge. Pure JS (no canvas), so it also runs in tests. */
export function makeCloudTextureData(size = 96, seed = 1): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;
      const falloff = 1 - smooth(0.25, 1.0, Math.hypot(u, v));
      const n = fbm(u * 2.6 + 5, v * 2.6 + 5, seed);
      const a = smooth(0, 0.6, falloff * (0.35 + 1.25 * n) - 0.18);
      const i = (y * size + x) * 4;
      data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = Math.round(a * 255);
    }
  }
  return data;
}

const textures: THREE.DataTexture[] = [];
function cloudTexture(variant: number): THREE.DataTexture {
  if (!textures[variant]) {
    const t = new THREE.DataTexture(makeCloudTextureData(96, 11 + variant * 7), 96, 96, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    textures[variant] = t;
  }
  return textures[variant];
}

/* ------------------------------------------------------------------ materials shared by every cloud (3 tones x 2 textures) */
const pool: THREE.SpriteMaterial[][] = [];
const OPACITY = [0.8, 0.88, 0.94];
function cloudMaterial(variant: number, tier: number): THREE.SpriteMaterial {
  if (!pool[variant]) pool[variant] = [];
  if (!pool[variant][tier]) {
    pool[variant][tier] = new THREE.SpriteMaterial({ map: cloudTexture(variant), transparent: true, depthWrite: false, opacity: OPACITY[tier] });
    setTone(pool[variant][tier], tier, 1, 0);
  }
  return pool[variant][tier];
}

// tier 0 = grey underside, 1 = body, 2 = sunlit top. Colours are [day, sunset].
const TONES: [number[], number[]][] = [
  [[0.60, 0.66, 0.78], [0.55, 0.36, 0.40]],
  [[0.86, 0.90, 0.96], [1.00, 0.62, 0.46]],
  [[1.00, 1.00, 1.00], [1.00, 0.82, 0.64]],
];
function setTone(m: THREE.SpriteMaterial, tier: number, bright: number, warm: number): void {
  const [d, s] = TONES[tier];
  m.color.setRGB((d[0] + (s[0] - d[0]) * warm) * bright, (d[1] + (s[1] - d[1]) * warm) * bright, (d[2] + (s[2] - d[2]) * warm) * bright);
}

const sky = createSkyState();
/** Call once per frame with any object of the scene (or the clouds themselves): darkens clouds at night, tints them at sunset. */
export function updateCloudLighting(obj: THREE.Object3D | null): void {
  let top: THREE.Object3D | null = obj;
  while (top && top.parent) top = top.parent;
  readSky(top, sky);
  const bright = 0.1 + 0.9 * sky.day;
  for (const variant of pool) {
    if (!variant) continue;
    variant.forEach((m, tier) => { if (m) setTone(m, tier, bright, sky.warm); });
  }
}

/* ------------------------------------------------------------------ one cloud and a field of clouds */
/** A cumulus: a flat grey base and a bright, domed top made of soft puffs that always face the camera. */
export function createCumulus(rand: () => number = Math.random, width = 100): THREE.Group {
  const g = new THREE.Group();
  g.name = 'cumulus';
  const puffs = 9 + Math.floor(rand() * 6);
  const height = width * (0.22 + rand() * 0.18);

  // flat, shaded base
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Sprite(cloudMaterial(i % 2, 0));
    const size = width * (0.34 + 0.12 * rand());
    s.position.set((i - 1) * width * 0.28 + (rand() - 0.5) * width * 0.08, height * 0.04, (rand() - 0.5) * width * 0.2);
    s.scale.set(size * 1.5, size * 0.55, 1);
    g.add(s);
  }
  // domed body and bright top
  for (let i = 0; i < puffs; i++) {
    const u = rand() * 2 - 1;
    const dome = Math.pow(Math.max(0, 1 - u * u), 0.7);
    const y = rand() * height * dome + height * 0.12;
    const level = clamp(y / (height * 0.95), 0, 1);
    const tier = level < 0.7 ? 1 : 2;
    const s = new THREE.Sprite(cloudMaterial(rand() < 0.5 ? 0 : 1, tier));
    const size = width * (0.2 + 0.2 * rand()) * (0.55 + 0.7 * dome);
    s.position.set(u * width * 0.5, y, (rand() - 0.5) * width * 0.25);
    s.scale.set(size, size * (0.75 + 0.2 * rand()), 1);
    g.add(s);
  }
  g.userData.width = width;
  return g;
}

export interface CloudFieldOptions { spread?: number; minY?: number; maxY?: number; minWidth?: number; maxWidth?: number }

export function createCloudField(count = 16, o: CloudFieldOptions = {}, rand: () => number = Math.random): THREE.Group {
  const { spread = 1300, minY = 140, maxY = 230, minWidth = 90, maxWidth = 190 } = o;
  const field = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const c = createCumulus(rand, minWidth + rand() * (maxWidth - minWidth));
    c.position.set((rand() - 0.5) * spread, minY + rand() * (maxY - minY), (rand() - 0.5) * spread);
    field.add(c);
  }
  return field;
}

/* ------------------------------------------------------------------ the sky dome */
const DOME_VERTEX = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DOME_FRAGMENT = `
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uDay;
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);

    // blue overhead, pale at the horizon, with a haze band where the sky meets the sea
    vec3 col = mix(uHorizon, uZenith, pow(h, 0.45));
    col = mix(col, uHorizon, exp(-h * 7.0) * 0.45);

    // the sun: a small bright disc, a glow around it and a wide soft halo
    float sd = max(dot(d, normalize(uSunDir)), 0.0);
    col += uSunColor * (pow(sd, 900.0) * 4.0 + pow(sd, 48.0) * 0.30 + pow(sd, 7.0) * 0.10) * uDay;

    // linear light -> sRGB, the same as the sea, so the horizon of both matches exactly
    col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** A big gradient sky around the scene. Follows the time of day by itself. Keep `radius` below the camera far plane. */
export function createSkyDome(radius = 2600): THREE.Mesh {
  const state = createSkyState();
  const uniforms = {
    uHorizon: { value: new THREE.Color().copy(state.horizon) },
    uZenith: { value: new THREE.Color().copy(state.zenith) },
    uSunColor: { value: new THREE.Color().copy(state.sun) },
    uSunDir: { value: new THREE.Vector3().copy(state.sunDir) },
    uDay: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: DOME_VERTEX,
    fragmentShader: DOME_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), mat);
  mesh.name = 'sky-dome';
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  mesh.onBeforeRender = (_renderer, scene) => {
    readSky(scene, state);
    uniforms.uHorizon.value.copy(state.horizon);
    uniforms.uZenith.value.copy(state.zenith);
    uniforms.uSunColor.value.copy(state.sun);
    uniforms.uSunDir.value.copy(state.sunDir);
    uniforms.uDay.value = state.day;
  };
  return mesh;
}
