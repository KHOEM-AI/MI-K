// Per-model shapes for the KHOEM-AI line-up (S1-S15), used when there is no real .glb yet.
// buildVehicle() (the V99 hypercar) is left as it is; each model is that car reshaped, recoloured and given its own parts.
import type * as THREE from "three";
import { buildVehicle } from "./proceduralVehicle";

type Extra = "police" | "ambulance" | "fire" | "military" | "pickup";
interface Spec {
  L: number; H: number; W: number; wheel: number; paint: number;
  accent?: number; wing?: boolean; pipes?: boolean; matte?: boolean; extra?: Extra;
}

// L/H/W scale the body (length, height, width); wheel scales the tyres.
const SPECS: Record<string, Spec> = {
  s01: { L: 0.95, H: 1.0, W: 1.0, wheel: 1.0, paint: 0xc81e1e, pipes: true },
  s02: { L: 1.0, H: 0.9, W: 1.05, wheel: 1.05, paint: 0xf2c300, accent: 0x151515, wing: true, pipes: true },
  s03: { L: 1.05, H: 0.85, W: 1.08, wheel: 1.05, paint: 0xc8ccd4, accent: 0x2563eb, wing: true, pipes: true },
  s04: { L: 1.0, H: 1.35, W: 1.05, wheel: 1.2, paint: 0x2fa89a },
  s05: { L: 1.12, H: 1.1, W: 1.0, wheel: 1.0, paint: 0x15171c },
  s06: { L: 1.0, H: 1.5, W: 1.08, wheel: 1.05, paint: 0x6a8fb8 },
  s07: { L: 0.95, H: 1.5, W: 1.1, wheel: 1.45, paint: 0x4e7a33, matte: true },
  s08: { L: 1.2, H: 1.35, W: 1.1, wheel: 1.3, paint: 0xe06a10, extra: "pickup" },
  s09: { L: 1.0, H: 1.25, W: 1.04, wheel: 1.12, paint: 0x7a4bc4 },
  s10: { L: 0.7, H: 1.2, W: 0.9, wheel: 0.9, paint: 0x3bd1a3 },
  s11: { L: 1.0, H: 0.78, W: 1.1, wheel: 1.1, paint: 0xe8e8e8, accent: 0xd10f0f, wing: true, pipes: true },
  s12: { L: 1.1, H: 1.15, W: 1.02, wheel: 1.0, paint: 0xf4f4f4, extra: "police" },
  s13: { L: 1.25, H: 1.8, W: 1.1, wheel: 1.1, paint: 0xf6f6f6, accent: 0xd11a1a, extra: "ambulance" },
  s14: { L: 1.35, H: 1.85, W: 1.12, wheel: 1.25, paint: 0xc4161c, extra: "fire" },
  s15: { L: 1.15, H: 1.5, W: 1.15, wheel: 1.35, paint: 0x5a6137, matte: true, extra: "military" },
};

// "s01", "Sport Coupe KHOEM-AI S1 s01", "/models/s01.glb" -> "s01"; V99 -> "v99"; anything else -> null
export function variantId(key?: string): string | null {
  const k = String(key ?? "");
  if (/(^|[^a-z0-9])v99(?![0-9])/i.test(k)) return "v99";
  const m = /(^|[^a-z0-9])s0?(\d{1,2})(?![0-9])/i.exec(k);
  if (!m) return null;
  const n = Number(m[2]);
  return n >= 1 && n <= 15 ? "s" + String(n).padStart(2, "0") : null;
}

const near = (a: unknown, b: number): boolean => typeof a === "number" && Math.abs(a - b) < 1e-4;

function geo(o: THREE.Object3D): { type: string; q: Record<string, unknown> } | null {
  const m = o as THREE.Mesh;
  if (!m.isMesh || !m.geometry) return null;
  const g = m.geometry as unknown as { type: string; parameters?: Record<string, unknown> };
  return { type: g.type, q: g.parameters || {} };
}
function isWingPart(o: THREE.Object3D): boolean {
  const g = geo(o);
  if (!g || g.type !== "BoxGeometry") return false;
  return (near(g.q.width, 0.38) && near(g.q.depth, 1.92)) || (near(g.q.width, 0.14) && near(g.q.height, 0.24) && near(g.q.depth, 0.04));
}
function isPipe(o: THREE.Object3D): boolean {
  const g = geo(o);
  return !!g && g.type === "CylinderGeometry" && near(g.q.radiusTop, 0.042);
}

export function buildVariant(T: typeof THREE, key?: string): THREE.Group {
  const car = buildVehicle(T, key);
  const id = variantId(key);
  const spec = id ? SPECS[id] : undefined;
  if (!spec) return car; // V99 (and unknown keys) stay as they were

  const kids = [...car.children];
  const wheels = kids.filter((c) => c.name.startsWith("wheel_"));
  const parts = kids.filter((c) => !c.name.startsWith("wheel_"));
  for (const c of parts) {
    if ((!spec.wing && isWingPart(c)) || (!spec.pipes && isPipe(c))) c.removeFromParent();
  }

  const body = new T.Group();
  body.name = "body";
  for (const c of parts) if (c.parent === car) body.add(c);
  body.scale.set(spec.L, spec.H, spec.W);
  body.position.y = 0.4 * (spec.wheel - 1); // lift the body when the tyres are bigger
  car.add(body);

  for (const w of wheels) {
    w.position.set(w.position.x * spec.L, w.position.y * spec.wheel, w.position.z * spec.W);
    w.scale.setScalar(spec.wheel);
  }

  body.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as any;
    if (!mat || Array.isArray(mat)) return;
    if (mat.name === "BodyPaint" || mat.name === "BodyAccent") {
      mat.color.setHex(mat.name === "BodyPaint" ? spec.paint : spec.accent ?? spec.paint);
      if (spec.matte) { mat.roughness = 0.85; mat.metalness = 0.08; mat.clearcoat = 0; }
    }
  });

  if (spec.extra) {
    car.updateMatrixWorld(true);
    const bb = new T.Box3().setFromObject(body);
    const size = bb.getSize(new T.Vector3());
    const glass = new T.Box3();
    let hasGlass = false;
    body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as any)?.name === "Glass") { glass.expandByObject(m); hasGlass = true; }
    });
    const roofY = hasGlass ? glass.max.y : bb.max.y;
    const gx = hasGlass ? (glass.min.x + glass.max.x) / 2 : (bb.min.x + bb.max.x) / 2;
    const gz = hasGlass ? glass.max.z - glass.min.z : size.z * 0.6;
    const add = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, glow = false): THREE.Mesh => {
      const m = new T.Mesh(
        new T.BoxGeometry(w, h, d),
        new T.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.2, emissive: glow ? color : 0x000000, emissiveIntensity: glow ? 1.2 : 0 }),
      );
      m.position.set(x, y, z);
      car.add(m);
      return m;
    };

    if (spec.extra === "police") {
      add(0.28, 0.06, gz * 0.7, 0x111111, gx, roofY + 0.03, 0);
      add(0.24, 0.07, gz * 0.3, 0xff2020, gx, roofY + 0.08, gz * 0.18, true);
      add(0.24, 0.07, gz * 0.3, 0x2050ff, gx, roofY + 0.08, -gz * 0.18, true);
    } else if (spec.extra === "ambulance") {
      for (const s of [1, -1]) {
        add(0.16, 0.08, 0.16, 0xff2020, gx, roofY + 0.05, s * 0.3, true);
        add(size.x * 0.85, 0.14, 0.02, 0xd11a1a, (bb.min.x + bb.max.x) / 2, bb.min.y + size.y * 0.42, s * (size.z / 2 + 0.005));
      }
    } else if (spec.extra === "fire") {
      for (const s of [1, -1]) add(size.x * 0.7, 0.06, 0.07, 0xd0d0d0, gx, roofY + 0.14, s * 0.18);
      for (let i = 0; i < 7; i++) add(0.04, 0.04, 0.4, 0xd0d0d0, gx - size.x * 0.33 + i * (size.x * 0.66 / 6), roofY + 0.14, 0);
      add(0.14, 0.08, 0.14, 0xff2020, gx + size.x * 0.3, roofY + 0.06, 0, true);
    } else if (spec.extra === "military") {
      add(0.7, 0.28, 0.8, 0x474d2b, gx, roofY + 0.14, 0);
      const barrel = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 1.1, 16), new T.MeshStandardMaterial({ color: 0x2c3019, roughness: 0.8, metalness: 0.1 }));
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(gx + 0.85, roofY + 0.18, 0);
      car.add(barrel);
    } else if (spec.extra === "pickup") {
      const h = size.y * 0.2;
      const baseY = hasGlass ? glass.min.y : bb.min.y + size.y * 0.5;
      add(size.x * 0.34, h, size.z * 0.9, 0x2a2d33, bb.min.x + size.x * 0.2, baseY + h / 2, 0);
    }
  }
  return car;
}
