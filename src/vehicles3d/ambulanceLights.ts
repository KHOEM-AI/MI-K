import * as T from "three";
// Lamps for the ambulance: 2 white headlights, 2 red/blue siren lamps on the roof, 2 red rear stop lights.
// New glowing pieces are added as children of the loaded model (its own materials are untouched).
// Positions come from the model's bounding box (simple and reliable for van shapes).
// If the lamps land on the wrong end of the van, change AMBULANCE_FRONT to -1.
export const AMBULANCE_FRONT = 1;
const RED = 0xff1a1a, BLUE = 0x1a5bff, WHITE = 0xfff3d0, DARK = 0x180606, DIMRED = 0x7a0000;

export interface AmbulanceLights {
  group: T.Group;
  update: (seconds: number) => void;
}

export function addAmbulanceLights(m: T.Object3D): AmbulanceLights {
  m.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(m);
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
    lamp(d, len * 0.045, len * 0.09, at(front + d * 0.55, h * 0.3, s * wid * 0.31), WHITE, WHITE, 0);
    // rear stop lights: on the rear face
    lamp(d, len * 0.045, len * 0.09, at(rear - d * 0.55, h * 0.34, s * wid * 0.36), RED, DIMRED, 0);
    // roof siren lamps: red and blue take turns
    lamp(len * 0.06, d * 1.4, len * 0.08, at(s * len * 0.26, h + d * 0.75, s * wid * 0.24), s > 0 ? BLUE : RED, DARK, s > 0 ? 1 : 0);
  }

  m.add(group);
  const update = (t: number) => {
    const tick = Math.floor(t * 4) % 2; // 4 flashes a second, red and blue take turns
    for (const k of lamps) k.mat.color.setHex(tick === k.phase ? k.on : k.off);
  };
  return { group, update };
}
