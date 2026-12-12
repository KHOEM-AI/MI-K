import * as T from "three";
// Lamps for the ambulance: 2 white headlights, 2 red/blue siren lamps on the roof, and on each rear corner
// a cluster of 3 lamps (amber turn signal, red tail/brake light, amber turn signal).
// The box is computed in the model's LOCAL space (world positions are converted back), so lamps
// stay glued to the van even when the model root carries its own transform.
// If the lamps land on the wrong end of the van, change AMBULANCE_FRONT to -1.
export const AMBULANCE_FRONT = 1;
const RED = 0xff1a1a, BLUE = 0x1a5bff, WHITE = 0xfff3d0, DARK = 0x180606;
const AMBER = 0xff9a00, AMBER_OFF = 0x5b3500, TAIL = 0xc00c0c, BRAKE = 0xff2a2a;

// Rear corner lamps, one cluster on each side: amber turn signal on top, red tail/brake light in the middle,
// amber turn signal below. Every number is a fraction of the model box, so the lamps follow the model size:
// change a number and reload the page to move or resize a lamp.
export const REAR_LAMPS = {
  across: 0.455, // distance of the lamp centre from the middle, as a fraction of the van width
  width: 0.065, // lamp width, as a fraction of the van width
  top: [0.43, 0.77] as [number, number], // upper amber signal: from-to, as a fraction of the van height
  mid: [0.31, 0.43] as [number, number], // red tail / brake light
  low: [0.13, 0.31] as [number, number], // lower amber signal
};

export interface AmbulanceLights {
  group: T.Group;
  update: (seconds: number) => void;
  setBrake: (on: boolean) => void; // red tail lights get brighter while braking
}

export function addAmbulanceLights(m: T.Object3D): AmbulanceLights {
  m.updateMatrixWorld(true);

  // Baked lamps: if the GLB already has LAMP_* nodes (ambulance-s01-lights.glb), animate those
  // and skip the generated boxes below. Without LAMP_* nodes the code below works as before.
  const baked: { mat: T.MeshStandardMaterial; kind: "red" | "blue" | "amber" | "white" | "tail"; base: T.Color; clear?: T.Color }[] = [];
  m.traverse((o) => {
    const mesh = o as T.Mesh;
    if (!mesh.isMesh || !/^LAMP_/.test(mesh.name)) return;
    const mat = (mesh.material as T.MeshStandardMaterial).clone(); // own material per lamp, so lamps flash separately
    mesh.material = mat;
    mat.toneMapped = false; // keep lamp colours exact (red must not shift to orange)
    const [, code = "", color = ""] = mesh.name.split("_");
    const kind = code === "R01" || code === "R02" ? "tail" : (color as "red" | "blue" | "amber" | "white");
    // Roof lamps keep their coloured lens. Every other lamp has a clear lens (LAMP_CLEAR in the GLB) and only shows
    // its colour (from the node name) while the lights are on and the lamp is lit.
    const roof = /^(F0[1-9]|F1[01]|R0[3-6])$/.test(code);
    const lampColors: Record<string, number> = { red: 0xff2a2a, blue: 0x1a5bff, amber: 0xff9a00, white: 0xffffff };
    baked.push({
      mat, kind,
      base: roof ? mat.color.clone() : new T.Color(lampColors[color] ?? 0xffffff),
      clear: roof ? undefined : mat.color.clone(),
    });
  });
  // With baked lamps the GLB supplies the roof, tail and signal lamps; only the generated headlights are still
  // added below. Baked lamps are part of the body (hiding them would leave holes), so "off" means dim.
  let braking = false, enabled = true;
  // level 0 = off (dark glass), 1 = fully lit. The base colour is dimmed too: with only the glow changing, the lamp
  // keeps its colour in daylight and a flash cannot be seen.
  const setLamp = (k: { mat: T.MeshStandardMaterial; base: T.Color; kind: string; clear?: T.Color }, level: number) => {
    if (k.clear) { // clear lens: lerp from clear glass to the lamp colour, glow in that colour
      k.mat.color.copy(k.clear).lerp(k.base, level);
      k.mat.emissive.copy(k.base);
    } else {
      k.mat.color.copy(k.base).multiplyScalar(0.12 + 0.88 * level);
    }
    k.mat.emissiveIntensity = (k.kind === "amber" ? 1 : 2) * level; // amber glows less, otherwise it turns yellow
  };
  const updateBaked = (t: number) => {
    if (!enabled) return;
    const tick = Math.floor(t * 4) % 2; // red and blue take turns, as before
    const blinkOn = Math.floor(t * 3) % 2 === 0; // amber: about 1.5 flashes a second
    for (const k of baked) {
      const lit = k.kind === "red" ? tick === 0 : k.kind === "blue" ? tick === 1 : k.kind === "amber" ? blinkOn : true;
      setLamp(k, k.kind === "tail" ? (braking ? 1 : 0.85) : lit ? 1 : 0);
    }
  };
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
  if (baked.length > 0) {
    // The viewer's Lights button sets group.visible: hide the generated headlights, dim the baked lamps.
    Object.defineProperty(group, "visible", {
      get: () => enabled,
      set: (v: boolean) => { enabled = v; if (!v) for (const k of baked) setLamp(k, k.clear ? 0 : 0.1); },
    });
  }
  const lamps: { mat: T.MeshBasicMaterial; on: number; off: number; phase: number }[] = [];
  const lamp = (sl: number, hh: number, sw: number, p: T.Vector3, on: number, off: number, phase: number) => {
    const mat = new T.MeshBasicMaterial({ color: on, toneMapped: false });
    const geo = L === "x" ? new T.BoxGeometry(sl, hh, sw) : new T.BoxGeometry(sw, hh, sl);
    const mesh = new T.Mesh(geo, mat);
    mesh.position.copy(p);
    group.add(mesh);
    lamps.push({ mat, on, off, phase });
  };

  // Rear corner lamps. Each one sits against the real rear surface of the van: the most rearward vertices
  // inside its area say where that surface is (the first 5% are ignored, they are odd vertices that stick out).
  const rearLamps: { mat: T.MeshBasicMaterial; kind: "signal" | "tail" }[] = [];
  let brake = false;
  const rearSurface = (y0: number, y1: number, wc: number, ww: number): number => {
    const lo = box.min.y + h * y0, hi = box.min.y + h * y1;
    const xs: number[] = [];
    for (const v of verts) {
      if (v.y < lo || v.y > hi) continue;
      const w = v[W] - ctr[W];
      if (w < wc - ww / 2 || w > wc + ww / 2) continue;
      xs.push(F * (v[L] - ctr[L])); // negative = towards the rear
    }
    if (xs.length < 20) return F * rear;
    // The side wall has vertices along the whole length, so a plain percentile lands on the side wall and the
    // lamps float in the middle of the van. The rear face is a flat wall: many vertices at almost the same x.
    // Look at the rear 12% only and take the rearmost slice that is dense enough.
    const lowest = -len * 0.5, bins = 60, bw = (len * 0.12) / bins;
    const cnt: number[] = new Array(bins).fill(0);
    for (const x of xs) {
      const k = Math.floor((x - lowest) / bw);
      if (k >= 0 && k < bins) cnt[k]++;
    }
    const peak = Math.max(...cnt);
    if (peak < 6) return lowest;
    let j = 0;
    while (j < bins - 1 && cnt[j] < peak * 0.25) j++;
    return Math.min(lowest + (j + 0.5) * bw, lowest + len * 0.04);
  };
  const rearCluster = (s: number) => {
    const ww = wid * REAR_LAMPS.width, wc = s * wid * REAR_LAMPS.across;
    const t = len * 0.006; // lamp thickness
    const parts: [[number, number], number, "signal" | "tail"][] = [
      [REAR_LAMPS.top, AMBER, "signal"], [REAR_LAMPS.mid, TAIL, "tail"], [REAR_LAMPS.low, AMBER, "signal"],
    ];
    for (const [[y0, y1], color, kind] of parts) {
      const gap = (y1 - y0) * 0.06; // small gap between neighbouring lamps
      const a = y0 + gap, b = y1 - gap;
      const c = rearSurface(a, b, wc, ww) - t * 0.5 - len * 0.002; // just outside the surface
      const mat = new T.MeshBasicMaterial({ color, toneMapped: false });
      const geo = L === "x" ? new T.BoxGeometry(t, h * (b - a), ww) : new T.BoxGeometry(ww, h * (b - a), t);
      const mesh = new T.Mesh(geo, mat);
      mesh.position.copy(at(F * c, (h * (a + b)) / 2, wc));
      group.add(mesh);
      rearLamps.push({ mat, kind });
    }
  };

  for (const s of [-1, 1]) {
    // headlights: low on the front face, slightly beyond it so they are not hidden inside the body
    if (!baked.length) lamp(d, len * 0.03, len * 0.06, at(front + d * 0.15, h * 0.24, s * wid * 0.22), WHITE, WHITE, 0);
    // rear corner lamps: amber signal, red tail light, amber signal
    if (!baked.length) rearCluster(s);
    // roof siren lamps: red and blue take turns
    if (!baked.length) lamp(len * 0.07, d * 1.4, len * 0.09, at(len * 0.02, h + d * 0.75, s * wid * 0.16), s > 0 ? BLUE : RED, DARK, s > 0 ? 1 : 0);
  }

  m.add(group);
  const update = (t: number) => {
    updateBaked(t);
    const tick = Math.floor(t * 4) % 2; // 4 flashes a second, red and blue take turns
    for (const k of lamps) k.mat.color.setHex(tick === k.phase ? k.on : k.off);
    const blinkOn = Math.floor(t * 3) % 2 === 0; // turn signals: about 1.5 flashes a second
    for (const k of rearLamps) k.mat.color.setHex(k.kind === "tail" ? (brake ? BRAKE : TAIL) : (blinkOn ? AMBER : AMBER_OFF));
  };
  return { group, update, setBrake: (on: boolean) => { brake = on; braking = on; } };
}
