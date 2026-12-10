import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const FRONT = 1;
export type Lamps = { head: boolean; siren: boolean; signal: boolean };

export function dressCar(car: T.Object3D, gl: T.WebGLRenderer) {
  const env = new T.PMREMGenerator(gl).fromScene(new RoomEnvironment()).texture;
  car.updateMatrixWorld(true);
  const verts: T.Vector3[] = [];
  car.traverse((o) => {
    const m = o as T.Mesh;
    if (!m.isMesh) return;
    m.material = new T.MeshStandardMaterial({ color: 0x141a24, metalness: 0.7, roughness: 0.28, envMap: env });
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) verts.push(new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  });
  const size = new T.Box3().setFromObject(car).getSize(new T.Vector3());
  const L = size.x > size.z ? "x" : "z", W = L === "x" ? "z" : "x";
  const len = size[L], wid = size[W], h = size.y;
  const at = (l: number, y: number, w: number) => {
    const v = new T.Vector3(0, y, 0);
    v[L] = l * FRONT; v[W] = w;
    return v;
  };
  const ray = new T.Raycaster();
  const hit = (from: T.Vector3, dir: T.Vector3) => {
    ray.set(from, dir.normalize());
    return ray.intersectObject(car, true)[0]?.point;
  };
  const root = new T.Group();
  root.add(car);

  const glow = (geo: T.BufferGeometry, color: number, p: T.Vector3, power: number) => {
    const mat = new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: power });
    const mesh = new T.Mesh(geo, mat);
    mesh.position.copy(p);
    root.add(mesh);
    return { mat, mesh };
  };
  const faceL = (m: T.Mesh) => { if (L === "x") m.rotation.y = Math.PI / 2; };

  const pearls: T.MeshStandardMaterial[] = [], rear: T.MeshStandardMaterial[] = [], tails: T.MeshStandardMaterial[] = [];
  const beams: T.SpotLight[] = [];
  for (const s of [-1, 1]) {
    const y = h * 0.28, w = s * wid * 0.3;
    const p = hit(at(len, y, w), at(-1, 0, 0));
    const l = Math.max(p ? p[L] * FRONT : 0, len * 0.38) + 0.02;
    const pos = at(l, y, w);
    pearls.push(glow(new T.SphereGeometry(0.026, 20, 14), 0xffffff, pos, 0.8).mat);
    faceL(glow(new T.TorusGeometry(0.037, 0.006, 8, 32), 0xffffff, pos, 1.2).mesh);
    const beam = new T.SpotLight(0xffffff, 0, 8, 0.5, 0.5);
    beam.position.copy(at(l + 0.04, y, w));
    beam.target.position.copy(at(len * 1.4, 0, w));
    root.add(beam, beam.target);
    beams.push(beam);

    const end = (y2: number, w2: number) => hit(at(-len, y2, w2), at(1, 0, 0)) ?? at(-len / 2, y2, w2);
    tails.push(glow(new T.BoxGeometry(L === "x" ? 0.03 : wid * 0.16, 0.035, L === "z" ? 0.03 : wid * 0.16), 0xff1010, end(h * 0.5, s * wid * 0.28), 0.5).mat);
    rear.push(glow(new T.SphereGeometry(0.022, 16, 12), 0x444444, end(h * 0.4, s * wid * 0.4), 0.2).mat);

    for (const f of [-1, 1]) {
      let min = Infinity, max = -Infinity;
      for (const v of verts) {
        const vl = v[L] * FRONT;
        if (v.y < len * 0.012 && vl * f > 0 && v[W] * s > wid * 0.25) { min = Math.min(min, vl); max = Math.max(max, vl); }
      }
      const cl = min <= max ? (min + max) / 2 : f * len * 0.31, cy = len * 0.085;
      let face = 0;
      for (const v of verts)
        if (Math.hypot(v[L] * FRONT - cl, v.y - cy) < len * 0.05) face = Math.max(face, v[W] * s);
      const ring = glow(new T.TorusGeometry(len * 0.048, 0.008, 8, 40), 0x0088ff, at(cl, cy, s * ((face || wid / 2) + 0.008)), 2).mesh;
      if (W === "x") ring.rotation.y = Math.PI / 2;
      const holder = new T.Group(), spin = new T.Group();
      holder.position.copy(ring.position);
      holder.rotation.copy(ring.rotation);
      spin.name = "wheel";
      spin.userData.axis = [0, 0, L === "x" ? -FRONT : FRONT];
      for (let i = 0; i < 5; i++) {
        const bar = new T.Mesh(new T.BoxGeometry(0.008, len * 0.046, 0.006), ring.material);
        const q = (i * Math.PI * 2) / 5;
        bar.position.set(-Math.sin(q) * len * 0.023, Math.cos(q) * len * 0.023, 0);
        bar.rotation.z = q;
        spin.add(bar);
      }
      holder.add(spin);
      root.add(holder);
    }
  }

  let top = at(0, h, 0), best = -1;
  for (let i = -4; i <= 4; i++) {
    const p = hit(at(i * len * 0.05, h * 2, 0), new T.Vector3(0, -1, 0));
    if (p && p.y > best) { best = p.y; top = p; }
  }
  const siren = [0xff0000, 0x0050ff].map((color, i) => {
    const p = top.clone().add(at(0, 0.02, (i ? 1 : -1) * wid * 0.09));
    const { mat } = glow(new T.BoxGeometry(L === "x" ? 0.04 : wid * 0.14, 0.045, L === "z" ? 0.04 : wid * 0.14), color, p, 0.2);
    const light = new T.PointLight(color, 0, 4);
    light.position.copy(p).y += 0.1;
    root.add(light);
    return { mat, light };
  });

  const paint = (m: T.MeshStandardMaterial, color: number, power: number) => {
    m.color.set(color); m.emissive.set(color); m.emissiveIntensity = power;
  };
  const tick = (t: number, s: Lamps) => {
    const blink = Math.floor(t * 3) % 2 === 0;
    pearls.forEach((m) => {
      if (s.signal && blink) paint(m, 0xffa000, 3);
      else paint(m, 0xffffff, s.head ? 4 : 0.8);
    });
    rear.forEach((m) => paint(m, s.signal && blink ? 0xffa000 : 0x444444, s.signal && blink ? 3 : 0.2));
    beams.forEach((b) => { b.intensity = s.head ? 30 : 0; });
    tails.forEach((m) => { m.emissiveIntensity = s.head ? 2 : 0.5; });
    const turn = Math.floor(t * 4) % 2;
    siren.forEach(({ mat, light }, i) => {
      const on = s.siren && turn === i;
      mat.emissiveIntensity = on ? 5 : 0.2;
      light.intensity = on ? 6 : 0;
    });
  };
  return { root, tick };
}
