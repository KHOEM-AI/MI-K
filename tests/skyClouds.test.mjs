import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeCloudTextureData, createCumulus, createCloudField, updateCloudLighting, readSky, createSkyState, createSkyDome } from '../src/components/skyClouds.ts';
import { WeatherSystem } from '../src/components/weatherSystem.ts';
import { createOcean } from '../src/components/oceanEnvironment.ts';

const seeded = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const strip = (s) => s.replace(/\/\/.*$/gm, '');
const sceneWith = (hex) => { const s = new THREE.Scene(); s.fog = new THREE.Fog(hex, 500, 1500); s.background = new THREE.Color(hex); return s; };

test('cloud puff texture: soft transparent edge, solid middle, repeatable, different per seed', () => {
  const n = 64, d = makeCloudTextureData(n, 3);
  const a = (x, y) => d[(y * n + x) * 4 + 3];
  for (const [x, y] of [[0, 0], [n - 1, 0], [0, n - 1], [n - 1, n - 1], [0, n / 2]]) assert.equal(a(x, y), 0, 'edge is fully transparent');
  assert.ok(a(n / 2, n / 2) >= 200, 'centre is solid');
  let sum = 0; for (let i = 3; i < d.length; i += 4) sum += d[i];
  const mean = sum / (n * n) / 255;
  assert.ok(mean > 0.12 && mean < 0.65, 'a puff, not a square or a dot: ' + mean.toFixed(2));
  assert.deepEqual(makeCloudTextureData(n, 3), d);
  assert.notDeepEqual(makeCloudTextureData(n, 4), d);
});

test('a cumulus has a shaded base and a bright top, inside its width', () => {
  const width = 100, c = createCumulus(seeded(7), width);
  const sprites = c.children;
  assert.ok(sprites.length >= 12 && sprites.length <= 17, 'puffs: ' + sprites.length);
  for (const s of sprites) assert.ok(Math.abs(s.position.x) <= width * 0.55, 'puff inside the cloud');
  const sorted = [...sprites].sort((p, q) => p.position.y - q.position.y);
  assert.ok(lum(sorted[0].material.color) < lum(sorted.at(-1).material.color), 'bottom is darker than top');
});

test('a field of clouds is spread over the sky at the requested height', () => {
  const f = createCloudField(10, { spread: 1000, minY: 100, maxY: 150 }, seeded(5));
  assert.equal(f.children.length, 10);
  for (const c of f.children) assert.ok(c.position.y >= 100 && c.position.y <= 150 && Math.abs(c.position.x) <= 500);
});

test('readSky: day is bright, sunset is warm, night is dark; the sun follows the directional light', () => {
  const st = createSkyState();
  assert.ok(readSky(sceneWith(0x87ceeb), st).day > 0.95);
  const sunset = readSky(sceneWith(0xff8c5a), createSkyState());
  assert.ok(sunset.day > 0.3 && sunset.day < 0.95 && sunset.warm > 0.8, 'sunset day=' + sunset.day.toFixed(2) + ' warm=' + sunset.warm.toFixed(2));
  assert.ok(readSky(sceneWith(0x05060f), createSkyState()).day < 0.05);
  const s = sceneWith(0x87ceeb); const light = new THREE.DirectionalLight(0xffffff, 1); light.position.set(100, 100, 0); s.add(light);
  const d = readSky(s, createSkyState()).sunDir;
  assert.ok(Math.abs(d.x - Math.SQRT1_2) < 1e-6 && Math.abs(d.y - Math.SQRT1_2) < 1e-6 && Math.abs(d.z) < 1e-6);
});

test('clouds darken at night and glow warm at sunset', () => {
  const scene = sceneWith(0x87ceeb);
  const field = createCloudField(6, {}, seeded(11));
  scene.add(field);
  const top = field.children.flatMap((c) => c.children).sort((p, q) => q.position.y - p.position.y)[0].material;
  updateCloudLighting(field);
  const dayLum = lum(top.color);
  scene.fog.color.set(0x05060f); updateCloudLighting(field);
  assert.ok(lum(top.color) < dayLum * 0.3, 'night is much darker');
  scene.fog.color.set(0xff8c5a); updateCloudLighting(field);
  assert.ok(top.color.r - top.color.b > 0.15, 'sunset tint is warm');
  scene.fog.color.set(0x87ceeb); updateCloudLighting(field);
  assert.ok(Math.abs(lum(top.color) - dayLum) < 0.02, 'back to day');
});

test('WeatherSystem keeps its API with the new clouds: they drift and wrap at the edge', () => {
  const w = new WeatherSystem();
  assert.equal(w.clouds.children.length, 16);
  const c = w.clouds.children[0];
  c.position.x = 699.5;
  w.update(0, 1);
  assert.equal(c.position.x, -700);
  const before = w.clouds.children[1].position.x;
  w.update(0, 1);
  assert.ok(Math.abs(w.clouds.children[1].position.x - (before + 3)) < 1e-9 || before + 3 > 700);
  assert.equal(w.toggleRain(), true);
});

test('sky dome: backside sphere behind everything, follows the time of day, shader has no compile traps', () => {
  const dome = createSkyDome(2000);
  const mat = dome.material;
  assert.equal(mat.side, THREE.BackSide);
  assert.equal(dome.renderOrder, -1000);
  assert.equal(mat.fog, false);
  for (const src of [mat.vertexShader, mat.fragmentShader]) {
    const s = strip(src);
    assert.equal((s.match(/\{/g) || []).length, (s.match(/\}/g) || []).length);
    assert.equal((s.match(/\(/g) || []).length, (s.match(/\)/g) || []).length);
    assert.equal(s.match(/(?<![\w.])\d+(?![\w.])/g), null, 'no bare integers');
  }
  const declared = [...strip(mat.fragmentShader).matchAll(/uniform\s+\w+\s+(\w+)\s*;/g)].map((m) => m[1]).sort();
  assert.deepEqual(declared, Object.keys(mat.uniforms).sort());
  assert.match(strip(mat.vertexShader), /\bvDir\s*=/);
  dome.onBeforeRender(null, sceneWith(0x05060f));
  assert.ok(mat.uniforms.uDay.value < 0.05);
  dome.onBeforeRender(null, sceneWith(0x87ceeb));
  assert.ok(mat.uniforms.uDay.value > 0.95);
});

test('the sea follows the scene sky: horizon colour, fog distance and time of day', () => {
  const ocean = createOcean(500);
  const u = ocean.material.uniforms;
  const night = sceneWith(0x05060f); night.fog.near = 300; night.fog.far = 1000;
  ocean.onBeforeRender(null, night);
  assert.ok(u.uDay.value < 0.05);
  assert.equal(u.uFogNear.value, 300);
  assert.equal(u.uFogFar.value, 1000);
  assert.ok(Math.abs(u.uHorizon.value.b - night.fog.color.b) < 1e-9);
  ocean.onBeforeRender(null, sceneWith(0x87ceeb));
  assert.ok(u.uDay.value > 0.95);
});
