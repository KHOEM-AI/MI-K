import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  CAST, DEFAULT_SELECTION, MIN_BORROWED_TRACKS, heightScale, lineupPositions, toggleId, stageSize,
  fitStageDistance, clipPhase, pickDefaultClip, castFromFile, nodeOfTrack, retargetTracks,
} from "../src/vehicles3d/peopleStudio.mjs";
import { isGlb } from "../src/vehicles3d/modelTools.mjs";

const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("heightScale gives the factor and refuses bad sizes", () => {
  assert.equal(heightScale(1, 2), 2);
  assert.ok(Math.abs(heightScale(1.6, 1.8) - 1.125) < 1e-12);
  for (const bad of [0, -1, NaN, "x"]) assert.throws(() => heightScale(bad, 1));
  assert.throws(() => heightScale(1, 0));
});

test("lineupPositions are centred and evenly spaced", () => {
  assert.deepEqual(lineupPositions(0), []);
  assert.deepEqual(lineupPositions(1), [0]);
  assert.deepEqual(lineupPositions(4, 1), [-1.5, -0.5, 0.5, 1.5]);
  assert.throws(() => lineupPositions(2, 0));
});

test("the cast: different files, unique ids, the default exists", () => {
  assert.equal(new Set(CAST.map((p) => p.id)).size, CAST.length);
  assert.equal(new Set(CAST.map((p) => p.file)).size, CAST.length, "one person per model file, no clones");
  for (const id of DEFAULT_SELECTION) assert.ok(CAST.some((p) => p.id === id));
  assert.equal(CAST.find((p) => p.id === "woman").height, 1.67);
});

test("toggleId keeps order, adds and removes, never empties the stage", () => {
  const order = ["woman", "man", "extra"];
  assert.deepEqual(toggleId(["woman"], "man", order), ["woman", "man"]);
  assert.deepEqual(toggleId(["extra"], "woman", order), ["woman", "extra"]);
  assert.deepEqual(toggleId(["woman", "man"], "woman", order), ["man"]);
  assert.deepEqual(toggleId(["woman"], "woman", order), ["woman"]);
  assert.throws(() => toggleId(["woman"], "robot", order));
});

test("stage fits: a wide row on a narrow screen is decided by its width", () => {
  const one = stageSize([1.67]);
  const row = stageSize([1.5, 1.67, 1.78, 2.05]);
  assert.ok(row.halfWidth > one.halfWidth && row.height === 2.05);
  assert.ok(fitStageDistance(row, 35, 0.45) > fitStageDistance(row, 35, 2));
  assert.throws(() => stageSize([]));
  assert.throws(() => fitStageDistance(one, 180, 1));
  assert.throws(() => fitStageDistance(one, 35, 0));
});

test("clipPhase stays inside the clip and differs between people", () => {
  assert.equal(clipPhase(0, 18.23), 0);
  const a = clipPhase(1, 18.23), b = clipPhase(2, 18.23);
  assert.ok(a > 0 && a < 18.23 && b > 0 && b < 18.23 && a !== b);
  assert.equal(clipPhase(3, 0), 0);
});

test("pickDefaultClip prefers a dance clip", () => {
  assert.equal(pickDefaultClip(["TPose", "SambaDance"]), "SambaDance");
  assert.equal(pickDefaultClip(["Walk", "Idle"]), "Walk");
  assert.equal(pickDefaultClip([]), null);
  assert.equal(pickDefaultClip(undefined), null);
});

test("castFromFile makes a safe unique id and keeps the file name as the label", () => {
  assert.deepEqual(castFromFile("C:\\x\\My Man (1).glb"), { id: "my-man-1", label: "My Man (1)" });
  assert.equal(castFromFile("man.glb", ["man"]).id, "man-2");
  assert.equal(castFromFile("man.glb", ["man", "man-2"]).id, "man-3");
  assert.equal(castFromFile("").id, "person");
  assert.equal(castFromFile("ខ្មែរ.glb").id, "person");
});

test("retargetTracks matches bones with or without the mixamorig prefix, rotations only", () => {
  assert.deepEqual(nodeOfTrack("mixamorigHips.quaternion"), { node: "mixamorigHips", prop: "quaternion" });
  const tracks = ["mixamorigHips.position", "mixamorigHips.quaternion", "mixamorigLeftArm.quaternion", "mixamorigLeftArm.scale", "Glasses.quaternion"];
  assert.deepEqual(retargetTracks(tracks, ["Hips", "LeftArm", "Head"]), [
    { index: 1, name: "Hips.quaternion" },
    { index: 2, name: "LeftArm.quaternion" },
  ]);
  assert.deepEqual(retargetTracks(tracks, ["mixamorig:Hips"]), [{ index: 1, name: "mixamorig:Hips.quaternion" }]);
  assert.deepEqual(retargetTracks([], ["Hips"]), []);
  assert.ok(MIN_BORROWED_TRACKS > 0);
});

test("the bundled woman model is a real GLB with the clips the studio shows", () => {
  const buf = fs.readFileSync(new URL("../public" + CAST[0].file, import.meta.url));
  assert.ok(isGlb(new Uint8Array(buf)), "not a GLB");
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8"));
  const names = json.animations.map((a) => a.name);
  for (const clip of ["Idle", "Walk", "Talk"]) assert.ok(names.includes(clip), clip + " clip missing");
  assert.equal(pickDefaultClip(names), "Idle");
});

test("the studio is a tab of KHOEM-AI 3D and follows the 3D tab rules", () => {
  const tabs = read("src/vehicles3d/Vehicles3D.tsx");
  assert.ok(tabs.includes("PeopleStudio") && tabs.includes('"studio"'));
  assert.ok(tabs.includes('className="filters"'));
  const s = read("src/vehicles3d/PeopleStudio.tsx");
  assert.ok(!/\p{Extended_Pictographic}/u.test(s), "emoji in PeopleStudio");
  assert.ok(!s.includes("#4f7cff"), "hard-coded blue in PeopleStudio");
  assert.ok(s.includes("NOT FOUND"), "a missing model must be reported, not replaced");
  assert.ok(s.includes("isRealPerson"), "only rigged people are accepted");
  assert.ok(s.includes("dispose"), "GPU resources are released");
});
