import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildArena, type ArenaHandle } from './arenaBuilder';
import { buildRover, type RoverHandle } from './roverBuilder';
import {
  analyzeBotPhysics,
  computeScores,
  getSegmentAtS,
  GRAVITY,
  MAX_HAND_TOUCHES,
  MAX_TIME_S,
  OFFICIAL_HURDLES,
  ROLLER_COUNT,
  ROLLER_PITCH_M,
  ROLLER_RADIUS_M,
  SAND_LOAD_G,
  TIRE_PROPS,
  TOTAL_TRACK_S,
} from './specs';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import {
  sampleTrack,
  SEESAW_MAX_ANGLE_RAD,
  SEESAW_PIVOT_S,
  SEESAW_S_END,
  SEESAW_S_START,
  type TrackSample,
} from './track';
import type {
  BotConfig,
  CameraPreset,
  HurdleId,
  LiveTelemetry,
  OverlayFlags,
  RoundMode,
  SimCallbacks,
} from './types';

// Pre-allocated scratch math objects (zero GC in loop)
const _centerSample: TrackSample = {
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
const _frontSample: TrackSample = {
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
const _rearSample: TrackSample = {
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
const _matBasis = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _invQuat = new THREE.Quaternion();
const _gravWorld = new THREE.Vector3(0, -1, 0);
const _gravLocal = new THREE.Vector3(0, -1, 0);
const _normLocal = new THREE.Vector3(0, 1, 0);
const _camTargetGoal = new THREE.Vector3();
const _camPosGoal = new THREE.Vector3();
const _dummyObj = new THREE.Object3D();
const _emitPos = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();

interface SandParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
}

const SPILL_POOL_SIZE = 200;
const DUST_POOL_SIZE = 80;

export class SandroverEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private textures: ProceduralTextureSet;
  private arena: ArenaHandle;
  private rover: RoverHandle;
  private callbacks: SimCallbacks;
  private isSoftwareGl: boolean;

  private botConfig: BotConfig;
  private roundMode: RoundMode = 'round2';
  private overlays: OverlayFlags = {
    showDimensions: true,
    showVectors: false,
    showSlopeArcs: true,
  };
  private cameraPreset: CameraPreset = 'overview';
  private cameraTransitionActive = false;

  // Simulation state
  private running = false;
  private finished = false;
  private stalled = false;
  private autopilot = true;
  private speedMult = 1.0;
  private elapsedS = 0;
  private s = 0.25;
  private d = 0; // lateral offset inside 60 cm track
  private v = 0; // longitudinal speed m/s
  private vLat = 0; // lateral speed m/s (used in autopilot)
  private headingYaw = 0; // true world heading in radians (CCW around +Y, 0 = +X)
  private steerCmd = 0;
  private wheelSpinRad = 0;
  private prevAccelLong = 0;
  private prevAccelLat = 0;
  private joltTimer = 0;

  // Dynamic hurdle states
  private seesawAngleRad = SEESAW_MAX_ANGLE_RAD; // start dipped toward entry (-X)
  private seesawVelRad = 0;
  private bridgeSagM = 0;
  private bridgeSagVel = 0;
  private bridgeSwayRad = 0;
  private bridgeSwayVel = 0;
  private rollerSpinAngles: number[] = new Array(ROLLER_COUNT).fill(0);

  // Aggregate / sand state
  private sandRemainingG = SAND_LOAD_G;
  private sloshPitch = 0;
  private sloshPitchVel = 0;
  private sloshRoll = 0;
  private sloshRollVel = 0;
  private spillAccumulator = 0;
  private peakAccelG = 0;

  // Scoring / judging
  private handTouches = 0;
  private hurdlesCleared = new Set<HurdleId>();
  private hurdlesTouched = new Set<HurdleId>();
  private visitedHurdles = new Set<HurdleId>();
  private lastHurdleId: HurdleId = 'start';
  private lastSlipPct = 0;
  private lastTorqueUtilPct = 0;
  private lastCurrentA = 0;
  private lastPowerW = 0;
  private stallTimer = 0;

  // Keyboard & pointer drive inputs
  private keys = new Set<string>();
  private manualInput = { throttle: 0, steer: 0, brake: false };
  private steerYawQuat = new THREE.Quaternion();
  private steerUpAxis = new THREE.Vector3(0, 1, 0);

  // Particles
  private spillMesh: THREE.InstancedMesh;
  private spillPool: SandParticle[] = [];
  private dustMesh: THREE.InstancedMesh;
  private dustPool: SandParticle[] = [];
  private particleGeos: THREE.BufferGeometry[] = [];
  private particleMats: THREE.Material[] = [];

  // Animation loop management
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private telemetryTimer = 0;

  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onResizeBound: () => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  constructor(container: HTMLElement, initialConfig: BotConfig, callbacks: SimCallbacks) {
    this.container = container;
    this.botConfig = { ...initialConfig };
    this.callbacks = callbacks;

    // Detect software WebGL (SwiftShader/llvmpipe) strictly for rendering cost
    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Scene & daylight horizon atmosphere
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd9dfe6);
    this.scene.fog = new THREE.Fog(0xd9dfe6, 18, 52);

    // Studio PMREM reflection map (required for realistic metal rollers & hardware)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Balanced 3-point warm/cool outdoor daylight rig
    const hemi = new THREE.HemisphereLight(0xcbe0f5, 0xba9f7e, 1.08);
    hemi.position.set(0, 20, 0);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4df, 2.15);
    keyLight.position.set(11, 16, 12);
    keyLight.target.position.set(6.8, 0, -0.8);
    this.scene.add(keyLight.target);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 2048;
      keyLight.shadow.mapSize.height = 2048;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 42;
      keyLight.shadow.camera.left = -11;
      keyLight.shadow.camera.right = 11;
      keyLight.shadow.camera.top = 7;
      keyLight.shadow.camera.bottom = -7;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.025;
    }
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xb9d4f2, 0.72);
    rimLight.position.set(-8, 9, -12);
    this.scene.add(rimLight);

    // Camera & OrbitControls
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 100);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 28;
    // Cancel scripted camera glide immediately when the user grabs the camera
    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
    });

    // Build textures, arena & rover
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.arena = buildArena(this.textures);
    this.scene.add(this.arena.root);
    this.arena.setOverlays(
      this.overlays.showDimensions,
      this.overlays.showSlopeArcs,
      this.roundMode === 'round2',
    );
    this.arena.updateDynamic(this.seesawAngleRad, 0, 0);

    this.rover = buildRover(this.botConfig, this.textures, this.roundMode);
    this.scene.add(this.rover.root);

    // Build falling spilled-sand particle pool
    const spGeo = new THREE.DodecahedronGeometry(0.0065, 0);
    const spMat = new THREE.MeshStandardMaterial({ color: 0xc9a05e, roughness: 0.95 });
    this.particleGeos.push(spGeo);
    this.particleMats.push(spMat);
    this.spillMesh = new THREE.InstancedMesh(spGeo, spMat, SPILL_POOL_SIZE);
    this.spillMesh.frustumCulled = false;
    for (let i = 0; i < SPILL_POOL_SIZE; i++) {
      this.spillPool.push({
        active: false,
        pos: new THREE.Vector3(0, -10, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1.5,
        scale: 1,
      });
      _dummyObj.position.set(0, -10, 0);
      _dummyObj.scale.set(0, 0, 0);
      _dummyObj.updateMatrix();
      this.spillMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    this.spillMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.spillMesh);

    // Build deep-sand wheel dust pool
    const dGeo = new THREE.SphereGeometry(0.012, 6, 6);
    const dMat = new THREE.MeshBasicMaterial({
      color: 0xd4b680,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.particleGeos.push(dGeo);
    this.particleMats.push(dMat);
    this.dustMesh = new THREE.InstancedMesh(dGeo, dMat, DUST_POOL_SIZE);
    this.dustMesh.frustumCulled = false;
    for (let i = 0; i < DUST_POOL_SIZE; i++) {
      this.dustPool.push({
        active: false,
        pos: new THREE.Vector3(0, -10, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.6,
        scale: 1,
      });
      _dummyObj.position.set(0, -10, 0);
      _dummyObj.scale.set(0, 0, 0);
      _dummyObj.updateMatrix();
      this.dustMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    this.dustMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.dustMesh);

    // Position rover & initial camera
    this.syncRoverTransform(0);
    this.snapCameraToPreset('overview');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.onKeyDownBound = (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const code = e.code;
      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        e.preventDefault();
      }
      this.keys.add(code);
      if (
        code === 'KeyW' ||
        code === 'ArrowUp' ||
        code === 'KeyS' ||
        code === 'ArrowDown' ||
        code === 'KeyA' ||
        code === 'ArrowLeft' ||
        code === 'KeyD' ||
        code === 'ArrowRight'
      ) {
        if (this.autopilot && !this.finished) {
          this.autopilot = false;
          this.headingYaw = _centerSample.yawRad;
          this.vLat = 0;
          this.running = true;
          this.emitTelemetry();
        } else if (!this.running && !this.finished) {
          this.running = true;
          this.emitTelemetry();
        }
      }
    };
    this.onKeyUpBound = (e) => this.keys.delete(e.code);
    this.onResizeBound = () => this.handleResize();
    this.onContextLostBound = (e) => {
      e.preventDefault();
      this.callbacks.onWebglError?.('WebGL rendering context was interrupted.');
    };
    this.onContextRestoredBound = () => {
      this.handleResize();
    };

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('resize', this.onResizeBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    // Push initial telemetry and start loop
    this.emitTelemetry();
    this.lastTimestamp = performance.now();
    this.scheduleNext();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  // Public API for React controls
  public setRunning(run: boolean): void {
    if (this.finished && run) {
      this.resetRun(true);
      return;
    }
    this.running = run;
    this.emitTelemetry();
  }

  public setAutopilot(auto: boolean): void {
    if (this.autopilot && !auto) {
      // Seamless handoff: freeze current track heading as starting manual heading
      this.headingYaw = _centerSample.yawRad;
      this.vLat = 0;
    }
    this.autopilot = auto;
    this.emitTelemetry();
  }

  public setManualInput(partial: Partial<{ throttle: number; steer: number; brake: boolean }>): void {
    Object.assign(this.manualInput, partial);
    const hasActiveDrive =
      this.manualInput.throttle !== 0 ||
      this.manualInput.steer !== 0 ||
      this.manualInput.brake;
    if (hasActiveDrive && !this.finished) {
      let changed = false;
      if (this.autopilot) {
        this.autopilot = false;
        this.headingYaw = _centerSample.yawRad;
        this.vLat = 0;
        changed = true;
      }
      if (!this.running) {
        this.running = true;
        changed = true;
      }
      if (changed) this.emitTelemetry();
    }
  }

  public setSpeedMult(mult: number): void {
    this.speedMult = mult;
  }

  public setRoundMode(mode: RoundMode): void {
    this.roundMode = mode;
    this.arena.setOverlays(
      this.overlays.showDimensions,
      this.overlays.showSlopeArcs,
      this.roundMode === 'round2',
    );
    this.emitTelemetry();
  }

  public setOverlays(flags: OverlayFlags): void {
    this.overlays = { ...flags };
    this.arena.setOverlays(
      flags.showDimensions,
      flags.showSlopeArcs,
      this.roundMode === 'round2',
    );
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
    this.cameraTransitionActive = true;
  }

  public updateBotConfig(cfg: BotConfig): void {
    this.botConfig = { ...cfg };
    // Rebuild rover geometry cleanly in place
    this.scene.remove(this.rover.root);
    this.rover.dispose();
    this.rover = buildRover(this.botConfig, this.textures, this.roundMode);
    this.scene.add(this.rover.root);
    this.syncRoverTransform(0);
    this.emitTelemetry();
  }

  public jumpToHurdle(hurdleId: HurdleId): void {
    const seg = getSegmentAtS(
      OFFICIAL_HURDLES.find((h) => h.id === hurdleId)?.sStart ??
        (hurdleId === 'finish' ? 13.2 : 0.25),
    );
    this.s = hurdleId === 'start' ? 0.25 : Math.max(0.25, seg.sStart - 0.12);
    this.d = 0;
    this.v = 0;
    this.vLat = 0;
    this.steerCmd = 0;
    sampleTrack(this.s, 0, this.seesawAngleRad, 0, 0, this.roundMode === 'round2', _centerSample);
    this.headingYaw = _centerSample.yawRad;
    this.finished = false;
    this.stalled = false;
    this.stallTimer = 0;
    // Reset dynamic seesaw angle cleanly based on target position
    this.seesawAngleRad =
      this.s > SEESAW_PIVOT_S ? -SEESAW_MAX_ANGLE_RAD : SEESAW_MAX_ANGLE_RAD;
    this.seesawVelRad = 0;
    this.bridgeSagM = 0;
    this.bridgeSagVel = 0;
    this.bridgeSwayRad = 0;
    this.bridgeSwayVel = 0;
    this.sloshPitch = 0;
    this.sloshRoll = 0;
    this.sloshPitchVel = 0;
    this.sloshRollVel = 0;
    this.arena.updateDynamic(this.seesawAngleRad, 0, 0);
    this.syncRoverTransform(0);
    if (this.cameraPreset !== 'overview' && this.cameraPreset !== 'topdown') {
      this.cameraTransitionActive = true;
    } else {
      // Shift camera smoothly toward hurdle close-up when jumping
      this.cameraPreset = 'hurdle';
      this.cameraTransitionActive = true;
    }
    this.emitTelemetry();
  }

  public triggerHandTouch(): void {
    if (this.handTouches >= MAX_HAND_TOUCHES) return;
    this.handTouches += 1;
    const seg = getSegmentAtS(this.s);
    this.hurdlesTouched.add(seg.id);
    // Re-center rover on track and give small safe nudge over stuck spot
    this.d = 0;
    this.vLat = 0;
    this.v = 0.22;
    this.s = Math.min(TOTAL_TRACK_S - 0.2, this.s + 0.22);
    sampleTrack(this.s, 0, this.seesawAngleRad, this.bridgeSagM, this.bridgeSwayRad, this.roundMode === 'round2', _centerSample);
    this.headingYaw = _centerSample.yawRad;
    this.stalled = false;
    this.stallTimer = 0;
    this.syncRoverTransform(0);
    this.emitTelemetry();
  }

  public resetRun(autoStart = false): void {
    this.running = autoStart;
    this.finished = false;
    this.stalled = false;
    this.stallTimer = 0;
    this.elapsedS = 0;
    this.s = 0.25;
    this.d = 0;
    this.v = 0;
    this.vLat = 0;
    this.headingYaw = 0;
    this.steerCmd = 0;
    this.wheelSpinRad = 0;
    this.seesawAngleRad = SEESAW_MAX_ANGLE_RAD;
    this.seesawVelRad = 0;
    this.bridgeSagM = 0;
    this.bridgeSagVel = 0;
    this.bridgeSwayRad = 0;
    this.bridgeSwayVel = 0;
    this.sandRemainingG = SAND_LOAD_G;
    this.sloshPitch = 0;
    this.sloshPitchVel = 0;
    this.sloshRoll = 0;
    this.sloshRollVel = 0;
    this.peakAccelG = 0;
    this.handTouches = 0;
    this.hurdlesCleared.clear();
    this.hurdlesTouched.clear();
    this.visitedHurdles.clear();
    this.lastHurdleId = 'start';
    this.lastSlipPct = 0;
    this.lastTorqueUtilPct = 0;
    this.lastCurrentA = 0;
    this.lastPowerW = 0;
    for (const p of this.spillPool) p.active = false;
    for (const p of this.dustPool) p.active = false;
    this.arena.updateDynamic(this.seesawAngleRad, 0, 0);
    this.syncRoverTransform(0);
    this.emitTelemetry();
  }

  // Internal particle spawners
  private spawnSpillParticle(localSideDirX: number, localSideDirZ: number, speed: number): void {
    for (let i = 0; i < SPILL_POOL_SIZE; i++) {
      const p = this.spillPool[i];
      if (!p.active) {
        p.active = true;
        _emitPos.copy(this.rover.boxRimWorldOffset);
        _emitPos.x += localSideDirX * 0.048 + (Math.random() - 0.5) * 0.05;
        _emitPos.z += localSideDirZ * 0.048 + (Math.random() - 0.5) * 0.05;
        _emitPos.applyQuaternion(this.rover.root.quaternion);
        _emitPos.add(this.rover.root.position);
        p.pos.copy(_emitPos);

        _tmpVec.set(
          localSideDirX * (0.28 + Math.random() * 0.35) + (Math.random() - 0.5) * 0.14,
          0.22 + Math.random() * 0.25 + speed * 0.15,
          localSideDirZ * (0.28 + Math.random() * 0.35) + (Math.random() - 0.5) * 0.14,
        );
        _tmpVec.applyQuaternion(this.rover.root.quaternion);
        p.vel.copy(_tmpVec);
        p.life = 0;
        p.maxLife = 1.4 + Math.random() * 1.2;
        p.scale = 0.7 + Math.random() * 0.9;
        return;
      }
    }
  }

  private spawnDustParticle(worldX: number, worldY: number, worldZ: number, velBackX: number, velBackZ: number): void {
    for (let i = 0; i < DUST_POOL_SIZE; i++) {
      const p = this.dustPool[i];
      if (!p.active) {
        p.active = true;
        p.pos.set(worldX + (Math.random() - 0.5) * 0.08, worldY + 0.012, worldZ + (Math.random() - 0.5) * 0.18);
        p.vel.set(velBackX * 0.5 + (Math.random() - 0.5) * 0.12, 0.15 + Math.random() * 0.18, velBackZ * 0.5 + (Math.random() - 0.5) * 0.12);
        p.life = 0;
        p.maxLife = 0.45 + Math.random() * 0.3;
        p.scale = 0.8 + Math.random() * 1.4;
        return;
      }
    }
  }

  // Physics step
  private stepPhysics(dt: number): void {
    const analysis = analyzeBotPhysics(this.botConfig);
    const tire = TIRE_PROPS[this.botConfig.tireCompound];
    const round2Bump = this.roundMode === 'round2';

    const seg = getSegmentAtS(this.s);
    sampleTrack(this.s, this.d, this.seesawAngleRad, this.bridgeSagM, this.bridgeSwayRad, round2Bump, _centerSample);

    // Determine throttle & steering input
    let throttle = 0;
    let steerInput = 0;
    if (this.running && !this.finished) {
      this.elapsedS += dt;
      if (this.autopilot) {
        // Smart driver moderates throttle per hurdle to reduce sand spill!
        if (seg.id === 'deep_sand') throttle = 0.92;
        else if (seg.id === 'rollers') throttle = 0.62;
        else if (seg.id === 'seesaw') {
          throttle = Math.abs(this.s - SEESAW_PIVOT_S) < 0.38 ? 0.38 : 0.68;
        } else if (seg.id === 'inclined_circle') throttle = 0.7;
        else if (seg.id === 'hanging_bridge') throttle = 1.0;
        else if (seg.id === 'finish') throttle = this.s > 13.42 ? 0.0 : 0.42;
        else throttle = 0.74;

        // Gentle steering correction toward centerline
        steerInput = THREE.MathUtils.clamp(-this.d * 3.5, -1, 1);
      } else {
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle = 1;
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle = -0.8;
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steerInput = -1;
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steerInput = 1;

        if (this.manualInput.throttle !== 0) throttle = this.manualInput.throttle;
        if (this.manualInput.steer !== 0) steerInput = this.manualInput.steer;

        if (this.keys.has('Space') || this.manualInput.brake) {
          throttle = 0;
          this.v *= Math.max(0, 1 - dt * 8);
        }
      }
    }
    this.steerCmd = THREE.MathUtils.damp(this.steerCmd, steerInput, 9, dt);

    // Current surface properties
    const massKg = analysis.totalBotMassKg + this.sandRemainingG / 1000;
    const weightN = massKg * GRAVITY;
    const slopeSin = Math.sin(_centerSample.pitchRad);
    const slopeCos = Math.cos(_centerSample.pitchRad);

    let muSurface = tire.muDry;
    let crr = 0.04;
    let bumpJolt = 0;

    if (seg.id === 'deep_sand') {
      muSurface = tire.muSand;
      crr = analysis.sandRollingResistRatio;
      bumpJolt = Math.abs(this.v) * 0.45 * Math.sin(this.s * 14);
    } else if (seg.id === 'rollers') {
      muSurface = tire.muMetal;
      // Smaller wheels drop between rollers -> higher resistance & vertical jolt
      const gapPenalty = Math.max(0, (9.5 - this.botConfig.wheelDiameterCm) * 0.048);
      crr = 0.085 + gapPenalty;
      const rollerPhase = (this.s - seg.sStart) / ROLLER_PITCH_M;
      const dropImpact = Math.pow(Math.abs(Math.sin(rollerPhase * Math.PI)), 2.2);
      bumpJolt = dropImpact * Math.abs(this.v) * (0.9 + gapPenalty * 3.8) * (0.65 + this.botConfig.suspensionStiffness * 0.55);
    } else if (seg.id === 'seesaw') {
      muSurface = tire.muDry;
      crr = 0.048;
    } else if (seg.id === 'inclined_circle') {
      muSurface = tire.muDry * 0.94;
      crr = 0.052;
    } else if (seg.id === 'hanging_bridge') {
      muSurface = tire.muDry * 0.92;
      crr = 0.068;
      bumpJolt = Math.abs(this.v) * 0.55 * Math.sin(this.s * 24);
    } else if (seg.id === 'conn_3' && round2Bump) {
      bumpJolt = Math.abs(this.v) * 1.6;
    }

    // Available motor drive force along slope with linear torque-speed drop-off
    const maxWheelForceN = analysis.tractionForcePerWheelN * analysis.wheelCount;
    const speedRatio = THREE.MathUtils.clamp(Math.abs(this.v) / Math.max(0.15, analysis.maxFreeSpeedMs), 0, 1.15);
    const motorAvailableN = maxWheelForceN * Math.max(0.12, 1.15 - speedRatio * 0.85);
    const gripLimitN = weightN * slopeCos * muSurface;

    let driveForceN = throttle * motorAvailableN;
    let slipPct = 0;
    if (Math.abs(driveForceN) > gripLimitN) {
      slipPct = Math.min(95, ((Math.abs(driveForceN) - gripLimitN) / Math.max(1, gripLimitN)) * 100);
      driveForceN = Math.sign(driveForceN) * gripLimitN;
    } else if (seg.id === 'deep_sand' && Math.abs(this.v) > 0.05) {
      slipPct = Math.min(55, 8 + analysis.sandSinkageCm * 6.5);
    }

    const gravitySlopeN = weightN * slopeSin;
    const rollingResN = weightN * slopeCos * crr * (Math.abs(this.v) > 0.01 ? Math.sign(this.v) : Math.sign(throttle));
    const aeroDragN = 0.35 * this.v * Math.abs(this.v);

    const netForceN =
      this.running && !this.finished
        ? driveForceN - gravitySlopeN - rollingResN - aeroDragN
        : -this.v * weightN * 4.5;

    const accelLong = netForceN / massKg;
    this.v += accelLong * dt;

    // Gentle clamp against runaway backward roll on start pad
    if (this.s <= 0.18 && this.v < 0) this.v = 0;
    // Clamp top speed to motor ceiling
    this.v = THREE.MathUtils.clamp(this.v, -analysis.maxFreeSpeedMs * 0.7, analysis.maxFreeSpeedMs * 1.05);

    // Braking to halt cleanly if no throttle on finish pad
    if (seg.id === 'finish' && Math.abs(throttle) < 0.05) {
      this.v *= Math.max(0, 1 - dt * 4.2);
      if (Math.abs(this.v) < 0.03) {
        this.v = 0;
        if (!this.finished && this.running) {
          this.finished = true;
          this.running = false;
          this.hurdlesCleared.add('hanging_bridge');
        }
      }
    }

    // Track hurdle transitions & cleared bonuses
    if (seg.id !== this.lastHurdleId) {
      const prevSeg = getSegmentAtS(Math.max(0, this.s - 0.08));
      if (this.lastHurdleId !== 'start' && !this.lastHurdleId.startsWith('conn_')) {
        if (this.s > prevSeg.sStart) {
          this.hurdlesCleared.add(this.lastHurdleId);
        }
      }
      this.visitedHurdles.add(seg.id);
      this.lastHurdleId = seg.id;
    }

    // Stall detection (user's motor torque insufficient for slope or sand!)
    if (this.running && !this.finished && Math.abs(throttle) > 0.5 && Math.abs(this.v) < 0.04) {
      this.stallTimer += dt;
      if (this.stallTimer > 1.8) this.stalled = true;
    } else {
      this.stallTimer = 0;
      this.stalled = false;
    }

    // Update track position s, lateral offset d, and heading
    const maxD = Math.max(0.05, 0.29 - this.botConfig.widthCm / 200);
    let accelLat = 0;
    if (this.autopilot) {
      // Automatic mode follows track centerline and corrects for curve bank slope
      this.s = THREE.MathUtils.clamp(this.s + this.v * dt, 0.15, TOTAL_TRACK_S - 0.18);
      const bankPullLat = -GRAVITY * Math.sin(_centerSample.rollRad) * 0.42;
      const steerForce = this.steerCmd * 1.45 * (0.28 + Math.abs(this.v));
      accelLat = bankPullLat + steerForce - this.vLat * 5.6;
      this.vLat += accelLat * dt;
      this.d += this.vLat * dt;
      this.headingYaw = _centerSample.yawRad;
    } else {
      // Manual mode: ZERO automatic left/right steering or centering.
      // World heading changes ONLY when the user actively presses Left or Right.
      const turnDir = Math.abs(this.v) < 0.05 ? 1 : Math.sign(this.v);
      const yawRate = 0.95 + Math.min(1.1, Math.abs(this.v) * 1.35);
      const dYawRate = -this.steerCmd * turnDir * yawRate;
      this.headingYaw += dYawRate * dt;
      // Turning lateral acceleration drives realistic sand sloshing in the box
      accelLat = this.v * dYawRate;

      const relYaw = this.headingYaw - _centerSample.yawRad;
      const ds = this.v * Math.cos(relYaw) * dt;
      const dd = -this.v * Math.sin(relYaw) * dt;
      this.s = THREE.MathUtils.clamp(this.s + ds, 0.15, TOTAL_TRACK_S - 0.18);
      this.d += dd;
      this.vLat = 0;

      // Clamp gently against outer raised curbs without auto-centering or steering
      if (Math.abs(this.d) > maxD) {
        this.d = Math.sign(this.d) * maxD;
        this.v *= 0.96;
      }
    }

    if (this.autopilot && Math.abs(this.d) > maxD) {
      this.d = Math.sign(this.d) * maxD;
      this.vLat = 0;
      this.v *= 0.96;
    }

    // Wheel spin & roller spin animation
    const wheelR = this.botConfig.wheelDiameterCm / 200;
    const spinRate = (this.v * (1 + slipPct / 220)) / Math.max(0.025, wheelR);
    this.wheelSpinRad += spinRate * dt;

    if (seg.id === 'rollers') {
      const localU = this.s - seg.sStart - 0.035;
      const rIdx = Math.round(localU / ROLLER_PITCH_M);
      for (let k = Math.max(0, rIdx - 2); k <= Math.min(ROLLER_COUNT - 1, rIdx + 2); k++) {
        this.rollerSpinAngles[k] -= (this.v / ROLLER_RADIUS_M) * dt;
        this.arena.rollerMeshes[k].rotation.z = this.rollerSpinAngles[k];
      }
    }

    // Kick up dust particles in Deep Sand
    if (seg.id === 'deep_sand' && Math.abs(this.v) > 0.12 && Math.random() < 0.35) {
      this.spawnDustParticle(
        _centerSample.position.x - _centerSample.tangent.x * 0.12,
        _centerSample.position.y,
        _centerSample.position.z - _centerSample.tangent.z * 0.12,
        -_centerSample.tangent.x * Math.abs(this.v),
        -_centerSample.tangent.z * Math.abs(this.v),
      );
    }

    // =========================================================================
    // DYNAMIC HURDLE 3: SEA-SAW TORQUE & IMPACT PHYSICS
    // =========================================================================
    if (this.s >= SEESAW_S_START - 0.05 && this.s <= SEESAW_S_END + 0.05) {
      const leverArm = this.s - SEESAW_PIVOT_S; // negative on entry, positive on exit
      const roverTorque = -weightN * leverArm * 0.95; // positive lever arm tips board downward (-angle)
      const boardInertia = 6.2;
      const damping = 3.2;
      const angAccel = (roverTorque - damping * this.seesawVelRad) / boardInertia;
      this.seesawVelRad += angAccel * dt;
      this.seesawAngleRad += this.seesawVelRad * dt;

      if (this.seesawAngleRad > SEESAW_MAX_ANGLE_RAD) {
        if (Math.abs(this.seesawVelRad) > 0.15) {
          this.joltTimer = Math.max(this.joltTimer, Math.abs(this.seesawVelRad) * 1.1);
        }
        this.seesawAngleRad = SEESAW_MAX_ANGLE_RAD;
        this.seesawVelRad = 0;
      } else if (this.seesawAngleRad < -SEESAW_MAX_ANGLE_RAD) {
        if (Math.abs(this.seesawVelRad) > 0.15) {
          // Slam shock jolts the sand carrier!
          this.joltTimer = Math.max(this.joltTimer, Math.abs(this.seesawVelRad) * 1.6);
        }
        this.seesawAngleRad = -SEESAW_MAX_ANGLE_RAD;
        this.seesawVelRad = 0;
      }
    }

    // =========================================================================
    // DYNAMIC HURDLE 5: HANGING BRIDGE SAG & OSCILLATION
    // =========================================================================
    const onBridge = seg.id === 'hanging_bridge';
    const targetSag = onBridge ? Math.min(0.055, (weightN / 28) * 0.036) : 0;
    const sagForce = (targetSag - this.bridgeSagM) * 42 - this.bridgeSagVel * 4.5;
    this.bridgeSagVel += sagForce * dt;
    this.bridgeSagM = Math.max(0, this.bridgeSagM + this.bridgeSagVel * dt);

    const swayExcite = onBridge ? Math.sin(this.elapsedS * 6.5) * 0.035 * Math.min(1, Math.abs(this.v) * 2.5) : 0;
    const swayForce = (swayExcite - this.bridgeSwayRad) * 28 - this.bridgeSwayVel * 2.8;
    this.bridgeSwayVel += swayForce * dt;
    this.bridgeSwayRad += this.bridgeSwayVel * dt;

    this.arena.updateDynamic(this.seesawAngleRad, this.bridgeSagM, this.bridgeSwayRad);

    // =========================================================================
    // REAL-TIME SAND SLOSHING & SPILLING (OPEN LID IN ROUND 2!)
    // =========================================================================
    const joltImpulse = Math.max(0, this.joltTimer) * 1.4;
    this.joltTimer = Math.max(0, this.joltTimer - dt * 2.4);

    // Dynamic target slosh angle inside 10x10x5 cm box driven by accel, slope, rollers, jolts
    const accelRatioLong = THREE.MathUtils.clamp((accelLong - this.prevAccelLong * 0.2) / GRAVITY + slopeSin * 0.85, -0.8, 0.8);
    const accelRatioLat = THREE.MathUtils.clamp((accelLat - this.prevAccelLat * 0.2) / GRAVITY + Math.sin(_centerSample.rollRad) * 0.9, -0.8, 0.8);
    this.prevAccelLong = accelLong;
    this.prevAccelLat = accelLat;

    const kSlosh = 32;
    const cSlosh = 4.2;
    const targetPitch = accelRatioLong * 0.55 + Math.sin(this.elapsedS * 19) * (bumpJolt * 0.14 + joltImpulse * 0.09);
    const targetRoll = accelRatioLat * 0.55 + Math.cos(this.elapsedS * 15) * (bumpJolt * 0.08 + Math.abs(this.bridgeSwayRad) * 0.9);

    this.sloshPitchVel += ((targetPitch - this.sloshPitch) * kSlosh - this.sloshPitchVel * cSlosh) * dt;
    this.sloshRollVel += ((targetRoll - this.sloshRoll) * kSlosh - this.sloshRollVel * cSlosh) * dt;
    this.sloshPitch += this.sloshPitchVel * dt;
    this.sloshRoll += this.sloshRollVel * dt;

    const totalG = Math.hypot(accelLong, accelLat, bumpJolt * 2.2 + joltImpulse * 3.5) / GRAVITY;
    if (totalG > this.peakAccelG) this.peakAccelG = totalG;

    // Spill sand ONLY when Round 2 (open lid)!
    if (this.roundMode === 'round2' && this.sandRemainingG > 0) {
      const fillFrac = this.sandRemainingG / SAND_LOAD_G;
      // Box rim clearance shrinks as fillFrac -> 1; crest rises by tan(slosh) * 5 cm
      const crestH = (Math.abs(Math.tan(this.sloshPitch)) + Math.abs(Math.tan(this.sloshRoll))) * 0.05;
      const rimHeadroom = 0.05 * (1 - fillFrac * 0.78);
      const excess = Math.max(0, crestH - rimHeadroom * 0.58) + Math.max(0, joltImpulse * 0.015 + bumpJolt * 0.008) * fillFrac;

      if (excess > 0.002 && this.running) {
        const spillRateGs = excess * 680 * (0.6 + this.botConfig.suspensionStiffness * 0.65);
        const spilled = Math.min(this.sandRemainingG, spillRateGs * dt);
        this.sandRemainingG = Math.max(0, this.sandRemainingG - spilled);
        this.spillAccumulator += spilled;

        while (this.spillAccumulator >= 1.2) {
          this.spillAccumulator -= 1.2;
          const sx = Math.abs(this.sloshPitch) >= Math.abs(this.sloshRoll) ? -Math.sign(this.sloshPitch || 1) : 0;
          const sz = Math.abs(this.sloshRoll) > Math.abs(this.sloshPitch) ? Math.sign(this.sloshRoll || 1) : 0;
          this.spawnSpillParticle(sx, sz, Math.abs(this.v));
        }
      }
    }

    // Electrical telemetry estimate
    const reqUtil = Math.min(130, (Math.abs(driveForceN) / Math.max(1, maxWheelForceN)) * 100);
    this.lastSlipPct = slipPct;
    this.lastTorqueUtilPct = reqUtil;
    const mechW = Math.abs(driveForceN * this.v);
    this.lastPowerW = this.running ? mechW / 0.58 + (Math.abs(throttle) > 0.05 ? analysis.wheelCount * 1.4 : 0.4) : 0;
    this.lastCurrentA = this.lastPowerW / Math.max(6, this.botConfig.batteryVoltage);

    // Timeout stop
    if (this.elapsedS >= MAX_TIME_S && !this.finished) {
      this.running = false;
      this.finished = true;
    }

    this.syncRoverTransform(bumpJolt * 0.008);
    this.stepParticles(dt);
  }

  private stepParticles(dt: number): void {
    // Spilled sand grains
    for (let i = 0; i < SPILL_POOL_SIZE; i++) {
      const p = this.spillPool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummyObj.position.set(0, -10, 0);
        _dummyObj.scale.set(0, 0, 0);
        _dummyObj.updateMatrix();
        this.spillMesh.setMatrixAt(i, _dummyObj.matrix);
        continue;
      }
      p.vel.y -= GRAVITY * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < -0.075) {
        p.pos.y = -0.075;
        p.vel.set(0, 0, 0);
      }
      const fade = p.life > p.maxLife - 0.3 ? (p.maxLife - p.life) / 0.3 : 1;
      const sc = p.scale * Math.max(0.05, fade);
      _dummyObj.position.copy(p.pos);
      _dummyObj.scale.set(sc, sc, sc);
      _dummyObj.updateMatrix();
      this.spillMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    this.spillMesh.instanceMatrix.needsUpdate = true;

    // Deep sand wheel dust
    for (let i = 0; i < DUST_POOL_SIZE; i++) {
      const p = this.dustPool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummyObj.position.set(0, -10, 0);
        _dummyObj.scale.set(0, 0, 0);
        _dummyObj.updateMatrix();
        this.dustMesh.setMatrixAt(i, _dummyObj.matrix);
        continue;
      }
      p.vel.y -= 1.8 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const lifeRatio = 1 - p.life / p.maxLife;
      const sc = p.scale * lifeRatio * (1.2 + (1 - lifeRatio));
      _dummyObj.position.copy(p.pos);
      _dummyObj.scale.set(sc, sc, sc);
      _dummyObj.updateMatrix();
      this.dustMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    this.dustMesh.instanceMatrix.needsUpdate = true;
  }

  private syncRoverTransform(vertJoltM: number): void {
    const round2Bump = this.roundMode === 'round2';
    const halfWB = (this.botConfig.lengthCm / 200) * 0.72;
    sampleTrack(this.s, this.d, this.seesawAngleRad, this.bridgeSagM, this.bridgeSwayRad, round2Bump, _centerSample);
    sampleTrack(this.s + halfWB, this.d, this.seesawAngleRad, this.bridgeSagM, this.bridgeSwayRad, round2Bump, _frontSample);
    sampleTrack(this.s - halfWB, this.d, this.seesawAngleRad, this.bridgeSagM, this.bridgeSwayRad, round2Bump, _rearSample);

    // Average front/rear elevation so the rover bridges rollers & seesaw hinge naturally!
    const avgY = (_frontSample.position.y + _rearSample.position.y) * 0.5;
    const analysis = analyzeBotPhysics(this.botConfig);
    const sinkM = _centerSample.surfaceType === 'sand' ? Math.min(0.026, analysis.sandSinkageCm * 0.0055) : 0;

    this.rover.root.position.set(
      _centerSample.position.x,
      avgY - sinkM + vertJoltM,
      _centerSample.position.z,
    );

    // Build rover world orientation matrix from front-to-rear tangent & track right/normal
    _tmpVec.subVectors(_frontSample.position, _rearSample.position).normalize();
    _normLocal.crossVectors(_centerSample.right, _tmpVec).normalize();
    if (_normLocal.y < 0) _normLocal.negate();

    // Right vector orthogonalized
    _gravLocal.crossVectors(_tmpVec, _normLocal).normalize();
    _matBasis.makeBasis(_tmpVec, _normLocal, _gravLocal);
    _targetQuat.setFromRotationMatrix(_matBasis);
    // In Manual mode orient by true world heading relative to track (no auto-turning on curves);
    // in Auto mode add only a subtle steering visual yaw.
    const bodyRelYaw = this.autopilot
      ? -this.steerCmd * 0.1
      : this.headingYaw - _centerSample.yawRad;
    this.steerYawQuat.setFromAxisAngle(this.steerUpAxis, bodyRelYaw);
    _targetQuat.multiply(this.steerYawQuat);
    this.rover.root.quaternion.copy(_targetQuat);

    // Local gravity & normal directions for 3D Force Vectors overlay
    _invQuat.copy(_targetQuat).invert();
    _gravLocal.copy(_gravWorld).applyQuaternion(_invQuat).normalize();
    _normLocal.set(0, 1, 0);

    this.rover.updateVisuals(
      this.wheelSpinRad,
      -this.steerCmd,
      this.sandRemainingG,
      this.sloshPitch,
      this.sloshRoll,
      this.roundMode,
      this.overlays.showVectors,
      this.lastTorqueUtilPct / 100,
      _normLocal,
      _gravLocal,
    );
  }

  private computeCameraGoal(outPos: THREE.Vector3, outTarget: THREE.Vector3): void {
    const rPos = this.rover.root.position;
    const yaw = _centerSample.yawRad;
    const fx = Math.cos(yaw);
    const fz = -Math.sin(yaw);
    const rx = Math.sin(yaw);
    const rz = Math.cos(yaw);

    switch (this.cameraPreset) {
      case 'chase': {
        // GTA-style tight low rear chase camera aligned with the rover's actual heading
        const chaseYaw = this.autopilot ? yaw : this.headingYaw;
        const cfx = Math.cos(chaseYaw);
        const cfz = -Math.sin(chaseYaw);
        const speedPull = Math.min(0.18, Math.abs(this.v) * 0.16);
        const backDist = 0.76 + speedPull;
        const pitchLift = THREE.MathUtils.clamp(-_centerSample.tangent.y * 0.28, -0.06, 0.14);
        outTarget.set(rPos.x + cfx * 0.56, rPos.y + 0.19, rPos.z + cfz * 0.56);
        outPos.set(
          rPos.x - cfx * backDist,
          rPos.y + 0.34 + pitchLift,
          rPos.z - cfz * backDist,
        );
        break;
      }
      case 'overview':
        outTarget.set(6.8, 0.2, -0.5);
        outPos.set(6.2, 6.2, 11.4);
        break;
      case 'follow':
        outTarget.set(rPos.x + fx * 0.28, rPos.y + 0.16, rPos.z + fz * 0.28);
        outPos.set(rPos.x - fx * 1.45 + rx * 0.45, rPos.y + 0.78, rPos.z - fz * 1.45 + rz * 0.45);
        break;
      case 'side':
        outTarget.set(rPos.x + fx * 0.15, rPos.y + 0.16, rPos.z + fz * 0.15);
        outPos.set(rPos.x + rx * 1.75, rPos.y + 0.34, rPos.z + rz * 1.75);
        break;
      case 'hurdle': {
        outTarget.set(rPos.x + fx * 0.65, rPos.y + 0.2, rPos.z + fz * 0.65);
        outPos.set(rPos.x + rx * 2.1 - fx * 0.9, rPos.y + 1.15, rPos.z + rz * 2.1 - fz * 0.9);
        break;
      }
      case 'front':
        outTarget.set(rPos.x, rPos.y + 0.18, rPos.z);
        outPos.set(rPos.x + fx * 1.35 + rx * 0.35, rPos.y + 0.46, rPos.z + fz * 1.35 + rz * 0.35);
        break;
      case 'topdown':
        outTarget.set(6.8, 0, -0.6);
        outPos.set(6.8, 13.8, 0.01);
        break;
    }
  }

  private snapCameraToPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
    this.computeCameraGoal(_camPosGoal, _camTargetGoal);
    this.camera.position.copy(_camPosGoal);
    this.controls.target.copy(_camTargetGoal);
    this.controls.update();
    this.cameraTransitionActive = false;
  }

  private emitTelemetry(): void {
    const seg = getSegmentAtS(this.s);
    const { scoreA, scoreB, scoreC, scoreTotal } = computeScores(
      Array.from(this.hurdlesCleared),
      Array.from(this.hurdlesTouched),
      this.elapsedS,
      this.sandRemainingG,
      this.finished,
    );

    const t: LiveTelemetry = {
      running: this.running,
      finished: this.finished,
      stalled: this.stalled,
      autopilot: this.autopilot,
      elapsedS: this.elapsedS,
      progressS: this.s,
      totalLengthS: TOTAL_TRACK_S,
      currentHurdleId: seg.id,
      currentHurdleLabel: seg.label,
      speedMs: this.v,
      pitchDeg: (Math.asin(THREE.MathUtils.clamp(_centerSample.tangent.y, -1, 1)) * 180) / Math.PI,
      rollDeg: (_centerSample.rollRad * 180) / Math.PI,
      sandRemainingG: this.sandRemainingG,
      sandSpilledG: SAND_LOAD_G - this.sandRemainingG,
      handTouches: this.handTouches,
      maxHandTouches: MAX_HAND_TOUCHES,
      wheelSlipPct: this.lastSlipPct,
      motorTorqueUtilPct: this.lastTorqueUtilPct,
      currentDrawA: this.lastCurrentA,
      powerW: this.lastPowerW,
      peakAccelG: this.peakAccelG,
      seesawAngleDeg: (this.seesawAngleRad * 180) / Math.PI,
      bridgeSagCm: this.bridgeSagM * 100,
      hurdlesCleared: Array.from(this.hurdlesCleared),
      hurdlesTouched: Array.from(this.hurdlesTouched),
      scoreA,
      scoreB,
      scoreC,
      scoreTotal,
    };
    this.callbacks.onTelemetry(t);
  }

  private scheduleNext(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;

    // Sub-stepped physics for stability across rollers & seesaw
    const scaledDt = rawDt * this.speedMult;
    const subSteps = scaledDt > 0.02 ? 3 : 2;
    const h = scaledDt / subSteps;
    for (let i = 0; i < subSteps; i++) {
      this.stepPhysics(h);
    }

    // Smooth camera tracking or transition glide
    if (
      this.cameraPreset === 'chase' ||
      this.cameraPreset === 'follow' ||
      this.cameraPreset === 'side' ||
      this.cameraPreset === 'front'
    ) {
      if (this.cameraTransitionActive || this.running) {
        this.computeCameraGoal(_camPosGoal, _camTargetGoal);
        const lambda = this.cameraPreset === 'chase' ? 7.2 : 4.8;
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camPosGoal.x, lambda, rawDt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camPosGoal.y, lambda, rawDt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camPosGoal.z, lambda, rawDt);
        this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _camTargetGoal.x, lambda * 1.5, rawDt);
        this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _camTargetGoal.y, lambda * 1.5, rawDt);
        this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _camTargetGoal.z, lambda * 1.5, rawDt);
        if (this.camera.position.distanceTo(_camPosGoal) < 0.02 && !this.running) {
          this.cameraTransitionActive = false;
        }
      }
    } else if (this.cameraTransitionActive) {
      this.computeCameraGoal(_camPosGoal, _camTargetGoal);
      const lambda = 5.5;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camPosGoal.x, lambda, rawDt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camPosGoal.y, lambda, rawDt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camPosGoal.z, lambda, rawDt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _camTargetGoal.x, lambda, rawDt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _camTargetGoal.y, lambda, rawDt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _camTargetGoal.z, lambda, rawDt);
      if (
        this.camera.position.distanceTo(_camPosGoal) < 0.025 &&
        this.controls.target.distanceTo(_camTargetGoal) < 0.025
      ) {
        this.cameraTransitionActive = false;
      }
    }

    // Dynamic FOV widening for GTA chase feel at speed
    const targetFov =
      this.cameraPreset === 'chase'
        ? 46 + Math.min(8, Math.abs(this.v) * 8)
        : 42;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, rawDt);
      this.camera.updateProjectionMatrix();
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    this.telemetryTimer += rawDt;
    if (this.telemetryTimer >= 0.09) {
      this.telemetryTimer = 0;
      this.emitTelemetry();
    }

    this.scheduleNext();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('resize', this.onResizeBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.controls.dispose();
    this.arena.dispose();
    this.rover.dispose();
    this.textures.dispose();
    this.particleGeos.forEach((g) => g.dispose());
    this.particleMats.forEach((m) => m.dispose());
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
