import * as THREE from 'three';
import {
  ARENA_WIDTH_M,
  ROLLER_COUNT,
  ROLLER_PITCH_M,
  ROLLER_RADIUS_M,
} from './specs';
import type { ProceduralTextureSet } from './textures';
import {
  BRIDGE_LEN,
  BRIDGE_RISE_Y,
  BRIDGE_S_END,
  BRIDGE_S_START,
  BRIDGE_SLOPE_RAD,
  CIRCLE_BANK_MAX_RAD,
  CIRCLE_LEN,
  CIRCLE_S_END,
  CIRCLE_S_START,
  ROLLER_OFFSETS_Y,
  sampleCenterXZ,
  sampleTrack,
  SEESAW_HALF_LEN,
  SEESAW_PIVOT_S,
  SEESAW_PIVOT_Y,
  SEESAW_S_END,
  SEESAW_S_START,
  type TrackSample,
} from './track';

export interface BridgeSlatRef {
  group: THREE.Group;
  t: number; // 0..1 along bridge
  basePos: THREE.Vector3;
  leftHanger: THREE.Mesh;
  rightHanger: THREE.Mesh;
  hangerTopY: number;
}

export interface ArenaHandle {
  root: THREE.Group;
  rollerMeshes: THREE.Mesh[];
  seesawPivot: THREE.Group;
  bridgeSlats: BridgeSlatRef[];
  round2BumpGroup: THREE.Group;
  dimensionGroup: THREE.Group;
  slopeArcGroup: THREE.Group;
  updateDynamic: (seesawAngleRad: number, bridgeSagM: number, bridgeSwayRad: number) => void;
  setOverlays: (showDimensions: boolean, showSlopeArcs: boolean, round2Bump: boolean) => void;
  dispose: () => void;
}

const _sample: TrackSample = {
  position: new THREE.Vector3(),
  tangent: new THREE.Vector3(),
  right: new THREE.Vector3(),
  normal: new THREE.Vector3(),
  hurdleId: 'start',
  pitchRad: 0,
  rollRad: 0,
  yawRad: 0,
  surfaceType: 'flat',
};
const _tmpV = new THREE.Vector3();
const _tmpYaw = { v: 0 };

/** Helper to create a swept lofted ribbon mesh along the parametric track between s0 and s1 */
function createLoftedDeckGeometry(
  s0: number,
  s1: number,
  steps: number,
  halfW: number,
  thickness: number,
  bankRad: number,
  crestAmp: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const totalLen = s1 - s0;

  // Build top surface (0..steps), bottom surface, left edge, right edge via crisp vertex rings
  const ringVerts = 4; // topLeft, topRight, botRight, botLeft
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const s = s0 + t * totalLen;
    const env = Math.sin(t * Math.PI);
    const roll = bankRad * env;
    const centerY = crestAmp * env;

    sampleCenterXZ(s, _tmpV, _tmpYaw);
    const rx = Math.sin(_tmpYaw.v);
    const rz = Math.cos(_tmpYaw.v);

    const dy = Math.sin(roll) * halfW;
    const dh = Math.cos(roll) * halfW;

    const nx = -rx * Math.sin(roll);
    const ny = Math.cos(roll);
    const nz = -rz * Math.sin(roll);

    const tlx = _tmpV.x - rx * dh;
    const tly = centerY - dy;
    const tlz = _tmpV.z - rz * dh;

    const trx = _tmpV.x + rx * dh;
    const try_ = centerY + dy;
    const trz = _tmpV.z + rz * dh;

    // Top left
    positions.push(tlx, tly, tlz);
    uvs.push(t * 2, 0);
    // Top right
    positions.push(trx, try_, trz);
    uvs.push(t * 2, 1);
    // Bottom right
    positions.push(trx - nx * thickness, try_ - ny * thickness, trz - nz * thickness);
    uvs.push(t * 2, 1);
    // Bottom left
    positions.push(tlx - nx * thickness, tly - ny * thickness, tlz - nz * thickness);
    uvs.push(t * 2, 0);
  }

  for (let i = 0; i < steps; i++) {
    const a = i * ringVerts;
    const b = (i + 1) * ringVerts;
    // Top face (+Y normal: tl -> tr -> br)
    indices.push(a + 0, b + 0, b + 1, a + 0, b + 1, a + 1);
    // Right face
    indices.push(a + 1, b + 1, b + 2, a + 1, b + 2, a + 2);
    // Bottom face
    indices.push(a + 2, b + 2, b + 3, a + 2, b + 3, a + 3);
    // Left face
    indices.push(a + 3, b + 3, b + 0, a + 3, b + 0, a + 0);
  }

  // Start & end caps
  indices.push(0, 1, 2, 0, 2, 3);
  const last = steps * ringVerts;
  indices.push(last + 0, last + 2, last + 1, last + 0, last + 3, last + 2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Build a raised curb ribbon on either left (-1) or right (+1) edge of the inclined circular track */
function createCurbRibbon(
  s0: number,
  s1: number,
  steps: number,
  side: -1 | 1,
  halfW: number,
  curbW: number,
  curbH: number,
  bankRad: number,
  crestAmp: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const totalLen = s1 - s0;
  const ring = 4;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const s = s0 + t * totalLen;
    const env = Math.sin(t * Math.PI);
    const roll = bankRad * env;
    const centerY = crestAmp * env;
    sampleCenterXZ(s, _tmpV, _tmpYaw);
    const rx = Math.sin(_tmpYaw.v);
    const rz = Math.cos(_tmpYaw.v);

    const dIn = side * halfW;
    const dOut = side * (halfW + curbW);
    const nx = -rx * Math.sin(roll);
    const ny = Math.cos(roll);
    const nz = -rz * Math.sin(roll);

    const biX = _tmpV.x + rx * Math.cos(roll) * dIn;
    const biY = centerY + Math.sin(roll) * dIn;
    const biZ = _tmpV.z + rz * Math.cos(roll) * dIn;

    const boX = _tmpV.x + rx * Math.cos(roll) * dOut;
    const boY = centerY + Math.sin(roll) * dOut;
    const boZ = _tmpV.z + rz * Math.cos(roll) * dOut;

    positions.push(biX, biY, biZ);
    positions.push(boX, boY, boZ);
    positions.push(boX + nx * curbH, boY + ny * curbH, boZ + nz * curbH);
    positions.push(biX + nx * curbH, biY + ny * curbH, biZ + nz * curbH);
  }

  for (let i = 0; i < steps; i++) {
    const a = i * ring;
    const b = (i + 1) * ring;
    indices.push(a + 0, a + 1, b + 1, a + 0, b + 1, b + 0);
    indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
    indices.push(a + 2, a + 3, b + 3, a + 2, b + 3, b + 2);
    indices.push(a + 3, a + 0, b + 0, a + 3, b + 0, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Build a clean angled protractor wedge mesh to visualize slope angles */
function createSlopeArcMesh(
  radius: number,
  angleRad: number,
  color: number,
  matList: THREE.Material[],
  geoList: THREE.BufferGeometry[],
): THREE.Group {
  const g = new THREE.Group();
  const arcGeo = new THREE.RingGeometry(radius * 0.72, radius, 24, 1, 0, Math.abs(angleRad));
  const arcMat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  geoList.push(arcGeo);
  matList.push(arcMat);
  const arcMesh = new THREE.Mesh(arcGeo, arcMat);
  g.add(arcMesh);

  // Baseline + sloped reference line
  const lineMat = new THREE.LineBasicMaterial({ color });
  matList.push(lineMat);
  const pts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(radius * 1.15, 0, 0),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(
      Math.cos(Math.abs(angleRad)) * radius * 1.15,
      Math.sin(Math.abs(angleRad)) * radius * 1.15,
      0,
    ),
  ];
  const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
  geoList.push(lineGeo);
  g.add(new THREE.LineSegments(lineGeo, lineMat));
  return g;
}

export function buildArena(textures: ProceduralTextureSet): ArenaHandle {
  const root = new THREE.Group();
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

  const halfW = ARENA_WIDTH_M * 0.5;
  const curbW = 0.032;
  const curbH = 0.045;

  // Shared PBR Materials
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.floorAlbedo,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const plyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.plywoodAlbedo,
      bumpMap: textures.plywoodBump,
      bumpScale: 0.004,
      roughness: 0.78,
      metalness: 0.02,
    }),
  );
  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6f5132,
      roughness: 0.85,
      metalness: 0.0,
    }),
  );
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a333e,
      roughness: 0.65,
      metalness: 0.25,
    }),
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.metalBrushed,
      roughness: 0.34,
      metalness: 0.82,
    }),
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc29842,
      roughness: 0.28,
      metalness: 0.88,
    }),
  );
  const accentOrangeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe05a1a,
      roughness: 0.45,
      metalness: 0.12,
    }),
  );
  const sandMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sandAlbedo,
      bumpMap: textures.sandBump,
      bumpScale: 0.015,
      roughness: 0.96,
      metalness: 0.0,
    }),
  );
  const cableMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b424c,
      roughness: 0.42,
      metalness: 0.78,
    }),
  );
  const checkerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.checkeredAlbedo,
      roughness: 0.75,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  // 0. Infinite-feel test-bay floor (slightly below y=0 so wooden decks sit cleanly on top)
  const floorMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(90, 90)), floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(7.0, -0.085, -1.0);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  // Raised concrete apron directly under the track footprint (y = -0.08)
  const apronMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(16.5, 0.01, 5.2)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xbac3cd, roughness: 0.94 })),
  );
  apronMesh.position.set(7.2, -0.082, -1.2);
  apronMesh.receiveShadow = true;
  root.add(apronMesh);

  // Helper for flat straight deck sections with raised curbs
  const addFlatSection = (s0: number, s1: number, elevY = 0, withCheckered = false) => {
    const len = s1 - s0;
    const midS = (s0 + s1) * 0.5;
    sampleCenterXZ(midS, _tmpV, _tmpYaw);
    const grp = new THREE.Group();
    grp.position.set(_tmpV.x, elevY, _tmpV.z);
    grp.rotation.y = _tmpYaw.v;

    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 0.08, ARENA_WIDTH_M)), plyMat);
    deck.position.y = -0.04;
    deck.receiveShadow = true;
    deck.castShadow = true;
    grp.add(deck);

    // Left and right steel/painted curbs
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, curbH + 0.08, curbW)), curbMat);
      curb.position.set(0, (curbH - 0.08) * 0.5, side * (halfW + curbW * 0.5));
      curb.castShadow = true;
      curb.receiveShadow = true;
      grp.add(curb);

      // Orange safety trim strip on curb top
      const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 0.008, curbW * 0.9)), accentOrangeMat);
      trim.position.set(0, curbH + 0.002, side * (halfW + curbW * 0.5));
      grp.add(trim);
    }

    if (withCheckered) {
      const strip = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.18, ARENA_WIDTH_M - 0.02)), checkerMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(len * 0.25, 0.002, 0);
      strip.receiveShadow = true;
      grp.add(strip);
    }

    // Timber leg risers if elevated (Finish platform)
    if (elevY > 0.05) {
      const legH = elevY + 0.08;
      for (const lx of [-len * 0.38, len * 0.38]) {
        for (const lz of [-halfW + 0.04, halfW - 0.04]) {
          const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, legH, 0.055)), darkWoodMat);
          leg.position.set(lx, -legH * 0.5, lz);
          leg.castShadow = true;
          leg.receiveShadow = true;
          grp.add(leg);
        }
      }
      // Cross braces
      const brace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len * 0.78, 0.04, 0.04)), darkWoodMat);
      brace.position.set(0, -elevY * 0.55, 0);
      grp.add(brace);
    }

    root.add(grp);
    return grp;
  };

  // Start pad + connectors + Finish platform
  addFlatSection(0.0, 0.7, 0, true);
  addFlatSection(3.2, 3.55, 0, false);
  addFlatSection(6.05, 6.4, 0, false);
  addFlatSection(8.9, 9.25, 0, false);
  addFlatSection(11.75, 12.1, 0, false);
  const finishGrp = addFlatSection(13.1, 13.9, BRIDGE_RISE_Y, true);

  // Overhead Finish Arch Gantry
  const archH = 0.72;
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, archH, 0.045)), curbMat);
    post.position.set(0.2, archH * 0.5, side * (halfW + 0.04));
    post.castShadow = true;
    finishGrp.add(post);
  }
  const finishBannerTex = textures.makeSignTexture('FINISH ZONE', 'WEIGH REMAINING SAND (500g)', '#e05a1a');
  const finishBanner = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(ARENA_WIDTH_M + 0.14, 0.22, 0.03)),
    [
      curbMat,
      curbMat,
      curbMat,
      curbMat,
      trackMat(new THREE.MeshStandardMaterial({ map: finishBannerTex, roughness: 0.6 })),
      trackMat(new THREE.MeshStandardMaterial({ map: finishBannerTex, roughness: 0.6 })),
    ],
  );
  // Rotate banner so wide textured face looks toward approaching rover (-X)
  finishBanner.rotation.y = -Math.PI / 2;
  finishBanner.position.set(0.2, archH - 0.06, 0);
  finishBanner.castShadow = true;
  finishGrp.add(finishBanner);

  // Optional Round 2 On-Spot Bump Ribs on Connector 3 (s = 8.9..9.25)
  const round2BumpGroup = new THREE.Group();
  for (const u of [0.11, 0.25]) {
    const rib = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.024, 0.024, ARENA_WIDTH_M - 0.02, 16)),
      accentOrangeMat,
    );
    rib.rotation.x = Math.PI / 2;
    rib.position.set(8.9 + u, 0.002, 0);
    rib.castShadow = true;
    rib.receiveShadow = true;
    round2BumpGroup.add(rib);
  }
  round2BumpGroup.visible = false;
  root.add(round2BumpGroup);

  // =========================================================================
  // HURDLE 1: DEEP SAND (s = 0.7 -> 3.2, 250 cm)
  // =========================================================================
  {
    const s0 = 0.7;
    const len = 2.5;
    const segX = 48;
    const segZ = 16;
    const sandGeo = trackGeo(new THREE.PlaneGeometry(len, ARENA_WIDTH_M, segX, segZ));
    sandGeo.rotateX(-Math.PI / 2);
    const posAttr = sandGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const lx = posAttr.getX(i); // -len/2..len/2
      const lz = posAttr.getZ(i);
      const u = lx + len * 0.5;
      const y = Math.sin(u * 5.2) * 0.008 + Math.cos(u * 9.8 + lz * 7.5) * 0.004 - 0.004;
      posAttr.setY(i, y);
    }
    sandGeo.computeVertexNormals();
    const sandMesh = new THREE.Mesh(sandGeo, sandMat);
    sandMesh.position.set(s0 + len * 0.5, 0, 0);
    sandMesh.receiveShadow = true;
    root.add(sandMesh);

    // Timber containment frame walls
    const troughBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 0.06, ARENA_WIDTH_M + 0.06)), darkWoodMat);
    troughBase.position.set(s0 + len * 0.5, -0.052, 0);
    root.add(troughBase);

    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 0.145, 0.036)), darkWoodMat);
      wall.position.set(s0 + len * 0.5, -0.01, side * (halfW + 0.018));
      wall.castShadow = true;
      wall.receiveShadow = true;
      root.add(wall);
    }

    // Scattered coarse aggregate pebbles via InstancedMesh
    const pebbleCount = 95;
    const pebGeo = trackGeo(new THREE.DodecahedronGeometry(0.011, 0));
    const pebMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9b8059, roughness: 0.96 }));
    const pebbles = new THREE.InstancedMesh(pebGeo, pebMat, pebbleCount);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < pebbleCount; i++) {
      const t = (i * 0.6180339887) % 1;
      const u = ((i * 73.13) % 100) / 100 * len;
      const z = (t - 0.5) * (ARENA_WIDTH_M - 0.06);
      const y = Math.sin(u * 5.2) * 0.008 + Math.cos(u * 9.8 + z * 7.5) * 0.004 - 0.002;
      dummy.position.set(s0 + u, y, z);
      dummy.rotation.set(i * 0.9, i * 1.4, i * 0.5);
      const sc = 0.6 + ((i * 19) % 10) * 0.09;
      dummy.scale.set(sc * 1.2, sc * 0.55, sc);
      dummy.updateMatrix();
      pebbles.setMatrixAt(i, dummy.matrix);
      c.setHSL(0.09 + ((i % 5) - 2) * 0.01, 0.25, 0.42 + (i % 7) * 0.04);
      pebbles.setColorAt(i, c);
    }
    pebbles.instanceMatrix.needsUpdate = true;
    if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
    pebbles.computeBoundingSphere();
    root.add(pebbles);
  }

  // =========================================================================
  // HURDLE 2: ROLLERS (s = 3.55 -> 6.05, 250 cm)
  // =========================================================================
  const rollerMeshes: THREE.Mesh[] = [];
  {
    const s0 = 3.55;
    const len = 2.5;
    // Steel C-channel frame rails
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 0.11, 0.036)), steelMat);
      rail.position.set(s0 + len * 0.5, -0.025, side * (halfW + 0.018));
      rail.castShadow = true;
      rail.receiveShadow = true;
      root.add(rail);
    }
    // Dark recessed bed below rollers
    const bed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 0.025, ARENA_WIDTH_M)), curbMat);
    bed.position.set(s0 + len * 0.5, -0.068, 0);
    bed.receiveShadow = true;
    root.add(bed);

    const rollerGeo = trackGeo(new THREE.CylinderGeometry(ROLLER_RADIUS_M, ROLLER_RADIUS_M, ARENA_WIDTH_M - 0.02, 20));
    rollerGeo.rotateX(Math.PI / 2); // align cylinder axis along Z
    const endCapGeo = trackGeo(new THREE.CylinderGeometry(0.01, 0.01, ARENA_WIDTH_M + 0.04, 10));
    endCapGeo.rotateX(Math.PI / 2);

    const stripeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b444e, roughness: 0.55, metalness: 0.4 }));
    const stripeGeo = trackGeo(new THREE.BoxGeometry(0.008, 0.004, ARENA_WIDTH_M - 0.025));

    for (let i = 0; i < ROLLER_COUNT; i++) {
      const x = s0 + 0.035 + i * ROLLER_PITCH_M;
      const topOffset = ROLLER_OFFSETS_Y[i];
      const cy = topOffset - ROLLER_RADIUS_M;

      const roller = new THREE.Mesh(rollerGeo, i % 3 === 0 ? trackMat(steelMat.clone()) : steelMat);
      if (i % 3 === 0) {
        (roller.material as THREE.MeshStandardMaterial).color.setHex(0xb3bcc7);
      }
      roller.position.set(x, cy, 0);
      roller.castShadow = true;
      roller.receiveShadow = true;

      // Subtle reference ridge on roller surface so spin is unmistakable visually
      const stripe = new THREE.Mesh(stripeGeo, stripeMat);
      stripe.position.y = ROLLER_RADIUS_M - 0.001;
      roller.add(stripe);

      root.add(roller);
      rollerMeshes.push(roller);

      // Fixed bearing shaft
      const shaft = new THREE.Mesh(endCapGeo, brassMat);
      shaft.position.set(x, cy, 0);
      root.add(shaft);
    }
  }

  // =========================================================================
  // HURDLE 3: SEA-SAW (s = 6.4 -> 8.9, 250 cm, ±15° dynamic fulcrum)
  // =========================================================================
  const seesawPivot = new THREE.Group();
  {
    seesawPivot.position.set(SEESAW_PIVOT_S, SEESAW_PIVOT_Y, 0);
    // Fulcrum steel A-frame pedestals on both sides
    for (const side of [-1, 1]) {
      const zPos = side * (halfW + 0.055);
      const legGeo = trackGeo(new THREE.BoxGeometry(0.045, SEESAW_PIVOT_Y + 0.14, 0.045));
      const legA = new THREE.Mesh(legGeo, curbMat);
      legA.position.set(SEESAW_PIVOT_S - 0.12, SEESAW_PIVOT_Y * 0.42 - 0.04, zPos);
      legA.rotation.z = -0.34;
      legA.castShadow = true;
      root.add(legA);

      const legB = new THREE.Mesh(legGeo, curbMat);
      legB.position.set(SEESAW_PIVOT_S + 0.12, SEESAW_PIVOT_Y * 0.42 - 0.04, zPos);
      legB.rotation.z = 0.34;
      legB.castShadow = true;
      root.add(legB);

      const foot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.025, 0.09)), steelMat);
      foot.position.set(SEESAW_PIVOT_S, -0.068, zPos);
      foot.receiveShadow = true;
      root.add(foot);
    }
    // Pivot axle shaft
    const axle = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.022, 0.022, ARENA_WIDTH_M + 0.18, 16)),
      brassMat,
    );
    axle.rotation.x = Math.PI / 2;
    axle.position.set(SEESAW_PIVOT_S, SEESAW_PIVOT_Y - 0.03, 0);
    root.add(axle);

    // Dynamic hinged plank board
    const board = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(SEESAW_HALF_LEN * 2, 0.045, ARENA_WIDTH_M)),
      plyMat,
    );
    board.position.y = -0.0225;
    board.castShadow = true;
    board.receiveShadow = true;
    seesawPivot.add(board);

    // Anti-slip rubber cleats along board top
    for (let i = -5; i <= 5; i++) {
      const cleat = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.028, 0.008, ARENA_WIDTH_M - 0.08)),
        curbMat,
      );
      cleat.position.set(i * 0.21, 0.002, 0);
      seesawPivot.add(cleat);
    }

    // Center fulcrum stripe on board
    const centerLine = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.06, 0.009, ARENA_WIDTH_M + 0.006)),
      accentOrangeMat,
    );
    centerLine.position.set(0, 0.003, 0);
    seesawPivot.add(centerLine);

    // Side rails on seesaw plank
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(SEESAW_HALF_LEN * 2, curbH + 0.045, curbW * 0.85)),
        curbMat,
      );
      rail.position.set(0, curbH * 0.5 - 0.022, side * (halfW + curbW * 0.42));
      rail.castShadow = true;
      seesawPivot.add(rail);
    }

    // Subtle steel rubber-stop bumper pads on ground at both ends
    for (const ex of [SEESAW_S_START + 0.08, SEESAW_S_END - 0.08]) {
      const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.025, ARENA_WIDTH_M)), curbMat);
      pad.position.set(ex, -0.068, 0);
      root.add(pad);
    }

    root.add(seesawPivot);
  }

  // =========================================================================
  // HURDLE 4: INCLINED CIRCULAR PATH (s = 9.25 -> 11.75, 250 cm, ~15° banked curve)
  // =========================================================================
  {
    const deckGeo = trackGeo(
      createLoftedDeckGeometry(CIRCLE_S_START, CIRCLE_S_END, 36, halfW, 0.055, CIRCLE_BANK_MAX_RAD, 0.14),
    );
    const deckMesh = new THREE.Mesh(deckGeo, plyMat);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    root.add(deckMesh);

    const curbL = trackGeo(
      createCurbRibbon(CIRCLE_S_START, CIRCLE_S_END, 36, -1, halfW, curbW, curbH, CIRCLE_BANK_MAX_RAD, 0.14),
    );
    const curbR = trackGeo(
      createCurbRibbon(CIRCLE_S_START, CIRCLE_S_END, 36, 1, halfW, curbW, curbH, CIRCLE_BANK_MAX_RAD, 0.14),
    );
    const cMeshL = new THREE.Mesh(curbL, curbMat);
    const cMeshR = new THREE.Mesh(curbR, curbMat);
    cMeshL.castShadow = true;
    cMeshR.castShadow = true;
    cMeshL.receiveShadow = true;
    cMeshR.receiveShadow = true;
    root.add(cMeshL, cMeshR);

    // Structural timber support ribs & legs beneath banked curve
    for (const frac of [0.18, 0.36, 0.5, 0.64, 0.82]) {
      const s = CIRCLE_S_START + frac * CIRCLE_LEN;
      sampleTrack(s, 0, 0, 0, 0, false, _sample);
      const outerSampleY = _sample.position.y + Math.sin(_sample.rollRad) * (halfW * 0.72);
      const innerSampleY = _sample.position.y - Math.sin(_sample.rollRad) * (halfW * 0.72);

      // Outer support post
      const outX = _sample.position.x + _sample.right.x * (halfW * 0.72);
      const outZ = _sample.position.z + _sample.right.z * (halfW * 0.72);
      const outH = Math.max(0.05, outerSampleY + 0.08 - 0.025);
      const outPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, outH, 0.045)), darkWoodMat);
      outPost.position.set(outX, outH * 0.5 - 0.08, outZ);
      outPost.castShadow = true;
      root.add(outPost);

      // Inner shorter post
      const inX = _sample.position.x - _sample.right.x * (halfW * 0.72);
      const inZ = _sample.position.z - _sample.right.z * (halfW * 0.72);
      const inH = Math.max(0.03, innerSampleY + 0.08 - 0.025);
      if (inH > 0.04) {
        const inPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, inH, 0.045)), darkWoodMat);
        inPost.position.set(inX, inH * 0.5 - 0.08, inZ);
        inPost.castShadow = true;
        root.add(inPost);
      }
    }
  }

  // =========================================================================
  // HURDLE 5: HANGING BRIDGE (s = 12.1 -> 13.1, 100 cm, ~25° cable-suspended)
  // =========================================================================
  const bridgeSlats: BridgeSlatRef[] = [];
  {
    sampleCenterXZ(BRIDGE_S_START, _tmpV, _tmpYaw);
    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set(_tmpV.x, 0, _tmpV.z);
    bridgeGroup.rotation.y = _tmpYaw.v;
    root.add(bridgeGroup);

    const bRun = BRIDGE_LEN * Math.cos(BRIDGE_SLOPE_RAD);
    const towerZ = halfW + 0.085;
    const lowTowerH = 0.78;
    const highTowerH = BRIDGE_RISE_Y + 0.76;

    // Entry gantry tower (low)
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, lowTowerH + 0.08, 0.055)), darkWoodMat);
      p.position.set(-0.02, lowTowerH * 0.5 - 0.04, side * towerZ);
      p.castShadow = true;
      bridgeGroup.add(p);
    }
    const lowBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.05, towerZ * 2 + 0.12)), curbMat);
    lowBeam.position.set(-0.02, lowTowerH - 0.02, 0);
    lowBeam.castShadow = true;
    bridgeGroup.add(lowBeam);

    // Exit gantry tower (high)
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, highTowerH + 0.08, 0.055)), darkWoodMat);
      p.position.set(bRun + 0.02, highTowerH * 0.5 - 0.04, side * towerZ);
      p.castShadow = true;
      bridgeGroup.add(p);
    }
    const highBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.05, towerZ * 2 + 0.12)), curbMat);
    highBeam.position.set(bRun + 0.02, highTowerH - 0.02, 0);
    highBeam.castShadow = true;
    bridgeGroup.add(highBeam);

    // Twin suspension cables (catenary curves from low tower top to high tower top)
    for (const side of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const cx = t * bRun;
        const cy =
          (1 - t) * (lowTowerH - 0.06) +
          t * (highTowerH - 0.06) -
          Math.sin(t * Math.PI) * 0.16;
        pts.push(new THREE.Vector3(cx, cy, side * towerZ));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const cableGeo = trackGeo(new THREE.TubeGeometry(curve, 24, 0.0085, 8, false));
      const cableMesh = new THREE.Mesh(cableGeo, cableMat);
      cableMesh.castShadow = true;
      bridgeGroup.add(cableMesh);
    }

    // 16 suspended wooden slats + vertical steel drop hangers
    const slatCount = 16;
    const slatW = (BRIDGE_LEN / slatCount) * 0.84;
    const slatGeo = trackGeo(new THREE.BoxGeometry(slatW, 0.024, ARENA_WIDTH_M + 0.02));
    const railBlockGeo = trackGeo(new THREE.BoxGeometry(slatW, 0.032, 0.028));
    const hangerGeo = trackGeo(new THREE.CylinderGeometry(0.004, 0.004, 1, 6));

    for (let i = 0; i < slatCount; i++) {
      const t = (i + 0.5) / slatCount;
      const sx = t * bRun;
      const sy = t * BRIDGE_RISE_Y;
      const slatGrp = new THREE.Group();
      slatGrp.position.set(sx, sy, 0);
      slatGrp.rotation.z = BRIDGE_SLOPE_RAD;

      const plank = new THREE.Mesh(slatGeo, i % 2 === 0 ? plyMat : darkWoodMat);
      plank.position.y = -0.012;
      plank.castShadow = true;
      plank.receiveShadow = true;
      slatGrp.add(plank);

      for (const side of [-1, 1]) {
        const blk = new THREE.Mesh(railBlockGeo, curbMat);
        blk.position.set(0, 0.004, side * (halfW + 0.014));
        slatGrp.add(blk);
      }

      bridgeGroup.add(slatGrp);

      // Vertical steel hanger cables connecting main catenary down to each slat side
      const topY =
        (1 - t) * (lowTowerH - 0.06) +
        t * (highTowerH - 0.06) -
        Math.sin(t * Math.PI) * 0.16;
      const hLen = Math.max(0.05, topY - sy);
      const lHanger = new THREE.Mesh(hangerGeo, cableMat);
      lHanger.position.set(sx, (topY + sy) * 0.5, -towerZ);
      lHanger.scale.y = hLen;
      bridgeGroup.add(lHanger);

      const rHanger = new THREE.Mesh(hangerGeo, cableMat);
      rHanger.position.set(sx, (topY + sy) * 0.5, towerZ);
      rHanger.scale.y = hLen;
      bridgeGroup.add(rHanger);

      bridgeSlats.push({
        group: slatGrp,
        t,
        basePos: new THREE.Vector3(sx, sy, 0),
        leftHanger: lHanger,
        rightHanger: rHanger,
        hangerTopY: topY,
      });
    }
  }

  // =========================================================================
  // TOGGLEABLE OVERLAYS: HURDLE PLACARDS & SLOPE PROTRACTOR ARCS
  // =========================================================================
  const dimensionGroup = new THREE.Group();
  const signDefs = [
    { s: 1.95, title: '1. DEEP SAND', sub: '250 × 60 cm · 6 pts', h: 0.72 },
    { s: 4.8, title: '2. ROLLERS', sub: '250 × 60 cm · 6 pts', h: 0.72 },
    { s: 7.65, title: '3. SEA-SAW', sub: '250 cm · ±15° · 4 pts', h: 1.05 },
    { s: 10.5, title: '4. INCLINED CURVE', sub: '250 cm · ~15° · 6 pts', h: 0.92 },
    { s: 12.6, title: '5. HANGING BRIDGE', sub: '100 cm · 25° · 4 pts', h: 1.38 },
  ];
  for (const sd of signDefs) {
    sampleCenterXZ(sd.s, _tmpV, _tmpYaw);
    const poleGrp = new THREE.Group();
    poleGrp.position.set(_tmpV.x, 0, _tmpV.z);
    poleGrp.rotation.y = _tmpYaw.v;

    const sideZ = -(halfW + 0.34);
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, sd.h, 8)), curbMat);
    pole.position.set(0, sd.h * 0.5 - 0.08, sideZ);
    poleGrp.add(pole);

    const tex = textures.makeSignTexture(sd.title, sd.sub);
    const placard = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.68, 0.25, 0.018)),
      [
        curbMat,
        curbMat,
        curbMat,
        curbMat,
        trackMat(new THREE.MeshBasicMaterial({ map: tex })),
        trackMat(new THREE.MeshBasicMaterial({ map: tex })),
      ],
    );
    placard.position.set(0, sd.h - 0.05, sideZ);
    poleGrp.add(placard);

    dimensionGroup.add(poleGrp);
  }
  root.add(dimensionGroup);

  const slopeArcGroup = new THREE.Group();
  // Seesaw 15° protractor arc
  const ssArc = createSlopeArcMesh(0.45, (15 * Math.PI) / 180, 0xe05a1a, mats, geos);
  ssArc.position.set(SEESAW_S_START, 0.02, halfW + 0.08);
  slopeArcGroup.add(ssArc);
  // Hanging Bridge 25° protractor arc
  sampleCenterXZ(BRIDGE_S_START, _tmpV, _tmpYaw);
  const brArc = createSlopeArcMesh(0.42, (25 * Math.PI) / 180, 0xe05a1a, mats, geos);
  brArc.position.set(_tmpV.x, 0.02, _tmpV.z);
  brArc.rotation.y = _tmpYaw.v;
  brArc.translateZ(halfW + 0.12);
  slopeArcGroup.add(brArc);
  // Inclined Circle 15° bank arc
  sampleCenterXZ((CIRCLE_S_START + CIRCLE_S_END) * 0.5, _tmpV, _tmpYaw);
  const crArc = createSlopeArcMesh(0.36, (15 * Math.PI) / 180, 0x0284c7, mats, geos);
  crArc.position.set(_tmpV.x, 0.14, _tmpV.z);
  crArc.rotation.y = _tmpYaw.v + Math.PI / 2;
  slopeArcGroup.add(crArc);
  root.add(slopeArcGroup);

  // Dynamic updater
  const updateDynamic = (seesawAngleRad: number, bridgeSagM: number, bridgeSwayRad: number) => {
    seesawPivot.rotation.z = seesawAngleRad;

    for (const s of bridgeSlats) {
      const env = Math.sin(s.t * Math.PI);
      const sagY = bridgeSagM * env;
      const swayZ = bridgeSwayRad * env;
      const newY = s.basePos.y - sagY;
      s.group.position.y = newY;
      s.group.rotation.x = swayZ;

      const hLen = Math.max(0.04, s.hangerTopY - newY);
      const midY = (s.hangerTopY + newY) * 0.5;
      s.leftHanger.position.y = midY;
      s.leftHanger.scale.y = hLen;
      s.rightHanger.position.y = midY;
      s.rightHanger.scale.y = hLen;
    }
  };

  const setOverlays = (showDimensions: boolean, showSlopeArcs: boolean, round2Bump: boolean) => {
    dimensionGroup.visible = showDimensions;
    slopeArcGroup.visible = showSlopeArcs;
    round2BumpGroup.visible = round2Bump;
  };

  // Suppress unused import warnings check
  void BRIDGE_S_END;
  void SEESAW_S_END;

  return {
    root,
    rollerMeshes,
    seesawPivot,
    bridgeSlats,
    round2BumpGroup,
    dimensionGroup,
    slopeArcGroup,
    updateDynamic,
    setOverlays,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
