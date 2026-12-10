import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeCloudTextureData, makeMoonTextureData, makeBirdTextureData, createCumulus, createCloudField, updateCloudLighting, readSky, createSkyState, createSkyDome, createBirdFlock, updateBirds, guardShader } from '../src/components/skyClouds.ts';
import { makeWakeTextureData, createWake } from '../src/components/seaFx.ts';
import { WeatherSystem } from '../src/components/weatherSystem.ts';
import { createOcean } from '../src/components/oceanEnvironment.ts';

const seeded = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const strip = (s) => s.replace(/\/\/.*$/gm, '');
const sceneWith = (hex) => { const s = new THREE.Scene(); s.fog = new THREE.Fog(hex, 500, 1500); s.background = new THREE.Color(hex); return s; };
const alphaAt = (d, n, x, y) => d[(y * n + x) * 4 + 3];

test('cloud puff texture: soft transparent edge, solid middle, repeatable, different per seed', () => {
  const n = 64, d = makeCloudTextureData(n, 3);
  for (const [x, y] of [[0, 0], [n - 1, 0], [0, n - 1], [n - 1, n - 1], [0, n / 2]]) assert.equal(alphaAt(d, n, x, y), 0);
  assert.ok(alphaAt(d, n, n / 2, n / 2) >= 200);
  let sum = 0; for (let i = 3; i < d.length; i += 4) sum += d[i];
  const mean = sum / (n * n) / 255;
  assert.ok(mean > 0.12 && mean < 0.65, 'mean alpha ' + mean.toFixed(2));
  assert.deepEqual(makeCloudTextureData(n, 3), d);
  assert.notDeepEqual(makeCloudTextureData(n, 4), d);
});

test('a cumulus has a shaded base and a bright top, inside its width', () => {
  const width = 100, c = createCumulus(seeded(7), width);
  assert.ok(c.children.length >= 12 && c.children.length <= 17);
  for (const s of c.children) assert.ok(Math.abs(s.position.x) <= width * 0.55);
  const sorted = [...c.children].sort((p, q) => p.position.y - q.position.y);
  assert.ok(lum(sorted[0].material.color) < lum(sorted.at(-1).material.color));
});

test('a field of clouds is spread over the sky at the requested height', () => {
  const f = createCloudField(10, { spread: 1000, minY: 100, maxY: 150 }, seeded(5));
  assert.equal(f.children.length, 10);
  for (const c of f.children) assert.ok(c.position.y >= 100 && c.position.y <= 150 && Math.abs(c.position.x) <= 500);
});

test('readSky: day is bright, sunset is warm, night is dark; the sun follows the directional light', () => {
  assert.ok(readSky(sceneWith(0x87ceeb), createSkyState()).day > 0.95);
  const sunset = readSky(sceneWith(0xff8c5a), createSkyState());
  assert.ok(sunset.day > 0.3 && sunset.day < 0.95 && sunset.warm > 0.8);
  assert.ok(readSky(sceneWith(0x05060f), createSkyState()).day < 0.05);
  const s = sceneWith(0x87ceeb); const light = new THREE.DirectionalLight(0xffffff, 1); light.position.set(100, 100, 0); s.add(light);
  const d = readSky(s, createSkyState()).sunDir;
  assert.ok(Math.abs(d.x - Math.SQRT1_2) < 1e-6 && Math.abs(d.y - Math.SQRT1_2) < 1e-6 && Math.abs(d.z) < 1e-6);
});

test('rain turns the sky grey and dark, and it clears again when the rain stops', () => {
  const scene = sceneWith(0x87ceeb);
  const rain = new THREE.Object3D(); rain.name = 'rain'; rain.visible = false; scene.add(rain);
  const st = createSkyState();
  for (let i = 0; i < 100; i++) readSky(scene, st);
  const clear = { day: st.day, lum: lum(st.horizon), storm: st.storm };
  assert.ok(clear.storm < 0.01);
  rain.visible = true;
  for (let i = 0; i < 200; i++) readSky(scene, st);
  assert.ok(st.storm > 0.95, 'storm ' + st.storm);
  assert.ok(st.day < clear.day * 0.7, 'darker light in rain');
  assert.ok(lum(st.horizon) < clear.lum * 0.6, 'greyer, darker horizon');
  assert.ok(Math.abs(st.horizon.g - st.horizon.b) < Math.abs(0.617 - 0.83), 'less blue than a clear sky');
  rain.visible = false;
  for (let i = 0; i < 400; i++) readSky(scene, st);
  assert.ok(st.storm < 0.01 && Math.abs(lum(st.horizon) - clear.lum) < 0.02, 'back to clear');
});

test('clouds darken at night, glow warm at sunset and go heavy grey in rain', () => {
  const scene = sceneWith(0x87ceeb);
  const field = createCloudField(6, {}, seeded(11)); scene.add(field);
  const top = field.children.flatMap((c) => c.children).sort((p, q) => q.position.y - p.position.y)[0].material;
  updateCloudLighting(field);
  const dayLum = lum(top.color);
  scene.fog.color.set(0x05060f); updateCloudLighting(field);
  assert.ok(lum(top.color) < dayLum * 0.3);
  scene.fog.color.set(0xff8c5a); updateCloudLighting(field);
  assert.ok(top.color.r - top.color.b > 0.15);
  scene.fog.color.set(0x87ceeb);
  const rain = new THREE.Object3D(); rain.name = 'rain'; scene.add(rain);
  for (let i = 0; i < 300; i++) updateCloudLighting(field);
  assert.ok(lum(top.color) < dayLum * 0.75, 'rain clouds are darker');
  rain.visible = false;
  for (let i = 0; i < 600; i++) updateCloudLighting(field);
  assert.ok(Math.abs(lum(top.color) - dayLum) < 0.03, 'back to day');
});

test('WeatherSystem keeps its API with the new clouds: they drift and wrap at the edge', () => {
  const w = new WeatherSystem();
  assert.equal(w.clouds.children.length, 16);
  const c = w.clouds.children[0]; c.position.x = 699.5; w.update(0, 1);
  assert.equal(c.position.x, -700);
  assert.equal(w.toggleRain(), true);
});

test('moon: a bright disc with a soft glow; it only shows at night and not in rain', () => {
  const n = 64, d = makeMoonTextureData(n, 5);
  assert.ok(alphaAt(d, n, n / 2, n / 2) > 240, 'solid middle');
  assert.equal(alphaAt(d, n, 0, 0), 0, 'corner empty');
  assert.ok(alphaAt(d, n, Math.round(n * 0.5 + n * 0.30), n / 2) > 0 && alphaAt(d, n, Math.round(n * 0.5 + n * 0.38), n / 2) > 0, 'glow around the disc');
  const dome = createSkyDome(2000);
  const moon = dome.children.find((c) => c.name === 'moon');
  assert.ok(moon && moon.position.y > 0, 'moon above the horizon');
  dome.onBeforeRender(null, sceneWith(0x87ceeb));
  assert.ok(moon.material.opacity < 0.01, 'hidden by day');
  dome.onBeforeRender(null, sceneWith(0x05060f));
  assert.ok(moon.material.opacity > 0.9, 'shown at night');
});

test('birds: a V-shaped flock that circles, flaps, and rests at night and in rain', () => {
  const n = 48, up = makeBirdTextureData(n, 0), down = makeBirdTextureData(n, 1);
  assert.notDeepEqual(up, down, 'two wing positions');
  let wingPixels = 0; for (let i = 3; i < up.length; i += 4) if (up[i] > 128) wingPixels++;
  assert.ok(wingPixels > 20 && wingPixels < n * n * 0.4, 'a thin bird shape, not a block');
  const g = createBirdFlock({ count: 9, altitude: 200, orbit: 300, size: 10 });
  assert.equal(g.children.length, 9);
  updateBirds(g, 10, 1, 0);
  const p1 = g.children.map((c) => c.position.clone());
  updateBirds(g, 30, 1, 0);
  const moved = g.children.some((c, i) => Math.hypot(c.position.x - p1[i].x, c.position.z - p1[i].z) > 5);
  assert.ok(moved, 'they fly');
  for (const c of g.children) {
    assert.ok([c.position.x, c.position.y, c.position.z].every(Number.isFinite));
    assert.ok(Math.hypot(c.position.x, c.position.z) < 300 + 10 * 9 && c.position.y > 150 && c.position.y < 250);
  }
  const mats = new Set(); for (let t = 0; t < 2; t += 0.05) { updateBirds(g, t, 1, 0); g.children.forEach((c) => mats.add(c.material)); }
  assert.equal(mats.size, 2, 'wings go up and down');
  updateBirds(g, 5, 0.0, 0); assert.equal(g.visible, false, 'asleep at night');
  updateBirds(g, 5, 1, 1); assert.equal(g.visible, false, 'in shelter during rain');
  updateBirds(g, 5, 1, 0); assert.equal(g.visible, true);
});

test('boat wake: foam is strong at the stern, fades behind, and the wedge widens', () => {
  const w = 64, h = 128, d = makeWakeTextureData(w, h, 9);
  const col = (x) => { let m = 0; for (let y = 0; y < h; y++) m = Math.max(m, d[(y * w + x) * 4 + 3]); return m; };
  assert.ok(col(2) > 120 && col(w - 2) < col(2) * 0.2, 'fades with distance');
  const wake = createWake(70);
  const pos = wake.geometry.attributes.position.array;
  assert.equal(pos.length, 12);
  assert.ok(pos[0] > 0 && Math.abs(pos[2]) < Math.abs(pos[11]), 'behind the ship (+X) and wider far away');
  assert.equal(wake.name, 'wake');
  wake.onBeforeRender(null, sceneWith(0x05060f));
  assert.ok(wake.material.color.r < 0.4, 'dim foam at night');
});

test('sky dome: backside sphere behind everything, shader has no compile traps, follows the time of day', () => {
  const dome = createSkyDome(2000); const mat = dome.material;
  assert.equal(mat.side, THREE.BackSide); assert.equal(dome.renderOrder, -1000); assert.equal(mat.fog, false);
  for (const src of [mat.vertexShader, mat.fragmentShader]) {
    const s = strip(src);
    assert.equal((s.match(/\{/g) || []).length, (s.match(/\}/g) || []).length);
    assert.equal(s.match(/(?<![\w.])\d+(?![\w.])/g), null);
  }
  const declared = [...strip(mat.fragmentShader).matchAll(/uniform\s+\w+\s+(\w+)\s*;/g)].map((m) => m[1]).sort();
  assert.deepEqual(declared, Object.keys(mat.uniforms).sort());
  dome.onBeforeRender(null, sceneWith(0x05060f)); assert.ok(mat.uniforms.uDay.value < 0.05);
  dome.onBeforeRender(null, sceneWith(0x87ceeb)); assert.ok(mat.uniforms.uDay.value > 0.95);
});

test('the sea follows the scene sky: horizon colour, fog distance and time of day', () => {
  const ocean = createOcean(500); const u = ocean.material.uniforms;
  const night = sceneWith(0x05060f); night.fog.near = 300; night.fog.far = 1000;
  ocean.onBeforeRender(null, night);
  assert.ok(u.uDay.value < 0.05); assert.equal(u.uFogNear.value, 300); assert.equal(u.uFogFar.value, 1000);
  ocean.onBeforeRender(null, sceneWith(0x87ceeb)); assert.ok(u.uDay.value > 0.95);
});

test('safety net: if a shader fails to compile, a simple sea and sky are used instead and the error is reported', () => {
  const fakeGl = (src, log) => ({ getShaderSource: () => src, getShaderInfoLog: () => log, getProgramInfoLog: () => '' });
  const renderer = { debug: { onShaderError: null } };
  let called = 0; const prev = () => { called++; };
  renderer.debug.onShaderError = prev;
  const ocean = createOcean(500);
  const water = ocean.material;
  ocean.onBeforeRender(renderer, sceneWith(0x87ceeb));
  assert.notEqual(renderer.debug.onShaderError, prev, 'hook installed');
  const errors = []; const oldErr = console.error; console.error = (...a) => errors.push(a.join(' '));
  try {
    renderer.debug.onShaderError(fakeGl('void main() { /* other shader */ }', 'ERROR: other'), {}, {}, {});
    assert.equal(ocean.material, water, 'an unrelated shader failing does not touch the sea');
    renderer.debug.onShaderError(fakeGl(water.fragmentShader, "ERROR: 0:12: 'x' : undeclared identifier"), {}, {}, {});
  } finally { console.error = oldErr; }
  assert.notEqual(ocean.material, water, 'the sea is swapped for the simple material');
  assert.equal(ocean.material.isMeshPhongMaterial, true);
  assert.equal(called, 2, 'the previous handler is still called');
  assert.ok(errors.some((e) => e.includes('sea') && e.includes('undeclared')));
  // the sky dome has the same net
  const dome = createSkyDome(2000); const domeMat = dome.material;
  dome.onBeforeRender(renderer, sceneWith(0x87ceeb));
  console.error = () => {};
  try { renderer.debug.onShaderError(fakeGl(domeMat.fragmentShader, 'ERROR'), {}, {}, {}); } finally { console.error = oldErr; }
  assert.notEqual(dome.material, domeMat);
});
