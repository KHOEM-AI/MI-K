// Colours the grey fire-truck GLB by region (body, glass, ladder, tyres, rims, chassis).
// Usage: node scripts/color_s14.mjs <grey-in.glb> <out.glb>   (never overwrites its input)
import fs from "node:fs";
const [inp, out] = process.argv.slice(2);
if (!inp || !out || inp === out) { console.error("usage: node scripts/color_s14.mjs <in.glb> <out.glb> (different files)"); process.exit(1); }
const f = fs.readFileSync(inp);
if (f.readUInt32LE(0) !== 0x46546c67) throw new Error("not a GLB");
const jl = f.readUInt32LE(12), j = JSON.parse(f.slice(20, 20 + jl).toString());
const bin = f.slice(20 + jl + 8);
const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView]; return { a, off: (v.byteOffset || 0) + (a.byteOffset || 0) }; };
const prim = j.meshes[0].primitives[0];
if (j.meshes[0].primitives.length !== 1) throw new Error("input is already split into parts; use the grey file");
const ia = acc(prim.indices), pa = acc(prim.attributes.POSITION), na = acc(prim.attributes.NORMAL);
const nT = ia.a.count / 3, nV = pa.a.count;
const idx = ia.a.componentType === 5123 ? new Uint16Array(bin.buffer.slice(bin.byteOffset + ia.off, bin.byteOffset + ia.off + ia.a.count * 2)) : new Uint32Array(bin.buffer.slice(bin.byteOffset + ia.off, bin.byteOffset + ia.off + ia.a.count * 4));
const P = new Float32Array(bin.buffer.slice(bin.byteOffset + pa.off, bin.byteOffset + pa.off + nV * 12));
const WH = [[-0.31, -0.145], [-0.18, -0.145], [-0.06, -0.145], [0.215, -0.145], [0.345, -0.145]], R = 0.056;
const names = ["BodyPaint", "Glass", "Ladder", "Tyre", "Rim", "Chassis"];
const MAT = {
  BodyPaint: [[0.72, 0.04, 0.06, 1], 0.35, 0.35], Glass: [[0.05, 0.09, 0.16, 1], 0.1, 0.08], Ladder: [[0.72, 0.74, 0.78, 1], 0.85, 0.4],
  Tyre: [[0.03, 0.03, 0.03, 1], 0, 0.9], Rim: [[0.75, 0.75, 0.78, 1], 0.9, 0.3], Chassis: [[0.1, 0.1, 0.11, 1], 0.3, 0.6],
};
const groups = Object.fromEntries(names.map((n) => [n, []]));
for (let k = 0; k < nT; k++) {
  const a = idx[3 * k], b = idx[3 * k + 1], c = idx[3 * k + 2];
  const ax = P[3 * a], ay = P[3 * a + 1], az = P[3 * a + 2], bx = P[3 * b], by = P[3 * b + 1], bz = P[3 * b + 2], cx_ = P[3 * c], cy_ = P[3 * c + 1], cz_ = P[3 * c + 2];
  const cx = (ax + bx + cx_) / 3, cy = (ay + by + cy_) / 3, cz = (az + bz + cz_) / 3;
  const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx_ - ax, vy = cy_ - ay, vz = cz_ - az;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const ln = Math.hypot(nx, ny, nz) + 1e-12; nx /= ln; nz /= ln;
  let r = "BodyPaint";
  if (cy < -0.105) r = "Chassis";
  if (cy > 0.095) r = "Ladder";
  if ((cx > 0.25 && cx < 0.42 && cy > 0.03 && cy < 0.078 && Math.abs(nz) > 0.6) || (cx > 0.4 && cy > 0.012 && cy < 0.078 && nx > 0.35)) r = "Glass";
  if (Math.abs(cz) > 0.105) for (const [X, Y] of WH) { const d = Math.hypot(cx - X, cy - Y); if (d < R) r = d < 0.03 ? "Rim" : "Tyre"; }
  groups[r].push(a, b, c);
}
const chunks = [], views = [], accs = [], prims = [], mats = [];
let len = 0;
const push = (buf, target) => { while (len % 4) { chunks.push(Buffer.alloc(1)); len++; } views.push({ buffer: 0, byteOffset: len, byteLength: buf.length, target }); chunks.push(buf); len += buf.length; return views.length - 1; };
push(Buffer.from(bin.buffer.slice(bin.byteOffset + pa.off, bin.byteOffset + pa.off + nV * 12)), 34962);
push(Buffer.from(bin.buffer.slice(bin.byteOffset + na.off, bin.byteOffset + na.off + nV * 12)), 34962);
accs.push({ bufferView: 0, componentType: 5126, count: nV, type: "VEC3", min: pa.a.min, max: pa.a.max }, { bufferView: 1, componentType: 5126, count: nV, type: "VEC3" });
if (nV > 65535) throw new Error("too many vertices for 16-bit indices");
for (const n of names) {
  const g = groups[n]; if (!g.length) continue;
  const bv = push(Buffer.from(new Uint16Array(g).buffer), 34963);
  accs.push({ bufferView: bv, componentType: 5123, count: g.length, type: "SCALAR" });
  mats.push({ name: n, pbrMetallicRoughness: { baseColorFactor: MAT[n][0], metallicFactor: MAT[n][1], roughnessFactor: MAT[n][2] }, doubleSided: false });
  prims.push({ attributes: { POSITION: 0, NORMAL: 1 }, indices: accs.length - 1, material: mats.length - 1 });
  console.log(n, g.length / 3);
}
while (len % 4) { chunks.push(Buffer.alloc(1)); len++; }
const body = Buffer.concat(chunks);
const g = { asset: { version: "2.0", generator: "KHOEM-AI colour" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: "fire_truck", mesh: 0 }], meshes: [{ name: "fire_truck", primitives: prims }], materials: mats, buffers: [{ byteLength: body.length }], bufferViews: views, accessors: accs };
let js = Buffer.from(JSON.stringify(g)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + body.length, 8);
const h1 = Buffer.alloc(8); h1.writeUInt32LE(js.length, 0); h1.writeUInt32LE(0x4e4f534a, 4);
const h2 = Buffer.alloc(8); h2.writeUInt32LE(body.length, 0); h2.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(out, Buffer.concat([head, h1, js, h2, body]));
console.log("OK", out, fs.statSync(out).size, "bytes");
