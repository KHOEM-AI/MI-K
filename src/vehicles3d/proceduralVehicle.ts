import type * as THREE from "three";

export function buildVehicle(T: typeof THREE, key?: string): THREE.Group {
  const car = new T.Group();
  car.name = key || "KHOEM-AI Hypercar V99";

  const paintMat = new T.MeshPhysicalMaterial({
    name: "BodyPaint",
    color: 0x1348a8,
    metalness: 0.72,
    roughness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 0.9,
  });

  const bodyAccent = new T.MeshPhysicalMaterial({
    name: "BodyAccent",
    color: 0x2563eb,
    metalness: 0.78,
    roughness: 0.18,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
  });

  const darkCarbon = new T.MeshStandardMaterial({
    name: "CarbonTrim",
    color: 0x141820,
    metalness: 0.35,
    roughness: 0.52,
  });

  const glassMat = new T.MeshPhysicalMaterial({
    name: "Glass",
    color: 0x0a0a0a,
    metalness: 0.9,
    roughness: 0.05,
    transmission: 0.2,
    transparent: true,
    opacity: 0.95,
    ior: 1.52,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.5
  });

  // Slimmer, smaller low-profile tire sidewall
  const tireMat = new T.MeshStandardMaterial({
    name: "Tire",
    color: 0x14161a,
    metalness: 0.06,
    roughness: 0.82,
  });

  // High-gloss mirror-like alloy rim
  const rimMat = new T.MeshPhysicalMaterial({
    name: "Rim",
    color: 0xe8eef5,
    metalness: 0.98,
    roughness: 0.07,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.85,
  });

  const rimSpokeMat = new T.MeshPhysicalMaterial({
    name: "RimSpoke",
    color: 0xdbeafe,
    metalness: 0.96,
    roughness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.75,
  });

  const blueLedMat = new T.MeshStandardMaterial({
    name: "LED_Headlight",
    color: 0x67e8f9,
    emissive: 0x0ea5e9,
    emissiveIntensity: 3.0,
    roughness: 0.12,
  });

  const taillightMat = new T.MeshStandardMaterial({
    name: "LED_Taillight",
    color: 0xfb7185,
    emissive: 0xe11d48,
    emissiveIntensity: 2.2,
    roughness: 0.15,
  });

  // Sleek Hypercar Profile (with wheel arches)
  const profile = new T.Shape();
  profile.moveTo(-2.3, 0.25); // Rear bottom
  profile.lineTo(2.3, 0.25);  // Front bottom
  profile.quadraticCurveTo(2.45, 0.45, 2.1, 0.55); // Front nose
  profile.quadraticCurveTo(1.2, 0.65, 0.5, 0.7);   // Hood
  profile.quadraticCurveTo(-0.1, 1.0, -0.7, 1.0);  // Roof line
  profile.quadraticCurveTo(-1.6, 0.75, -2.2, 0.7); // Rear deck
  profile.quadraticCurveTo(-2.45, 0.5, -2.3, 0.25); // Tail

  // Extrude body
  const hullGeo = new T.ExtrudeGeometry(profile, {
    depth: 1.5, // Body width
    bevelEnabled: true,
    bevelSegments: 5,
    steps: 1,
    bevelSize: 0.1,
    bevelThickness: 0.1,
    curveSegments: 32,
  });
  hullGeo.center();
  hullGeo.computeVertexNormals();

  const mainBody = new T.Mesh(hullGeo, paintMat);
  mainBody.position.set(0, 0.62, 0);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  car.add(mainBody);

  // Sculpted canopy / glasshouse
  const canopyShape = new T.Shape();
  canopyShape.moveTo(-1.0, 0.0);
  canopyShape.quadraticCurveTo(-0.6, 0.32, 0.0, 0.32);
  canopyShape.quadraticCurveTo(0.6, 0.32, 1.0, 0.0);
  canopyShape.closePath();

  const canopyGeo = new T.ExtrudeGeometry(canopyShape, {
    depth: 1.3,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 1,
    bevelSize: 0.04,
    bevelThickness: 0.04,
    curveSegments: 20,
  });
  canopyGeo.center();

  const cabin = new T.Mesh(canopyGeo, glassMat);
  cabin.position.set(-0.1, 0.85, 0);
  cabin.castShadow = true;
  car.add(cabin);

    // Side vents & lights
  for (const side of [-1, 1]) {
    const vent = new T.Mesh(new T.BoxGeometry(0.58, 0.22, 0.12), darkCarbon);
    vent.position.set(-0.48, 0.68, side * 0.91);
    vent.rotation.y = side * 0.15;
    car.add(vent);

    const frontLamp = new T.Mesh(new T.BoxGeometry(0.04, 0.03, 0.45), blueLedMat);
    frontLamp.position.set(2.18, 0.52, side * 0.58);
    frontLamp.rotation.y = side * 0.25;
    car.add(frontLamp);
    
    const rearLamp = new T.Mesh(new T.BoxGeometry(0.06, 0.055, 0.42), taillightMat);
    rearLamp.position.set(-2.22, 0.74, side * 0.68);
    car.add(rearLamp);
  }

  // Rear wing
  for (const side of [-1, 1]) {
    const strut = new T.Mesh(new T.BoxGeometry(0.14, 0.24, 0.04), darkCarbon);
    strut.position.set(-1.92, 0.90, side * 0.62);
    car.add(strut);
  }
  const rearWing = new T.Mesh(new T.BoxGeometry(0.38, 0.045, 1.92), bodyAccent);
  rearWing.position.set(-1.96, 1.04, 0);
  rearWing.rotation.z = 0.05;
  rearWing.castShadow = true;
  car.add(rearWing);

  // Rear LED light bar
  const rearBar = new T.Mesh(new T.BoxGeometry(0.05, 0.04, 1.38), blueLedMat);
  rearBar.position.set(-2.22, 0.70, 0);
  car.add(rearBar);

  // 4 Wheels aligned with arch cutouts (x = ±1.36)
  const wheelCoords: [number, number, number][] = [
    [ 1.36, 0.29,  0.68],
    [ 1.36, 0.29, -0.68],
    [-1.36, 0.30,  0.68],
    [-1.36, 0.30, -0.68],
  ];

  wheelCoords.forEach(([x, y, z], idx) => {
    const wheel = new T.Group();
    wheel.name = `wheel_${idx + 1}`;
    const out = Math.sign(z);

    const isFront = idx < 2;
    const tireR = isFront ? 0.29 : 0.30;
    const tireW = 0.22;
    const tire = new T.Mesh(new T.CylinderGeometry(tireR, tireR, tireW, 48), tireMat);
    tire.rotation.x = Math.PI / 2;
    tire.castShadow = true;
    tire.receiveShadow = true;
    wheel.add(tire);

    const barrelR = tireR - 0.05;
    const rim = new T.Mesh(new T.CylinderGeometry(barrelR, barrelR, tireW - 0.04, 40), rimMat);
    rim.rotation.x = Math.PI / 2;
    wheel.add(rim);

    const lipR = tireR - 0.03;
    const outerLip = new T.Mesh(new T.TorusGeometry(lipR, 0.018, 16, 48), rimMat);
    outerLip.position.z = out * (tireW / 2 - 0.006);
    wheel.add(outerLip);

    const innerLip = new T.Mesh(new T.TorusGeometry(barrelR - 0.015, 0.012, 12, 40), darkCarbon);
    innerLip.position.z = -out * (tireW / 2 - 0.02);
    wheel.add(innerLip);

    const brakeDisc = new T.Mesh(new T.CylinderGeometry(0.18, 0.18, 0.07, 32), darkCarbon);
    brakeDisc.rotation.x = Math.PI / 2;
    wheel.add(brakeDisc);

    const spokeCount = 5;
    const spokeLen = (barrelR - 0.06) * 2;
    for (let sIdx = 0; sIdx < spokeCount; sIdx++) {
      const spoke = new T.Mesh(new T.BoxGeometry(spokeLen, 0.05, tireW - 0.08), rimSpokeMat);
      spoke.rotation.z = (sIdx * Math.PI * 2) / spokeCount;
      spoke.position.z = out * 0.01;
      wheel.add(spoke);
    }

    const hub = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, tireW - 0.06, 24), rimMat);
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);

    const centerGlow = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, tireW - 0.05, 18), blueLedMat);
    centerGlow.rotation.x = Math.PI / 2;
    wheel.add(centerGlow);

    wheel.position.set(x, y, z);
    car.add(wheel);
  });

  // Quad exhaust tips
  for (const z of [-0.3, -0.1, 0.1, 0.3]) {
    const pipe = new T.Mesh(new T.CylinderGeometry(0.042, 0.042, 0.22, 16), rimMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(-2.22, 0.36, z);
    car.add(pipe);
  }

  return car;
}
