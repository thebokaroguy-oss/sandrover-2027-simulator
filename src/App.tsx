import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';
import { ControlDock } from './components/ControlDock';
import { SandroverEngine } from './sim/engine';
import {
  analyzeBotPhysics,
  BOT_PRESETS,
  evaluateCompliance,
  getHurdleById,
  MAX_HAND_TOUCHES,
  SAND_LOAD_G,
  TOTAL_TRACK_S,
} from './sim/specs';
import type {
  BotConfig,
  CameraPreset,
  HurdleId,
  LiveTelemetry,
  OverlayFlags,
  RoundMode,
} from './sim/types';

const STORAGE_KEY = 'sandrover_2027_saved_presets_v1';

const INITIAL_TELEMETRY: LiveTelemetry = {
  running: false,
  finished: false,
  stalled: false,
  autopilot: true,
  elapsedS: 0,
  progressS: 0.25,
  totalLengthS: TOTAL_TRACK_S,
  currentHurdleId: 'start',
  currentHurdleLabel: 'Start Pad',
  speedMs: 0,
  pitchDeg: 0,
  rollDeg: 0,
  sandRemainingG: SAND_LOAD_G,
  sandSpilledG: 0,
  handTouches: 0,
  maxHandTouches: MAX_HAND_TOUCHES,
  wheelSlipPct: 0,
  motorTorqueUtilPct: 0,
  currentDrawA: 0,
  powerW: 0,
  peakAccelG: 0,
  seesawAngleDeg: 15,
  bridgeSagCm: 0,
  hurdlesCleared: [],
  hurdlesTouched: [],
  scoreA: 0,
  scoreB: 0,
  scoreC: 25,
  scoreTotal: 25,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SandroverEngine | null>(null);

  const [botConfig, setBotConfig] = useState<BotConfig>(BOT_PRESETS[0]);
  const [savedPresets, setSavedPresets] = useState<BotConfig[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as BotConfig[]) : [];
    } catch {
      return [];
    }
  });
  const [telemetry, setTelemetry] = useState<LiveTelemetry>(INITIAL_TELEMETRY);
  const [roundMode, setRoundMode] = useState<RoundMode>('round2');
  const [speedMult, setSpeedMult] = useState<number>(1);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [overlays, setOverlays] = useState<OverlayFlags>({
    showDimensions: true,
    showVectors: false,
    showSlopeArcs: true,
  });
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const compliance = useMemo(() => evaluateCompliance(botConfig), [botConfig]);
  const physics = useMemo(() => analyzeBotPhysics(botConfig), [botConfig]);
  const currentHurdle = useMemo(
    () => getHurdleById(telemetry.currentHurdleId),
    [telemetry.currentHurdleId],
  );

  // Mount Three.js engine once inside isolated container ref
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new SandroverEngine(el, BOT_PRESETS[0], {
      onTelemetry: (t) => setTelemetry(t),
      onWebglError: (msg) => setWebglError(msg),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Keyboard shortcuts: 'H' toggles dock, 'R' resets run, 'C' toggles GTA chase camera
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'r' || e.key === 'R') {
        engineRef.current?.resetRun(false);
      } else if (e.key === 'c' || e.key === 'C') {
        setCameraPreset((prev) => {
          const next: CameraPreset = prev === 'chase' ? 'overview' : 'chase';
          engineRef.current?.setCameraPreset(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleToggleRun = useCallback(() => {
    engineRef.current?.setRunning(!telemetry.running);
  }, [telemetry.running]);

  const handleReset = useCallback(() => {
    engineRef.current?.resetRun(false);
  }, []);

  const handleHandTouch = useCallback(() => {
    engineRef.current?.triggerHandTouch();
  }, []);

  const handleSetAutopilot = useCallback((auto: boolean) => {
    engineRef.current?.setAutopilot(auto);
  }, []);

  const handleSetSpeedMult = useCallback((m: number) => {
    setSpeedMult(m);
    engineRef.current?.setSpeedMult(m);
  }, []);

  const handleSetRoundMode = useCallback((m: RoundMode) => {
    setRoundMode(m);
    engineRef.current?.setRoundMode(m);
  }, []);

  const handleJumpToHurdle = useCallback((id: HurdleId) => {
    engineRef.current?.jumpToHurdle(id);
  }, []);

  const handleSetCameraPreset = useCallback((p: CameraPreset) => {
    setCameraPreset(p);
    engineRef.current?.setCameraPreset(p);
  }, []);

  const handleSetOverlays = useCallback((o: OverlayFlags) => {
    setOverlays(o);
    engineRef.current?.setOverlays(o);
  }, []);

  const handleUpdateBotConfig = useCallback((cfg: BotConfig) => {
    setBotConfig(cfg);
    engineRef.current?.updateBotConfig(cfg);
  }, []);

  const handleSavePreset = useCallback(
    (cfg: BotConfig) => {
      const nextId = `custom_${Date.now()}`;
      const label = `Custom ${savedPresets.length + 1} (${cfg.driveLayout.toUpperCase()})`;
      const copy: BotConfig = { ...cfg, id: nextId, name: label };
      const updated = [...savedPresets.slice(-3), copy];
      setSavedPresets(updated);
      setBotConfig(copy);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage quota errors
      }
    },
    [savedPresets],
  );

  const handleManualInput = useCallback(
    (input: Partial<{ throttle: number; steer: number; brake: boolean }>) => {
      engineRef.current?.setManualInput(input);
    },
    [],
  );

  const progressPct = Math.min(100, (telemetry.progressS / telemetry.totalLengthS) * 100);
  const sandPct = Math.max(0, (telemetry.sandRemainingG / SAND_LOAD_G) * 100);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#d9dfe6]">
      {/* Dedicated WebGL Mount Container (never re-rendered by HUD state changes) */}
      <div ref={mountRef} className="w-full h-full" />

      {/* WebGL Error Fallback */}
      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#d9dfe6] p-6">
          <div className="max-w-md bg-[#11171f] text-slate-100 p-6 rounded-md border border-white/15">
            <h1 className="font-display text-2xl font-bold tracking-tight mb-2">
              3D Viewport Unavailable
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">{webglError}</p>
          </div>
        </div>
      )}

      {/* Top-Left Minimal Brand & Live Run Summary */}
      <div className="fixed top-4 left-4 z-10 pointer-events-none flex flex-col gap-1.5 max-w-[min(430px,90vw)]">
        <div className="bg-[#11171f]/90 border border-white/15 rounded-md px-3.5 py-2.5 text-slate-100 shadow-lg">
          <div className="flex items-baseline justify-between gap-4">
            <h1 className="font-display text-2xl font-bold leading-none tracking-tight text-white">
              Sandrover 2027
            </h1>
            <span className="text-[11px] font-mono-num text-slate-400">
              {roundMode === 'round1' ? 'R1 Closed Lid' : 'R2 Open Lid'}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-300 flex items-center gap-2 flex-wrap">
            <span>{currentHurdle.label}</span>
            {currentHurdle.slopeDeg > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">{currentHurdle.slopeDeg}° slope</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              {telemetry.progressS.toFixed(1)} / {telemetry.totalLengthS.toFixed(1)} m
            </span>
          </div>
          {/* Compact progress hairline */}
          <div className="mt-2 h-1 w-full bg-white/12 rounded-sm overflow-hidden">
            <div
              className="h-full bg-[#e05a1a] transition-all duration-100"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Stall / Finish alert notice (only when triggered) */}
        {(telemetry.stalled || telemetry.finished) && (
          <div
            className={`px-3.5 py-2 rounded-md border text-xs font-medium shadow-md ${
              telemetry.finished
                ? 'bg-[#0f2419]/92 border-emerald-400/35 text-emerald-100'
                : 'bg-[#2a1512]/92 border-red-400/40 text-red-100'
            }`}
          >
            {telemetry.finished
              ? `Finish reached in ${telemetry.elapsedS.toFixed(1)} s · Sand retained: ${telemetry.sandRemainingG.toFixed(0)} g · Score: ${telemetry.scoreTotal.toFixed(1)}`
              : `Stalled on ${currentHurdle.shortLabel} — increase motor torque or use Hand Touch`}
          </div>
        )}
      </div>

      {/* Top-Right Compact Telemetry Readout */}
      <div className="fixed top-4 right-4 z-10 pointer-events-none hidden sm:flex items-center gap-4 bg-[#11171f]/90 border border-white/15 rounded-md px-4 py-2 text-slate-100 shadow-lg font-mono-num">
        <div>
          <div className="text-[10px] text-slate-400 font-sans">Time</div>
          <div className="text-sm font-semibold leading-tight">
            {telemetry.elapsedS.toFixed(1)} s
          </div>
        </div>
        <div className="w-px h-6 bg-white/15" />
        <div>
          <div className="text-[10px] text-slate-400 font-sans">Speed</div>
          <div className="text-sm font-semibold leading-tight">
            {telemetry.speedMs.toFixed(2)} m/s
          </div>
        </div>
        <div className="w-px h-6 bg-white/15" />
        <div>
          <div className="text-[10px] text-slate-400 font-sans">Sand Left</div>
          <div
            className={`text-sm font-semibold leading-tight ${
              sandPct < 75 ? 'text-amber-300' : 'text-white'
            }`}
          >
            {telemetry.sandRemainingG.toFixed(0)} g
          </div>
        </div>
        <div className="w-px h-6 bg-white/15" />
        <div>
          <div className="text-[10px] text-slate-400 font-sans">Score</div>
          <div className="text-sm font-semibold leading-tight text-[#f97316]">
            {telemetry.scoreTotal.toFixed(1)}
          </div>
        </div>
      </div>

      {/* Collapsible Bottom Control Dock */}
      <ControlDock
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((c) => !c)}
        telemetry={telemetry}
        botConfig={botConfig}
        savedPresets={savedPresets}
        roundMode={roundMode}
        speedMult={speedMult}
        cameraPreset={cameraPreset}
        overlays={overlays}
        compliance={compliance}
        physics={physics}
        onToggleRun={handleToggleRun}
        onReset={handleReset}
        onHandTouch={handleHandTouch}
        onSetAutopilot={handleSetAutopilot}
        onSetSpeedMult={handleSetSpeedMult}
        onSetRoundMode={handleSetRoundMode}
        onJumpToHurdle={handleJumpToHurdle}
        onSetCameraPreset={handleSetCameraPreset}
        onSetOverlays={handleSetOverlays}
        onUpdateBotConfig={handleUpdateBotConfig}
        onSavePreset={handleSavePreset}
        onManualInput={handleManualInput}
      />

      {/* Compact Floating Left/Right & Drive Pads when dock is collapsed */}
      {dockCollapsed && (
        <>
          <div className="fixed bottom-5 left-5 z-20 flex items-center gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                handleManualInput({ steer: -1 });
              }}
              onPointerUp={() => handleManualInput({ steer: 0 })}
              onPointerCancel={() => handleManualInput({ steer: 0 })}
              onLostPointerCapture={() => handleManualInput({ steer: 0 })}
              className="w-12 h-12 flex items-center justify-center bg-[#11171f]/90 hover:bg-[#1e2936] active:bg-[#e05a1a] text-white border border-white/18 rounded-md shadow-lg cursor-pointer touch-none select-none"
              aria-label="Steer Left"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                handleManualInput({ steer: 1 });
              }}
              onPointerUp={() => handleManualInput({ steer: 0 })}
              onPointerCancel={() => handleManualInput({ steer: 0 })}
              onLostPointerCapture={() => handleManualInput({ steer: 0 })}
              className="w-12 h-12 flex items-center justify-center bg-[#11171f]/90 hover:bg-[#1e2936] active:bg-[#e05a1a] text-white border border-white/18 rounded-md shadow-lg cursor-pointer touch-none select-none"
              aria-label="Steer Right"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>

          <div className="fixed bottom-5 right-5 z-20 flex flex-col items-center gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                handleManualInput({ throttle: 1, brake: false });
              }}
              onPointerUp={() => handleManualInput({ throttle: 0 })}
              onPointerCancel={() => handleManualInput({ throttle: 0 })}
              onLostPointerCapture={() => handleManualInput({ throttle: 0 })}
              className="w-12 h-12 flex items-center justify-center bg-[#11171f]/90 hover:bg-[#1e2936] active:bg-[#e05a1a] text-white border border-white/18 rounded-md shadow-lg cursor-pointer touch-none select-none"
              aria-label="Drive Forward"
            >
              <ArrowUp className="w-5 h-5" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                handleManualInput({ throttle: -0.8, brake: false });
              }}
              onPointerUp={() => handleManualInput({ throttle: 0 })}
              onPointerCancel={() => handleManualInput({ throttle: 0 })}
              onLostPointerCapture={() => handleManualInput({ throttle: 0 })}
              className="w-12 h-12 flex items-center justify-center bg-[#11171f]/90 hover:bg-[#1e2936] active:bg-[#e05a1a] text-white border border-white/18 rounded-md shadow-lg cursor-pointer touch-none select-none"
              aria-label="Drive Reverse"
            >
              <ArrowDown className="w-5 h-5" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
