import { useEffect, useRef, useState } from "react";
import type { AnimationAction, AnimationClip, AnimationMixer, Box3, Group, Mesh, Object3D, PerspectiveCamera, Vector3, WebGLRenderer } from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { TabIcon } from "./icons";
import { CAMERA_PRESETS, cameraPreset } from "./modelTools.mjs";
import { isRealPerson } from "./realPerson.mjs";
import {
  CAST, DEFAULT_SELECTION, IMPORT_HEIGHT, MIN_BORROWED_TRACKS, castFromFile, clipPhase, fitStageDistance,
  heightScale, lineupPositions, pickDefaultClip, retargetTracks, stageSize, toggleId,
} from "./peopleStudio.mjs";

// People Studio: real rigged people on a grid floor, side by side, all dancing.
// Each person is a different model file (see CAST), or a rigged .glb imported here. Nothing is drawn by hand:
// a missing model is reported as NOT FOUND instead of showing a stand-in figure.
// A person whose file has no dance of its own borrows the rotations of another person's clip (same bone names).

type Three = typeof import("three");
type Status = "loading" | "ready" | "missing";
interface Item { id: string; label: string; height: number }

interface Loaded { base: Object3D; box: Box3; size: Vector3; centre: Vector3; clips: AnimationClip[]; nodes: Set<string> }
interface Stand { id: string; holder: Group; model: Object3D; mixer: AnimationMixer }

interface Api {
  setPeople: (ids: string[]) => void;
  setClip: (name: string | null) => void;
  setPaused: (paused: boolean) => void;
  setView: (view: string) => void;
  importModel: (fileName: string, bytes: ArrayBuffer) => Promise<Item>;
  listClips: () => string[];
}

const VIEW_LABELS: Record<string, string> = {
  front: "មុខ · Front",
  threeQuarter: "ជ្រុង · 3/4",
  side: "ចំហៀង · Side",
  rear: "ក្រោយ · Rear",
  top: "លើ · Top",
};

const box: React.CSSProperties = { background: "rgba(127,127,127,0.12)", borderRadius: 10, padding: 10, marginTop: 10 };
const cls = (on: boolean): string => (on ? "filter active" : "filter");
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const BUILT_IN: Item[] = CAST.map((c) => ({ id: c.id, label: c.label, height: c.height }));

export default function PeopleStudio() {
  const hostRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const apiRef = useRef<Api | null>(null);
  const turnRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState("");
  const [cast, setCast] = useState<Item[]>(BUILT_IN);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [selected, setSelected] = useState<string[]>(DEFAULT_SELECTION);
  const [clips, setClips] = useState<string[]>([]);
  const [clip, setClip] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [view, setView] = useState("front");
  const [turn, setTurn] = useState(false);

  useEffect(() => {
    let disposed = false;
    let raf = 0;
    let renderer: WebGLRenderer | undefined;
    let observer: ResizeObserver | undefined;
    let dispose = () => {};

    async function start() {
      try {
        const T: Three = await import("three");
        const { OrbitControls: Orbit } = await import("three/examples/jsm/controls/OrbitControls.js");
        const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
        const { clone } = await import("three/examples/jsm/utils/SkeletonUtils.js");
        const host = hostRef.current;
        if (disposed || !host) return;

        const gl = new T.WebGLRenderer({ antialias: true, powerPreference: "low-power" });
        renderer = gl;
        gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        host.appendChild(gl.domElement);
        Object.assign(gl.domElement.style, { width: "100%", height: "100%", display: "block", touchAction: "pan-y" });

        const scene = new T.Scene();
        scene.background = new T.Color(0x05070c);
        scene.add(new T.HemisphereLight(0xfff6e8, 0x3a4252, 2.2));
        const key = new T.DirectionalLight(0xfff1dd, 2.6);
        key.position.set(3, 5, 4);
        const rim = new T.DirectionalLight(0x8fd4ff, 1.1);
        rim.position.set(-4, 3, -3);
        scene.add(key, rim);
        scene.add(new T.GridHelper(24, 48, 0x9aa3b2, 0x3a4252));
        const stage: Group = new T.Group();
        scene.add(stage);

        const camera: PerspectiveCamera = new T.PerspectiveCamera(35, 1, 0.1, 100);
        const controls: OrbitControls = new Orbit(camera, gl.domElement);
        controls.enableDamping = true;
        controls.autoRotateSpeed = 1.5;
        controls.maxPolarAngle = Math.PI * 0.495;

        const items = new Map<string, Item>(BUILT_IN.map((c) => [c.id, c]));
        const loaded = new Map<string, Loaded>();
        const borrowed = new Map<string, AnimationClip | null>();
        let stands: Stand[] = [];
        let heights: number[] = [BUILT_IN[0].height];
        let current: string | null = null;
        let currentView = "front";
        let isPaused = false;

        const parse = (bytes: ArrayBuffer): Promise<GLTF> =>
          new Promise((ok, fail) => new GLTFLoader().parse(bytes, "", ok, (e) => fail(e instanceof Error ? e : new Error("The model could not be read"))));

        // Measures a model once; every person made from it is a clone scaled to the wanted height.
        const prepare = (gltf: GLTF): Loaded => {
          const base = gltf.scene;
          base.updateMatrixWorld(true);
          const bounds = new T.Box3().setFromObject(base);
          const size = bounds.getSize(new T.Vector3());
          if (!(size.y > 0)) throw new Error("The model has no height");
          const nodes = new Set<string>();
          base.traverse((o) => { if (o.name) nodes.add(o.name); });
          return { base, box: bounds, size, centre: bounds.getCenter(new T.Vector3()), clips: gltf.animations, nodes };
        };

        const clipNames = (): string[] => {
          const names: string[] = [];
          loaded.forEach((l) => l.clips.forEach((c) => { if (c.name && !names.includes(c.name)) names.push(c.name); }));
          return names;
        };

        // The clip a person plays: its own, or another person's rotations on this person's bones.
        const clipFor = (id: string, name: string): AnimationClip | null => {
          const own = loaded.get(id);
          if (!own) return null;
          const mine = own.clips.find((c) => c.name === name);
          if (mine) return mine;
          const memo = `${id}|${name}`;
          if (borrowed.has(memo)) return borrowed.get(memo) ?? null;
          let result: AnimationClip | null = null;
          for (const [otherId, other] of loaded) {
            const src = otherId === id ? undefined : other.clips.find((c) => c.name === name);
            if (!src) continue;
            const kept = retargetTracks(src.tracks.map((t) => t.name), own.nodes);
            if (kept.length < MIN_BORROWED_TRACKS) continue;
            const tracks = kept.map((k) => { const t = src.tracks[k.index].clone(); t.name = k.name; return t; });
            result = new T.AnimationClip(name, src.duration, tracks);
            break;
          }
          borrowed.set(memo, result);
          return result;
        };

        const fit = () => {
          const size = stageSize(heights);
          const distance = fitStageDistance(size, camera.fov, camera.aspect);
          const [x, y, z] = cameraPreset(currentView, distance);
          const target = size.height * 0.5;
          controls.target.set(0, target, 0);
          camera.position.set(x, target + y, z);
          controls.minDistance = Math.min(1.5, distance);
          controls.maxDistance = distance * 3;
          controls.update();
        };

        const resize = () => {
          const w = Math.max(1, host.clientWidth);
          const h = Math.max(1, host.clientHeight);
          gl.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          fit();
        };

        const clear = () => {
          for (const s of stands) {
            s.mixer.stopAllAction();
            s.mixer.uncacheRoot(s.model);
            stage.remove(s.holder);
          }
          stands = [];
        };

        const play = (s: Stand, index: number) => {
          s.mixer.stopAllAction();
          if (!current) return;
          const c = clipFor(s.id, current);
          if (!c) return;
          const a: AnimationAction = s.mixer.clipAction(c);
          a.reset().play();
          a.time = clipPhase(index, c.duration);
        };

        const api: Api = {
          setPeople(ids) {
            const chosen = [...items.values()].filter((p) => ids.includes(p.id) && loaded.has(p.id));
            if (!chosen.length) return;
            clear();
            heights = chosen.map((p) => p.height);
            const xs = lineupPositions(chosen.length);
            chosen.forEach((p, i) => {
              const l = loaded.get(p.id) as Loaded;
              const model: Object3D = clone(l.base);
              model.position.set(-l.centre.x, -l.box.min.y, -l.centre.z);
              const holder = new T.Group();
              holder.add(model);
              holder.scale.setScalar(heightScale(l.size.y, p.height));
              holder.position.x = xs[i];
              stage.add(holder);
              const s: Stand = { id: p.id, holder, model, mixer: new T.AnimationMixer(model) };
              stands.push(s);
              play(s, i);
            });
            fit();
          },
          setClip(name) {
            current = name;
            stands.forEach(play);
          },
          setPaused(p) { isPaused = p; },
          setView(v) { currentView = v; fit(); },
          listClips: clipNames,
          async importModel(fileName, bytes) {
            if (!isRealPerson(bytes)) throw new Error("NOT A PERSON: the file needs a skeleton and must not be a placeholder made by three.js");
            const l = prepare(await parse(bytes));
            const { id, label } = castFromFile(fileName, [...items.keys()]);
            const item: Item = { id, label, height: IMPORT_HEIGHT };
            items.set(id, item);
            loaded.set(id, l);
            return item;
          },
        };
        apiRef.current = api;

        // Built-in people: load each file; one that is missing or not a rigged person is reported, never faked.
        for (const c of CAST) {
          try {
            const res = await fetch(c.file);
            const bytes = res.ok ? await res.arrayBuffer() : null; // a dev server answers a missing file with HTML
            if (disposed) return;
            if (!bytes || !isRealPerson(bytes)) throw new Error("missing");
            loaded.set(c.id, prepare(await parse(bytes)));
            setStatus((s) => ({ ...s, [c.id]: "ready" }));
          } catch (e) {
            if (disposed) return;
            setStatus((s) => ({ ...s, [c.id]: "missing" }));
            if (c.id === DEFAULT_SELECTION[0]) setErr(`NOT FOUND: public${c.file} (a rigged person .glb is needed) ${msg(e) === "missing" ? "" : msg(e)}`.trim());
          }
        }
        if (!loaded.size) return;

        observer = new ResizeObserver(resize);
        observer.observe(host);
        resize();

        let last = performance.now();
        const frame = (now: number) => {
          raf = requestAnimationFrame(frame);
          const dt = Math.min((now - last) / 1000, 0.05);
          last = now;
          controls.autoRotate = turnRef.current;
          if (!isPaused) stands.forEach((s) => s.mixer.update(dt));
          controls.update();
          gl.render(scene, camera);
        };
        raf = requestAnimationFrame(frame);

        dispose = () => {
          clear();
          controls.dispose();
          loaded.forEach((l) => l.base.traverse((o) => {
            const m = o as Mesh;
            if (!m.isMesh) return;
            m.geometry.dispose();
            (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
          }));
        };

        const names = clipNames();
        setClips(names);
        setClip(pickDefaultClip(names));
        setReady(true);
      } catch (e) { if (!disposed) setErr(msg(e)); }
    }

    void start();
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      dispose();
      if (observer) observer.disconnect();
      if (renderer) { renderer.dispose(); renderer.domElement.remove(); }
      apiRef.current = null;
    };
  }, []);

  useEffect(() => { if (ready && apiRef.current) apiRef.current.setPeople(selected); }, [ready, selected]);
  useEffect(() => { if (ready && apiRef.current) apiRef.current.setClip(clip); }, [ready, clip, selected]);
  useEffect(() => { if (apiRef.current) apiRef.current.setPaused(paused); }, [ready, paused]);
  useEffect(() => { if (apiRef.current) apiRef.current.setView(view); }, [ready, view]);

  const onImport = async (file: File | undefined) => {
    if (!file || !apiRef.current) return;
    setErr("");
    try {
      const item = await apiRef.current.importModel(file.name, await file.arrayBuffer());
      setCast((c) => [...c, item]);
      const names = apiRef.current.listClips();
      setClips(names);
      setClip((c) => c ?? pickDefaultClip(names));
      setStatus((s) => ({ ...s, [item.id]: "ready" }));
      setSelected((s) => [...s, item.id]);
    } catch (e) { setErr(msg(e)); }
    if (fileRef.current) fileRef.current.value = "";
  };

  const missing = CAST.filter((c) => status[c.id] === "missing");
  const order = cast.map((c) => c.id);

  return (
    <div style={{ padding: 8 }}>
      <b><TabIcon name="video" /> ស្ទូឌីយោមនុស្ស · People Studio</b>

      <div className="filters wrap">
        {cast.map((p) => {
          const ok = status[p.id] === "ready";
          return (
            <button type="button" key={p.id} className={cls(ok && selected.includes(p.id))} aria-pressed={ok && selected.includes(p.id)}
              disabled={!ok} onClick={() => setSelected((s) => toggleId(s, p.id, order))}>
              <TabIcon name="people" size={14} /> {p.label} · {Math.round(p.height * 100)} cm
            </button>
          );
        })}
        <button type="button" className="filter" disabled={!ready} onClick={() => fileRef.current && fileRef.current.click()}>
          <TabIcon name="import" size={14} /> នាំចូល .glb · Import
        </button>
        <input ref={fileRef} type="file" accept=".glb,model/gltf-binary" style={{ display: "none" }} onChange={(e) => { void onImport(e.target.files?.[0]); }} />
      </div>

      <div style={{ position: "relative", width: "100%", height: "60vh", minHeight: 320, borderRadius: 10, overflow: "hidden", background: "#05070c" }}>
        <div ref={hostRef} style={{ position: "absolute", inset: 0 }} />
      </div>
      <div style={{ marginTop: 6, fontSize: 13, opacity: 0.85 }}>
        {ready
          ? <><TabIcon name="check" size={16} /> ម៉ូដែល .glb ពិត · Real .glb models · {selected.length} · {clips.length} clip</>
          : !err && "កំពុងផ្ទុក · Loading…"}
      </div>
      {ready && missing.map((c) => (
        <div key={c.id} style={{ marginTop: 4, fontSize: 13, opacity: 0.85 }}>
          <TabIcon name="warn" size={14} /> {c.label}: NOT FOUND public{c.file} — ដាក់ម៉ូដែល .glb ដែលមាន skeleton ឬចុច នាំចូល · put a rigged .glb there or use Import
        </div>
      ))}
      {err && <div style={{ color: "#ff8a8a", marginTop: 6 }}><TabIcon name="warn" size={16} /> {err}</div>}

      <div style={box}>
        <div><TabIcon name="motion" size={18} /> ចលនា · Motion (ម៉ូដែលដែលគ្មាន clip ខ្លួនឯង ខ្ចីការរាំពីម្នាក់ទៀត · a person without its own clip borrows the dance)</div>
        <div className="filters wrap">
          {clips.map((c) => (
            <button type="button" key={c} className={cls(clip === c)} aria-pressed={clip === c} onClick={() => setClip(c)}>
              <TabIcon name="play" size={14} /> {c}
            </button>
          ))}
          <button type="button" className={cls(paused)} aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
            <TabIcon name="stop" size={14} /> {paused ? "បន្ត · Resume" : "ផ្អាក · Pause"}
          </button>
        </div>
        {ready && clips.length === 0 && <div style={{ opacity: 0.75, fontSize: 13 }}>ម៉ូដែលនេះគ្មាន Animation · No model has animation clips.</div>}
      </div>

      <div style={box}>
        <div><TabIcon name="camera" size={18} /> កាមេរ៉ា · Camera</div>
        <div className="filters wrap">
          {CAMERA_PRESETS.map((v) => (
            <button type="button" key={v} className={cls(view === v)} aria-pressed={view === v} onClick={() => setView(v)}>
              {VIEW_LABELS[v] || v}
            </button>
          ))}
        </div>
        <label>
          <input type="checkbox" checked={turn} onChange={(e) => { setTurn(e.target.checked); turnRef.current = e.target.checked; }} />
          {" "}<TabIcon name="turn" size={16} /> បង្វិលស្វ័យប្រវត្តិ · Auto-turn (អូសដើម្បីបង្វិលដោយដៃ · drag; pinch = zoom)
        </label>
      </div>
    </div>
  );
}
