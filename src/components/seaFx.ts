import * as THREE from 'three';
import { createSkyState, fbm, readSky } from './skyClouds.ts';

// Foam trail behind a ship. It is a flat wedge that follows the ship it is added to; no other wiring is needed.
// The ship's stern is the +X side of its local frame (the transport ship in prisonGeometry.tsx).

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** RGBA pixels of the wake: u runs from the ship (0) to far behind it (1), v across. White foam, bright along both edges of the V and in the propeller wash. */
export function makeWakeTextureData(w = 64, h = 128, seed = 9): Uint8Array {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;                       // along the wake
      const v = (y + 0.5) / h;                       // across: 0.5 is the middle
      const c = Math.abs(v - 0.5);
      const near = 1 - u;
      const edge = Math.exp(-Math.pow((c - 0.40) / 0.06, 2));
      const core = Math.exp(-Math.pow(c / 0.10, 2)) * 0.8;
      const n = fbm(u * 14, v * 6, seed);
      const a = (edge * 0.9 + core) * Math.pow(near, 1.4) * (0.45 + 0.9 * n) * (1 - clamp((c - 0.46) / 0.04, 0, 1));
      const i = (y * w + x) * 4;
      data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = Math.round(clamp(a, 0, 1) * 255);
    }
  }
  return data;
}

let wakeTexture: THREE.DataTexture | null = null;

/** A foam wedge that starts at the ship's stern and widens behind it. Add it to the ship: `ship.add(createWake())`. */
export function createWake(length = 70): THREE.Mesh {
  if (!wakeTexture) {
    wakeTexture = new THREE.DataTexture(makeWakeTextureData(64, 128, 9), 64, 128, THREE.RGBAFormat);
    wakeTexture.magFilter = THREE.LinearFilter;
    wakeTexture.minFilter = THREE.LinearFilter;
    wakeTexture.generateMipmaps = false;
    wakeTexture.needsUpdate = true;
  }
  const x0 = 9, x1 = 9 + length, w0 = 1.8, w1 = 11;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x0, 0, -w0, x0, 0, w0, x1, 0, w1, x1, 0, -w1]), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 1, 1, 0]), 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const mat = new THREE.MeshBasicMaterial({ map: wakeTexture, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'wake';
  mesh.position.y = -0.5; // just above the water line of the ship
  mesh.renderOrder = 2;
  const sky = createSkyState();
  mesh.onBeforeRender = (_renderer, scene) => {
    readSky(scene, sky);
    mat.color.setScalar(0.25 + 0.75 * sky.day); // foam is not white at night
  };
  return mesh;
}
