import * as THREE from 'three';

const ORDER = ['red', 'white', 'blue'];
const COLORS = { red: 0xff0000, white: 0xffffff, blue: 0x0030ff };

export function createSiren(model, stepSeconds = 0.18) {
  const mats = {};
  model.traverse((o) => {
    const part = o.isMesh && o.geometry.userData.siren;
    if (!part) return;
    mats[part] = new THREE.MeshStandardMaterial({
      color: COLORS[part], emissive: COLORS[part],
      emissiveIntensity: 0.15, roughness: 0.35,
    });
    o.material = mats[part];
  });

  return function update(time, on = true) {
    const active = ORDER[Math.floor(time / stepSeconds) % 3];
    for (const part of ORDER) {
      if (mats[part]) mats[part].emissiveIntensity = on && part === active ? 2 : 0.15;
    }
  };
}
