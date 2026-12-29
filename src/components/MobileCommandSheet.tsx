import {
  Activity,
  Bug,
  Calendar,
  Camera,
  Cloud,
  Compass,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Focus,
  FolderSearch,
  GraduationCap,
  Hand,
  Languages,
  Loader2,
  Mail,
  Mic,
  MicOff,
  MonitorUp,
  Newspaper,
  Palette,
  Power,
  PowerOff,
  Radar,
  Radio,
  ScanSearch,
  ScanText,
  SwitchCamera,
  Wifi,
  Workflow,
  X,
} from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";
import {
  THEMES,
  type CameraFacingMode,
  type HudMode,
  type ThemeId,
  type WatchdogConfig,
} from "../types/assistant";

interface MobileCommandSheetProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeId;
  hudMode: HudMode;
  connected: boolean;
  connecting: boolean;
  isMuted: boolean;
  micActive: boolean;
  visionActive: boolean;
  cameraFacingMode: CameraFacingMode;
  cameraPreviewVisible: boolean;
  screenShareActive: boolean;
  gesturesActive: boolean;
  showGesturePreview: boolean;
  visualizerMode: boolean;
  wakeWordArmed: boolean;
  wakeWordSupported: boolean;
  deviceCount: number;
  isSignedIn: boolean;
  hasWorkspaceToken: boolean;
  watchdog: WatchdogConfig;
  watchdogScanning: boolean;
  translatingView?: boolean;
  onToggleConnect: () => void;
  onToggleMute: () => void;
  onToggleVision: () => void;
  onSwapCamera: () => void;
  onToggleCameraPreview: () => void;
  onToggleScreenShare: () => void;
  onToggleGestures: () => void;
  onToggleGesturePreview: () => void;
  onToggleVisualizer: () => void;
  onToggleWakeWord: () => void;
  onCycleTheme: () => void;
  onSelectMode: (mode: HudMode) => void;
  onToggleWatchdog: () => void;
  onSetWatchdogSource: (source: "screen" | "camera") => void;
  onSetWatchdogGoal: (goal: string) => void;
  onCheckWatchdogNow: () => void;
  onTranslateView?: () => void;
  onOpenWhiteboard?: () => void;
  onOpenDocScanner?: () => void;
  onOpenFlashcardCreator?: () => void;
  onWorkspaceQuickAction: (action: "calendar" | "gmail" | "drive") => void;
  onDisconnectWorkspace: () => void;
  onOpenDevices: () => void;
  onOpenStatus: () => void;
  onOpenProfile: () => void;
}

const MODES: Array<{ id: HudMode; label: string; icon: typeof Compass }> = [
  { id: "standard", label: "Standard", icon: Compass },
  { id: "focus", label: "Focus", icon: Focus },
  { id: "debug", label: "Debug", icon: Bug },
  { id: "briefing", label: "Briefing", icon: Newspaper },
];

export function MobileCommandSheet({
  open,
  onClose,
  theme,
  hudMode,
  connected,
  connecting,
  isMuted,
  micActive,
  visionActive,
  cameraFacingMode,
  cameraPreviewVisible,
  screenShareActive,
  gesturesActive,
  showGesturePreview,
  visualizerMode,
  wakeWordArmed,
  wakeWordSupported,
  deviceCount,
  isSignedIn,
  hasWorkspaceToken,
  watchdog,
  watchdogScanning,
  translatingView = false,
  onToggleConnect,
  onToggleMute,
  onToggleVision,
  onSwapCamera,
  onToggleCameraPreview,
  onToggleScreenShare,
  onToggleGestures,
  onToggleGesturePreview,
  onToggleVisualizer,
  onToggleWakeWord,
  onCycleTheme,
  onSelectMode,
  onToggleWatchdog,
  onSetWatchdogSource,
  onSetWatchdogGoal,
  onCheckWatchdogNow,
  onTranslateView,
  onOpenWhiteboard,
  onOpenDocScanner,
  onOpenFlashcardCreator,
  onWorkspaceQuickAction,
  onDisconnectWorkspace,
  onOpenDevices,
  onOpenStatus,
  onOpenProfile,
}: MobileCommandSheetProps) {
  const { isInstallable, isInstalled, install } = usePWAInstall();

  if (!open) return null;

  const palette = THEMES[theme];
  const toggleBtnClass = (active: boolean) =>
    `min-h-[44px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-medium border transition-colors cursor-pointer ${
      active
        ? `${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`
        : "bg-white/[0.04] border-white/10 text-slate-200 hover:bg-white/10"
    }`;

  return (
    <div
      className="fixed inset-0 z-50 md:hidden flex items-end bg-black/75"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ULTRON Mobile Command Center"
        onClick={(e) => e.stopPropagation()}
        className="hud-panel-accent w-full rounded-t-3xl border-t border-white/15 px-4 pt-2.5 pb-6 max-h-[84dvh] overflow-y-auto hud-scrollbar space-y-5"
      >
        {/* Drag Handle */}
        <div className="flex flex-col items-center gap-2">
          <span className="w-10 h-1 rounded-full bg-white/25" aria-hidden="true" />
          <div className="w-full flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-semibold tracking-wider text-white">
                ULTRON COMMAND DECK
              </h2>
              <p className="text-[11px] font-mono-hud text-slate-400">
                Voice · Camera · Watchdog · Google Workspace
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close command deck"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 1. Primary Voice & Audio */}
        <section className="space-y-2">
          <p className="text-[10px] font-mono-hud uppercase tracking-widest text-slate-400">
            Voice &amp; Audio
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={connecting}
              onClick={onToggleConnect}
              className={toggleBtnClass(connected)}
            >
              <span className="flex items-center gap-2">
                <Power className="w-4 h-4 shrink-0" />
                <span>{connecting ? "Linking..." : connected ? "Voice Online" : "Connect Voice"}</span>
              </span>
            </button>

            <button
              type="button"
              disabled={!connected || !micActive}
              onClick={onToggleMute}
              className={`min-h-[44px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-medium border transition-colors cursor-pointer disabled:opacity-40 ${
                isMuted
                  ? "bg-rose-500/20 border-rose-400/40 text-rose-200"
                  : "bg-white/[0.04] border-white/10 text-slate-200"
              }`}
            >
              <span className="flex items-center gap-2">
                {isMuted ? <MicOff className="w-4 h-4 shrink-0" /> : <Mic className="w-4 h-4 shrink-0" />}
                <span>{isMuted ? "Mic Muted" : "Mic Live"}</span>
              </span>
            </button>

            {wakeWordSupported && (
              <button
                type="button"
                onClick={onToggleWakeWord}
                className={toggleBtnClass(wakeWordArmed)}
              >
                <span className="flex items-center gap-2">
                  <Radio className="w-4 h-4 shrink-0" />
                  <span>&quot;Hey Ultron&quot;</span>
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleVisualizer}
              className={toggleBtnClass(visualizerMode)}
            >
              <span className="flex items-center gap-2">
                <Activity className="w-4 h-4 shrink-0" />
                <span>Spectrum Ring</span>
              </span>
            </button>
          </div>
        </section>

        {/* 2. Camera Vision, Swap, Preview, Screen & Gestures */}
        <section className="space-y-2">
          <p className="text-[10px] font-mono-hud uppercase tracking-widest text-slate-400">
            Vision &amp; Sensors
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onToggleVision}
              className={toggleBtnClass(visionActive)}
            >
              <span className="flex items-center gap-2">
                <Camera className="w-4 h-4 shrink-0" />
                <span>{visionActive ? "Vision On" : "Camera Vision"}</span>
              </span>
            </button>

            <button
              type="button"
              disabled={!visionActive}
              onClick={onSwapCamera}
              className="min-h-[44px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-medium border bg-white/[0.04] border-white/10 text-slate-200 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <SwitchCamera className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
                <span>{cameraFacingMode === "user" ? "Front Cam" : "Back Cam"}</span>
              </span>
            </button>

            {visionActive && (
              <button
                type="button"
                onClick={onToggleCameraPreview}
                className={toggleBtnClass(cameraPreviewVisible)}
              >
                <span className="flex items-center gap-2">
                  {cameraPreviewVisible ? (
                    <Eye className="w-4 h-4 shrink-0" />
                  ) : (
                    <EyeOff className="w-4 h-4 shrink-0" />
                  )}
                  <span>{cameraPreviewVisible ? "Cam Preview On" : "Cam Preview Off"}</span>
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleScreenShare}
              className={toggleBtnClass(screenShareActive)}
            >
              <span className="flex items-center gap-2">
                <MonitorUp className="w-4 h-4 shrink-0" />
                <span>{screenShareActive ? "Sharing Screen" : "Screen Share"}</span>
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleGestures}
              className={toggleBtnClass(gesturesActive)}
            >
              <span className="flex items-center gap-2">
                <Hand className="w-4 h-4 shrink-0" />
                <span>{gesturesActive ? "Gestures On" : "Hand Gestures"}</span>
              </span>
            </button>

            {gesturesActive && (
              <button
                type="button"
                onClick={onToggleGesturePreview}
                className={toggleBtnClass(showGesturePreview)}
              >
                <span className="flex items-center gap-2">
                  {showGesturePreview ? (
                    <Eye className="w-4 h-4 shrink-0" />
                  ) : (
                    <EyeOff className="w-4 h-4 shrink-0" />
                  )}
                  <span>{showGesturePreview ? "Skeleton On" : "Skeleton Off"}</span>
                </span>
              </button>
            )}

            {onTranslateView && (visionActive || screenShareActive) && (
              <button
                type="button"
                disabled={translatingView}
                onClick={() => {
                  onTranslateView();
                  onClose();
                }}
                className="col-span-2 min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-medium border bg-white/[0.06] border-white/15 text-white hover:bg-white/10 disabled:opacity-50 cursor-pointer"
              >
                {translatingView ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" style={{ color: palette.accentHex }} />
                ) : (
                  <Languages className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
                )}
                <span>
                  {translatingView
                    ? "Translating Live Feed..."
                    : `Translate ${visionActive ? "Camera" : "Screen"} Text`}
                </span>
              </button>
            )}
          </div>
        </section>

        {/* 3. Proactive Visual Watchdog */}
        <section className="space-y-2.5 rounded-2xl bg-white/[0.03] border border-white/10 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radar
                className={`w-4 h-4 ${watchdogScanning ? "animate-spin" : ""}`}
                style={{ color: palette.accentHex }}
              />
              <span className="text-xs font-semibold text-white">Visual Watchdog</span>
            </div>
            <button
              type="button"
              onClick={onToggleWatchdog}
              className={`min-h-[36px] px-3 rounded-lg text-[11px] font-mono-hud border cursor-pointer ${
                watchdog.active
                  ? `${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`
                  : "bg-white/10 border-white/10 text-slate-300"
              }`}
            >
              {watchdog.active ? "ARMED" : "STANDBY"}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onSetWatchdogSource("screen")}
              className={toggleBtnClass(watchdog.source === "screen")}
            >
              <span>Watch Screen</span>
            </button>
            <button
              type="button"
              onClick={() => onSetWatchdogSource("camera")}
              className={toggleBtnClass(watchdog.source === "camera")}
            >
              <span>Watch Camera</span>
            </button>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={watchdog.goal}
              onChange={(e) => onSetWatchdogGoal(e.target.value)}
              placeholder="Trigger goal (e.g. build error, motion)"
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-black/50 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/35"
            />
            <button
              type="button"
              disabled={watchdogScanning}
              onClick={onCheckWatchdogNow}
              className="min-h-[44px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <ScanSearch className="w-4 h-4" />
              <span>Scan</span>
            </button>
          </div>
        </section>

        {/* 4. Google Workspace Quick Actions */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-mono-hud uppercase tracking-widest text-slate-400">
              Google Workspace
            </p>
            <div className="flex items-center gap-2">
              <span
                className={`text-[10px] font-mono-hud ${
                  hasWorkspaceToken ? "text-emerald-300" : "text-amber-300"
                }`}
              >
                {hasWorkspaceToken ? "ACTIVE" : "CONNECT IN PROFILE"}
              </span>
              {hasWorkspaceToken && (
                <button
                  type="button"
                  onClick={onDisconnectWorkspace}
                  className="px-2 py-0.5 rounded-md border border-rose-400/35 bg-rose-500/15 hover:bg-rose-500/25 text-[10px] font-mono-hud text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <PowerOff className="w-3 h-3" />
                  <span>Disable</span>
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                onWorkspaceQuickAction("calendar");
                onClose();
              }}
              className="min-h-[44px] px-2.5 rounded-xl bg-white/[0.04] hover:bg-white/10 border border-white/10 text-xs text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" style={{ color: palette.accentHex }} />
              <span>Calendar</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onWorkspaceQuickAction("gmail");
                onClose();
              }}
              className="min-h-[44px] px-2.5 rounded-xl bg-white/[0.04] hover:bg-white/10 border border-white/10 text-xs text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5" style={{ color: palette.accentHex }} />
              <span>Gmail</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onWorkspaceQuickAction("drive");
                onClose();
              }}
              className="min-h-[44px] px-2.5 rounded-xl bg-white/[0.04] hover:bg-white/10 border border-white/10 text-xs text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FolderSearch className="w-3.5 h-3.5" style={{ color: palette.accentHex }} />
              <span>Drive</span>
            </button>
          </div>
        </section>

        {/* 5. Spatial Modes */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-mono-hud uppercase tracking-widest text-slate-400">
              HUD Workspace Mode
            </p>
            {hudMode !== "standard" && (
              <button
                type="button"
                onClick={() => {
                  onSelectMode("standard");
                  onClose();
                }}
                className="px-2 py-0.5 rounded-md border border-white/15 bg-white/10 hover:bg-white/15 text-[10px] font-mono-hud text-slate-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Disable {hudMode}</span>
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {MODES.map(({ id, label, icon: Icon }) => {
              const isActive = hudMode === id;
              const canDisable = isActive && id !== "standard";
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    onSelectMode(id);
                    onClose();
                  }}
                  className={toggleBtnClass(isActive)}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </span>
                  {canDisable && (
                    <span className="text-[9px] font-mono-hud uppercase px-1.5 py-0.5 rounded bg-black/35">
                      Off
                    </span>
                  )}
                </button>
              );
            })}
            {onOpenWhiteboard && (
              <button
                type="button"
                onClick={() => {
                  onOpenWhiteboard();
                  onClose();
                }}
                className="col-span-2 min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-medium border bg-white/[0.06] border-white/15 text-white hover:bg-white/10 cursor-pointer"
              >
                <Workflow className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
                <span>Open Interactive Whiteboard</span>
              </button>
            )}
            {onOpenDocScanner && (
              <button
                type="button"
                onClick={() => {
                  onOpenDocScanner();
                  onClose();
                }}
                className="col-span-2 min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-medium border bg-white/[0.06] border-white/15 text-white hover:bg-white/10 cursor-pointer"
              >
                <ScanText className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
                <span>Scan Document, Receipt or Note</span>
              </button>
            )}
            {onOpenFlashcardCreator && (
              <button
                type="button"
                onClick={() => {
                  onOpenFlashcardCreator();
                  onClose();
                }}
                className="col-span-2 min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-medium border bg-white/[0.06] border-white/15 text-white hover:bg-white/10 cursor-pointer"
              >
                <GraduationCap className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
                <span>Create Study Flashcard Deck</span>
              </button>
            )}
          </div>
        </section>

        {/* 6. Theme, Devices, Profile & Diagnostics */}
        <section className="space-y-2">
          <p className="text-[10px] font-mono-hud uppercase tracking-widest text-slate-400">
            System &amp; Appearance
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onCycleTheme}
              className="min-h-[44px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/10 border border-white/10 text-xs text-slate-200 flex items-center gap-2 cursor-pointer"
            >
              <Palette className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
              <span>{palette.label}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenDevices();
                onClose();
              }}
              className="min-h-[44px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/10 border border-white/10 text-xs text-slate-200 flex items-center gap-2 cursor-pointer"
            >
              <Cpu className="w-4 h-4 shrink-0" />
              <span>Devices ({deviceCount})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenProfile();
                onClose();
              }}
              className="min-h-[44px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/10 border border-white/10 text-xs text-slate-200 flex items-center gap-2 cursor-pointer"
            >
              <Cloud className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
              <span>{isSignedIn ? "Memory & Workspace" : "Sign In"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenStatus();
                onClose();
              }}
              className="min-h-[44px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/10 border border-white/10 text-xs text-slate-200 flex items-center gap-2 cursor-pointer"
            >
              <Wifi className="w-4 h-4 shrink-0" />
              <span>API Status</span>
            </button>

            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className={`col-span-2 min-h-[44px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer ${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`}
              >
                <Download className="w-4 h-4" />
                <span>Install ULTRON App</span>
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
