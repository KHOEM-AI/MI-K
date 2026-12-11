import * as T from "three";
// Lamps for the ambulance: 2 white headlights, 2 red/blue siren lamps on the roof, 2 red rear stop lights.
// The box is computed in the model's LOCAL space (world positions are converted back), so lamps
// stay glued to the van even when the model root carries its own transform.
// If the lamps land on the wrong end of the van, change AMBULANCE_FRONT to -1.
export const AMBULANCE_FRONT = 1;
const RED = 0xff1a1a, BLUE = 0x1a5bff, WHITE = 0xfff3d0, DARK = 0x180606, DIMRED = 0x7a0000;

export interface AmbulanceLights {
  group: T.Group;
  update: (seconds: number) => void;
}

export function addAmbulanceLights(m: T.Object3D): AmbulanceLights {
  m.updateMatrixWorld(true);
  const inv = m.matrixWorld.clone().invert();
  // sample the model's vertices in local space to get a tight local bounding box
  const verts: T.Vector3[] = [];
  m.traverse((o) => {
    const mesh = o as T.Mesh;
    if (!mesh.isMesh || mesh.name === "ambulance_lights") return;
    const p = mesh.geometry.attributes.position;
    if (!p) return;
    const step = Math.max(1, Math.floor(p.count / 100000));
    for (let i = 0; i < p.count; i += step) {
      verts.push(new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld.clone().premultiply(inv)));
    }
  });
  const box = new T.Box3().setFromPoints(verts);
  const size = box.getSize(new T.Vector3());
  const ctr = box.getCenter(new T.Vector3());
  const L: "x" | "z" = size.x >= size.z ? "x" : "z";
  const W: "x" | "z" = L === "x" ? "z" : "x";
  const len = size[L], wid = size[W], h = size.y;
  const F = AMBULANCE_FRONT;
  const front = F * len * 0.5;    // front face along L
  const rear = -F * len * 0.5;    // rear face along L
  const d = len * 0.02;           // lamp thickness

  // l: along the van (+ = front), y: up from the floor, w: across (+/-)
  const at = (l: number, y: number, w: number) => {
    const v = new T.Vector3();
    v[L] = ctr[L] + l; v.y = box.min.y + y; v[W] = ctr[W] + w;
    return v;
  };

  const group = new T.Group();
  group.name = "ambulance_lights";
  const lamps: { mat: T.MeshBasicMaterial; on: number; off: number; phase: number }[] = [];
  const lamp = (sl: number, hh: number, sw: number, p: T.Vector3, on: number, off: number, phase: number) => {
    const mat = new T.MeshBasicMaterial({ color: on, toneMapped: false });
    const geo = L === "x" ? new T.BoxGeometry(sl, hh, sw) : new T.BoxGeometry(sw, hh, sl);
    const mesh = new T.Mesh(geo, mat);
    mesh.position.copy(p);
    group.add(mesh);
    lamps.push({ mat, on, off, phase });
  };

  for (const s of [-1, 1]) {
    // headlights: low on the front face, slightly beyond it so they are not hidden inside the body
    lamp(d, len * 0.03, len * 0.06, at(front + d * 0.15, h * 0.24, s * wid * 0.22), WHITE, WHITE, 0);
    // rear stop lights: on the rear face
    lamp(d, len * 0.028, len * 0.05, at(rear - d * 0.1, h * 0.42, s * wid * 0.4), RED, DIMRED, 0);
    // roof siren lamps: red and blue take turns
    lamp(len * 0.07, d * 1.4, len * 0.09, at(len * 0.02, h + d * 0.75, s * wid * 0.16), s > 0 ? BLUE : RED, DARK, s > 0 ? 1 : 0);
  }

  m.add(group);
  const update = (t: number) => {
    const tick = Math.floor(t * 4) % 2; // 4 flashes a second, red and blue take turns
    for (const k of lamps) k.mat.color.setHex(tick === k.phase ? k.on : k.off);
  };
  return { group, update };
}
