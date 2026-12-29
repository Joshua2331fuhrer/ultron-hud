import type { RefObject } from "react";
import { Hand, MicOff } from "lucide-react";
import type { GestureType, ThemeId } from "../types/assistant";
import { THEMES } from "../types/assistant";

interface HandPreviewOverlayProps {
  gesturesActive: boolean;
  showPreview: boolean;
  handDetected: boolean;
  handCount: number;
  activeGesture: GestureType;
  palmHoldProgress: number;
  theme: ThemeId;
  previewCanvasRef: RefObject<HTMLCanvasElement | null>;
  muteBadgeText: string | null;
  mobileVisible?: boolean;
}

const GESTURE_LABELS: Record<GestureType, string> = {
  none: "Scanning for hands",
  open_palm: "Open Palm · Orbit",
  point_move: "Point & Drag · Move",
  pinch_drag: "Pinch & Drag · Move",
  pinch: "Pinch · Scale",
  closed_fist: "Closed Fist · Theme",
  palm_hold: "Holding Palm · Mute",
  peace_spectrum: "Peace · Spectrum",
  thumbs_reset: "Thumbs Up · Center",
  two_hand_zoom: "2 Hands · Zoom & Drag",
  swipe_left: "Swipe Left · Prev",
  swipe_right: "Swipe Right · Next",
  three_finger_card: "3 Fingers · Cycle Card",
  dismiss_card: "4 Fingers · Dismiss Card",
};

export function HandPreviewOverlay({
  gesturesActive,
  showPreview,
  handDetected,
  handCount,
  activeGesture,
  palmHoldProgress,
  theme,
  previewCanvasRef,
  muteBadgeText,
  mobileVisible = true,
}: HandPreviewOverlayProps) {
  const palette = THEMES[theme];

  return (
    <>
      {/* Palm-Hold Mute Confirmation Badge */}
      {muteBadgeText && (
        <div className="fixed top-[4.25rem] md:top-20 left-1/2 -translate-x-1/2 z-40 pointer-events-none">
          <div className="hud-panel-accent rounded-xl px-4 py-2 flex items-center gap-2.5 text-xs font-mono-hud text-white">
            <MicOff className="w-4 h-4" style={{ color: palette.accentHex }} />
            <span>{muteBadgeText}</span>
          </div>
        </div>
      )}

      {/* Corner Webcam & Glowing Hand-Skeleton Preview */}
      {gesturesActive && showPreview && (
        <div
          className={`${
            mobileVisible ? "block" : "hidden md:block"
          } fixed top-16 left-2.5 w-36 sm:w-44 md:top-auto md:bottom-[5.5rem] md:left-4 md:w-48 lg:w-52 z-20 hud-panel-accent rounded-xl overflow-hidden pointer-events-auto`}
        >
          <div className="relative w-full aspect-[4/3] bg-black/70">
            <canvas
              ref={previewCanvasRef}
              width={320}
              height={240}
              className="w-full h-full object-cover"
            />
            {!handDetected && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-slate-400 bg-black/35">
                <Hand className="w-5 h-5 opacity-70" />
                <span className="text-[11px] font-mono-hud">Show 1 or 2 hands</span>
              </div>
            )}

            {handDetected && (
              <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/65 border border-white/15 text-[10px] font-mono-hud text-slate-200">
                {handCount >= 2 ? "2 HANDS" : "1 HAND"}
              </div>
            )}

            {/* 2-second Open Palm Hold radial progress */}
            {palmHoldProgress > 0.05 && (
              <div className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/70 flex items-center justify-center">
                <svg className="w-7 h-7 -rotate-90" viewBox="0 0 28 28">
                  <circle
                    cx="14"
                    cy="14"
                    r="11"
                    fill="none"
                    stroke="rgba(255,255,255,0.2)"
                    strokeWidth="2.5"
                  />
                  <circle
                    cx="14"
                    cy="14"
                    r="11"
                    fill="none"
                    stroke={palette.accentHex}
                    strokeWidth="2.5"
                    strokeDasharray={2 * Math.PI * 11}
                    strokeDashoffset={2 * Math.PI * 11 * (1 - palmHoldProgress)}
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            )}
          </div>
          <div className="px-3 py-2 flex items-center justify-between gap-2 border-t border-white/10">
            <span className="text-[11px] font-mono-hud text-slate-200 truncate">
              {GESTURE_LABELS[activeGesture]}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
