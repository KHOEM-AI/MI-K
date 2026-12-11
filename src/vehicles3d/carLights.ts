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
  const WDY = 0.016; // wheel ring radius and height, fractions of car length
  const WBLADES = 5, WSWEEP = -1.1; // turbine blade count and swirl (radians; negative = other direction)
  const tails: T.MeshStandardMaterial[] = [];
  const beams: T.SpotLight[] = [];
  for (const s of [-1, 1]) {
    const y = h * 0.28, w = s * wid * 0.3;
    const p = hit(at(len, y, w), at(-1, 0, 0));
    const l = Math.max(p ? p[L] * FRONT : 0, len * 0.38) + 0.02;
    const pos = at(l, y, w);
    const beam = new T.SpotLight(0xffffff, 0, 8, 0.5, 0.5);
    beam.position.copy(at(l + 0.04, y, w));
    beam.target.position.copy(at(len * 1.4, 0, w));
    root.add(beam, beam.target);
    beams.push(beam);

    const end = (y2: number, w2: number) => hit(at(-len, y2, w2), at(1, 0, 0)) ?? at(-len / 2, y2, w2);
    tails.push(glow(new T.BoxGeometry(L === "x" ? 0.03 : wid * 0.16, 0.035, L === "z" ? 0.03 : wid * 0.16), 0xff1010, end(h * 0.5, s * wid * 0.28), 0.5).mat);

    for (const f of [-1, 1]) {
      let min = Infinity, max = -Infinity;
      for (const v of verts) {
        const vl = v[L] * FRONT;
        if (v.y < len * 0.012 && vl * f > 0 && v[W] * s > wid * 0.25) { min = Math.min(min, vl); max = Math.max(max, vl); }
      }
      const cl = (min <= max ? (min + max) / 2 : f * len * 0.31) - (f > 0 ? len * 0.077 : 0), cy = len * ((f > 0 ? 0.074 : 0.082) + WDY);
      let face = 0;
      for (const v of verts)
        if (Math.hypot(v[L] * FRONT - cl, v.y - cy) < len * 0.05) face = Math.max(face, v[W] * s);
      // Measure each tire independently from the model vertices.
      const tireRadii = verts
        .filter(v =>
          Math.abs(v[L] * FRONT - cl) < len * 0.10 &&
          Math.abs(v.y - cy) < len * 0.12 &&
          v[W] * s > wid * 0.25
        )
        .map(v => Math.hypot(v[L] * FRONT - cl, v.y - cy))
        .filter(r => r > len * 0.025 && r < len * 0.14)
        .sort((a, b) => a - b);

      void tireRadii; const wheelRadius = len * (f > 0 ? 0.064 : 0.062); // front : rear

      const ring = glow(new T.TorusGeometry(wheelRadius, 0.008, 8, 40), 0x0088ff, at(cl, cy, s * len * (f > 0 ? 0.264 : 0.291)), 2).mesh;
      { const m = ring.material as T.MeshStandardMaterial; m.color.set(0xe8eef5); m.emissive.set(0x1a222c); m.emissiveIntensity = 0.4; m.metalness = 1; m.roughness = 0.12; m.envMap = env; m.envMapIntensity = 1.4; }
      if (W === "x") ring.rotation.y = Math.PI / 2;
      else ring.rotation.x = -s * (f > 0 ? 0.030 : 0.075); // wheel camber
      void face;
      const holder = new T.Group(), spin = new T.Group();
      holder.position.copy(ring.position);
      holder.rotation.copy(ring.rotation);
      spin.name = "wheel";
      spin.userData.axis = [0, 0, L === "x" ? -FRONT : FRONT];
      const RR = wheelRadius;
      for (let i = 0; i < WBLADES; i++) {
        const q0 = (i * Math.PI * 2) / WBLADES;
        const pts: T.Vector3[] = [];
        for (let k = 0; k <= 14; k++) {
          const u = k / 14, r = RR * (0.12 + 0.86 * u), th = q0 + WSWEEP * u;
          pts.push(new T.Vector3(-Math.sin(th) * r, Math.cos(th) * r, 0));
        }
        const bm = (ring.material as T.MeshStandardMaterial).clone();
        const blade = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 28, 0.008, 8), bm);
        blade.onBeforeRender = () => {
          const on = !!(window as any).__wheelGlow;
          bm.color.set(on ? 0x00bfff : 0xe8eef5); bm.emissive.set(on ? 0x00bfff : 0x1a222c);
          bm.emissiveIntensity = on ? 1.6 : 0.4; bm.metalness = on ? 0 : 1;
        };
        spin.add(blade);
      }
      const hub = new T.Mesh(new T.CylinderGeometry(RR * 0.14, RR * 0.14, 0.012, 20), ring.material);
      hub.rotation.x = Math.PI / 2;
      spin.add(hub);
      holder.add(spin);
      root.add(holder);
    }
}

  const A = 20, B = 10, N = A + B;
  const strips: { mat: T.MeshStandardMaterial; mesh: T.Mesh; i: number }[] = [];
  for (const s of [-1, 1]) {
    const pts: T.Vector3[] = [];
    let prev = len * 0.45;
    for (let i = 0; i <= A; i++) {
      const k = i / A, w = s * wid * (0.03 + 0.38 * k), y = h * (0.4 + 0.12 * k * k * k);
      let far = -Infinity;
      for (const dy of [-0.03, -0.015, 0, 0.015, 0.03]) {
        const p = hit(at(len, y + h * dy, w), at(-1, 0, 0));
        if (p) far = Math.max(far, p[L] * FRONT);
      }
      prev = far > prev - len * 0.06 ? far : prev - len * 0.012;
      pts.push(at(prev + 0.012, y, w));
    }
    let high = pts[A].y;
    for (let i = 1; i <= B; i++) {
      const l = prev - len * 0.017 * i, w = s * wid * 0.41;
      const p = hit(at(l, h * 2, w), new T.Vector3(0, -1, 0));
      if (p) high = p.y + 0.012;
      pts.push(at(l, high, w));
    }
    for (let i = 0; i < N; i++) {
      const d = pts[i + 1].clone().sub(pts[i]);
      const mid = pts[i].clone().add(pts[i + 1]).multiplyScalar(0.5);
      const { mat, mesh } = glow(new T.BoxGeometry(d.length() * 1.1, 0.014, 0.014), 0x66ccff, mid, 1.2);
      mesh.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), d.normalize());
      strips.push({ mat, mesh, i });
    }
  }
  // rear turn signal: runs just above the red tail light, then bends up the rear corner (sweeps centre -> outside)
  const R = 28, RY = 0.6;
  const rearStrips: { mat: T.MeshStandardMaterial; mesh: T.Mesh; i: number }[] = [];
  for (const sd of [-1, 1]) {
    const pts: T.Vector3[] = [];
    let prev = -len * 0.5;
    for (let i = 0; i <= R; i++) {
      const k = i / R;
      const up = k > 0.75 ? Math.pow((k - 0.75) / 0.25, 2) : 0;
      const w = sd * wid * (0.04 + 0.37 * k), y = h * (RY + 0.12 * up);
      let far = Infinity;
      for (const dy of [-0.02, 0, 0.02]) {
        const p = hit(at(-len, y + h * dy, w), at(1, 0, 0));
        if (p) far = Math.min(far, p[L] * FRONT);
      }
      if (far < -len * 0.3) prev = far;
      pts.push(at(prev - 0.014, y, w));
    }
    for (let i = 0; i < R; i++) {
      const d = pts[i + 1].clone().sub(pts[i]);
      const mid = pts[i].clone().add(pts[i + 1]).multiplyScalar(0.5);
      const { mat, mesh } = glow(new T.BoxGeometry(d.length() * 1.1, 0.014, 0.014), 0xff8c00, mid, 3);
      mesh.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), d.normalize());
      mesh.visible = false;
      rearStrips.push({ mat, mesh, i });
    }
  }
  const key = [[0, 0.445], [0.08, 0.437], [0.16, 0.426], [0.23, 0.42], [0.28, 0.47]];
  const half: number[][] = [];
  for (let i = 0; i <= 28; i++) {
    const a = i * 0.01, j = Math.max(1, key.findIndex((k) => k[0] >= a - 1e-9));
    const [a0, y0] = key[j - 1], [a1, y1] = key[j];
    half.push([a, h * (y0 + ((y1 - y0) * (a - a0)) / (a1 - a0))]);
  }
  const side = (d: number) => half.map(([a, y0]) => {
    const w = d * wid * a;
    let far = -Infinity, y = y0;
    for (const dy of [-0.012, 0, 0.012]) {
      const p = hit(at(len, y0 + h * dy, w), at(-1, 0, 0));
      if (p) far = Math.max(far, p[L] * FRONT);
    }
    // follow the real body height: ray from above at the measured front position
    if (far > len * 0.3) {
      const top = hit(at(far - 0.02, h * 2, w), new T.Vector3(0, -1, 0));
      if (top && Math.abs(top.y - y0) < h * 0.08) y = top.y;
    }
    return { w, y, l: far > len * 0.3 ? far : len * 0.45 };
  });
  const line = [...side(-1).slice(1).reverse(), ...side(1)];
  const win = 6;
  const smooth = line.map((q, i) => {
    const n = line.slice(Math.max(0, i - win), i + win + 1);
    const avgL = n.reduce((t, v) => t + v.l, 0) / n.length;
    const avgY = n.reduce((t, v) => t + v.y, 0) / n.length;
    return at(Math.max(q.l, avgL) + 0.008, (q.y + avgY) / 2, q.w);
  });
  const drl = glow(new T.TubeGeometry(new T.CatmullRomCurve3(smooth), 160, 0.0045, 8), 0x66ccff, new T.Vector3(), 1.6);
  let top = at(0, h, 0), best = -1;
  for (let i = -4; i <= 4; i++) {
    const p = hit(at(i * len * 0.05, h * 2, 0), new T.Vector3(0, -1, 0));
    if (p && p.y > best) { best = p.y; top = p; }
  }
  const siren: any[] = [];

  const paint = (m: T.MeshStandardMaterial, color: number, power: number) => {
    m.color.set(color); m.emissive.set(color); m.emissiveIntensity = power;
  };
  const tick = (t: number, s: Lamps) => {
    const blink = Math.floor(t * 3) % 2 === 0;
    const phase = (t * 1.3) % 1, lit = (phase / 0.65) * N;
    strips.forEach(({ mat, mesh, i }) => {
      mesh.visible = s.signal && phase < 0.85 && i <= lit;
      paint(mat, 0xff8c00, 3);
    });
    drl.mesh.visible = !s.signal;
    const litR = (phase / 0.65) * R;
    rearStrips.forEach(({ mat, mesh, i }) => {
      mesh.visible = s.signal && phase < 0.85 && i <= litR;
      paint(mat, 0xff8c00, 3);
    });
    paint(drl.mat, s.head ? 0xffffff : 0x66ccff, s.head ? 2.5 : 1.6);
    beams.forEach((b) => { b.intensity = s.head ? 30 : 0; });
    tails.forEach((m) => { m.emissiveIntensity = s.head ? 2 : 0.5; });
    const turn = Math.floor(t * 4) % 2;
    
  };
  return { root, tick };
}
