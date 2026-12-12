import * as T from "three";
import type { AmbulanceLights } from "./ambulanceLights";

// Fire truck (s14) lamps. The GLB is ONE fused mesh, so lamp shapes cannot be lit one by one:
// glowing lamps (core + halo) are placed over the model, as fractions of its box. Edit a number, reload.
export const FIRE_FRONT = 1; // change to -1 if the lamps land on the wrong end
type Kind = "red" | "blue" | "white" | "amber";
const COL: Record<Kind, number> = { red: 0xff1a1a, blue: 0x1a5bff, white: 0xfff3d0, amber: 0xff9a00 };
const DARK = 0x180606;
// l: 0.5 = front face, -0.5 = rear face (fraction of length); y: 0 = floor .. 1 = roof;
// w: across, fraction of width (0.5 = side face); sl/sh/sw: lamp size as fractions of length/height/width
interface Spec { l: number; y: number; w: number; sl: number; sh: number; sw: number; kind: Kind; phase: 0 | 1 }
export const FIRE_LAMPS: Spec[] = [];
const add = (l: number, y: number, w: number, sl: number, sh: number, sw: number, kind: Kind, phase: 0 | 1) =>
  FIRE_LAMPS.push({ l, y, w, sl, sh, sw, kind, phase });
for (const s of [-1, 1]) {
  const k: Kind = s < 0 ? "red" : "blue", p: 0 | 1 = s < 0 ? 0 : 1, k2: Kind = s < 0 ? "blue" : "red", p2: 0 | 1 = s < 0 ? 1 : 0;
  add(0.5, 0.3, s * 0.3, 0.012, 0.05, 0.13, k, p);      // front grille, lower row
  add(0.5, 0.4, s * 0.3, 0.012, 0.05, 0.13, k2, p2);    // front grille, upper row
  add(0.5, 0.17, s * 0.38, 0.012, 0.04, 0.09, "white", 0); // headlights
  add(0.4, 0.76, s * 0.2, 0.03, 0.03, 0.16, k, p);      // cab roof siren bar
  add(-0.5, 0.3, s * 0.36, 0.012, 0.06, 0.1, k, p);     // rear siren lamps
  add(-0.5, 0.5, s * 0.36, 0.012, 0.04, 0.1, "amber", 0); // rear warning lamps
  add(0.3, 0.45, s * 0.5, 0.05, 0.03, 0.012, k2, p2);   // side lamps
}

export function addFireTruckLights(m: T.Object3D): AmbulanceLights {
  m.updateMatrixWorld(true);
  const inv = m.matrixWorld.clone().invert();
  const pts: T.Vector3[] = [];
  m.traverse((o) => {
    const mesh = o as T.Mesh;
    if (!mesh.isMesh || mesh.name === "fire_lights") return;
    const p = mesh.geometry.attributes.position;
    if (!p) return;
    const step = Math.max(1, Math.floor(p.count / 50000));
    const mw = mesh.matrixWorld.clone().premultiply(inv);
    for (let i = 0; i < p.count; i += step) pts.push(new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(mw));
  });
  const box = new T.Box3().setFromPoints(pts);
  const size = box.getSize(new T.Vector3()), ctr = box.getCenter(new T.Vector3());
  const L: "x" | "z" = size.x >= size.z ? "x" : "z";
  const W: "x" | "z" = L === "x" ? "z" : "x";
  const len = size[L], wid = size[W], h = size.y, F = FIRE_FRONT;
  const group = new T.Group();
  group.name = "fire_lights";
  const lamps: { core: T.MeshBasicMaterial; halo: T.Mesh; spec: Spec }[] = [];
  for (const s of FIRE_LAMPS) {
    const a = len * s.sl, b = h * s.sh, c = wid * s.sw;
    const outL = Math.abs(s.l) >= 0.49 ? Math.sign(s.l) * a * 0.5 : 0;
    const outW = Math.abs(s.w) >= 0.49 ? Math.sign(s.w) * c * 0.5 : 0;
    const pos = new T.Vector3();
    pos[L] = ctr[L] + F * (s.l * len + outL);
    pos.y = box.min.y + s.y * h;
    pos[W] = ctr[W] + s.w * wid + outW;
    const geo = (k: number) => (L === "x" ? new T.BoxGeometry(a * k, b * k, c * k) : new T.BoxGeometry(c * k, b * k, a * k));
    const core = new T.MeshBasicMaterial({ color: COL[s.kind], toneMapped: false });
    const coreMesh = new T.Mesh(geo(1), core);
    const haloMat = new T.MeshBasicMaterial({
      color: COL[s.kind], transparent: true, opacity: 0.35, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    const halo = new T.Mesh(geo(2.4), haloMat);
    coreMesh.position.copy(pos);
    halo.position.copy(pos);
    group.add(coreMesh, halo);
    lamps.push({ core, halo, spec: s });
  }
  m.add(group);
  const update = (t: number) => {
    const tick = Math.floor(t * 4) % 2; // red and blue take turns, 4 flashes a second
    const blink = Math.floor(t * 3) % 2 === 0;
    for (const { core, halo, spec } of lamps) {
      const lit = spec.kind === "red" || spec.kind === "blue" ? tick === spec.phase : spec.kind === "amber" ? blink : true;
      core.color.setHex(lit ? COL[spec.kind] : DARK);
      halo.visible = lit;
    }
  };
  return { group, update, setBrake: () => {} };
}
