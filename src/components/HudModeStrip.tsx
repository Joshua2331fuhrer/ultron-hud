import {
  Bug,
  Calendar,
  Camera,
  Compass,
  Focus,
  GraduationCap,
  Languages,
  Loader2,
  Monitor,
  Newspaper,
  PowerOff,
  Radar,
  ScanSearch,
  ScanText,
  Workflow,
  X,
} from "lucide-react";
import {
  THEMES,
  type HudMode,
  type ThemeId,
  type WatchdogConfig,
} from "../types/assistant";

interface HudModeStripProps {
  mode: HudMode;
  theme: ThemeId;
  screenShareActive: boolean;
  visionActive: boolean;
  watchdog: WatchdogConfig;
  watchdogScanning: boolean;
  translatingView?: boolean;
  hasWorkspaceToken: boolean;
  onSelectMode: (mode: HudMode) => void;
  onToggleWatchdog: () => void;
  onSetWatchdogSource: (source: "screen" | "camera") => void;
  onSetWatchdogGoal: (goal: string) => void;
  onScanNow: () => void;
  onTranslateView?: () => void;
  onOpenWhiteboard?: () => void;
  onOpenDocScanner?: () => void;
  onOpenFlashcardCreator?: () => void;
  onQuickCalendar: () => void;
  onDisconnectWorkspace: () => void;
}

const MODES: Array<{ id: HudMode; label: string; icon: typeof Compass }> = [
  { id: "standard", label: "Standard", icon: Compass },
  { id: "focus", label: "Focus", icon: Focus },
  { id: "debug", label: "Debug", icon: Bug },
  { id: "briefing", label: "Briefing", icon: Newspaper },
];

export function HudModeStrip({
  mode,
  theme,
  screenShareActive,
  visionActive,
  watchdog,
  watchdogScanning,
  translatingView = false,
  hasWorkspaceToken,
  onSelectMode,
  onToggleWatchdog,
  onSetWatchdogSource,
  onSetWatchdogGoal,
  onScanNow,
  onTranslateView,
  onOpenWhiteboard,
  onOpenDocScanner,
  onOpenFlashcardCreator,
  onQuickCalendar,
  onDisconnectWorkspace,
}: HudModeStripProps) {
  const palette = THEMES[theme];
  const showWatchdogStrip = screenShareActive || visionActive || watchdog.active;

  return (
    <div className="hidden md:flex fixed top-[4.35rem] left-4 z-20 pointer-events-auto items-center gap-2 max-w-[calc(100vw-22.5rem)] lg:max-w-[calc(100vw-26rem)] flex-wrap">
      <div
        role="tablist"
        aria-label="Spatial HUD Workspace Modes"
        className="hud-panel rounded-xl p-1 flex items-center gap-1"
      >
        {MODES.map(({ id, label, icon: Icon }) => {
          const active = mode === id;
          const canDisable = active && id !== "standard";
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              title={
                canDisable
                  ? `${label} active — click to disable and return to Standard`
                  : `Switch to ${label} Mode`
              }
              onClick={() => onSelectMode(id)}
              className={`h-7 lg:h-8 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
                  : "text-slate-300 hover:text-white hover:bg-white/10"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
              {canDisable && <X className="w-3 h-3 opacity-80" />}
            </button>
          );
        })}

        {onOpenWhiteboard && (
          <button
            type="button"
            onClick={onOpenWhiteboard}
            title="Open Interactive Whiteboard & Diagram Canvas"
            className="h-7 lg:h-8 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/10 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Workflow className="w-3.5 h-3.5" style={{ color: palette.accentHex }} />
            <span>Board</span>
          </button>
        )}

        {onOpenDocScanner && (
          <button
            type="button"
            onClick={onOpenDocScanner}
            title="Scan Document, Receipt, Note, or PDF"
            className="h-7 lg:h-8 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/10 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <ScanText className="w-3.5 h-3.5" style={{ color: palette.accentHex }} />
            <span>Scan Doc</span>
          </button>
        )}

        {onOpenFlashcardCreator && (
          <button
            type="button"
            onClick={onOpenFlashcardCreator}
            title="Create Study & Voice Flashcard Deck"
            className="h-7 lg:h-8 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/10 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <GraduationCap className="w-3.5 h-3.5" style={{ color: palette.accentHex }} />
            <span>Study</span>
          </button>
        )}

        <div className="flex items-center">
          <button
            type="button"
            onClick={onQuickCalendar}
            title={
              hasWorkspaceToken
                ? "View Upcoming Google Calendar Agenda"
                : "Connect Google Workspace Calendar, Gmail & Drive"
            }
            className={`h-7 lg:h-8 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              hasWorkspaceToken
                ? "text-emerald-300 hover:bg-white/10"
                : "text-slate-300 hover:text-white hover:bg-white/10"
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>{hasWorkspaceToken ? "Agenda" : "Workspace"}</span>
          </button>

          {hasWorkspaceToken && (
            <button
              type="button"
              onClick={onDisconnectWorkspace}
              title="Disable Google Workspace"
              aria-label="Disable Google Workspace"
              className="h-7 lg:h-8 px-1.5 rounded-lg flex items-center gap-1 text-[10px] font-mono-hud text-rose-300/90 hover:text-rose-200 hover:bg-rose-500/15 transition-colors cursor-pointer"
            >
              <PowerOff className="w-3 h-3" />
              <span className="hidden xl:inline">Off</span>
            </button>
          )}
        </div>
      </div>

      {showWatchdogStrip && (
        <div className="hud-panel rounded-xl p-1 flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleWatchdog}
            title={watchdog.active ? "Disable Proactive Visual Watchdog" : "Enable Proactive Visual Watchdog"}
            className={`h-7 lg:h-8 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              watchdog.active
                ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
                : "text-slate-300 hover:text-white hover:bg-white/10"
            }`}
          >
            <Radar className={`w-3.5 h-3.5 ${watchdogScanning ? "animate-spin" : ""}`} />
            <span>{watchdog.active ? "Watchdog On" : "Watchdog"}</span>
            {watchdog.active && <X className="w-3 h-3 opacity-80" />}
          </button>

          <button
            type="button"
            onClick={() => onSetWatchdogSource("screen")}
            title="Watch Screen Feed"
            className={`h-7 lg:h-8 px-2 rounded-lg flex items-center gap-1 text-[11px] cursor-pointer ${
              watchdog.source === "screen"
                ? "bg-white/15 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Monitor className="w-3 h-3" />
            <span className="hidden xl:inline">Screen</span>
          </button>

          <button
            type="button"
            onClick={() => onSetWatchdogSource("camera")}
            title="Watch Camera Feed"
            className={`h-7 lg:h-8 px-2 rounded-lg flex items-center gap-1 text-[11px] cursor-pointer ${
              watchdog.source === "camera"
                ? "bg-white/15 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Camera className="w-3 h-3" />
            <span className="hidden xl:inline">Camera</span>
          </button>

          <input
            type="text"
            value={watchdog.goal}
            onChange={(e) => onSetWatchdogGoal(e.target.value)}
            placeholder="Trigger goal..."
            aria-label="Visual Watchdog trigger goal"
            className="hidden 2xl:block h-8 w-36 px-2.5 rounded-lg bg-black/45 border border-white/10 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30"
          />

          <button
            type="button"
            disabled={watchdogScanning}
            onClick={onScanNow}
            title="Inspect active Watchdog feed right now"
            className="h-7 lg:h-8 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium text-slate-200 hover:text-white hover:bg-white/10 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            <ScanSearch className="w-3.5 h-3.5" />
            <span>{watchdogScanning ? "Scanning" : "Scan"}</span>
          </button>

          {onTranslateView && (screenShareActive || visionActive) && (
            <button
              type="button"
              disabled={translatingView}
              onClick={onTranslateView}
              title="Translate visible text from active camera or screen feed"
              className="h-7 lg:h-8 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium text-slate-100 hover:text-white bg-white/5 hover:bg-white/15 border border-white/10 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
            >
              {translatingView ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: palette.accentHex }} />
              ) : (
                <Languages className="w-3.5 h-3.5" style={{ color: palette.accentHex }} />
              )}
              <span>{translatingView ? "Translating" : "Translate"}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
