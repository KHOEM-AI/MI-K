import fs from "node:fs";
const [inp, out] = process.argv.slice(2);
if (!inp || !out || inp === out) { console.error("usage: node scripts/color_s14_v3.mjs <in.glb> <out.glb> (different files)"); process.exit(1); }
const f = fs.readFileSync(inp);
if (f.readUInt32LE(0) !== 0x46546c67) throw new Error("not a GLB");
const jl = f.readUInt32LE(12), j = JSON.parse(f.slice(20, 20 + jl).toString());
const bin = f.slice(20 + jl + 8);
const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView]; return { a, off: (v.byteOffset || 0) + (a.byteOffset || 0) }; };
if (j.meshes[0].primitives.length !== 1) throw new Error("input is already split into parts; use the grey file");
const prim = j.meshes[0].primitives[0];
const ia = acc(prim.indices), pa = acc(prim.attributes.POSITION), na = acc(prim.attributes.NORMAL);
const cp = (o, n) => bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + n);
const idx = ia.a.componentType === 5123 ? new Uint16Array(cp(ia.off, ia.a.count * 2)) : new Uint32Array(cp(ia.off, ia.a.count * 4));
const P = Array.from(new Float32Array(cp(pa.off, pa.a.count * 12))), N = Array.from(new Float32Array(cp(na.off, na.a.count * 12)));
const WH = [[-0.31, -0.145], [-0.18, -0.145], [-0.06, -0.145], [0.215, -0.145], [0.345, -0.145]], R = 0.056;
const names = ["BodyPaint", "Glass", "Ladder", "Tyre", "Rim", "Chassis", "Shutter", "Stripe", "Grille", "Lamp", "StripeW", "Panel", "Cabin"];
const MAT = {
  BodyPaint: [[0.75, 0.02, 0.03, 1], 0, 0.4], Glass: [[0.02, 0.035, 0.06, 1], 0.2, 0.05], Ladder: [[0.55, 0.57, 0.6, 1], 0.7, 0.4],
  Tyre: [[0.015, 0.015, 0.015, 1], 0, 0.95], Rim: [[0.45, 0.46, 0.48, 1], 0.9, 0.35], Chassis: [[0.04, 0.04, 0.045, 1], 0.2, 0.7],
  Shutter: [[0.3, 0.31, 0.33, 1], 0.7, 0.5], Stripe: [[0.7, 0.55, 0.06, 1], 0, 0.4], Grille: [[0.02, 0.02, 0.025, 1], 0.5, 0.4],
};
const lin = (c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const hex = (h) => [1, 3, 5].map((i) => +lin(parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4)).concat(1);
Object.assign(MAT, {
  BodyPaint: [hex("#B3121A"), 0.0, 0.38],
  Glass:     [hex("#05080E"), 0.25, 0.08],
  Ladder:    [hex("#C9CDD2"), 0.8, 0.35],
  Tyre:      [hex("#111111"), 0.0, 0.92],
  Rim:       [hex("#C8CACD"), 1.0, 0.20],
  Chassis:   [hex("#1A1A1C"), 0.3, 0.65],
  Shutter:   [hex("#B8BCC2"), 0.8, 0.35],
  Stripe:    [hex("#F2B705"), 0.0, 0.40],
  Grille:    [hex("#0A0A0B"), 0.6, 0.35],
});
MAT.Lamp = [hex("#E6E2D2"), 0.0, 0.30];
MAT.StripeW = [hex("#F2F2F0"), 0.0, 0.40];
MAT.Panel = [hex("#E8EBEE"), 0.0, 0.40];
const cls = (x, y, z, nx, nz) => {
  const az = Math.abs(z);
  let r = "BodyPaint";
  if (y < -0.105) r = "Chassis";
  else if (y > -0.057 && y < -0.046 && az > 0.115 && x < 0.44) r = "Stripe";
  else if (y > -0.063 && y <= -0.057 && az > 0.115 && x < 0.44) r = "StripeW";
  else if (x > 0.0 && x < 0.155 && y > -0.098 && y < 0.062 && az > 0.115) r = "Shutter";
  else if (x > -0.29 && x < -0.045 && y > -0.04 && y < 0.028 && az > 0.115) r = "Panel";
  else if (x > -0.40 && x < -0.34 && y > -0.09 && y < 0.025 && az > 0.115) r = "Shutter";
  if (az > 0.115 && ((x > 0.222 && x < 0.298 && y > 0.0 && y < 0.049) || (x > 0.343 && x < 0.428 && y > 0.001 - 0.176 * (x - 0.343) && y < 0.046) || (x > 0.445 && x < 0.466 && y > -0.01 && y < 0.045))) r = "Glass";
  if (x > 0.438 && az < 0.135) {
    if (y > -0.04 && y < 0.057) r = "Glass";
    else if (az > 0.095 && y > -0.09 && y < -0.056) r = "Lamp";
    else if (az < 0.065 && y > -0.122 && y < -0.08) r = "Grille";
  }
  if (az > 0.142 && x > 0.4 && y > -0.05 && y < 0.045) r = "Chassis";
  if (y > 0.094) r = "Ladder";
  if (az > 0.105) for (const [X, Y] of WH) { const d = Math.hypot(x - X, y - Y); if (d < R) r = d < 0.03 ? "Rim" : "Tyre"; else if (d < R + 0.014 && y > Y && y < 0.0) r = "Chassis"; }
  return r;
};
const vcls = (v) => cls(P[3 * v], P[3 * v + 1], P[3 * v + 2], N[3 * v], N[3 * v + 2]);
const faceN = (a, b, c) => {
  const ux = P[3 * b] - P[3 * a], uy = P[3 * b + 1] - P[3 * a + 1], uz = P[3 * b + 2] - P[3 * a + 2], vx = P[3 * c] - P[3 * a], vy = P[3 * c + 1] - P[3 * a + 1], vz = P[3 * c + 2] - P[3 * a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) + 1e-12;
  return [nx / l, nz / l];
};
const ccls = (a, b, c) => {
  const [nx, nz] = faceN(a, b, c);
  return cls((P[3 * a] + P[3 * b] + P[3 * c]) / 3, (P[3 * a + 1] + P[3 * b + 1] + P[3 * c + 1]) / 3, (P[3 * a + 2] + P[3 * b + 2] + P[3 * c + 2]) / 3, nx, nz);
};
const mids = new Map();
const mid = (a, b) => {
  const k = a < b ? a * 4194304 + b : b * 4194304 + a;
  let m = mids.get(k); if (m !== undefined) return m;
  m = P.length / 3;
  for (let i = 0; i < 3; i++) P.push((P[3 * a + i] + P[3 * b + i]) / 2);
  const nx = N[3 * a] + N[3 * b], ny = N[3 * a + 1] + N[3 * b + 1], nz = N[3 * a + 2] + N[3 * b + 2], l = Math.hypot(nx, ny, nz) + 1e-12;
  N.push(nx / l, ny / l, nz / l); mids.set(k, m); return m;
};
let tris = []; for (let k = 0; k < idx.length; k += 3) tris.push([idx[k], idx[k + 1], idx[k + 2]]);
for (let level = 0; level < 5; level++) {
  const next = [];
  for (const [a, b, c] of tris) {
    const ca = vcls(a);
    const same = ca === vcls(b) && ca === vcls(c) && ca === ccls(a, b, c);
    if (same || (level >= 3 && ca !== "Glass" && vcls(b) !== "Glass" && vcls(c) !== "Glass" && ccls(a, b, c) !== "Glass")) { next.push([a, b, c]); continue; }
    const ab = mid(a, b), bc = mid(b, c), ca2 = mid(c, a);
    next.push([a, ab, ca2], [ab, b, bc], [ca2, bc, c], [ab, bc, ca2]);
  }
  tris = next;
}
MAT.Glass = [hex("#4E7096").slice(0, 3).concat(0.5), 0.2, 0.05];
MAT.Cabin = [hex("#070B12"), 0.0, 0.6];
for (let v = 0; v < P.length / 3; v++) {
  if (vcls(v) !== "Glass") continue;
  const x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2], az = Math.abs(z), sg = z < 0 ? -1 : 1;
  if (x > 0.438 && az < 0.12) {
    P[3 * v] = 0.4615 - 0.2583 * y - 0.6638 * z * z;
    const gx = 1, gy = 0.2583, gz = 2 * 0.6638 * z, l = Math.hypot(gx, gy, gz);
    N[3 * v] = gx / l; N[3 * v + 1] = gy / l; N[3 * v + 2] = gz / l;
  } else if (az > 0.12 && x > 0.2 && x < 0.44) {
    const t = x < 0.31 ? 0.1315 : 0.1285;
    P[3 * v + 2] = sg * t; N[3 * v] = 0; N[3 * v + 1] = 0; N[3 * v + 2] = sg;
  }
}
const groups = Object.fromEntries(names.map((n) => [n, []]));
for (const [a, b, c] of tris) groups[ccls(a, b, c)].push(a, b, c);
const cabMap = new Map(), cab = [];
const cabV = (v) => {
  let m = cabMap.get(v); if (m !== undefined) return m;
  m = P.length / 3;
  const x = P[3 * v], z = P[3 * v + 2], sg = z < 0 ? -1 : 1, front = x > 0.438 && Math.abs(z) < 0.135;
  P.push(front ? x - 0.012 : x, P[3 * v + 1], front ? z : z - sg * 0.012);
  N.push(N[3 * v], N[3 * v + 1], N[3 * v + 2]);
  cabMap.set(v, m); return m;
};
for (let i = 0; i < groups.Glass.length; i += 3) cab.push(cabV(groups.Glass[i]), cabV(groups.Glass[i + 1]), cabV(groups.Glass[i + 2]));
groups.Cabin = cab;
const nV = P.length / 3, big = nV > 65535;
const chunks = [], views = [], accs = [], prims = [], mats = [];
let len = 0;
const push = (buf, target) => { while (len % 4) { chunks.push(Buffer.alloc(1)); len++; } views.push({ buffer: 0, byteOffset: len, byteLength: buf.length, target }); chunks.push(buf); len += buf.length; return views.length - 1; };
const pf = new Float32Array(P);
push(Buffer.from(pf.buffer), 34962); push(Buffer.from(new Float32Array(N).buffer), 34962);
const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
for (let i = 0; i < nV; i++) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pf[3 * i + k]); mx[k] = Math.max(mx[k], pf[3 * i + k]); }
accs.push({ bufferView: 0, componentType: 5126, count: nV, type: "VEC3", min: mn, max: mx }, { bufferView: 1, componentType: 5126, count: nV, type: "VEC3" });
for (const n of names) {
  const g = groups[n]; if (!g.length) continue;
  const bv = push(Buffer.from((big ? new Uint32Array(g) : new Uint16Array(g)).buffer), 34963);
  accs.push({ bufferView: bv, componentType: big ? 5125 : 5123, count: g.length, type: "SCALAR" });
  mats.push({ name: n, pbrMetallicRoughness: { baseColorFactor: MAT[n][0], metallicFactor: MAT[n][1], roughnessFactor: MAT[n][2] }, doubleSided: false, ...(n === "Glass" ? { alphaMode: "BLEND" } : {}) });
  prims.push({ attributes: { POSITION: 0, NORMAL: 1 }, indices: accs.length - 1, material: mats.length - 1 });
  console.log(n, g.length / 3);
}
while (len % 4) { chunks.push(Buffer.alloc(1)); len++; }
const body = Buffer.concat(chunks);
const g = { asset: { version: "2.0", generator: "KHOEM-AI colour v3" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: "fire_truck", mesh: 0 }], meshes: [{ name: "fire_truck", primitives: prims }], materials: mats, buffers: [{ byteLength: body.length }], bufferViews: views, accessors: accs };
let js = Buffer.from(JSON.stringify(g)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + body.length, 8);
const h1 = Buffer.alloc(8); h1.writeUInt32LE(js.length, 0); h1.writeUInt32LE(0x4e4f534a, 4);
const h2 = Buffer.alloc(8); h2.writeUInt32LE(body.length, 0); h2.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(out, Buffer.concat([head, h1, js, h2, body]));
console.log("OK", out, fs.statSync(out).size, "bytes,", nV, "vertices");
