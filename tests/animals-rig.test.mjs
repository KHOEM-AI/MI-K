import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Checks the rigged quadrupeds (tiger, dog, cow) without needing a browser.
const dir = process.env.ANIMALS_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "models", "animals");
const suffix = process.env.ANIMALS_SUFFIX || "";
const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const COMMON = ["Idle", "Walk", "Run", "Jump", "TurnHead", "LookAround", "Eat", "Sleep"];
const SPECIAL = { tiger: "Roar", dog: "Bark", cow: "Chew" };

function load(file) {
  const b = fs.readFileSync(file);
  assert.equal(b.toString("ascii", 0, 4), "glTF");
  assert.equal(b.readUInt32LE(4), 2);
  assert.equal(b.readUInt32LE(8), b.length, "GLB header length matches the file");
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.toString("utf8", 20, 20 + jl));
  const bl = b.readUInt32LE(20 + jl);
  const bin = b.subarray(28 + jl, 28 + jl + bl);
  return { json, bin, size: b.length };
}
function read(g, i) {
  const a = g.json.accessors[i], v = g.json.bufferViews[a.bufferView];
  const T = COMP[a.componentType], n = NCOMP[a.type];
  const start = (v.byteOffset || 0) + (a.byteOffset || 0);
  assert.equal(start % T.BYTES_PER_ELEMENT, 0, "accessor is aligned");
  const copy = new Uint8Array(g.bin.subarray(start, start + a.count * n * T.BYTES_PER_ELEMENT)).buffer;
  return { data: new T(copy), n, a };
}

for (const name of ["tiger", "dog", "cow"]) {
  const file = path.join(dir, `${name}${suffix}.glb`);
  test(`${name}: skinned, light, on the ground, all clips loop cleanly`, () => {
    const g = load(file);
    assert.ok(g.size < 1_200_000, `file is light (${g.size} bytes)`);
    assert.equal(g.json.skins?.length, 1, "one skeleton");
    const skin = g.json.skins[0];
    assert.ok(skin.joints.length >= 25 && skin.joints.length <= 64, "sensible joint count");
    assert.ok(skin.joints.map((j) => g.json.nodes[j].name).includes("jaw"), "has a jaw bone");
    for (const j of skin.joints) assert.ok(g.json.nodes[j], "joint node exists");
    assert.equal(g.json.accessors[skin.inverseBindMatrices].count, skin.joints.length, "one inverse bind matrix per joint");

    const prim = g.json.meshes[0].primitives[0];
    for (const k of ["POSITION", "NORMAL", "COLOR_0", "JOINTS_0", "WEIGHTS_0"]) assert.ok(k in prim.attributes, `${k} present`);
    const pos = read(g, prim.attributes.POSITION), jnt = read(g, prim.attributes.JOINTS_0), wgt = read(g, prim.attributes.WEIGHTS_0), idx = read(g, prim.indices);
    const nv = pos.a.count;
    assert.equal(jnt.a.count, nv); assert.equal(wgt.a.count, nv);
    for (let i = 0; i < idx.data.length; i++) assert.ok(idx.data[i] < nv, "index in range");
    for (let i = 0; i < jnt.data.length; i++) assert.ok(jnt.data[i] < skin.joints.length, "joint index in range");
    for (let v = 0; v < nv; v++) {
      const s = wgt.data[v * 4] + wgt.data[v * 4 + 1] + wgt.data[v * 4 + 2] + wgt.data[v * 4 + 3];
      assert.equal(s, 255, "weights add up to 1");
    }
    const miny = pos.a.min[1], maxy = pos.a.max[1];
    assert.ok(Math.abs(miny) < 0.02, `feet at y=0 (min y ${miny})`);
    assert.ok(maxy > 0.8 && maxy < 2.2, `plausible height (${maxy})`);

    const names = g.json.animations.map((a) => a.name);
    for (const want of [...COMMON, SPECIAL[name]]) assert.ok(names.includes(want), `clip ${want}`);
    for (const an of g.json.animations) {
      assert.ok(an.channels.length >= 1);
      for (const s of an.samplers) {
        const t = read(g, s.input).data;
        for (let i = 1; i < t.length; i++) assert.ok(t[i] > t[i - 1], `${an.name}: keyframe times increase`);
        assert.ok(t[t.length - 1] > 0.3, `${an.name}: clip has a length`);
        const out = read(g, s.output);
        assert.equal(out.a.count, t.length, "one value per keyframe");
        // a loop must end exactly where it starts
        for (let c = 0; c < out.n; c++) assert.ok(Math.abs(out.data[c] - out.data[(t.length - 1) * out.n + c]) < 1e-5, `${an.name}: loop seam`);
      }
      for (const c of an.channels) assert.ok(skin.joints.includes(c.target.node), "channel drives a joint");
    }
  });
}
