import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Hand,
  Octagon,
  Pause,
  Play,
  RotateCcw,
  Save,
  Video,
} from 'lucide-react';
import {
  BOT_PRESETS,
  MATERIAL_PROPS,
  OBSTACLE_BONUS_SUM,
  OFFICIAL_HURDLES,
  SAND_LOAD_G,
  TIRE_PROPS,
} from '../sim/specs';
import type {
  BotConfig,
  CameraPreset,
  ChassisMaterial,
  ComplianceReport,
  DriveLayout,
  HurdleId,
  LiveTelemetry,
  OverlayFlags,
  PhysicsAnalysis,
  RoundMode,
  TireCompound,
} from '../sim/types';

type DockTab = 'drive' | 'camera' | 'designer' | 'physics' | 'rules';

interface ControlDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  telemetry: LiveTelemetry;
  botConfig: BotConfig;
  savedPresets: BotConfig[];
  roundMode: RoundMode;
  speedMult: number;
  cameraPreset: CameraPreset;
  overlays: OverlayFlags;
  compliance: ComplianceReport;
  physics: PhysicsAnalysis;
  onToggleRun: () => void;
  onReset: () => void;
  onHandTouch: () => void;
  onSetAutopilot: (auto: boolean) => void;
  onSetSpeedMult: (m: number) => void;
  onSetRoundMode: (m: RoundMode) => void;
  onJumpToHurdle: (id: HurdleId) => void;
  onSetCameraPreset: (p: CameraPreset) => void;
  onSetOverlays: (o: OverlayFlags) => void;
  onUpdateBotConfig: (cfg: BotConfig) => void;
  onSavePreset: (cfg: BotConfig) => void;
  onManualInput: (input: Partial<{ throttle: number; steer: number; brake: boolean }>) => void;
}

const CAMERA_OPTIONS: { id: CameraPreset; label: string }[] = [
  { id: 'overview', label: 'Arena Overview' },
  { id: 'chase', label: 'GTA Chase' },
  { id: 'follow', label: 'Follow Rover' },
  { id: 'side', label: 'Side Profile' },
  { id: 'hurdle', label: 'Hurdle Close-Up' },
  { id: 'front', label: 'Front Chase' },
  { id: 'topdown', label: 'Top Blueprint' },
];

export const ControlDock: React.FC<ControlDockProps> = ({
  collapsed,
  onToggleCollapse,
  telemetry,
  botConfig,
  savedPresets,
  roundMode,
  speedMult,
  cameraPreset,
  overlays,
  compliance,
  physics,
  onToggleRun,
  onReset,
  onHandTouch,
  onSetAutopilot,
  onSetSpeedMult,
  onSetRoundMode,
  onJumpToHurdle,
  onSetCameraPreset,
  onSetOverlays,
  onUpdateBotConfig,
  onSavePreset,
  onManualInput,
}) => {
  const [activeTab, setActiveTab] = useState<DockTab>('drive');

  const updateField = <K extends keyof BotConfig>(key: K, value: BotConfig[K]) => {
    onUpdateBotConfig({ ...botConfig, [key]: value });
  };

  const tabs: { id: DockTab; label: string }[] = [
    { id: 'drive', label: 'Drive & Hurdles' },
    { id: 'camera', label: 'Camera & Overlays' },
    { id: 'designer', label: 'Bot Designer' },
    { id: 'physics', label: 'Physics & Telemetry' },
    { id: 'rules', label: 'PDF Rules & Score' },
  ];

  const allPresets = [...BOT_PRESETS, ...savedPresets];

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(1000px,95vw)] flex flex-col items-center pointer-events-none">
      {/* Collapse / Expand toggle handle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        className="pointer-events-auto mb-1.5 flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-100 bg-[#131b24]/92 border border-white/15 rounded-t-md rounded-b-sm hover:bg-[#1e2936] transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        <span>{collapsed ? 'Show Controls (H)' : 'Hide Controls (H)'}</span>
      </button>

      {/* Main collapsible dock */}
      <div
        className={`pointer-events-auto w-full bg-[#11171f]/94 border border-white/15 rounded-md shadow-2xl text-slate-100 transition-transform duration-200 ease-out origin-bottom ${
          collapsed ? 'translate-y-[120%] opacity-0 pointer-events-none h-0 overflow-hidden' : 'translate-y-0 opacity-100'
        }`}
      >
        {/* Tab Bar + Quick Status Summary */}
        <div className="flex items-center justify-between gap-4 px-3 border-b border-white/10 overflow-x-auto">
          <div className="flex items-center gap-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                  activeTab === tab.id
                    ? 'border-[#e05a1a] text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-400 font-mono-num whitespace-nowrap shrink-0">
            <span>{compliance.allPass ? 'Specs: Pass' : 'Specs: Check Limits'}</span>
            <span aria-hidden="true">·</span>
            <span>{botConfig.driveLayout.toUpperCase()}</span>
            <span aria-hidden="true">·</span>
            <span>{compliance.totalBotMassKg.toFixed(2)} kg</span>
          </div>
        </div>

        {/* Panel Body */}
        <div className="p-3.5 max-h-[34vh] overflow-y-auto dock-scroll">
          {/* TAB 1: DRIVE & HURDLES */}
          {activeTab === 'drive' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleRun}
                    className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#e05a1a] hover:bg-[#c94d12] rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {telemetry.running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>
                      {telemetry.finished
                        ? 'Run Again'
                        : telemetry.running
                          ? 'Pause'
                          : 'Start Simulation'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onReset}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-white/8 hover:bg-white/14 border border-white/10 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>

                  <button
                    type="button"
                    onClick={onHandTouch}
                    disabled={telemetry.handTouches >= telemetry.maxHandTouches}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/25 rounded-sm transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                    title="Reposition rover onto track center (+1 hand touch)"
                  >
                    <Hand className="w-3.5 h-3.5" />
                    <span className="font-mono-num">
                      Hand Touch ({telemetry.handTouches}/{telemetry.maxHandTouches})
                    </span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Auto vs Manual */}
                  <div className="flex items-center bg-black/30 p-0.5 rounded-sm border border-white/10">
                    <button
                      type="button"
                      onClick={() => onSetAutopilot(true)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                        telemetry.autopilot ? 'bg-white/16 text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Auto-Pilot
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetAutopilot(false)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                        !telemetry.autopilot ? 'bg-white/16 text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Manual (WASD)
                    </button>
                  </div>

                  {/* Quick GTA Chase Cam Toggle */}
                  <button
                    type="button"
                    onClick={() =>
                      onSetCameraPreset(cameraPreset === 'chase' ? 'overview' : 'chase')
                    }
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-sm border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      cameraPreset === 'chase'
                        ? 'bg-[#e05a1a] border-[#e05a1a] text-white'
                        : 'bg-white/8 border-white/12 text-slate-200 hover:bg-white/14'
                    }`}
                    title="Toggle close rear GTA-style chase camera (C)"
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>GTA Cam</span>
                  </button>

                  {/* Round Mode */}
                  <div className="flex items-center bg-black/30 p-0.5 rounded-sm border border-white/10">
                    <button
                      type="button"
                      onClick={() => onSetRoundMode('round1')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                        roundMode === 'round1' ? 'bg-white/16 text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Round 1 (Lid Closed)
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetRoundMode('round2')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                        roundMode === 'round2' ? 'bg-[#e05a1a] text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Round 2 (Open Lid)
                    </button>
                  </div>

                  {/* Time Speed */}
                  <div className="flex items-center bg-black/30 p-0.5 rounded-sm border border-white/10 font-mono-num">
                    {[0.5, 1, 2].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onSetSpeedMult(m)}
                        className={`px-2 py-1 text-xs rounded-sm cursor-pointer whitespace-nowrap ${
                          speedMult === m ? 'bg-white/16 text-white' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {m}×
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Manual Steering & Throttle Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-white/10">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 mr-1 whitespace-nowrap shrink-0">
                    Steer:
                  </span>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      onManualInput({ steer: -1 });
                    }}
                    onPointerUp={() => onManualInput({ steer: 0 })}
                    onPointerCancel={() => onManualInput({ steer: 0 })}
                    onLostPointerCapture={() => onManualInput({ steer: 0 })}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-100 bg-white/8 hover:bg-white/16 active:bg-[#e05a1a] border border-white/14 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 touch-none select-none"
                    aria-label="Steer Left"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Left</span>
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      onManualInput({ steer: 1 });
                    }}
                    onPointerUp={() => onManualInput({ steer: 0 })}
                    onPointerCancel={() => onManualInput({ steer: 0 })}
                    onLostPointerCapture={() => onManualInput({ steer: 0 })}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-100 bg-white/8 hover:bg-white/16 active:bg-[#e05a1a] border border-white/14 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 touch-none select-none"
                    aria-label="Steer Right"
                  >
                    <span>Right</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 mr-1 whitespace-nowrap shrink-0">
                    Drive:
                  </span>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      onManualInput({ throttle: 1, brake: false });
                    }}
                    onPointerUp={() => onManualInput({ throttle: 0 })}
                    onPointerCancel={() => onManualInput({ throttle: 0 })}
                    onLostPointerCapture={() => onManualInput({ throttle: 0 })}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-100 bg-white/8 hover:bg-white/16 active:bg-[#e05a1a] border border-white/14 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 touch-none select-none"
                    aria-label="Forward"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                    <span>Forward</span>
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      onManualInput({ throttle: -0.8, brake: false });
                    }}
                    onPointerUp={() => onManualInput({ throttle: 0 })}
                    onPointerCancel={() => onManualInput({ throttle: 0 })}
                    onLostPointerCapture={() => onManualInput({ throttle: 0 })}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-100 bg-white/8 hover:bg-white/16 active:bg-[#e05a1a] border border-white/14 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 touch-none select-none"
                    aria-label="Reverse"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                    <span>Reverse</span>
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      onManualInput({ brake: true, throttle: 0 });
                    }}
                    onPointerUp={() => onManualInput({ brake: false })}
                    onPointerCancel={() => onManualInput({ brake: false })}
                    onLostPointerCapture={() => onManualInput({ brake: false })}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-200 bg-red-500/15 hover:bg-red-500/25 active:bg-red-600 border border-red-400/30 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 touch-none select-none"
                    aria-label="Brake"
                  >
                    <Octagon className="w-3.5 h-3.5" />
                    <span>Brake</span>
                  </button>
                </div>
              </div>

              {/* Jump straight to any hurdle */}
              <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-white/10">
                <span className="text-[11px] text-slate-400 mr-1 whitespace-nowrap shrink-0">
                  Inspect Hurdle:
                </span>
                <button
                  type="button"
                  onClick={() => onJumpToHurdle('start')}
                  className={`px-2.5 py-1 text-xs rounded-sm border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    telemetry.currentHurdleId === 'start'
                      ? 'bg-white/15 border-white/30 text-white'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  Start
                </button>
                {OFFICIAL_HURDLES.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => onJumpToHurdle(h.id)}
                    className={`px-2.5 py-1 text-xs rounded-sm border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      telemetry.currentHurdleId === h.id
                        ? 'bg-[#e05a1a]/25 border-[#e05a1a] text-white'
                        : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {h.index}. {h.shortLabel}
                    {h.slopeDeg > 0 ? ` (${h.slopeDeg}°)` : ''}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onJumpToHurdle('finish')}
                  className={`px-2.5 py-1 text-xs rounded-sm border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    telemetry.currentHurdleId === 'finish'
                      ? 'bg-white/15 border-white/30 text-white'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  Finish
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: CAMERA & OVERLAYS */}
          {activeTab === 'camera' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {CAMERA_OPTIONS.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => onSetCameraPreset(cam.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      cameraPreset === cam.id
                        ? 'bg-[#e05a1a] border-[#e05a1a] text-white'
                        : 'bg-white/6 border-white/10 text-slate-300 hover:bg-white/12'
                    }`}
                  >
                    {cam.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-200">
                <label className="flex items-center gap-2 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={overlays.showDimensions}
                    onChange={(e) =>
                      onSetOverlays({ ...overlays, showDimensions: e.target.checked })
                    }
                    className="accent-[#e05a1a]"
                  />
                  <span>Hurdle Placards</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={overlays.showSlopeArcs}
                    onChange={(e) =>
                      onSetOverlays({ ...overlays, showSlopeArcs: e.target.checked })
                    }
                    className="accent-[#e05a1a]"
                  />
                  <span>Slope Arcs (15° / 25°)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={overlays.showVectors}
                    onChange={(e) =>
                      onSetOverlays({ ...overlays, showVectors: e.target.checked })
                    }
                    className="accent-[#e05a1a]"
                  />
                  <span>CG &amp; Force Vectors</span>
                </label>
              </div>
            </div>
          )}

          {/* TAB 3: BOT DESIGNER */}
          {activeTab === 'designer' && (
            <div className="flex flex-col gap-3">
              {/* Presets row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 mr-1">Preset:</span>
                  {allPresets.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onUpdateBotConfig({ ...p })}
                      className={`px-2.5 py-1 text-xs rounded-sm border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        botConfig.id === p.id
                          ? 'bg-white/16 border-white/35 text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onSavePreset(botConfig)}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 bg-white/8 hover:bg-white/14 border border-white/12 rounded-sm cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Config</span>
                </button>
              </div>

              {/* Structural selectors */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="text-slate-400 mb-1">Drivetrain Layout</div>
                  <div className="flex gap-1 bg-black/30 p-0.5 rounded-sm border border-white/10">
                    {(['4wd', '6wd'] as DriveLayout[]).map((dl) => (
                      <button
                        key={dl}
                        type="button"
                        onClick={() => updateField('driveLayout', dl)}
                        className={`flex-1 py-1 rounded-sm cursor-pointer whitespace-nowrap ${
                          botConfig.driveLayout === dl
                            ? 'bg-[#e05a1a] text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {dl === '4wd' ? '4WD Standard' : '6WD Rocker-Bogie'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 mb-1">Chassis Material (PDF: Ply / PVC)</div>
                  <div className="flex gap-1 bg-black/30 p-0.5 rounded-sm border border-white/10">
                    {(['plywood', 'pvc', 'composite'] as ChassisMaterial[]).map((mat) => (
                      <button
                        key={mat}
                        type="button"
                        onClick={() => updateField('chassisMaterial', mat)}
                        className={`flex-1 py-1 rounded-sm cursor-pointer whitespace-nowrap ${
                          botConfig.chassisMaterial === mat
                            ? 'bg-white/18 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {MATERIAL_PROPS[mat].label.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 mb-1">Tire Compound</div>
                  <div className="flex gap-1 bg-black/30 p-0.5 rounded-sm border border-white/10">
                    {(['rubber', 'knobby', 'silicone'] as TireCompound[]).map((tc) => (
                      <button
                        key={tc}
                        type="button"
                        onClick={() => updateField('tireCompound', tc)}
                        className={`flex-1 py-1 rounded-sm cursor-pointer whitespace-nowrap ${
                          botConfig.tireCompound === tc
                            ? 'bg-white/18 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {TIRE_PROPS[tc].label.split(' ')[1] ?? TIRE_PROPS[tc].label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Parameter sliders */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-x-5 gap-y-2.5 text-xs pt-1">
                <SliderField
                  label="Length (max 40)"
                  value={botConfig.lengthCm}
                  unit="cm"
                  min={22}
                  max={44}
                  step={1}
                  warn={botConfig.lengthCm > 40}
                  onChange={(v) => updateField('lengthCm', v)}
                />
                <SliderField
                  label="Breadth (max 30)"
                  value={botConfig.widthCm}
                  unit="cm"
                  min={18}
                  max={34}
                  step={0.5}
                  warn={botConfig.widthCm > 30}
                  onChange={(v) => updateField('widthCm', v)}
                />
                <SliderField
                  label="Height (max 30)"
                  value={botConfig.heightCm}
                  unit="cm"
                  min={14}
                  max={34}
                  step={0.5}
                  warn={botConfig.heightCm > 30}
                  onChange={(v) => updateField('heightCm', v)}
                />
                <SliderField
                  label="Wheel Diameter"
                  value={botConfig.wheelDiameterCm}
                  unit="cm"
                  min={6}
                  max={14}
                  step={0.5}
                  warn={botConfig.wheelDiameterCm < 8.5}
                  onChange={(v) => updateField('wheelDiameterCm', v)}
                />
                <SliderField
                  label="Wheel Width"
                  value={botConfig.wheelWidthCm}
                  unit="cm"
                  min={2}
                  max={6.5}
                  step={0.2}
                  onChange={(v) => updateField('wheelWidthCm', v)}
                />
                <SliderField
                  label="Ground Clearance"
                  value={botConfig.groundClearanceCm}
                  unit="cm"
                  min={2.5}
                  max={9}
                  step={0.5}
                  onChange={(v) => updateField('groundClearanceCm', v)}
                />
                <SliderField
                  label="Motor Stall Torque"
                  value={botConfig.motorTorqueKgCm}
                  unit="kg·cm"
                  min={1.5}
                  max={12}
                  step={0.5}
                  warn={botConfig.motorTorqueKgCm < physics.reqTorque25DegKgCm}
                  onChange={(v) => updateField('motorTorqueKgCm', v)}
                />
                <SliderField
                  label="Motor RPM"
                  value={botConfig.motorRpm}
                  unit="rpm"
                  min={80}
                  max={550}
                  step={10}
                  onChange={(v) => updateField('motorRpm', v)}
                />
                <SliderField
                  label="Battery Voltage (≤24)"
                  value={botConfig.batteryVoltage}
                  unit="V"
                  min={7.4}
                  max={28}
                  step={0.6}
                  warn={botConfig.batteryVoltage > 24}
                  onChange={(v) => updateField('batteryVoltage', Math.round(v))}
                />
                <SliderField
                  label="Suspension Stiffness"
                  value={botConfig.suspensionStiffness}
                  unit=""
                  min={0.3}
                  max={1.0}
                  step={0.05}
                  onChange={(v) => updateField('suspensionStiffness', v)}
                />
                <SliderField
                  label="Box Wood (min 3)"
                  value={botConfig.boxWallMm}
                  unit="mm"
                  min={2}
                  max={8}
                  step={0.5}
                  warn={botConfig.boxWallMm < 3}
                  onChange={(v) => updateField('boxWallMm', v)}
                />
                <SliderField
                  label="Electronics / Misc"
                  value={botConfig.extraMassG}
                  unit="g"
                  min={0}
                  max={900}
                  step={20}
                  warn={compliance.totalBotMassKg > 2.0}
                  onChange={(v) => updateField('extraMassG', v)}
                />
              </div>
            </div>
          )}

          {/* TAB 4: PHYSICS & TELEMETRY */}
          {activeTab === 'physics' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="flex flex-col gap-1.5 pr-3 md:border-r border-white/10">
                <div className="font-semibold text-white mb-0.5">Slope &amp; Torque Demand</div>
                <MetricRow
                  label="Req. Torque / Motor @ 15°"
                  value={`${physics.reqTorque15DegKgCm.toFixed(1)} kg·cm`}
                  ok={botConfig.motorTorqueKgCm >= physics.reqTorque15DegKgCm}
                />
                <MetricRow
                  label="Req. Torque / Motor @ 25°"
                  value={`${physics.reqTorque25DegKgCm.toFixed(1)} kg·cm`}
                  ok={botConfig.motorTorqueKgCm >= physics.reqTorque25DegKgCm}
                />
                <MetricRow
                  label="Configured Stall Torque"
                  value={`${botConfig.motorTorqueKgCm.toFixed(1)} kg·cm`}
                />
                <MetricRow
                  label="Max Climbable Grade"
                  value={`${physics.maxClimbGradeDeg.toFixed(1)}°`}
                  ok={physics.maxClimbGradeDeg >= 25}
                />
                <MetricRow
                  label="Max Free Speed"
                  value={`${physics.maxFreeSpeedMs.toFixed(2)} m/s`}
                />
              </div>

              <div className="flex flex-col gap-1.5 pr-3 md:border-r border-white/10">
                <div className="font-semibold text-white mb-0.5">Terrain &amp; Stability</div>
                <MetricRow
                  label="Deep Sand Sinkage"
                  value={`${physics.sandSinkageCm.toFixed(1)} cm`}
                  ok={physics.sandSinkageCm < 3.0}
                />
                <MetricRow
                  label="Sand Rolling Resist. (Crr)"
                  value={physics.sandRollingResistRatio.toFixed(2)}
                />
                <MetricRow
                  label="Roller Gap / Bridge Angle"
                  value={`${physics.rollerGapCm.toFixed(1)} cm · ${physics.rollerBridgeAngleDeg.toFixed(0)}°`}
                  ok={physics.rollerClearPass}
                />
                <MetricRow
                  label="CG Height (Loaded)"
                  value={`${physics.cgHeightCm.toFixed(1)} cm`}
                />
                <MetricRow
                  label="Tip Angle (Pitch / Roll)"
                  value={`${physics.staticTipPitchDeg.toFixed(0)}° / ${physics.staticTipRollDeg.toFixed(0)}°`}
                  ok={physics.staticTipPitchDeg >= 30 && physics.staticTipRollDeg >= 25}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="font-semibold text-white mb-0.5">Live Run Telemetry</div>
                <MetricRow
                  label="Pitch / Roll Angle"
                  value={`${telemetry.pitchDeg.toFixed(1)}° / ${telemetry.rollDeg.toFixed(1)}°`}
                />
                <MetricRow
                  label="Wheel Slip / Torque Load"
                  value={`${telemetry.wheelSlipPct.toFixed(0)}% / ${telemetry.motorTorqueUtilPct.toFixed(0)}%`}
                />
                <MetricRow
                  label="Current / Power Draw"
                  value={`${telemetry.currentDrawA.toFixed(2)} A · ${telemetry.powerW.toFixed(1)} W`}
                />
                <MetricRow
                  label="See-Saw Angle / Bridge Sag"
                  value={`${telemetry.seesawAngleDeg.toFixed(1)}° / ${telemetry.bridgeSagCm.toFixed(1)} cm`}
                />
                <MetricRow
                  label="Peak Shock / Spilled Sand"
                  value={`${telemetry.peakAccelG.toFixed(2)} g · ${telemetry.sandSpilledG.toFixed(0)} g`}
                />
              </div>
            </div>
          )}

          {/* TAB 5: PDF RULES & SCORE */}
          {activeTab === 'rules' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {/* Compliance checklist */}
              <div className="flex flex-col gap-1.5 pr-3 md:border-r border-white/10">
                <div className="font-semibold text-white mb-0.5">
                  Kshitij 2027 Rule Compliance
                </div>
                {compliance.checks.map((chk) => (
                  <div
                    key={chk.label}
                    className="flex items-center justify-between gap-2 py-0.5 border-b border-white/5 font-mono-num"
                  >
                    <span className="text-slate-300 font-sans">{chk.label}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-slate-200">{chk.measured}</span>
                      <span className="text-slate-500">({chk.limit})</span>
                      <span
                        className={`font-semibold w-9 text-right ${
                          chk.pass ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {chk.pass ? 'PASS' : 'FAIL'}
                      </span>
                    </div>
                  </div>
                ))}
                <div className="text-[11px] text-slate-400 mt-1 leading-snug">
                  Wireless self-powered only. Max 5 hand touches allowed. Round 1 uses a closed lid
                  on the 500 g sand box; Round 2 uses an open lid plus on-spot obstacles.
                </div>
              </div>

              {/* Scoring Formula & Hurdle Table */}
              <div className="flex flex-col gap-2">
                <div className="font-semibold text-white">Live Judging Score Breakdown</div>
                <div className="grid grid-cols-4 gap-2 font-mono-num bg-black/25 p-2 rounded-sm border border-white/10">
                  <div>
                    <div className="text-[10px] text-slate-400 font-sans">A (Hurdles)</div>
                    <div className="text-sm font-semibold text-white">
                      {telemetry.scoreA.toFixed(0)}/{OBSTACLE_BONUS_SUM}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400 font-sans">B (Time)</div>
                    <div className="text-sm font-semibold text-white">
                      {telemetry.scoreB.toFixed(1)}/25
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400 font-sans">C (Sand)</div>
                    <div className="text-sm font-semibold text-white">
                      {telemetry.scoreC.toFixed(1)}/25
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400 font-sans">A + B + C</div>
                    <div className="text-sm font-semibold text-[#f97316]">
                      {telemetry.scoreTotal.toFixed(1)}
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-400 leading-snug space-y-0.5 font-mono-num">
                  <div>B = ((300 − t) / 300) × 25 · C = (Wt_rem / {SAND_LOAD_G}) × 25</div>
                  <div className="font-sans text-slate-500">
                    Note from PDF: named bonuses sum to {OBSTACLE_BONUS_SUM} pts (6+6+4+6+4), while
                    the rulebook states &ldquo;Total – 50 points&rdquo; across 10 arena parts and
                    references a 360 s cutoff note for B.
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface SliderFieldProps {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
  warn?: boolean;
  onChange: (val: number) => void;
}

const SliderField: React.FC<SliderFieldProps> = ({
  label,
  value,
  unit,
  min,
  max,
  step,
  warn,
  onChange,
}) => (
  <label className="flex flex-col gap-1">
    <div className="flex items-center justify-between gap-2">
      <span className={warn ? 'text-red-400 font-medium' : 'text-slate-300'}>{label}</span>
      <span
        className={`font-mono-num text-[11px] ${warn ? 'text-red-300 font-semibold' : 'text-white'}`}
      >
        {Number.isInteger(step) ? value.toFixed(0) : value.toFixed(1)}
        {unit ? ` ${unit}` : ''}
      </span>
    </div>
    <input
      type="range"
      className="eng-slider"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
    />
  </label>
);

const MetricRow: React.FC<{ label: string; value: string; ok?: boolean }> = ({
  label,
  value,
  ok,
}) => (
  <div className="flex items-center justify-between gap-2 py-0.5 border-b border-white/5">
    <span className="text-slate-400">{label}</span>
    <span
      className={`font-mono-num font-medium ${
        ok === undefined ? 'text-white' : ok ? 'text-emerald-400' : 'text-amber-300'
      }`}
    >
      {value}
    </span>
  </div>
);
