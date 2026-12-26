import * as THREE from 'three';

export interface ProceduralTextureSet {
  sandAlbedo: THREE.CanvasTexture;
  sandBump: THREE.CanvasTexture;
  plywoodAlbedo: THREE.CanvasTexture;
  plywoodBump: THREE.CanvasTexture;
  pvcAlbedo: THREE.CanvasTexture;
  floorAlbedo: THREE.CanvasTexture;
  metalBrushed: THREE.CanvasTexture;
  tireKnobbyBump: THREE.CanvasTexture;
  checkeredAlbedo: THREE.CanvasTexture;
  makeSignTexture: (title: string, subtitle: string, accentHex?: string) => THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

/** Deterministic PRNG for repeatable procedural grain */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const disposables: THREE.CanvasTexture[] = [];

  // 1. Coarse Golden Sand Albedo + Bump
  const [sandC, sandCtx] = makeCanvas(512, 512);
  const [sandBC, sandBCtx] = makeCanvas(512, 512);
  sandCtx.fillStyle = '#c9a66b';
  sandCtx.fillRect(0, 0, 512, 512);
  sandBCtx.fillStyle = '#808080';
  sandBCtx.fillRect(0, 0, 512, 512);
  const randSand = mulberry32(101);
  // Subtle wind ripples
  for (let y = 0; y < 512; y++) {
    const ripple = Math.sin((y / 512) * Math.PI * 12) * 14;
    sandCtx.fillStyle = ripple > 0 ? 'rgba(255,244,218,0.08)' : 'rgba(110,80,38,0.08)';
    sandCtx.fillRect(0, y, 512, 1);
    const bVal = Math.max(0, Math.min(255, Math.round(128 + ripple * 2.1)));
    sandBCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    sandBCtx.fillRect(0, y, 512, 1);
  }
  // Coarse aggregate grains
  for (let i = 0; i < 18000; i++) {
    const x = randSand() * 512;
    const y = randSand() * 512;
    const sz = 0.9 + randSand() * 2.6;
    const tone = randSand();
    if (tone < 0.33) sandCtx.fillStyle = '#a8834d';
    else if (tone < 0.66) sandCtx.fillStyle = '#d9bc86';
    else if (tone < 0.9) sandCtx.fillStyle = '#8d6c3d';
    else sandCtx.fillStyle = '#5c4b36';
    sandCtx.fillRect(x, y, sz, sz);
    const bv = Math.round(90 + tone * 140);
    sandBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    sandBCtx.fillRect(x, y, sz, sz);
  }
  const sandAlbedo = configureTex(sandC, true, maxAnisotropy, 3, 1);
  const sandBump = configureTex(sandBC, false, maxAnisotropy, 3, 1);
  disposables.push(sandAlbedo, sandBump);

  // 2. Birch / Marine Plywood Albedo + Bump
  const [plyC, plyCtx] = makeCanvas(512, 512);
  const [plyBC, plyBCtx] = makeCanvas(512, 512);
  plyCtx.fillStyle = '#c8a170';
  plyCtx.fillRect(0, 0, 512, 512);
  plyBCtx.fillStyle = '#808080';
  plyBCtx.fillRect(0, 0, 512, 512);
  const randPly = mulberry32(202);
  for (let i = 0; i < 160; i++) {
    const y = randPly() * 512;
    const h = 1 + randPly() * 4;
    const alpha = 0.04 + randPly() * 0.1;
    plyCtx.strokeStyle = randPly() > 0.45 ? `rgba(118,78,38,${alpha})` : `rgba(235,205,160,${alpha})`;
    plyCtx.lineWidth = h;
    plyCtx.beginPath();
    plyCtx.moveTo(0, y);
    const freq = 0.008 + randPly() * 0.012;
    const amp = 2 + randPly() * 8;
    for (let x = 0; x <= 512; x += 24) {
      plyCtx.lineTo(x, y + Math.sin(x * freq + i) * amp);
    }
    plyCtx.stroke();

    const bv = Math.round(110 + randPly() * 36);
    plyBCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
    plyBCtx.lineWidth = h;
    plyBCtx.beginPath();
    plyBCtx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 24) {
      plyBCtx.lineTo(x, y + Math.sin(x * freq + i) * amp);
    }
    plyBCtx.stroke();
  }
  const plywoodAlbedo = configureTex(plyC, true, maxAnisotropy, 2, 1);
  const plywoodBump = configureTex(plyBC, false, maxAnisotropy, 2, 1);
  disposables.push(plywoodAlbedo, plywoodBump);

  // 3. PVC Matte Sheet texture
  const [pvcC, pvcCtx] = makeCanvas(256, 256);
  pvcCtx.fillStyle = '#dde2e8';
  pvcCtx.fillRect(0, 0, 256, 256);
  const randPvc = mulberry32(303);
  for (let i = 0; i < 4000; i++) {
    const v = 212 + Math.round((randPvc() - 0.5) * 18);
    pvcCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    pvcCtx.fillRect(randPvc() * 256, randPvc() * 256, 2, 2);
  }
  const pvcAlbedo = configureTex(pvcC, true, maxAnisotropy, 1, 1);
  disposables.push(pvcAlbedo);

  // 4. Concrete Test-Bay Floor with 50cm / 100cm Engineering Grid
  const [flC, flCtx] = makeCanvas(512, 512);
  flCtx.fillStyle = '#cfd6de';
  flCtx.fillRect(0, 0, 512, 512);
  const randFl = mulberry32(404);
  for (let i = 0; i < 9000; i++) {
    const v = 198 + Math.round((randFl() - 0.5) * 20);
    flCtx.fillStyle = `rgba(${v},${v + 4},${v + 8},0.35)`;
    flCtx.fillRect(randFl() * 512, randFl() * 512, 3, 3);
  }
  // Fine 25 cm subgrid
  flCtx.strokeStyle = 'rgba(51, 65, 85, 0.08)';
  flCtx.lineWidth = 1;
  for (let g = 0; g <= 512; g += 128) {
    flCtx.beginPath();
    flCtx.moveTo(g, 0);
    flCtx.lineTo(g, 512);
    flCtx.stroke();
    flCtx.beginPath();
    flCtx.moveTo(0, g);
    flCtx.lineTo(512, g);
    flCtx.stroke();
  }
  // Major 1 m grid border
  flCtx.strokeStyle = 'rgba(51, 65, 85, 0.18)';
  flCtx.lineWidth = 2;
  flCtx.strokeRect(1, 1, 510, 510);
  const floorAlbedo = configureTex(flC, true, maxAnisotropy, 36, 36);
  disposables.push(floorAlbedo);

  // 5. Brushed Galvanized Steel / Aluminum
  const [metC, metCtx] = makeCanvas(256, 256);
  metCtx.fillStyle = '#9aa3ad';
  metCtx.fillRect(0, 0, 256, 256);
  const randMet = mulberry32(505);
  for (let y = 0; y < 256; y++) {
    const v = 148 + Math.round((randMet() - 0.5) * 28);
    metCtx.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
    metCtx.fillRect(0, y, 256, 1);
  }
  const metalBrushed = configureTex(metC, true, maxAnisotropy, 1, 2);
  disposables.push(metalBrushed);

  // 6. Knobby Tire Tread Bump Map
  const [trC, trCtx] = makeCanvas(256, 128);
  trCtx.fillStyle = '#303030';
  trCtx.fillRect(0, 0, 256, 128);
  trCtx.fillStyle = '#f0f0f0';
  for (let x = 0; x < 256; x += 24) {
    trCtx.fillRect(x + 2, 6, 12, 34);
    trCtx.fillRect(x + 12, 46, 12, 36);
    trCtx.fillRect(x + 2, 88, 12, 34);
  }
  const tireKnobbyBump = configureTex(trC, false, maxAnisotropy, 2, 1);
  disposables.push(tireKnobbyBump);

  // 7. Checkered Start / Finish Line Decal
  const [chkC, chkCtx] = makeCanvas(256, 256);
  const sq = 32;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      chkCtx.fillStyle = (r + c) % 2 === 0 ? '#111827' : '#f8fafc';
      chkCtx.fillRect(c * sq, r * sq, sq, sq);
    }
  }
  const checkeredAlbedo = configureTex(chkC, true, maxAnisotropy, 1, 2);
  disposables.push(checkeredAlbedo);

  const makeSignTexture = (
    title: string,
    subtitle: string,
    accentHex = '#e05a1a',
  ): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(512, 192);
    // Crisp dark architectural placard
    ctx.fillStyle = '#131b24';
    ctx.fillRect(0, 0, 512, 192);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 512, 14);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 508, 188);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 54px "Barlow Condensed", "Public Sans", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 86);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 30px "IBM Plex Mono", monospace';
    ctx.fillText(subtitle, 256, 142);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.needsUpdate = true;
    disposables.push(tex);
    return tex;
  };

  return {
    sandAlbedo,
    sandBump,
    plywoodAlbedo,
    plywoodBump,
    pvcAlbedo,
    floorAlbedo,
    metalBrushed,
    tireKnobbyBump,
    checkeredAlbedo,
    makeSignTexture,
    dispose: () => {
      disposables.forEach((t) => t.dispose());
    },
  };
}
