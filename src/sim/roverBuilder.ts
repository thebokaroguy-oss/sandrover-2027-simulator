import * as THREE from 'three';
import {
  AGG_BOX_H_CM,
  AGG_BOX_L_CM,
  AGG_BOX_W_CM,
  MATERIAL_PROPS,
  SAND_LOAD_G,
  TIRE_PROPS,
} from './specs';
import type { ProceduralTextureSet } from './textures';
import type { BotConfig, RoundMode } from './types';

export interface RoverHandle {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheelSpinMeshes: THREE.Mesh[];
  wheelSteerGroups: THREE.Group[];
  wheelRestOffsets: THREE.Vector3[];
  wheelRadiusM: number;
  sandSurfaceMesh: THREE.Mesh;
  sandFillMesh: THREE.Mesh;
  lidGroup: THREE.Group;
  boxRimWorldOffset: THREE.Vector3;
  cgGroup: THREE.Group;
  gravityArrow: THREE.ArrowHelper;
  normalArrow: THREE.ArrowHelper;
  tractionArrow: THREE.ArrowHelper;
  updateVisuals: (
    wheelSpinRad: number,
    steerRad: number,
    sandRemainingG: number,
    sloshPitchRad: number,
    sloshRollRad: number,
    roundMode: RoundMode,
    showVectors: boolean,
    tractionMag: number,
    normalDirLocal: THREE.Vector3,
    gravityDirLocal: THREE.Vector3,
  ) => void;
  dispose: () => void;
}

export function buildRover(
  cfg: BotConfig,
  textures: ProceduralTextureSet,
  roundMode: RoundMode,
): RoverHandle {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Convert cm specs -> meters
  const L = cfg.lengthCm / 100;
  const W = cfg.widthCm / 100;
  const H = cfg.heightCm / 100;
  const wheelR = cfg.wheelDiameterCm / 200;
  const wheelW = cfg.wheelWidthCm / 100;
  const clearance = cfg.groundClearanceCm / 100;
  const boxL = AGG_BOX_L_CM / 100; // exact 10 cm
  const boxW = AGG_BOX_W_CM / 100; // exact 10 cm
  const boxH = AGG_BOX_H_CM / 100; // exact 5 cm
  const wallT = Math.max(0.003, cfg.boxWallMm / 1000);

  const chassisBodyW = Math.max(0.12, W - wheelW * 2 - 0.016);
  const chassisBodyL = Math.max(0.18, L - wheelR * 0.6);
  const deckThickness = 0.016;
  const chassisBottomY = clearance;
  const deckTopY = Math.max(chassisBottomY + 0.045, H - boxH - 0.012);
  const deckCenterY = (chassisBottomY + deckTopY) * 0.5;
  const chassisH = Math.max(0.036, deckTopY - chassisBottomY);

  // Materials matching user's chassis & tire selection
  const matMeta = MATERIAL_PROPS[cfg.chassisMaterial];
  const chassisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: cfg.chassisMaterial === 'pvc' ? 0xe5e9ee : cfg.chassisMaterial === 'composite' ? 0x7d8792 : 0xc69d6b,
      map: cfg.chassisMaterial === 'plywood' ? textures.plywoodAlbedo : cfg.chassisMaterial === 'pvc' ? textures.pvcAlbedo : textures.metalBrushed,
      bumpMap: cfg.chassisMaterial === 'plywood' ? textures.plywoodBump : undefined,
      bumpScale: 0.003,
      roughness: cfg.chassisMaterial === 'composite' ? 0.36 : 0.72,
      metalness: cfg.chassisMaterial === 'composite' ? 0.75 : 0.06,
    }),
  );
  void matMeta;

  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.metalBrushed,
      roughness: 0.32,
      metalness: 0.85,
    }),
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262f38,
      roughness: 0.45,
      metalness: 0.65,
    }),
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc59a3e,
      roughness: 0.28,
      metalness: 0.88,
    }),
  );
  const orangeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe05a1a,
      roughness: 0.42,
      metalness: 0.14,
    }),
  );
  const boxWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0a875,
      map: textures.plywoodAlbedo,
      bumpMap: textures.plywoodBump,
      bumpScale: 0.003,
      roughness: 0.74,
    }),
  );
  const sandMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sandAlbedo,
      bumpMap: textures.sandBump,
      bumpScale: 0.012,
      roughness: 0.96,
    }),
  );
  const tireMeta = TIRE_PROPS[cfg.tireCompound];
  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: tireMeta.color,
      bumpMap: cfg.tireCompound === 'knobby' ? textures.tireKnobbyBump : undefined,
      bumpScale: cfg.tireCompound === 'knobby' ? 0.014 : 0,
      roughness: cfg.tireCompound === 'silicone' ? 0.42 : 0.86,
      metalness: 0.04,
    }),
  );

  // 1. Primary Chassis Hull (Lower tray + Upper deck + chamfered side rails)
  const lowerTray = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(chassisBodyL, deckThickness, chassisBodyW)),
    chassisMat,
  );
  lowerTray.position.y = chassisBottomY + deckThickness * 0.5;
  lowerTray.castShadow = true;
  lowerTray.receiveShadow = true;
  bodyGroup.add(lowerTray);

  const upperDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(chassisBodyL * 0.92, deckThickness * 0.75, chassisBodyW * 0.96)),
    chassisMat,
  );
  upperDeck.position.y = deckTopY - deckThickness * 0.375;
  upperDeck.castShadow = true;
  upperDeck.receiveShadow = true;
  bodyGroup.add(upperDeck);

  // Corner aluminum standoffs connecting lower tray to upper deck
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.007, 0.007, chassisH, 10)),
        steelMat,
      );
      post.position.set(
        sx * (chassisBodyL * 0.4),
        deckCenterY,
        sz * (chassisBodyW * 0.42),
      );
      post.castShadow = true;
      bodyGroup.add(post);
    }
  }

  // Front angled skid bumper (signals travel direction clearly)
  const bumper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.025, 0.016, chassisBodyW * 0.96)),
    orangeMat,
  );
  bumper.position.set(chassisBodyL * 0.5 + 0.006, chassisBottomY + 0.018, 0);
  bumper.rotation.z = -0.35;
  bumper.castShadow = true;
  bodyGroup.add(bumper);

  // Twin small front marker lamps
  for (const sz of [-1, 1]) {
    const lamp = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 0.7 })),
    );
    lamp.rotation.z = Math.PI / 2;
    lamp.position.set(chassisBodyL * 0.5 + 0.004, deckTopY - 0.022, sz * chassisBodyW * 0.3);
    bodyGroup.add(lamp);
  }

  // 2. Internal Hardware: Battery Pack (scaled subtly by voltage) + RC Receiver + Antenna
  const battLen = 0.085 + (cfg.batteryVoltage - 12) * 0.0028;
  const batt = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(battLen, Math.min(0.036, chassisH * 0.65), chassisBodyW * 0.58)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.55 })),
  );
  batt.position.set(-chassisBodyL * 0.14, chassisBottomY + deckThickness + Math.min(0.018, chassisH * 0.32), 0);
  batt.castShadow = true;
  bodyGroup.add(batt);

  const rxBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.048, Math.min(0.024, chassisH * 0.5), 0.036)),
    darkMetalMat,
  );
  rxBox.position.set(chassisBodyL * 0.22, chassisBottomY + deckThickness + 0.012, 0);
  bodyGroup.add(rxBox);

  // RC wireless antenna mast
  const ant = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.002, 0.003, 0.11, 6)), darkMetalMat);
  ant.position.set(-chassisBodyL * 0.36, deckTopY + 0.055, -chassisBodyW * 0.36);
  bodyGroup.add(ant);

  // 3. EXACT 10 × 10 × 5 cm WOODEN AGGREGATE CARRIER BOX (top-mounted)
  const boxGroup = new THREE.Group();
  boxGroup.position.set(0, deckTopY, 0);
  bodyGroup.add(boxGroup);

  // Box floor
  const boxFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(boxL, wallT, boxW)), boxWoodMat);
  boxFloor.position.y = wallT * 0.5;
  boxFloor.castShadow = true;
  boxFloor.receiveShadow = true;
  boxGroup.add(boxFloor);

  // 4 wood walls (front, back, left, right)
  const fWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wallT, boxH, boxW)), boxWoodMat);
  fWall.position.set(boxL * 0.5 - wallT * 0.5, boxH * 0.5, 0);
  fWall.castShadow = true;
  fWall.receiveShadow = true;
  boxGroup.add(fWall);

  const bWall = fWall.clone();
  bWall.position.x = -(boxL * 0.5 - wallT * 0.5);
  boxGroup.add(bWall);

  const lWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(boxL, boxH, wallT)), boxWoodMat);
  lWall.position.set(0, boxH * 0.5, -(boxW * 0.5 - wallT * 0.5));
  lWall.castShadow = true;
  lWall.receiveShadow = true;
  boxGroup.add(lWall);

  const rWall = lWall.clone();
  rWall.position.z = boxW * 0.5 - wallT * 0.5;
  boxGroup.add(rWall);

  // Brass corner brackets for authentic woodcraft detail
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const brk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, boxH + 0.002, 0.012)), brassMat);
      brk.position.set(sx * (boxL * 0.5 - 0.002), boxH * 0.5, sz * (boxW * 0.5 - 0.002));
      boxGroup.add(brk);
    }
  }

  // Interior sand mass (dynamic height + sloshing tilted top plane)
  const innerL = boxL - wallT * 2.1;
  const innerW = boxW - wallT * 2.1;
  const sandFillMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(innerL, boxH * 0.88, innerW)),
    sandMat,
  );
  sandFillMesh.position.y = wallT + boxH * 0.4;
  sandFillMesh.receiveShadow = true;
  boxGroup.add(sandFillMesh);

  // Dynamic top slosh cap plane
  const sandCapGeo = trackGeo(new THREE.PlaneGeometry(innerL, innerW, 6, 6));
  sandCapGeo.rotateX(-Math.PI / 2);
  const sPos = sandCapGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const px = sPos.getX(i);
    const pz = sPos.getZ(i);
    const mound = Math.max(0, 1 - (px * px + pz * pz) / (innerL * innerL * 0.6)) * 0.009;
    sPos.setY(i, mound);
  }
  sandCapGeo.computeVertexNormals();
  const sandSurfaceMesh = new THREE.Mesh(sandCapGeo, sandMat);
  sandSurfaceMesh.position.y = wallT + boxH * 0.84;
  sandSurfaceMesh.receiveShadow = true;
  boxGroup.add(sandSurfaceMesh);

  // Removable Round 1 Lid with latch straps
  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, boxH + 0.002, 0);
  const lidPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(boxL + 0.006, 0.006, boxW + 0.006)), boxWoodMat);
  lidPlate.position.y = 0.003;
  lidPlate.castShadow = true;
  lidGroup.add(lidPlate);
  const latch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.008, boxW + 0.012)), orangeMat);
  latch.position.y = 0.006;
  lidGroup.add(latch);
  lidGroup.visible = roundMode === 'round1';
  boxGroup.add(lidGroup);

  // 4. Articulated Wheels, Gearmotors & Suspension Linkages (4WD or 6WD Rocker-Bogie)
  const wheelSpinMeshes: THREE.Mesh[] = [];
  const wheelSteerGroups: THREE.Group[] = [];
  const wheelRestOffsets: THREE.Vector3[] = [];

  const is6wd = cfg.driveLayout === '6wd';
  const axleHalfSpan = Math.max(0.075, chassisBodyL * 0.48 - wheelR * 0.25);
  const axleXs = is6wd ? [-axleHalfSpan, 0, axleHalfSpan] : [-axleHalfSpan, axleHalfSpan];
  const wheelZ = W * 0.5 - wheelW * 0.5;

  const tireGeo = trackGeo(new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 24));
  tireGeo.rotateX(Math.PI / 2);
  const rimGeo = trackGeo(new THREE.CylinderGeometry(wheelR * 0.56, wheelR * 0.56, wheelW + 0.004, 16));
  rimGeo.rotateX(Math.PI / 2);
  const spokeGeo = trackGeo(new THREE.BoxGeometry(wheelR * 0.96, wheelR * 0.14, wheelW + 0.006));
  const hubGeo = trackGeo(new THREE.CylinderGeometry(wheelR * 0.18, wheelR * 0.18, wheelW + 0.014, 12));
  hubGeo.rotateX(Math.PI / 2);
  const motorGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.044, 12));
  motorGeo.rotateX(Math.PI / 2);

  for (const ax of axleXs) {
    for (const side of [-1, 1]) {
      const steerGrp = new THREE.Group();
      steerGrp.position.set(ax, wheelR, side * wheelZ);
      bodyGroup.add(steerGrp);

      // Suspension control arm connecting chassis side to wheel hub
      const armTargetY = Math.max(0.015, chassisBottomY + 0.012);
      const armLen = Math.hypot(Math.max(0.02, wheelZ - chassisBodyW * 0.45), armTargetY - wheelR);
      const arm = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.016, 0.012, Math.max(0.025, armLen))),
        darkMetalMat,
      );
      arm.position.set(0, (armTargetY - wheelR) * 0.5, -side * (wheelZ - chassisBodyW * 0.46) * 0.5);
      arm.rotation.x = side * Math.atan2(armTargetY - wheelR, Math.max(0.02, wheelZ - chassisBodyW * 0.46));
      bodyGroup.add(arm);

      // Cylindrical geared DC motor housing
      const motor = new THREE.Mesh(motorGeo, steelMat);
      motor.position.set(0, wheelR, side * (chassisBodyW * 0.48 + 0.005));
      motor.castShadow = true;
      bodyGroup.add(motor);

      // Multi-part spinning wheel assembly
      const spinMesh = new THREE.Mesh(tireGeo, tireMat);
      spinMesh.castShadow = true;
      spinMesh.receiveShadow = true;

      const rim = new THREE.Mesh(rimGeo, orangeMat);
      spinMesh.add(rim);
      const sp1 = new THREE.Mesh(spokeGeo, darkMetalMat);
      const sp2 = sp1.clone();
      sp2.rotation.z = Math.PI / 2;
      spinMesh.add(sp1, sp2);
      const nut = new THREE.Mesh(hubGeo, brassMat);
      spinMesh.add(nut);

      steerGrp.add(spinMesh);
      wheelSpinMeshes.push(spinMesh);
      wheelSteerGroups.push(steerGrp);
      wheelRestOffsets.push(new THREE.Vector3(ax, wheelR, side * wheelZ));
    }
  }

  // Rocker-bogie side strut bar for 6WD visual realism
  if (is6wd) {
    for (const side of [-1, 1]) {
      const bar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(axleHalfSpan * 2, 0.012, 0.012)),
        steelMat,
      );
      bar.position.set(0, wheelR + 0.018, side * (wheelZ - wheelW * 0.5 - 0.01));
      bodyGroup.add(bar);
    }
  }

  // 5. Toggleable 3D Center of Gravity & Force Vector Arrows
  const cgGroup = new THREE.Group();
  const cgHeightM = (chassisBottomY + deckTopY + boxH * 0.55) * 0.5;
  const cgMarker = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.022, 16, 16)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xe05a1a })),
  );
  cgMarker.position.set(0, cgHeightM, 0);
  cgGroup.add(cgMarker);

  const gravityArrow = new THREE.ArrowHelper(
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3(0, cgHeightM, 0),
    0.26,
    0xef4444,
    0.05,
    0.032,
  );
  const normalArrow = new THREE.ArrowHelper(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, wheelR, 0),
    0.24,
    0x0284c7,
    0.05,
    0.032,
  );
  const tractionArrow = new THREE.ArrowHelper(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, wheelR, 0),
    0.22,
    0x16a34a,
    0.05,
    0.032,
  );
  cgGroup.add(gravityArrow, normalArrow, tractionArrow);
  cgGroup.visible = false;
  root.add(cgGroup);

  const boxRimWorldOffset = new THREE.Vector3(0, deckTopY + boxH, 0);

  const updateVisuals = (
    wheelSpinRad: number,
    steerRad: number,
    sandRemainingG: number,
    sloshPitchRad: number,
    sloshRollRad: number,
    rm: RoundMode,
    showVectors: boolean,
    tractionMag: number,
    normalDirLocal: THREE.Vector3,
    gravityDirLocal: THREE.Vector3,
  ) => {
    for (let i = 0; i < wheelSpinMeshes.length; i++) {
      wheelSpinMeshes[i].rotation.z = -wheelSpinRad;
      const isFront = wheelRestOffsets[i].x > axleHalfSpan * 0.5;
      wheelSteerGroups[i].rotation.y = isFront ? steerRad * 0.45 : 0;
    }

    // Sand fill height drops proportionally to remaining mass
    const fillRatio = Math.max(0.06, Math.min(1, sandRemainingG / SAND_LOAD_G));
    const fillH = boxH * 0.84 * fillRatio;
    sandFillMesh.scale.y = fillRatio;
    sandFillMesh.position.y = wallT + fillH * 0.5;
    sandSurfaceMesh.position.y = wallT + fillH + 0.002;
    sandSurfaceMesh.rotation.z = THREE.MathUtils.clamp(sloshPitchRad, -0.45, 0.45);
    sandSurfaceMesh.rotation.x = THREE.MathUtils.clamp(sloshRollRad, -0.45, 0.45);

    lidGroup.visible = rm === 'round1';

    cgGroup.visible = showVectors;
    if (showVectors) {
      gravityArrow.setDirection(gravityDirLocal);
      normalArrow.setDirection(normalDirLocal);
      tractionArrow.setLength(Math.max(0.08, Math.min(0.42, 0.1 + tractionMag * 0.25)), 0.05, 0.032);
    }
  };

  return {
    root,
    bodyGroup,
    wheelSpinMeshes,
    wheelSteerGroups,
    wheelRestOffsets,
    wheelRadiusM: wheelR,
    sandSurfaceMesh,
    sandFillMesh,
    lidGroup,
    boxRimWorldOffset,
    cgGroup,
    gravityArrow,
    normalArrow,
    tractionArrow,
    updateVisuals,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
