import * as THREE from 'three';

// beat order: red and blue chase one at a time; white flashes once per round, brightest
const SEQ = ['red', 'blue', 'red', 'blue', 'white'];
const COLORS = { red: 0xff0000, white: 0xffffff, blue: 0x0030ff };
const OFF = 0.15;
const ON = { red: 6, blue: 9, white: 16 };
const GLOW = { red: 0.5, blue: 0.7, white: 1.2 };

export function createSiren(model, stepSeconds = 0.18) {
  const mats = {}, lights = {};
  model.updateWorldMatrix(true, true);
  const span = Math.max(...new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).toArray());
  model.traverse((o) => {
    const part = o.isMesh && o.geometry.userData.siren;
    if (!part) return;
    mats[part] = new THREE.MeshStandardMaterial({
      color: COLORS[part], emissive: COLORS[part],
      emissiveIntensity: OFF, roughness: 0.35,
    });
    o.material = mats[part];
    const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    c.y += span * 0.04;
    model.worldToLocal(c);
    const light = new THREE.PointLight(COLORS[part], 0, span * 1.2);
    light.position.copy(c);
    model.add(light);
    lights[part] = light;
  });

  return function update(time, on = true) {
    const active = SEQ[Math.floor(time / stepSeconds) % SEQ.length];
    for (const part of Object.keys(mats)) {
      const lit = on && part === active;
      mats[part].emissiveIntensity = lit ? (ON[part] ?? 6) : OFF;
      lights[part].intensity = lit ? (GLOW[part] ?? 0.5) * span * span : 0;
    }
  };
}
