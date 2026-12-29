import { useEffect, useRef } from "react";
import { Camera, Eye, EyeOff, Languages, Loader2, Radar, ScanText, SwitchCamera } from "lucide-react";
import { THEMES, type CameraFacingMode, type ThemeId } from "../types/assistant";

interface CameraVisionPreviewOverlayProps {
  visionActive: boolean;
  cameraStream: MediaStream | null;
  facingMode: CameraFacingMode;
  previewVisible: boolean;
  watchdogActive: boolean;
  translatingCamera?: boolean;
  scanningDocument?: boolean;
  theme: ThemeId;
  offsetAboveHandPreview?: boolean;
  mobileVisible?: boolean;
  onSwapCamera: () => void;
  onTogglePreview: () => void;
  onToggleCameraWatchdog: () => void;
  onTranslateCamera?: () => void;
  onScanCamera?: () => void;
}

export function CameraVisionPreviewOverlay({
  visionActive,
  cameraStream,
  facingMode,
  previewVisible,
  watchdogActive,
  translatingCamera = false,
  scanningDocument = false,
  theme,
  offsetAboveHandPreview = false,
  mobileVisible = true,
  onSwapCamera,
  onTogglePreview,
  onToggleCameraWatchdog,
  onTranslateCamera,
  onScanCamera,
}: CameraVisionPreviewOverlayProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const palette = THEMES[theme];

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (visionActive && cameraStream) {
      videoEl.srcObject = cameraStream;
      void videoEl.play().catch(() => {});
    } else {
      videoEl.srcObject = null;
    }
  }, [cameraStream, previewVisible, visionActive]);

  if (!visionActive || !cameraStream) return null;

  const isFront = facingMode === "user";
  const mobileDisplayClass = mobileVisible ? "block" : "hidden md:block";
  const desktopSideOffset = offsetAboveHandPreview
    ? "md:bottom-[5.5rem] md:left-[13.5rem] lg:left-[14.5rem]"
    : "md:bottom-[5.5rem] md:left-4";

  if (!previewVisible) {
    return (
      <div
        className={`${mobileDisplayClass} fixed top-16 right-2.5 md:top-auto md:right-auto ${desktopSideOffset} z-20 pointer-events-auto transition-all`}
      >
        <div className="hud-panel-accent rounded-xl px-2.5 py-1.5 flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5 shrink-0" style={{ color: palette.accentHex }} />
          <span className="text-[11px] font-mono-hud text-slate-200 whitespace-nowrap">
            {isFront ? "Front Cam" : "Back Cam"}
          </span>
          <button
            type="button"
            onClick={onSwapCamera}
            title="Swap Front / Back Camera"
            aria-label="Swap camera"
            className="min-h-[36px] min-w-[36px] md:min-h-[30px] md:min-w-[30px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            <SwitchCamera className="w-3.5 h-3.5" />
          </button>
          {onScanCamera && (
            <button
              type="button"
              disabled={scanningDocument}
              onClick={onScanCamera}
              title="Scan receipt, note, or document in view"
              aria-label="Scan document from camera"
              className="min-h-[36px] min-w-[36px] md:min-h-[30px] md:min-w-[30px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              {scanningDocument ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: palette.accentHex }} />
              ) : (
                <ScanText className="w-3.5 h-3.5" style={{ color: palette.accentHex }} />
              )}
            </button>
          )}
          {onTranslateCamera && (
            <button
              type="button"
              disabled={translatingCamera}
              onClick={onTranslateCamera}
              title="Translate visible camera text"
              aria-label="Translate camera text"
              className="min-h-[36px] min-w-[36px] md:min-h-[30px] md:min-w-[30px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              {translatingCamera ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: palette.accentHex }} />
              ) : (
                <Languages className="w-3.5 h-3.5" style={{ color: palette.accentHex }} />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onTogglePreview}
            title="Show Camera Preview"
            aria-label="Show camera preview"
            className="min-h-[36px] min-w-[36px] md:min-h-[30px] md:min-w-[30px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`${mobileDisplayClass} fixed top-16 right-2.5 w-36 sm:w-44 md:top-auto md:right-auto ${desktopSideOffset} md:w-48 lg:w-52 z-20 pointer-events-auto hud-panel-accent rounded-xl overflow-hidden transition-all`}
    >
      <div className="relative w-full aspect-[4/3] bg-black/80">
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          className={`w-full h-full object-cover ${isFront ? "-scale-x-100" : ""}`}
        />

        <div className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-black/70 border border-white/15 text-[10px] font-mono-hud text-slate-100">
          {isFront ? "FRONT" : "BACK"}
        </div>

        <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
          <button
            type="button"
            onClick={onSwapCamera}
            title="Swap Front / Back Camera"
            aria-label="Swap camera"
            className="min-h-[36px] min-w-[36px] md:min-h-[30px] md:min-w-[30px] rounded-lg bg-black/75 hover:bg-black/90 border border-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            <SwitchCamera className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePreview}
            title="Hide Camera Preview"
            aria-label="Hide camera preview"
            className="min-h-[36px] min-w-[36px] md:min-h-[30px] md:min-w-[30px] rounded-lg bg-black/75 hover:bg-black/90 border border-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="px-2 py-1.5 flex items-center justify-between gap-1.5 border-t border-white/10">
        <button
          type="button"
          onClick={onSwapCamera}
          title="Swap Front / Back Camera"
          className="text-[10px] font-mono-hud text-slate-200 hover:text-white flex items-center gap-1 truncate cursor-pointer"
        >
          <SwitchCamera className="w-3 h-3 shrink-0" style={{ color: palette.accentHex }} />
          <span>Swap</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {onScanCamera && (
            <button
              type="button"
              disabled={scanningDocument}
              onClick={onScanCamera}
              title="Scan receipt, note, or document in view"
              className="px-2 py-1 rounded-md text-[10px] font-mono-hud flex items-center gap-1 bg-white/10 hover:bg-white/20 text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
            >
              {scanningDocument ? (
                <Loader2 className="w-3 h-3 animate-spin" style={{ color: palette.accentHex }} />
              ) : (
                <ScanText className="w-3 h-3" style={{ color: palette.accentHex }} />
              )}
              <span>{scanningDocument ? "..." : "Doc"}</span>
            </button>
          )}

          {onTranslateCamera && (
            <button
              type="button"
              disabled={translatingCamera}
              onClick={onTranslateCamera}
              title="Translate visible camera text"
              className="px-2 py-1 rounded-md text-[10px] font-mono-hud flex items-center gap-1 bg-white/10 hover:bg-white/20 text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
            >
              {translatingCamera ? (
                <Loader2 className="w-3 h-3 animate-spin" style={{ color: palette.accentHex }} />
              ) : (
                <Languages className="w-3 h-3" style={{ color: palette.accentHex }} />
              )}
              <span>{translatingCamera ? "..." : "Translate"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleCameraWatchdog}
            title="Watch camera feed for motion or events"
            className={`px-2 py-1 rounded-md text-[10px] font-mono-hud flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              watchdogActive
                ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
                : "bg-white/10 text-slate-300 hover:text-white"
            }`}
          >
            <Radar className={`w-3 h-3 ${watchdogActive ? "animate-spin" : ""}`} />
            <span>{watchdogActive ? "Watching" : "Watch"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
