import * as THREE from 'three';
import { createSkyDome, createSkyState, guardShader, readSky } from './skyClouds.ts';

// ─── Realistic water shader: waves, gradient, fake specular ─────
// The mesh exposes its ShaderMaterial in userData so an animation
// loop can advance uTime each frame.

const VERTEX = `
  uniform float uTime;
  varying float vHeight;
  varying vec3 vWorld;
  varying float vDist;

  void main() {
    vec3 p = position;

    // Only LONG swells move the mesh (wavelength 110+ units, many grid cells each), so the
    // surface is never sampled too coarsely. The small ripples are made per pixel below.
    float h = 0.0;
    h += sin(dot(p.xy, vec2(0.80, 0.60)) * 0.045 + uTime * 0.55) * 0.55;
    h += sin(dot(p.xy, vec2(-0.50, 0.866)) * 0.030 + uTime * 0.40) * 0.45;
    h += sin(dot(p.xy, vec2(0.95, -0.31)) * 0.057 + uTime * 0.75) * 0.25;
    p.z += h;
    vHeight = h;

    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorld = wp.xyz;
    vec4 mv = viewMatrix * wp;
    vDist = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = `
  uniform float uTime;
  uniform vec3 uColorDeep;
  uniform vec3 uColorShallow;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uLagoon;
  uniform float uDay; // 1 = day, 0 = night (from the scene's fog colour)
  uniform vec3 uIsland0; // x, z, shore radius of each of the four islands
  uniform vec3 uIsland1;
  uniform vec3 uIsland2;
  uniform vec3 uIsland3;
  uniform float uFogNear;
  uniform float uFogFar;
  varying float vHeight;
  varying vec3 vWorld;
  varying float vDist;

  // Slope of five crossing ripples, computed analytically for every pixel: the normal is smooth
  // however coarse the mesh is (this is what removes the faceted, triangular look).
  vec2 ripples(vec2 P, float t) {
    vec2 g = vec2(0.0);
    float a;
    a = dot(P, vec2(0.80, 0.60)) * 0.165 + t * 1.30;
    g += vec2(0.80, 0.60) * cos(a) * 0.16;
    a = dot(P, vec2(-0.50, 0.866)) * 0.273 + t * 1.65;
    g += vec2(-0.50, 0.866) * cos(a) * 0.13;
    a = dot(P, vec2(0.95, -0.31)) * 0.449 + t * 2.10;
    g += vec2(0.95, -0.31) * cos(a) * 0.09;
    a = dot(P, vec2(-0.20, -0.98)) * 0.70 + t * 2.60;
    g += vec2(-0.20, -0.98) * cos(a) * 0.06;
    a = dot(P, vec2(0.60, -0.80)) * 1.14 + t * 3.30;
    g += vec2(0.60, -0.80) * cos(a) * 0.04;
    return g;
  }

  // distance from this point of the sea to the shore of one island (negative = under the island)
  float shoreDist(vec3 island) {
    return length(vWorld.xz - island.xy) - island.z;
  }

  void main() {
    // Fine ripples fade with distance, so the far sea is calm and does not shimmer
    float detail = 1.0 - smoothstep(120.0, 700.0, vDist);
    vec2 g = ripples(vWorld.xz, uTime) * detail;

    // Surface normal in world space (the water plane is flat, up is +Y)
    vec3 N = normalize(vec3(-g.x, 1.0, g.y));
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 L = normalize(uSunDir);

    float facing = clamp(dot(N, V), 0.0, 1.0);

    // Distance from the nearest island shore
    float shore = min(min(shoreDist(uIsland0), shoreDist(uIsland1)), min(shoreDist(uIsland2), shoreDist(uIsland3)));
    float shallow = 1.0 - smoothstep(0.0, 70.0, shore);

    // Water colour: deep when looked at from the side, lighter when looked straight down
    vec3 body = mix(uColorDeep, uColorShallow, facing * facing * 0.55 + clamp(vHeight * 0.12, 0.0, 0.2));

    // Slow, wide patches of lighter and darker water so the open sea is never one flat colour
    float blotch = 0.5 + 0.5 * sin(vWorld.x * 0.011 + sin(vWorld.z * 0.013) * 2.0) * sin(vWorld.z * 0.009 + uTime * 0.05);
    body *= 0.85 + 0.3 * blotch;

    // Clear turquoise lagoon water around the islands
    body = mix(body, uLagoon, shallow * 0.8);
    body *= 0.10 + 0.90 * uDay;

    // Reflection of the sky, stronger at grazing angles (Fresnel)
    vec3 R = reflect(-V, N);
    vec3 sky = mix(uHorizon, uZenith, pow(clamp(R.y, 0.0, 1.0), 0.5));
    float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
    vec3 color = mix(body, sky, clamp(fresnel * 1.15, 0.0, 1.0));

    // Sun glitter: a bright path on the water
    vec3 H = normalize(L + V);
    float nh = max(dot(N, H), 0.0);
    float glitter = pow(nh, 220.0) * 1.6 + pow(nh, 28.0) * 0.18 + pow(nh, 14.0) * 0.22 * (1.0 - detail);
    color += uSunColor * glitter * (0.4 + 0.6 * detail) * uDay;

    // Light shining through the thin crest of a swell, on the side away from the sun
    float crest = smoothstep(0.2, 1.0, vHeight);
    float back = pow(max(dot(V, -L), 0.0), 3.0);
    color += vec3(0.02, 0.16, 0.14) * crest * (0.3 + 0.7 * back) * uDay;

    // Foam on the steepest ripples and the highest swells
    float foam = smoothstep(0.30, 0.50, length(g)) * 0.35 + smoothstep(1.0, 1.25, vHeight) * 0.2;

    // Surf: soft bands rolling toward each beach, and a thin line where water meets sand
    float s = max(shore, 0.0);
    float roll = 0.5 + 0.5 * sin(s * 0.55 - uTime * 1.4 + sin(vWorld.x * 0.2 + vWorld.z * 0.17) * 2.0);
    float surf = (1.0 - smoothstep(0.0, 14.0, s)) * roll * 0.55 + (1.0 - smoothstep(0.0, 2.5, s)) * 0.8;
    foam += surf * step(-0.001, shore);
    color = mix(color, vec3(0.95, 0.98, 1.0) * (0.12 + 0.88 * uDay), clamp(foam, 0.0, 0.85));

    // Haze toward the horizon, same colour as the sky and fog of the scene
    float haze = smoothstep(uFogNear, uFogFar, vDist);
    color = mix(color, uHorizon, haze);

    // The shader writes straight to the screen, so convert from linear light to sRGB here;
    // without this the whole sea looks far too dark and its horizon does not match the sky.
    color = pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));

    gl_FragColor = vec4(color, mix(0.93, 1.0, haze));
  }
`;

/** Move the shoreline foam to other islands: list of { x, z, r } (at most 4). */
export function setOceanIslands(ocean: THREE.Mesh, islands: { x: number; z: number; r: number }[]): void {
  const mat = ocean.userData.waterMaterial as THREE.ShaderMaterial | undefined;
  if (!mat) return;
  [mat.uniforms.uIsland0, mat.uniforms.uIsland1, mat.uniforms.uIsland2, mat.uniforms.uIsland3].forEach((u, i) => {
    const it = islands[i];
    if (it) (u.value as THREE.Vector3).set(it.x, it.z, it.r); else (u.value as THREE.Vector3).set(1e6, 1e6, 0); // unused slot: far away
  });
}

export function createOcean(size: number = 2000): THREE.Mesh {
  // 128x128 grid: the swells are long enough for it, the ripples are drawn per pixel, and it stays light for a phone
  const geo = new THREE.PlaneGeometry(size, size, 128, 128);

  const uniforms = {
    uTime: { value: 0 },
    uColorDeep: { value: new THREE.Color(0x002f5f) },
    uColorShallow: { value: new THREE.Color(0x2f86c0) },
    uLagoon: { value: new THREE.Color(0x2fc4c0) },
    // x, z, shore radius: the four islands of the Ocean World (see `configs` in WorldBuilder.ts)
    uIsland0: { value: new THREE.Vector3(0, 0, 54) },
    uIsland1: { value: new THREE.Vector3(350, -200, 54) },
    uIsland2: { value: new THREE.Vector3(-300, 150, 54) },
    uIsland3: { value: new THREE.Vector3(250, 300, 54) },
    uSunColor: { value: new THREE.Color(0xfff6d8) },
    uSunDir: { value: new THREE.Vector3(200, 300, 100).normalize() }, // same place as the light in createSkyAndLights
    uHorizon: { value: new THREE.Color(0x87ceeb) },                    // same as the scene background and fog
    uZenith: { value: new THREE.Color(0x3b7fc4) },
    uFogNear: { value: 500 },
    uFogFar: { value: 1500 },
    uDay: { value: 1 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // If the shader ever fails to compile on a phone, show a simple lit sea instead of an empty one (and show the error)
  const fallback = new THREE.MeshPhongMaterial({ color: 0x1d6fa5, specular: 0x88aacc, shininess: 90, transparent: true, opacity: 0.93 });

  const mesh: THREE.Mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -3;
  mesh.name = 'ocean-water';
  mesh.userData.waterMaterial = mat;

  // The sea follows the scene's sky: horizon colour, fog distance, sun and time of day are read every frame,
  // so day, sunset and night change it without any extra code in the page.
  const sky = createSkyState();
  mesh.onBeforeRender = (renderer, scene) => {
    guardShader(renderer, 'uIsland0', 'sea', () => { mesh.material = fallback; });
    readSky(scene, sky);
    uniforms.uHorizon.value.copy(sky.horizon);
    uniforms.uZenith.value.copy(sky.zenith);
    uniforms.uSunColor.value.copy(sky.sun);
    uniforms.uSunDir.value.copy(sky.sunDir);
    uniforms.uFogNear.value = sky.fogNear;
    uniforms.uFogFar.value = sky.fogFar;
    uniforms.uDay.value = sky.day;
  };

  return mesh;
}

export function createSkyAndLights(scene: THREE.Scene): void {
  scene.background = new THREE.Color(0x87CEEB);
  scene.fog = new THREE.Fog(0x87CEEB, 500, 1500);
  scene.add(createSkyDome(2600)); // sky, moon and birds; follows day / sunset / night / rain

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.7);
  hemiLight.position.set(0, 200, 0);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
  dirLight.position.set(200, 300, 100);
  dirLight.castShadow = true;
  dirLight.shadow.camera.top = 300;
  dirLight.shadow.camera.bottom = -300;
  dirLight.shadow.camera.left = -300;
  dirLight.shadow.camera.right = 300;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  scene.add(dirLight);
}
