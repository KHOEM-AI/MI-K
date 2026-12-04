// Pure helpers for the People Studio (no three.js here, so they can be tested without WebGL).

// Built-in cast: every person is a different model file. A person whose file is missing is reported, not faked.
export const CAST = [
  { id: 'woman', label: 'ស្រី · Woman', file: '/characters/khoem-woman.glb', height: 1.67 },
  { id: 'man', label: 'ប្រុស · Man', file: '/characters/khoem-man.glb', height: 1.78 },
];
export const IMPORT_HEIGHT = 1.75;
export const DEFAULT_SELECTION = ['woman'];

// A clip borrowed from another person needs at least this many matching bones to look like a dance.
export const MIN_BORROWED_TRACKS = 20;

const positive = (n, what) => {
  const v = Number(n);
  if (!(v > 0) || !Number.isFinite(v)) throw new Error(`${what} must be a positive number`);
  return v;
};

// Uniform scale that turns a model of height `current` into one of height `target`.
export const heightScale = (current, target) => positive(target, 'target height') / positive(current, 'current height');

// X positions of `count` people in one row, centred on 0.
export function lineupPositions(count, spacing = 1.1) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const s = positive(spacing, 'spacing');
  return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * s);
}

// Adds or removes an id. Keeps the order of `order` and never leaves the stage empty.
export function toggleId(selected, id, order) {
  if (!order.includes(id)) throw new Error(`unknown person: ${id}`);
  const has = selected.includes(id);
  if (has && selected.length === 1) return [...selected];
  const next = has ? selected.filter((x) => x !== id) : [...selected, id];
  return order.filter((x) => next.includes(x));
}

// Size of the stage: half width and height of the row for the given heights.
export function stageSize(heights, spacing = 1.1) {
  const hs = heights.map((h) => positive(h, 'height'));
  if (!hs.length) throw new Error('at least one person is needed');
  return { halfWidth: ((hs.length - 1) * positive(spacing, 'spacing')) / 2 + 0.6, height: Math.max(...hs) };
}

// Camera distance that keeps the whole stage in view for a vertical field of view (degrees) and a screen aspect
// (width / height). A tall phone screen is narrow, so the width can decide the distance.
export function fitStageDistance(stage, fovDeg, aspect) {
  const f = positive(fovDeg, 'fov');
  if (f >= 180) throw new Error('fov must be below 180');
  const t = Math.tan((f * Math.PI) / 360);
  const byHeight = (stage.height * 0.6) / t;
  const byWidth = stage.halfWidth / (t * positive(aspect, 'aspect'));
  return Math.max(byHeight, byWidth) * 1.15;
}

// Start time inside a clip so that people in one row do not move in step.
export function clipPhase(index, duration) {
  const d = Number(duration);
  if (!(d > 0)) return 0;
  return (Math.max(0, Math.floor(index)) * 0.37 * d) % d;
}

// The clip to start with: a dance clip when there is one, otherwise the first clip, otherwise nothing.
export function pickDefaultClip(names) {
  const list = (names || []).filter((n) => typeof n === 'string' && n);
  return list.find((n) => /dance|samba/i.test(n)) || list[0] || null;
}

// Id and label for a model the user imports, unique among `taken`.
export function castFromFile(fileName, taken = []) {
  const base = String(fileName || '').replace(/^.*[\\/]/, '').replace(/\.(glb|gltf)$/i, '').trim() || 'person';
  const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'person';
  let id = slug;
  for (let n = 2; taken.includes(id); n++) id = `${slug}-${n}`;
  return { id, label: base };
}

// ---- Borrowing a dance from another person with the same kind of skeleton ----
// A clip is a list of tracks named "<bone>.<property>". Bones are matched by name without a "mixamorig" prefix
// (so "mixamorigHips" and "Hips" are the same bone). Only rotations are borrowed: moving the hips or scaling a
// bone depends on the size of the model, so the person dances on the spot.
export const nodeOfTrack = (trackName) => {
  const i = String(trackName).lastIndexOf('.');
  return i < 0 ? { node: String(trackName), prop: '' } : { node: trackName.slice(0, i), prop: trackName.slice(i + 1) };
};

const boneKey = (name) => String(name).replace(/^mixamorig:?/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();

// -> [{ index, name }]: the tracks of the source clip that fit the target's bones, with the target's bone names.
export function retargetTracks(trackNames, targetNodeNames) {
  const byKey = new Map();
  for (const n of targetNodeNames) {
    const k = boneKey(n);
    if (k && !byKey.has(k)) byKey.set(k, n);
  }
  const out = [];
  trackNames.forEach((t, index) => {
    const { node, prop } = nodeOfTrack(t);
    if (prop !== 'quaternion') return;
    const target = byKey.get(boneKey(node));
    if (target) out.push({ index, name: `${target}.${prop}` });
  });
  return out;
}
