// Adds a humanoid skeleton (Mixamo bone names) and automatic skin weights to a GLB that has none.
// No dependencies.   usage: node scripts/add-skeleton.mjs in.glb out.glb
// Assumes: Y is up, the person faces +Z, stands in an A-pose (arms a little away from the body), one mesh.
import fs from 'node:fs';

const [, , inPath, outPath] = process.argv;
const yaw = (Number((process.argv.find((a) => a.startsWith('--yaw=')) || '--yaw=0').slice(6)) * Math.PI) / 180; // person faces another way? e.g. --yaw=90
if (!inPath || !outPath) { console.error('usage: node add-skeleton.mjs in.glb out.glb'); process.exit(1); }
const die = (m) => { console.error('ERROR: ' + m); process.exit(1); };

// ---------- read GLB ----------
const buf = fs.readFileSync(inPath);
if (buf.toString('latin1', 0, 4) !== 'glTF') die('not a GLB file');
let json = null, bin = null;
for (let off = 12; off + 8 <= buf.length;) {
  const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4), data = buf.subarray(off + 8, off + 8 + len);
  if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
  else if (type === 0x004e4942) bin = Buffer.from(data);
  off += 8 + len;
}
if (!json || !bin) die('GLB has no JSON or BIN chunk');
if (json.skins && json.skins.length) die('this GLB already has a skeleton');
if ((json.extensionsRequired || []).length) die('unsupported required extensions: ' + json.extensionsRequired.join(', '));
const nodes = json.nodes || [], meshNodes = nodes.map((n, i) => (n.mesh !== undefined ? i : -1)).filter((i) => i >= 0);
if (meshNodes.length !== 1) die(`expected exactly 1 mesh node, found ${meshNodes.length}`);
const meshNodeIdx = meshNodes[0], meshNode = nodes[meshNodeIdx], mesh = json.meshes[meshNode.mesh];

// ---------- matrices (column-major) ----------
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const fromTRS = (t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) => {
  const [x, y, z, w] = q, xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return [(1 - 2 * (yy + zz)) * s[0], 2 * (xy + wz) * s[0], 2 * (xz - wy) * s[0], 0, 2 * (xy - wz) * s[1], (1 - 2 * (xx + zz)) * s[1], 2 * (yz + wx) * s[1], 0,
    2 * (xz + wy) * s[2], 2 * (yz - wx) * s[2], (1 - 2 * (xx + yy)) * s[2], 0, t[0], t[1], t[2], 1];
};
const local = (n) => n.matrix || fromTRS(n.translation, n.rotation, n.scale);
const parentOf = new Map();
nodes.forEach((n, i) => (n.children || []).forEach((c) => parentOf.set(c, i)));
let world = local(meshNode);
for (let p = parentOf.get(meshNodeIdx); p !== undefined; p = parentOf.get(p)) world = mul(local(nodes[p]), world);

world = mul(fromTRS([0, 0, 0], [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)]), world);

// ---------- read + bake vertices ----------
const accessors = json.accessors, views = json.bufferViews;
const view = (acc, comps) => {
  if (acc.sparse) die('sparse accessors are not supported');
  const bv = views[acc.bufferView], stride = bv.byteStride || comps * 4;
  return { at: (i, c) => (bv.byteOffset || 0) + (acc.byteOffset || 0) + i * stride + c * 4 };
};
const prims = mesh.primitives.map((p) => {
  if (p.mode !== undefined && p.mode !== 4) die('only triangle meshes are supported');
  const pa = accessors[p.attributes.POSITION];
  if (pa.componentType !== 5126) die('POSITION must be float32');
  return { p, pa, pos: view(pa, 3), nor: p.attributes.NORMAL !== undefined ? view(accessors[p.attributes.NORMAL], 3) : null };
});
const seen = new Set(), verts = [];
for (const pr of prims) {
  const done = seen.has(pr.p.attributes.POSITION);
  seen.add(pr.p.attributes.POSITION);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pr.pa.count; i++) {
    let v = [0, 1, 2].map((c) => bin.readFloatLE(pr.pos.at(i, c)));
    if (!done) {
      v = [0, 1, 2].map((r) => world[r] * v[0] + world[4 + r] * v[1] + world[8 + r] * v[2] + world[12 + r]);
      v.forEach((x, c) => bin.writeFloatLE(x, pr.pos.at(i, c)));
      if (pr.nor) {
        const n = [0, 1, 2].map((c) => bin.readFloatLE(pr.nor.at(i, c)));
        const m = [0, 1, 2].map((r) => world[r] * n[0] + world[4 + r] * n[1] + world[8 + r] * n[2]), l = Math.hypot(...m) || 1;
        m.forEach((x, c) => bin.writeFloatLE(x / l, pr.nor.at(i, c)));
      }
    }
    v.forEach((x, c) => { lo[c] = Math.min(lo[c], x); hi[c] = Math.max(hi[c], x); });
    pr.v = pr.v || []; pr.v.push(v);
  }
  pr.pa.min = lo; pr.pa.max = hi;
  for (const v of pr.v) verts.push(v);
}
// the mesh node becomes a plain root node (a skinned mesh ignores its own transform)
delete meshNode.matrix; delete meshNode.translation; delete meshNode.rotation; delete meshNode.scale;
const scene = json.scenes[json.scene || 0];
for (const n of nodes) if (n.children) n.children = n.children.filter((c) => c !== meshNodeIdx);
if (!scene.nodes.includes(meshNodeIdx)) scene.nodes.push(meshNodeIdx);

// ---------- measure the person ----------
let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
for (const [x, y, z] of verts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
const H = y1 - y0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
console.log(`size x=${(x1 - x0).toFixed(3)} y=${H.toFixed(3)} z=${(z1 - z0).toFixed(3)}`);
if (H < x1 - x0 || H < z1 - z0) die('the tallest side is not Y: rotate the model so the person stands upright (Y up) first');
const band = (lo, hi, side, minOut = 0) => verts.filter(([x, y]) => y >= y0 + lo * H && y <= y0 + hi * H && side * (x - cx) > minOut * H);
const mean = (a, k) => a.reduce((s, v) => s + v[k], 0) / (a.length || 1);
const P = (fx, fy, fz = 0) => [cx + fx * H, y0 + fy * H, cz + fz * H];
const add = (a, d, t) => a.map((v, i) => v + d[i] * t), sub = (a, b) => a.map((v, i) => v - b[i]);
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

// ---------- joints (Mixamo names) ----------
const J = []; // {name, parent, pos}
const jid = {};
const joint = (name, parent, pos) => { jid[name] = J.length; J.push({ name: 'mixamorig' + name, parent: parent === null ? -1 : jid[parent], pos }); };
const seg = []; // skin segments: joint name -> [a, b]
joint('Hips', null, P(0, 0.53));
joint('Spine', 'Hips', P(0, 0.585)); joint('Spine1', 'Spine', P(0, 0.65)); joint('Spine2', 'Spine1', P(0, 0.72));
joint('Neck', 'Spine2', P(0, 0.805)); joint('Head', 'Neck', P(0, 0.855)); joint('HeadTop_End', 'Head', P(0, 0.97));
seg.push(['Hips', P(0, 0.47), J[jid.Spine].pos], ['Spine', J[jid.Spine].pos, J[jid.Spine1].pos], ['Spine1', J[jid.Spine1].pos, J[jid.Spine2].pos],
  ['Spine2', J[jid.Spine2].pos, J[jid.Neck].pos], ['Neck', J[jid.Neck].pos, J[jid.Head].pos], ['Head', J[jid.Head].pos, J[jid.HeadTop_End].pos]);
for (const [S, s] of [['Left', 1], ['Right', -1]]) {
  // arm: direction measured from where the hand is
  const shoulder = P(s * 0.03, 0.795), arm = P(s * 0.105, 0.795);
  const hand = band(0.38, 0.56, s, 0.14);
  let dir = norm([s * Math.sin(0.3), -Math.cos(0.3), 0]), reach = 0.31 * H;
  if (hand.length > 30) {
    const hc = [mean(hand, 0), mean(hand, 1), mean(hand, 2)];
    dir = norm(sub(hc, arm)); reach = Math.max(0.2 * H, Math.hypot(...sub(hc, arm)) - 0.04 * H);
  }
  const wrist = add(arm, dir, reach), elbow = add(arm, dir, reach * 0.53), tip = add(wrist, dir, 0.09 * H);
  joint(S + 'Shoulder', 'Spine2', shoulder); joint(S + 'Arm', S + 'Shoulder', arm); joint(S + 'ForeArm', S + 'Arm', elbow); joint(S + 'Hand', S + 'ForeArm', wrist);
  seg.push([S + 'Shoulder', shoulder, arm], [S + 'Arm', arm, elbow], [S + 'ForeArm', elbow, wrist], [S + 'Hand', wrist, tip]);
  // leg: positions measured from the mesh
  const knee = band(0.25, 0.3, s), ank = band(0.025, 0.07, s);
  const hip = P(s * 0.055, 0.5);
  const kneeP = [knee.length ? mean(knee, 0) : cx + s * 0.05 * H, y0 + 0.275 * H, knee.length ? mean(knee, 2) : cz];
  const zlo = ank.length ? Math.min(...ank.map((v) => v[2])) : cz - 0.05 * H, zhi = ank.length ? Math.max(...ank.map((v) => v[2])) : cz + 0.1 * H;
  const ax = ank.length ? mean(ank, 0) : cx + s * 0.05 * H;
  const ankle = [ax, y0 + 0.045 * H, zlo + 0.3 * (zhi - zlo)], toe = [ax, y0 + 0.015 * H, zlo + 0.7 * (zhi - zlo)], toeEnd = [ax, y0 + 0.012 * H, zhi];
  joint(S + 'UpLeg', 'Hips', hip); joint(S + 'Leg', S + 'UpLeg', kneeP); joint(S + 'Foot', S + 'Leg', ankle);
  joint(S + 'ToeBase', S + 'Foot', toe); joint(S + 'Toe_End', S + 'ToeBase', toeEnd);
  seg.push([S + 'UpLeg', hip, kneeP], [S + 'Leg', kneeP, ankle], [S + 'Foot', ankle, toe], [S + 'ToeBase', toe, toeEnd]);
}

// ---------- skin weights: closest bones win, 4 per vertex ----------
const segDist = (p, a, b) => { const ab = sub(b, a), t = Math.max(0, Math.min(1, ab.reduce((s, v, i) => s + v * (p[i] - a[i]), 0) / (ab.reduce((s, v) => s + v * v, 0) || 1))); return Math.hypot(...sub(p, add(a, ab, t))); };
const eps = 0.01 * H;
const penalty = (n, p) => {
  const side = n.startsWith('Left') ? 1 : n.startsWith('Right') ? -1 : 0, out = (side * (p[0] - cx)) / H;
  if (side && /(Arm|ForeArm|Hand)$/.test(n)) return Math.max(0, 0.1 - out) * H * 1.5; // an arm bone does not grab the body
  if (side && /(UpLeg|Leg|Foot|ToeBase)$/.test(n)) return Math.max(0, -out) * H * 2; // a leg bone does not grab the other leg
  return 0;
};
const weightsOf = (p) => {
  const w = seg.map(([n, a, b]) => [jid[n], 1 / Math.pow(segDist(p, a, b) + penalty(n, p) + eps, 4)]).sort((m, k) => k[1] - m[1]).slice(0, 4);
  const sum = w.reduce((s, v) => s + v[1], 0);
  while (w.length < 4) w.push([0, 0]);
  return w.map(([j, v]) => [j, v / sum]);
};

// ---------- write skeleton into the glTF ----------
const chunks = [bin];
const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
let binLen = pad(bin).length; chunks[0] = pad(bin);
const addView = (data, type, componentType, count, target) => {
  const b = pad(data);
  views.push({ buffer: 0, byteOffset: binLen, byteLength: data.length, ...(target ? { target } : {}) });
  accessors.push({ bufferView: views.length - 1, componentType, count, type });
  chunks.push(b); binLen += b.length;
  return accessors.length - 1;
};
let sumErr = 0;
for (const pr of prims) {
  if (pr.p.attributes.JOINTS_0 !== undefined) continue;
  const jb = Buffer.alloc(pr.v.length * 8), wb = Buffer.alloc(pr.v.length * 16);
  pr.v.forEach((v, i) => {
    const w = weightsOf(v); sumErr = Math.max(sumErr, Math.abs(1 - w.reduce((s, x) => s + x[1], 0)));
    w.forEach(([j, x], k) => { jb.writeUInt16LE(j, i * 8 + k * 2); wb.writeFloatLE(x, i * 16 + k * 4); });
  });
  pr.p.attributes.JOINTS_0 = addView(jb, 'VEC4', 5123, pr.v.length, 34962);
  pr.p.attributes.WEIGHTS_0 = addView(wb, 'VEC4', 5126, pr.v.length, 34962);
}
const ibm = Buffer.alloc(J.length * 64);
J.forEach((j, i) => { const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j.pos[0], -j.pos[1], -j.pos[2], 1]; m.forEach((x, k) => ibm.writeFloatLE(x, i * 64 + k * 4)); });
const ibmAcc = addView(ibm, 'MAT4', 5126, J.length);
const base = nodes.length;
J.forEach((j) => {
  const pp = j.parent < 0 ? [0, 0, 0] : J[j.parent].pos;
  nodes.push({ name: j.name, translation: sub(j.pos, pp).map((x) => +x.toFixed(6)) });
});
J.forEach((j, i) => { if (j.parent >= 0) (nodes[base + j.parent].children = nodes[base + j.parent].children || []).push(base + i); });
scene.nodes.push(base);
(json.skins = []).push({ name: 'Armature', joints: J.map((_, i) => base + i), inverseBindMatrices: ibmAcc, skeleton: base });
meshNode.skin = 0;
json.asset = { ...(json.asset || {}), version: '2.0', generator: 'khoem add-skeleton.mjs' };
json.buffers[0].byteLength = binLen;

// ---------- write GLB ----------
const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8'), jpad = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)]);
const binBuf = Buffer.concat(chunks), total = 12 + 8 + jpad.length + 8 + binBuf.length;
const head = Buffer.alloc(12); head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
const ch = (len, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(len, 0); h.writeUInt32LE(type, 4); return h; };
fs.writeFileSync(outPath, Buffer.concat([head, ch(jpad.length, 0x4e4f534a), jpad, ch(binBuf.length, 0x004e4942), binBuf]));
console.log(`OK: ${J.length} bones, ${verts.length} vertices, max weight-sum error ${sumErr.toExponential(1)} -> ${outPath}`);
