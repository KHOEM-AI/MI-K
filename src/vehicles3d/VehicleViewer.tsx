import { addAmbulanceLights } from "./ambulanceLights";
import { addFireTruckLights } from "./fireTruckLights";
import type { AmbulanceLights } from "./ambulanceLights";
import { useEffect, useRef, useState } from "react";
import type { AnimationAction, AnimationMixer, Group, Material, Mesh, Object3D, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VEHICLES, vehicleById } from "./vehicles.mjs";
import { buildVariant } from "./vehicleVariants";
import { TabIcon } from "./icons";
import {
  CAMERA_PRESETS, LED_MODES, cameraPreset, fitDistance, guessBodyMaterial, isGlb, isLedName, isOneShotClip, isWheelName, turntableAngle,
} from "./modelTools.mjs";

// 3D model viewer for the KHOEM-AI vehicles (any .glb works): turn it 360°, change the camera angle and the
// body colour, switch the 369 LED colours, play the animations the model has, spin wheels the model names,
// take a PNG and record a 360° turntable video into the library.
// The animation, door and wheel features only work when the .glb really contains such clips / named parts.

const box: React.CSSProperties = { background: "color-mix(in srgb, currentColor 8%, transparent)", borderRadius: 10, padding: 10, marginTop: 10 };
const input: React.CSSProperties = { borderRadius: 8, padding: 8, fontSize: 15, marginRight: 6, marginBottom: 6 };
const btn: React.CSSProperties = { padding: "8px 12px", borderRadius: 8, border: "none", background: "var(--ka-accent)", color: "#fff", fontSize: 14, marginRight: 6, marginTop: 4 };
const soft: React.CSSProperties = { ...btn, background: "color-mix(in srgb, currentColor 14%, transparent)", color: "inherit" };

const RECORD_SECONDS = 8;
const VIEW_LABELS: Record<string, string> = { threeQuarter: "3/4", front: "មុខ · front", side: "ខាង · side", rear: "ក្រោយ · rear", top: "លើ · top" };
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Api = {
  load: (buf: ArrayBuffer) => Promise<{ materials: string[]; body: string; clips: string[]; leds: number; wheels: number }>;
  clear: () => void;
  setGhostMode: (enabled: boolean) => void;
  procedural: (key: string) => Promise<{ materials: string[]; body: string; clips: string[]; leds: number; wheels: number }>;
  adopt: (g: GLTF) => Promise<{ materials: string[]; body: string; clips: string[]; leds: number; wheels: number }>;
  setColor: (material: string, hex: string) => void;
  resetColors: () => void;
  setLed: (mode: string) => number;
  setLights: (on: boolean) => boolean;
  togglePlay: (clip: string) => boolean;
  view: (name: string) => void;
  snapshot: () => Promise<Blob | null>;
  record: () => Promise<Blob>;
};

export default function ModelViewer({ onClose }: { onClose?: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<Api | null>(null);
  const autoRef = useRef(true);
  const speedRef = useRef(0.6);
  const wheelRef = useRef(false);
  const axisRef = useRef<"x" | "y" | "z">("x");
  const ghostRef = useRef(false);
  const doorsOpenRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [vehicleId, setVehicleId] = useState(VEHICLES[0].id);
  const [hasModel, setHasModel] = useState(false);
  const [auto, setAuto] = useState(true);
  const [speed, setSpeed] = useState(0.6);
  const [materials, setMaterials] = useState<string[]>([]);
  const [material, setMaterial] = useState("");
  const [color, setColor] = useState("#c0c8d8");
  const [clips, setClips] = useState<string[]>([]);
  const [playing, setPlaying] = useState<Record<string, boolean>>({});
  const [leds, setLeds] = useState(0);
  const [ledMode, setLedMode] = useState("");
  const [lightsOn, setLightsOn] = useState(false);
  const [wheels, setWheels] = useState(0);
  const [spin, setSpin] = useState(false);
  const [ghost, setGhost] = useState(false);
  const [axis, setAxis] = useState<"x" | "y" | "z">("x");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  const vehicle = vehicleById(vehicleId) || VEHICLES[0];

  useEffect(() => {
    let disposed = false;
    let raf = 0;
    let renderer: WebGLRenderer | undefined;
    let observer: ResizeObserver | undefined;
    let dispose = () => {};

    async function start() {
      try {
        const THREE = await import("three");
        const { OrbitControls: Orbit } = await import("three/examples/jsm/controls/OrbitControls.js");
        const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
        const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
        const host = hostRef.current;
        if (disposed || !host) return;

        const gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        gl.shadowMap.enabled = true;
        gl.shadowMap.type = THREE.PCFSoftShadowMap;
        gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer = gl;
        gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        host.appendChild(gl.domElement);
        Object.assign(gl.domElement.style, { width: "100%", height: "100%", display: "block", touchAction: "none" });

        const scene: Scene = new THREE.Scene();
        scene.background = new THREE.Color(0x0b1220);
        const pm = new THREE.PMREMGenerator(gl);
        const { RGBELoader } = await import("three/examples/jsm/loaders/RGBELoader.js");
        const hdrTex = await new RGBELoader().loadAsync("/hdri/studio.hdr").catch(() => null);
        if (hdrTex) {
          hdrTex.mapping = THREE.EquirectangularReflectionMapping;
          scene.environment = hdrTex;
        } else {
          scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
        }
        scene.environmentIntensity = 1.25;
        const sun = new THREE.DirectionalLight(0xffffff, 2);
        sun.position.set(3, 5, 4);
        sun.castShadow = true;
        scene.add(sun, new THREE.HemisphereLight(0xaaccff, 0x223344, 0.6));
        const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.MeshStandardMaterial({ color: 0x1b2438, roughness: 0.9 }));
        floor.rotation.x = -Math.PI / 2;
        floor.visible = false;
    scene.add(floor);
        const pivot: Group = new THREE.Group();
        scene.add(pivot);

        const camera: PerspectiveCamera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
        camera.position.set(4, 2, 4);
        const controls: OrbitControls = new Orbit(camera, gl.domElement);
        gl.domElement.style.touchAction = "pan-y"; // vertical swipe scrolls the page, horizontal rotates
        controls.enableDamping = true;
        controls.target.set(0, 0.6, 0);

        const resize = () => {
          const w = Math.max(1, host.clientWidth);
          const h = Math.max(1, host.clientHeight);
          gl.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
        };
        observer = new ResizeObserver(resize);
        observer.observe(host);
        resize();

        // ---- the loaded model ----
        let model: Object3D | null = null;
        let mixer: AnimationMixer | null = null;
        let radius = 3;
        let height = 1;
        const actions = new Map<string, AnimationAction>();
        const groups = new Map<string, Material[]>();
        const original = new Map<Material, { color?: string; emissive?: string; intensity?: number }>();
        let wheelNodes: Object3D[] = [];
        let baseY = 0;
        let lightsFx: AmbulanceLights | null = null;
        let fxOn = false;
        let doorProgress = 0;
        const ghostState = new Map<Material, { transparent: boolean; opacity: number; depthWrite: boolean; emissive?: string; emissiveIntensity?: number; wireframe?: boolean }>();
        let angle = 0;
        const rec = { active: false, start: 0, done: null as null | (() => void) };

        const freeModel = () => {
          if (model) {
            pivot.remove(model);
            model.traverse((o) => {
              const m = o as Mesh;
              if (!m.isMesh) return;
              m.geometry.dispose();
              (Array.isArray(m.material) ? m.material : [m.material]).forEach((mat) => {
                Object.values(mat as unknown as Record<string, unknown>).forEach((v) => {
                  const t = v as { isTexture?: boolean; dispose?: () => void };
                  if (t && t.isTexture && t.dispose) t.dispose();
                });
                mat.dispose();
              });
            });
          }
          lightsFx = null; fxOn = false; floor.visible = false; model = null; mixer = null; actions.clear(); groups.clear(); original.clear(); wheelNodes = [];
        };

        const place = (name: string) => {
          const [x, y, z] = cameraPreset(name, fitDistance(radius, camera.fov)) as number[];
          camera.position.set(x, y + height / 2, z);
          controls.target.set(0, height / 2, 0);
          controls.update();
        };

        const api: Api = {
          async load(buf) {
            const loader = new GLTFLoader();
            const gltf: GLTF = await new Promise((res, rej) => loader.parse(buf, "", res, (e) => rej(e instanceof Error ? e : new Error("The model could not be read"))));
        return api.adopt(gltf);
      },
      // a simple built-in car, used when there is no .glb yet
      async procedural(key) {
        return api.adopt({ scene: buildVariant(THREE, key), animations: [] } as unknown as GLTF);
      },
      async adopt(gltf) {
        freeModel();
            const m = gltf.scene;
            const b0 = new THREE.Box3().setFromObject(m);
            const s0 = b0.getSize(new THREE.Vector3());
            m.scale.multiplyScalar(3 / (Math.max(s0.x, s0.y, s0.z) || 1)); // fit: longest side = 3 units
            m.updateMatrixWorld(true);
            const b = new THREE.Box3().setFromObject(m);
            const c = b.getCenter(new THREE.Vector3());
            m.position.set(m.position.x - c.x, m.position.y - b.min.y, m.position.z - c.z); // centred, standing on the floor
            baseY = m.position.y;
            pivot.add(m);
        floor.visible = true;
            model = m;
            const size = b.getSize(new THREE.Vector3());
            height = size.y;
            radius = size.length() / 2;

            const areas = new Map<string, number>();
            const wheelSet = new Set<Object3D>();
            m.traverse((o) => {
              if (isWheelName(o.name)) wheelSet.add(o);
              const mesh = o as Mesh;
              if (!mesh.isMesh) return;
              mesh.geometry.computeBoundingBox();
              const gs = mesh.geometry.boundingBox ? mesh.geometry.boundingBox.getSize(new THREE.Vector3()) : new THREE.Vector3();
              const area = gs.x * gs.y + gs.y * gs.z + gs.x * gs.z;
              (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((mat, i) => {
                const name = mat.name || `material_${i}`;
                const list = groups.get(name) || [];
                if (!list.includes(mat)) list.push(mat);
                groups.set(name, list);
                areas.set(name, (areas.get(name) || 0) + area);
                const any = mat as unknown as { color?: { getHexString: () => string }; emissive?: { getHexString: () => string }; emissiveIntensity?: number };
                if (!isLedName(name) && !isWheelName(name) && !/glass|window|windshield/i.test(name)) {
                  const phys = mat as unknown as { clearcoat?: number; clearcoatRoughness?: number; envMapIntensity?: number };
                  phys.clearcoat = 1.0;
                  phys.clearcoatRoughness = 0.08;
                  phys.envMapIntensity = 1.35;
                }
                original.set(mat, {
                  color: any.color ? `#${any.color.getHexString()}` : undefined,
                  emissive: any.emissive ? `#${any.emissive.getHexString()}` : undefined,
                  intensity: any.emissiveIntensity,
                });
              });
            });
            wheelNodes = [...wheelSet].filter((n) => {
              for (let p = n.parent; p; p = p.parent) if (wheelSet.has(p)) return false; // top-most only: no double spin
              return true;
            });

            if (gltf.animations.length) mixer = new THREE.AnimationMixer(m);
            gltf.animations.forEach((clip, i) => { if (mixer) actions.set(clip.name || `clip_${i + 1}`, mixer.clipAction(clip)); });

            place("threeQuarter");
            const names = [...groups.keys()];
            return {
              materials: names,
              body: guessBodyMaterial(names.map((n) => ({ name: n, area: areas.get(n) || 0 }))) || "",
              clips: [...actions.keys()],
              leds: names.filter(isLedName).length,
              wheels: wheelNodes.length,
            };
          },
          setLights(on: boolean) {
            if (!model) return false;
            if (on && !lightsFx) lightsFx = model.getObjectByName("fire_truck") ? addFireTruckLights(model) : addAmbulanceLights(model);
            fxOn = on;
            if (lightsFx) lightsFx.group.visible = on;
            return true;
          },
          clear: () => { ghostState.clear(); freeModel(); },
          setGhostMode(enabled: boolean) {
            if (!model) return;
            if (enabled) {
              model.traverse((o) => {
                const mesh = o as Mesh;
                if (!mesh.isMesh) return;
                (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((mat) => {
                  if (!ghostState.has(mat)) {
                    const any = mat as unknown as { transparent?: boolean; opacity?: number; depthWrite?: boolean; emissive?: { getHexString: () => string; set: (v: string) => void }; emissiveIntensity?: number; wireframe?: boolean };
                    ghostState.set(mat, {
                      transparent: Boolean(any.transparent),
                      opacity: typeof any.opacity === "number" ? any.opacity : 1,
                      depthWrite: any.depthWrite !== false,
                      emissive: any.emissive ? "#" + any.emissive.getHexString() : undefined,
                      emissiveIntensity: any.emissiveIntensity,
                      wireframe: Boolean(any.wireframe),
                    });
                  }
                  const any = mat as unknown as { transparent?: boolean; opacity?: number; depthWrite?: boolean; emissive?: { set: (v: string) => void }; emissiveIntensity?: number; wireframe?: boolean };
                  any.transparent = true;
                  any.opacity = 0.42;
                  any.depthWrite = false;
                  if (any.emissive) {
                    any.emissive.set("#67e8f9");
                    any.emissiveIntensity = 1.45;
                  }
                });
              });
            } else {
              ghostState.forEach((st, mat) => {
                const any = mat as unknown as { transparent?: boolean; opacity?: number; depthWrite?: boolean; emissive?: { set: (v: string) => void }; emissiveIntensity?: number; wireframe?: boolean };
                any.transparent = st.transparent;
                any.opacity = st.opacity;
                any.depthWrite = st.depthWrite;
                if (st.emissive && any.emissive) any.emissive.set(st.emissive);
                if (st.emissiveIntensity !== undefined) any.emissiveIntensity = st.emissiveIntensity;
                any.wireframe = st.wireframe;
              });
            }
          },
          setColor(materialName, hex) {
            (groups.get(materialName) || []).forEach((mat) => {
              const c = (mat as unknown as { color?: { set: (v: string) => void } }).color;
              if (c) c.set(hex);
            });
          },
          resetColors() {
            original.forEach((o, mat) => {
              const any = mat as unknown as { color?: { set: (v: string) => void }; emissive?: { set: (v: string) => void }; emissiveIntensity?: number };
              if (o.color && any.color) any.color.set(o.color);
              if (o.emissive && any.emissive) any.emissive.set(o.emissive);
              if (o.intensity !== undefined) any.emissiveIntensity = o.intensity;
            });
          },
          setLed(mode) {
            let changed = 0;
            groups.forEach((mats, name) => {
              if (!isLedName(name)) return;
              mats.forEach((mat) => {
                const o = original.get(mat);
                const any = mat as unknown as { emissive?: { set: (v: string) => void }; emissiveIntensity?: number };
                if (!any.emissive) return;
                if (mode && (LED_MODES as Record<string, { hex: string }>)[mode]) {
                  any.emissive.set((LED_MODES as Record<string, { hex: string }>)[mode].hex);
                  any.emissiveIntensity = 2.5;
                } else if (o) {
                  if (o.emissive) any.emissive.set(o.emissive);
                  any.emissiveIntensity = o.intensity ?? 1;
                }
                changed++;
              });
            });
            return changed;
          },
          togglePlay(name) {
            const a = actions.get(name);
            if (!a) return false;
            if (a.isRunning()) { a.stop(); return false; }
            if (isOneShotClip(name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
            a.reset().play();
            return true;
          },
          view: place,
          snapshot: () => new Promise((res) => { gl.render(scene, camera); gl.domElement.toBlob((b) => res(b), "image/png"); }),
          record() {
            return new Promise<Blob>((resolve, reject) => {
              if (typeof MediaRecorder === "undefined") { reject(new Error("This browser cannot record video")); return; }
              const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
              if (!mime) { reject(new Error("This browser cannot record WebM video")); return; }
              const chunks: Blob[] = [];
              const recorder = new MediaRecorder(gl.domElement.captureStream(30), { mimeType: mime, videoBitsPerSecond: 2_500_000 });
              recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
              recorder.onerror = () => reject(new Error("Recording failed"));
              recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
              rec.done = () => recorder.stop();
              rec.start = performance.now();
              rec.active = true;
              recorder.start();
            });
          },
        };
        apiRef.current = api;

        let last = performance.now();
        const frame = (now: number) => {
          raf = requestAnimationFrame(frame);
          const dt = Math.min((now - last) / 1000, 0.05);
          last = now;
          if (rec.active) {
            const el = (now - rec.start) / 1000;
            pivot.rotation.y = turntableAngle(Math.min(el, RECORD_SECONDS), RECORD_SECONDS);
            if (el >= RECORD_SECONDS) { rec.active = false; if (rec.done) rec.done(); rec.done = null; }
          } else if (autoRef.current) {
            angle += speedRef.current * dt;
            pivot.rotation.y = angle;
          }
          if (mixer) mixer.update(dt);
          if (lightsFx && fxOn) lightsFx.update(now / 1000);
          if (model) {
            const doors = (model.userData?.doors as Record<string, Group> | undefined) || null;
            if (doors) {
              const targetP = doorsOpenRef.current ? 1 : 0;
              doorProgress += (targetP - doorProgress) * Math.min(1, dt * 7);
              const swing = doorProgress * 1.05;
              if (doors.left) doors.left.rotation.y = swing;
              if (doors.right) doors.right.rotation.y = -swing;
            }
          }
          if (model) {
            model.position.y = ghostRef.current ? baseY + 0.08 + Math.sin(now * 0.003) * 0.045 : baseY;
          }
          if (wheelRef.current) wheelNodes.forEach((w) => { w.rotation[axisRef.current] += 6 * dt; });
          controls.update();
          gl.render(scene, camera);
        };
        raf = requestAnimationFrame(frame);

        dispose = () => { freeModel(); pm.dispose(); controls.dispose(); };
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

  function applyLoaded(r: { materials: string[]; body: string; clips: string[]; leds: number; wheels: number }) {
    setMaterials(r.materials); setMaterial(r.body); setClips(r.clips); setPlaying({}); setLeds(r.leds); setLedMode(""); setLightsOn(false);
    setWheels(r.wheels); setSpin(false); wheelRef.current = false; setHasModel(true);
  }

  async function loadBuffer(buf: ArrayBuffer, label: string) {
    const api = apiRef.current;
    if (!api) return;
    setBusy(true); setErr(""); setNote("");
    try {
      if (!isGlb(buf)) throw new Error("This is not a .glb model (binary glTF)");
      applyLoaded(await api.load(buf));
      setNote(`${label} · OK`);
    } catch (e) { setErr(msg(e)); }
    setBusy(false);
  }

  async function builtIn() {
    const api = apiRef.current;
    if (!api) return;
    setBusy(true); setErr("");
    try {
      applyLoaded(await api.procedural(`${vehicle.kind} ${vehicle.name} ${vehicle.id}`));
      setNote(`ឡាន 3D សាកល្បង (មិនមែនម៉ូដែលពិត) · Built-in test car, not the real design. Real model: public${vehicle.glb}`);
    } catch (e) { setErr(msg(e)); }
    setBusy(false);
  }

  function clearModel() {
    if (apiRef.current) apiRef.current.clear();
    setHasModel(false); setMaterials([]); setClips([]); setLeds(0); setWheels(0);
  }

  // Load /models/<id>.glb when it exists (a dev server answers a missing file with an HTML page, so check the bytes).
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      setErr(""); setNote("");
      try {
        const r = await fetch(vehicle.id === "v99" || vehicle.id === "s05" ? "/__no_sedan__.glb" : vehicle.glb);
        const buf = r.ok ? await r.arrayBuffer() : null;
        if (cancelled) return;
        if (buf && isGlb(buf)) await loadBuffer(buf, `${vehicle.name} (${vehicle.glb})`);
        else await builtIn();
      } catch { if (!cancelled) await builtIn(); }
    })();
    return () => { cancelled = true; };
  }, [ready, vehicleId]);

  const changeColor = (hex: string) => { setColor(hex); if (apiRef.current && material) apiRef.current.setColor(material, hex); };
  function led(mode: string) {
    if (!apiRef.current) return;
    const n = apiRef.current.setLed(mode);
    setLedMode(mode);
    setNote(n ? "" : "ម៉ូដែលនេះគ្មានផ្នែកភ្លើង (LED) ដាច់ដោយឡែក · This model has no separate LED parts.");
  }
  async function shot() {
    if (!apiRef.current) return;
    const b = await apiRef.current.snapshot();
    if (!b) { setErr("Could not make the picture"); return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b); a.download = `${vehicle.id}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function record() {
    if (!apiRef.current) return;
    setBusy(true); setErr(""); setNote(`កំពុងថត ${RECORD_SECONDS} វិនាទី · Recording ${RECORD_SECONDS} s...`);
    try {
      const blob = await apiRef.current.record();
      setNote("កំពុងរក្សាទុក · Saving...");
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${vehicle.id}-turntable.webm`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      setNote("បានទាញយក · Downloaded to this phone");
    } catch (e) { setErr(msg(e)); setNote(""); }
    setBusy(false);
  }

  return (
    <div style={{ padding: 8 }}>
      <div>
        {onClose && <button style={soft} onClick={onClose}>← ត្រឡប់ · Back</button>}
        <b><TabIcon name="car" /> KHOEM-AI 3D</b>
      </div>
      <select style={{ ...input, width: "100%", marginTop: 8 }} value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
        {VEHICLES.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.kind}</option>)}
      </select>

      <div style={{ position: "relative", width: "100%", height: "46vh", minHeight: 260, borderRadius: 10, overflow: "hidden", background: "#0b1220" }}>
        <div ref={hostRef} style={{ position: "absolute", inset: 0 }} />
        {!hasModel && (
          <img src={vehicle.image} alt={vehicle.name}
            style={{ position: "absolute", left: "5%", top: "20%", width: "90%", objectFit: "contain", opacity: 0.9, pointerEvents: "none" }} />
        )}
      </div>
      {busy && <div>កំពុងដំណើរការ... · Working...</div>}
      {note && <div style={{ marginTop: 6 }}>{note}</div>}
      {hasModel && <img src={vehicle.image} alt={vehicle.name} style={{ height: 72, borderRadius: 6, marginTop: 6 }} />}
      {err && <div style={{ color: "#ff8a8a", marginTop: 6 }}><TabIcon name="warn" size={16} /> {err}</div>}

      <div style={box}>
        <label style={{ ...soft, display: "inline-block", cursor: "pointer" }}>
          <TabIcon name="import" size={18} /> នាំចូល .glb · Import
          <input type="file" accept=".glb,model/gltf-binary" style={{ display: "none" }}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void f.arrayBuffer().then((b) => loadBuffer(b, f.name)); }} />
        </label>
        <button style={soft} disabled={!hasModel || busy} onClick={() => void shot()}><TabIcon name="camera" size={16} /> PNG</button>
        <button style={soft} disabled={!hasModel || busy} onClick={() => void record()}><TabIcon name="video" size={16} /> 360° → WebM</button>
        <button style={ghost ? btn : soft} disabled={!hasModel || busy} onClick={() => {
          const next = !ghost;
          setGhost(next);
          ghostRef.current = next;
          const fn = (apiRef.current as unknown as { setGhostMode?: (v: boolean) => void } | null)?.setGhostMode;
          if (fn) fn(next);
        }}>ខ្មោច · Ghost</button>
      </div>

      <div style={box}>
        <div><TabIcon name="turn" size={18} /> បង្វិល · Turntable</div>
        <label><input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); autoRef.current = e.target.checked; }} /> បង្វិលស្វ័យប្រវត្តិ · Auto-turn</label>
        <div>
          <input type="range" min={0.1} max={2} step={0.1} value={speed}
            onChange={(e) => { const v = Number(e.target.value); setSpeed(v); speedRef.current = v; }} /> {speed.toFixed(1)} rad/s
        </div>
        <div><TabIcon name="camera" size={18} /> {CAMERA_PRESETS.map((p: string) => (
          <button key={p} style={soft} disabled={!hasModel} onClick={() => apiRef.current && apiRef.current.view(p)}>{VIEW_LABELS[p]}</button>
        ))}</div>
      </div>

      <div style={box}>
        <div><TabIcon name="palette" size={18} /> ពណ៌ · Colour</div>
        <select style={input} disabled={!hasModel} value={material} onChange={(e) => setMaterial(e.target.value)}>
          {materials.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <input type="color" disabled={!hasModel || !material} value={color} onChange={(e) => changeColor(e.target.value)} />
        <button style={lightsOn ? btn : soft} disabled={!hasModel} onClick={() => { const n = !lightsOn; if (apiRef.current && apiRef.current.setLights(n)) setLightsOn(n); }}>🚨 ភ្លើង · Lights</button>
          <button style={soft} disabled={!hasModel} onClick={() => { if (apiRef.current) apiRef.current.resetColors(); setLedMode(""); }}><TabIcon name="reset" size={16} /> ដើម · Reset</button>
        <div><TabIcon name="bulb" size={18} /> 369 LED{leds === 0 && hasModel ? " (no LED parts found)" : ""}</div>
        {Object.entries(LED_MODES).map(([k, v]) => (
          <button key={k} style={ledMode === k ? btn : soft} disabled={!hasModel} onClick={() => led(k)}>{(v as { n: number }).n} {(v as { label: string }).label}</button>
        ))}
        <button style={soft} disabled={!hasModel} onClick={() => led("")}>OFF</button>
      </div>

      <div style={box}>
        <div><TabIcon name="motion" size={18} /> ចលនា · Animations ({clips.length})</div>
        {clips.length === 0 && <div style={{ opacity: 0.75, fontSize: 13 }}>ម៉ូដែលនេះគ្មាន Animation (បើកទ្វារ ។ល។) · This model has no animation clips.</div>}
        {clips.map((c) => (
          <button key={c} style={playing[c] ? btn : soft} onClick={() => { if (apiRef.current) { const on = apiRef.current.togglePlay(c); setPlaying((p) => ({ ...p, [c]: on })); } }}>
            <TabIcon name={playing[c] ? "stop" : "play"} size={14} /> {c}
          </button>
        ))}
        <div><TabIcon name="wheel" size={18} /> កង់ · Wheels ({wheels})</div>
        {wheels === 0 && hasModel && <div style={{ opacity: 0.75, fontSize: 13 }}>គ្មានកង់ដាច់ដោយឡែក · No separate wheel parts named wheel/tyre/tire.</div>}
        <label><input type="checkbox" disabled={wheels === 0} checked={spin} onChange={(e) => { setSpin(e.target.checked); wheelRef.current = e.target.checked; }} /> បង្វិលកង់ · Spin wheels</label>{" "}
        <select style={input} disabled={wheels === 0} value={axis} onChange={(e) => { const a = e.target.value as "x" | "y" | "z"; setAxis(a); axisRef.current = a; }}>
          <option value="x">axis X</option><option value="y">axis Y</option><option value="z">axis Z</option>
        </select>
      </div>
    </div>
  );
}
