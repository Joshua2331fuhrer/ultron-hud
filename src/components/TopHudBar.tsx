import { useEffect, useState } from "react";
import {
  Activity,
  Camera,
  Cloud,
  Cpu,
  Eye,
  EyeOff,
  Hand,
  Mic,
  MicOff,
  MonitorUp,
  Palette,
  Power,
  Radio,
  SlidersHorizontal,
  SwitchCamera,
  UserCheck,
  Wifi,
} from "lucide-react";
import type {
  BackendHealthStatus,
  CameraFacingMode,
  LiveTransportMode,
  OrbState,
  ThemeId,
} from "../types/assistant";
import { THEMES } from "../types/assistant";
import { PWAInstallButton } from "./PWAInstallButton";

interface TopHudBarProps {
  connected: boolean;
  connecting: boolean;
  orbState: OrbState;
  isMuted: boolean;
  micActive: boolean;
  visionActive: boolean;
  cameraFacingMode: CameraFacingMode;
  cameraPreviewVisible: boolean;
  gesturesActive: boolean;
  showGesturePreview: boolean;
  handDetected: boolean;
  screenShareActive: boolean;
  visualizerMode: boolean;
  watchdogActive: boolean;
  theme: ThemeId;
  deviceCount: number;
  transportMode: LiveTransportMode;
  backendHealth: BackendHealthStatus | null;
  lastWsError: string | null;
  wakeWordArmed: boolean;
  wakeWordListening: boolean;
  wakeWordSupported: boolean;
  isSignedIn: boolean;
  userPhotoUrl?: string | null;
  userName?: string | null;
  onToggleConnect: () => void;
  onToggleMute: () => void;
  onToggleVision: () => void;
  onSwapCamera: () => void;
  onToggleCameraPreview: () => void;
  onToggleGestures: () => void;
  onToggleGesturePreview: () => void;
  onToggleScreenShare: () => void;
  onToggleVisualizer: () => void;
  onToggleWakeWord: () => void;
  onCycleTheme: () => void;
  onOpenDevices: () => void;
  onOpenStatus: () => void;
  onOpenProfile: () => void;
  onOpenMobileSheet: () => void;
}

const STATE_LABEL: Record<OrbState, string> = {
  idle: "STANDBY",
  listening: "LISTENING",
  thinking: "PROCESSING",
  speaking: "SPEAKING",
};

export function TopHudBar({
  connected,
  connecting,
  orbState,
  isMuted,
  micActive,
  visionActive,
  cameraFacingMode,
  cameraPreviewVisible,
  gesturesActive,
  showGesturePreview,
  handDetected,
  screenShareActive,
  visualizerMode,
  watchdogActive,
  theme,
  deviceCount,
  transportMode,
  backendHealth,
  lastWsError,
  wakeWordArmed,
  wakeWordListening,
  wakeWordSupported,
  isSignedIn,
  userPhotoUrl,
  userName,
  onToggleConnect,
  onToggleMute,
  onToggleVision,
  onSwapCamera,
  onToggleCameraPreview,
  onToggleGestures,
  onToggleGesturePreview,
  onToggleScreenShare,
  onToggleVisualizer,
  onToggleWakeWord,
  onCycleTheme,
  onOpenDevices,
  onOpenStatus,
  onOpenProfile,
  onOpenMobileSheet,
}: TopHudBarProps) {
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    })
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setClockText(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        })
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const palette = THEMES[theme];
  const connectionLabel = connecting
    ? "LINKING"
    : connected
      ? isMuted
        ? "ONLINE · MUTED"
        : `ONLINE · ${STATE_LABEL[orbState]}`
      : "OFFLINE";

  const apiConfigured = Boolean(backendHealth?.ok && backendHealth?.apiKeyConfigured);
  const statusTone = lastWsError
    ? "error"
    : connected
      ? "live"
      : backendHealth === null
        ? "checking"
        : apiConfigured
          ? "ready"
          : "setup";

  const statusDotClass =
    statusTone === "live"
      ? "bg-emerald-400"
      : statusTone === "ready"
        ? "bg-cyan-400"
        : statusTone === "checking"
          ? "bg-slate-400 animate-pulse"
          : statusTone === "setup"
            ? "bg-amber-400"
            : "bg-rose-400";

  const statusText =
    statusTone === "live"
      ? transportMode === "ephemeral-token"
        ? "TOKEN LINK"
        : "WS LIVE"
      : statusTone === "ready"
        ? "API READY"
        : statusTone === "checking"
          ? "CHECKING"
          : statusTone === "setup"
            ? "SETUP NEEDED"
            : "LINK ERROR";

  const hasActiveSensors =
    visionActive || screenShareActive || gesturesActive || watchdogActive || wakeWordArmed;

  return (
    <header className="fixed top-2.5 left-2.5 right-2.5 md:top-4 md:left-4 md:right-4 z-30 pointer-events-none flex items-center justify-between gap-2 sm:gap-4">
      {/* Zone 1: Brand + Live System Telemetry + Connection/API Status Indicator */}
      <div className="hud-panel rounded-xl px-2.5 sm:px-3.5 py-1.5 md:py-1.5 pointer-events-auto flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
        <span className="font-display text-sm sm:text-base font-bold tracking-[0.16em] text-white whitespace-nowrap shrink-0">
          ULTRON
        </span>
        <span className="h-4 w-px bg-white/15 shrink-0 hidden sm:inline" aria-hidden="true" />
        <div className="hidden md:flex items-center gap-2 text-xs font-mono-hud whitespace-nowrap truncate">
          <span className={connected ? palette.textClass : "text-slate-400"}>
            {connectionLabel}
          </span>
          {handDetected && (
            <>
              <span className="text-slate-500 hidden lg:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-emerald-300 hidden lg:inline">GESTURE ACTIVE</span>
            </>
          )}
          <span className="text-slate-500 hidden xl:inline" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-400 hidden xl:inline">{clockText}</span>
        </div>

        <button
          type="button"
          onClick={onOpenStatus}
          title="Connection & API Status"
          className="h-8 md:h-7 px-2 sm:px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center gap-1.5 text-[10px] font-mono-hud tracking-wider text-slate-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <span className={`w-2 h-2 rounded-full ${statusDotClass}`} />
          <Wifi className="w-3 h-3 text-slate-400 hidden sm:inline" />
          <span className="hidden sm:inline">{statusText}</span>
        </button>
      </div>

      {/* Zone 2A: Mobile Compact Thumb-Friendly Control Cluster (< md) */}
      <div className="hud-panel rounded-xl p-1 pointer-events-auto flex md:hidden items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onToggleConnect}
          disabled={connecting}
          aria-label={connected ? "Disconnect Voice Link" : "Connect Voice Link"}
          className={`h-10 w-10 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
            connected
              ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
              : "bg-white/10 text-white"
          }`}
        >
          <Power className="w-4 h-4" />
        </button>

        {connected && micActive && (
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? "Unmute Microphone" : "Mute Microphone"}
            className={`h-10 w-10 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              isMuted
                ? "bg-rose-500/20 text-rose-300 border border-rose-400/35"
                : "text-slate-100 hover:bg-white/10"
            }`}
          >
            {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        )}

        {visionActive && (
          <button
            type="button"
            onClick={onSwapCamera}
            aria-label={`Swap camera (currently ${cameraFacingMode === "user" ? "front" : "back"})`}
            className={`h-10 w-10 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`}
          >
            <SwitchCamera className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenMobileSheet}
          aria-label="Open Command Deck"
          className="relative h-10 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white flex items-center gap-1.5 text-xs font-medium cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>Menu</span>
          {hasActiveSensors && (
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: palette.accentHex }}
            />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenProfile}
          aria-label={isSignedIn ? "Memory & Google Workspace" : "Sign In"}
          className={`h-10 w-10 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
            isSignedIn
              ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
              : "text-slate-200 hover:bg-white/10"
          }`}
        >
          {isSignedIn && userPhotoUrl ? (
            <img
              src={userPhotoUrl}
              alt={userName || "Profile"}
              referrerPolicy="no-referrer"
              className="w-5 h-5 rounded-full object-cover"
            />
          ) : isSignedIn ? (
            <UserCheck className="w-4 h-4" />
          ) : (
            <Cloud className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Zone 2B: Desktop Full Quick-Toggle Dock (md+) */}
      <div className="hud-panel rounded-xl p-1 pointer-events-auto hidden md:flex items-center gap-0.5 lg:gap-1 overflow-x-auto max-w-full">
        <button
          type="button"
          onClick={onToggleConnect}
          disabled={connecting}
          title={connected ? "Disconnect Live Link" : "Initialize Voice Link"}
          className={`h-9 px-2.5 lg:px-3 rounded-lg flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
            connected
              ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
              : "bg-white/10 text-white hover:bg-white/15"
          }`}
        >
          <Power className="w-4 h-4" />
          <span className="hidden lg:inline">
            {connecting ? "Connecting" : connected ? "Connected" : "Connect"}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          disabled={!connected || !micActive}
          title={isMuted ? "Unmute Microphone" : "Mute Microphone"}
          className={`h-9 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
            isMuted
              ? "bg-rose-500/20 text-rose-300 border border-rose-400/35"
              : micActive && connected
                ? "text-slate-100 hover:bg-white/10"
                : "text-slate-300 hover:bg-white/10"
          }`}
        >
          {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          <span className="hidden xl:inline">{isMuted ? "Muted" : "Mic"}</span>
        </button>

        {wakeWordSupported && (
          <button
            type="button"
            onClick={onToggleWakeWord}
            title={
              wakeWordArmed
                ? wakeWordListening
                  ? "Wake Word Active: Say 'Hey Ultron'"
                  : "Wake Word Armed (Paused while Live link is unmuted)"
                : "Enable Hands-Free 'Hey Ultron' Wake Word"
            }
            className={`h-9 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
              wakeWordArmed
                ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
                : "text-slate-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Radio
              className={`w-4 h-4 ${wakeWordArmed && wakeWordListening ? "animate-pulse" : ""}`}
            />
            <span className="hidden xl:inline">Wake</span>
          </button>
        )}

        <div className="flex items-center">
          <button
            type="button"
            onClick={onToggleVision}
            title={visionActive ? "Disable Camera Vision" : "Enable Camera Vision"}
            className={`h-9 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
              visionActive
                ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
                : "text-slate-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Camera className="w-4 h-4" />
            <span className="hidden xl:inline">Vision</span>
          </button>

          {visionActive && (
            <>
              <button
                type="button"
                onClick={onSwapCamera}
                title={`Swap Front / Back Camera (${cameraFacingMode === "user" ? "Front" : "Back"})`}
                aria-label="Swap front and back camera"
                className="h-9 w-8 ml-0.5 rounded-lg flex items-center justify-center text-slate-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <SwitchCamera className="w-4 h-4" style={{ color: palette.accentHex }} />
              </button>
              <button
                type="button"
                onClick={onToggleCameraPreview}
                title={cameraPreviewVisible ? "Hide Camera Preview" : "Show Camera Preview"}
                aria-label={cameraPreviewVisible ? "Hide camera preview" : "Show camera preview"}
                className="h-9 w-8 rounded-lg flex items-center justify-center text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                {cameraPreviewVisible ? (
                  <Eye className="w-4 h-4" />
                ) : (
                  <EyeOff className="w-4 h-4" />
                )}
              </button>
            </>
          )}
        </div>

        <div className="flex items-center">
          <button
            type="button"
            onClick={onToggleGestures}
            title={gesturesActive ? "Disable Hand Gestures" : "Enable Hand Gestures"}
            className={`h-9 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
              gesturesActive
                ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
                : "text-slate-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Hand className="w-4 h-4" />
            <span className="hidden xl:inline">Gestures</span>
          </button>
          {gesturesActive && (
            <button
              type="button"
              onClick={onToggleGesturePreview}
              title={showGesturePreview ? "Hide Skeleton Preview" : "Show Skeleton Preview"}
              className="h-9 w-8 ml-0.5 rounded-lg flex items-center justify-center text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              {showGesturePreview ? (
                <Eye className="w-4 h-4" />
              ) : (
                <EyeOff className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleScreenShare}
          title={screenShareActive ? "Stop Screen Share" : "Share Screen with AI"}
          className={`h-9 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
            screenShareActive
              ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
              : "text-slate-300 hover:bg-white/10 hover:text-white"
          }`}
        >
          <MonitorUp className="w-4 h-4" />
          <span className="hidden xl:inline">Screen</span>
        </button>

        <button
          type="button"
          onClick={onToggleVisualizer}
          title={visualizerMode ? "Hide 3D Spectrum Ring" : "Show 3D Spectrum Ring"}
          className={`h-9 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
            visualizerMode
              ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
              : "text-slate-300 hover:bg-white/10 hover:text-white"
          }`}
        >
          <Activity className="w-4 h-4" />
          <span className="hidden xl:inline">Spectrum</span>
        </button>

        <button
          type="button"
          onClick={onCycleTheme}
          title={`Theme: ${palette.label} (Click or make a Fist to switch)`}
          className="h-9 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <Palette className="w-4 h-4" style={{ color: palette.accentHex }} />
          <span className="hidden 2xl:inline">{palette.label}</span>
        </button>

        <button
          type="button"
          onClick={onOpenDevices}
          title="Connected Devices & Webhooks"
          className="h-9 px-2 lg:px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <Cpu className="w-4 h-4" />
          <span className="hidden lg:inline">Devices</span>
          <span className="font-mono-hud text-[11px] text-slate-400">({deviceCount})</span>
        </button>

        <PWAInstallButton theme={theme} />

        <button
          type="button"
          onClick={onOpenProfile}
          title={
            isSignedIn
              ? `Cloud Memory & Workspace (${userName || "Signed In"})`
              : "Sign In for Cloud Memory & Google Workspace"
          }
          className={`h-9 px-2.5 lg:px-3 rounded-lg flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
            isSignedIn
              ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
              : "text-slate-200 hover:bg-white/10"
          }`}
        >
          {isSignedIn && userPhotoUrl ? (
            <img
              src={userPhotoUrl}
              alt={userName || "Profile"}
              referrerPolicy="no-referrer"
              className="w-4 h-4 rounded-full object-cover"
            />
          ) : isSignedIn ? (
            <UserCheck className="w-4 h-4" />
          ) : (
            <Cloud className="w-4 h-4" />
          )}
          <span className="hidden lg:inline">{isSignedIn ? "Memory" : "Sign In"}</span>
        </button>
      </div>
    </header>
  );
}
