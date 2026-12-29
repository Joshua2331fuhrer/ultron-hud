import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
  FilesetResolver,
  HandLandmarker,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import type { GestureType, HandGestureTelemetry, ThemeId } from "../types/assistant";
import { THEMES } from "../types/assistant";

interface UseHandGesturesOptions {
  enabled: boolean;
  showPreview: boolean;
  mirrorPreview?: boolean;
  theme: ThemeId;
  previewCanvasRef: RefObject<HTMLCanvasElement | null>;
  sharedVideoStream: MediaStream | null;
  onCycleTheme: () => void;
  onToggleMute: () => void;
  onToggleVisualizer: () => void;
  onResetOrb: () => void;
  onCycleCard?: () => void;
  onDismissCard?: () => void;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  onError: (message: string) => void;
}

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isFingerExtended(
  landmarks: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number
): boolean {
  const wrist = landmarks[0];
  return dist2D(landmarks[tipIdx], wrist) > dist2D(landmarks[pipIdx], wrist) * 1.12;
}

function isThumbUp(landmarks: NormalizedLandmark[]): boolean {
  const thumbTip = landmarks[4];
  const thumbMcp = landmarks[2];
  const wrist = landmarks[0];
  const indexMcp = landmarks[5];
  const extendedFromPalm = dist2D(thumbTip, indexMcp) > dist2D(thumbMcp, indexMcp) * 1.35;
  const pointingUp = thumbTip.y < wrist.y - 0.08 && thumbTip.y < thumbMcp.y - 0.04;
  return extendedFromPalm && pointingUp;
}

export function useHandGestures({
  enabled,
  showPreview,
  mirrorPreview = true,
  theme,
  previewCanvasRef,
  sharedVideoStream,
  onCycleTheme,
  onToggleMute,
  onToggleVisualizer,
  onResetOrb,
  onCycleCard,
  onDismissCard,
  onSwipeLeft,
  onSwipeRight,
  onError,
}: UseHandGesturesOptions) {
  const telemetryRef = useRef<HandGestureTelemetry>({
    handDetected: false,
    handCount: 0,
    gesture: "none",
    palmX: 0,
    palmY: 0,
    pendingMoveX: 0,
    pendingMoveY: 0,
    rollZ: 0,
    pinchScale: 1,
    palmHoldProgress: 0,
    compressed: false,
  });

  const [activeGesture, setActiveGesture] = useState<GestureType>("none");
  const [handDetected, setHandDetected] = useState(false);
  const [handCount, setHandCount] = useState(0);
  const [modelReady, setModelReady] = useState(false);
  const [palmHoldProgress, setPalmHoldProgress] = useState(0);

  const onCycleThemeRef = useRef(onCycleTheme);
  const onToggleMuteRef = useRef(onToggleMute);
  const onToggleVisualizerRef = useRef(onToggleVisualizer);
  const onResetOrbRef = useRef(onResetOrb);
  const onCycleCardRef = useRef(onCycleCard);
  const onDismissCardRef = useRef(onDismissCard);
  const onSwipeLeftRef = useRef(onSwipeLeft);
  const onSwipeRightRef = useRef(onSwipeRight);
  const onErrorRef = useRef(onError);
  const showPreviewRef = useRef(showPreview);
  const mirrorPreviewRef = useRef(mirrorPreview);
  const themeRef = useRef(theme);

  useEffect(() => {
    onCycleThemeRef.current = onCycleTheme;
    onToggleMuteRef.current = onToggleMute;
    onToggleVisualizerRef.current = onToggleVisualizer;
    onResetOrbRef.current = onResetOrb;
    onCycleCardRef.current = onCycleCard;
    onDismissCardRef.current = onDismissCard;
    onSwipeLeftRef.current = onSwipeLeft;
    onSwipeRightRef.current = onSwipeRight;
    onErrorRef.current = onError;
    showPreviewRef.current = showPreview;
    mirrorPreviewRef.current = mirrorPreview;
    themeRef.current = theme;
  }, [
    onCycleTheme,
    onToggleMute,
    onToggleVisualizer,
    onResetOrb,
    onCycleCard,
    onDismissCard,
    onSwipeLeft,
    onSwipeRight,
    onError,
    mirrorPreview,
    showPreview,
    theme,
  ]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const ownStreamRef = useRef<MediaStream | null>(null);

  const stopTracking = useCallback(() => {
    if (ownStreamRef.current) {
      ownStreamRef.current.getTracks().forEach((t) => t.stop());
      ownStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    telemetryRef.current = {
      handDetected: false,
      handCount: 0,
      gesture: "none",
      palmX: 0,
      palmY: 0,
      pendingMoveX: 0,
      pendingMoveY: 0,
      rollZ: 0,
      pinchScale: telemetryRef.current.pinchScale,
      palmHoldProgress: 0,
      compressed: false,
    };
    setHandDetected(false);
    setHandCount(0);
    setActiveGesture("none");
    setPalmHoldProgress(0);
  }, []);

  useEffect(() => {
    if (!enabled) {
      stopTracking();
      return;
    }

    let cancelled = false;
    let rafId = 0;

    async function init() {
      try {
        if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
          throw new Error("Hand tracking camera access requires HTTPS.");
        }

        if (!landmarkerRef.current) {
          const vision = await FilesetResolver.forVisionTasks("/mediapipe-wasm");
          if (cancelled) return;
          try {
            landmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath: "/models/hand_landmarker.task",
                delegate: "GPU",
              },
              runningMode: "VIDEO",
              numHands: 2,
              minHandDetectionConfidence: 0.58,
              minHandPresenceConfidence: 0.55,
              minTrackingConfidence: 0.55,
            });
          } catch {
            landmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath: "/models/hand_landmarker.task",
                delegate: "CPU",
              },
              runningMode: "VIDEO",
              numHands: 2,
              minHandDetectionConfidence: 0.58,
              minHandPresenceConfidence: 0.55,
              minTrackingConfidence: 0.55,
            });
          }
        }
        if (cancelled) return;
        setModelReady(true);

        let stream = sharedVideoStream;
        if (!stream) {
          if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error("Camera access is not supported in this browser.");
          }
          stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
            audio: false,
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          ownStreamRef.current = stream;
        }

        if (!videoRef.current) {
          videoRef.current = document.createElement("video");
          videoRef.current.playsInline = true;
          videoRef.current.muted = true;
        }
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();

        let lastVideoTime = -1;
        let lastFistTrigger = 0;
        let wasFist = false;
        let lastPeaceTrigger = 0;
        let wasPeace = false;
        let lastThreeFingerTrigger = 0;
        let wasThreeFinger = false;
        let lastThumbsTrigger = 0;
        let wasThumbs = false;
        let palmHoldStart: number | null = null;
        let palmHoldCooldownUntil = 0;
        let dismissHoldStart: number | null = null;
        let dismissCooldownUntil = 0;
        let anchorPalmX = 0.5;
        let anchorPalmY = 0.5;

        // Horizontal flick detection for image/card navigation
        const swipeHistory: Array<{ x: number; y: number; t: number }> = [];
        let lastSwipeTrigger = 0;
        let activeSwipeFlash: { dir: "swipe_left" | "swipe_right"; until: number } | null = null;

        // Relative drag tracking state (mirrored 0..1 coordinates)
        let activeDragMode: "none" | "pinch" | "point" | "two_hand" = "none";
        let prevDragX = 0.5;
        let prevDragY = 0.5;
        let lastUiSync = 0;

        const applyRelativeDrag = (
          mode: "pinch" | "point" | "two_hand",
          xMirrored: number,
          yNorm: number
        ) => {
          if (activeDragMode !== mode) {
            activeDragMode = mode;
            prevDragX = xMirrored;
            prevDragY = yNorm;
            return;
          }
          const dx = xMirrored - prevDragX;
          const dy = prevDragY - yNorm; // screen Y is top-down, world Y is bottom-up
          prevDragX = xMirrored;
          prevDragY = yNorm;
          telemetryRef.current.pendingMoveX += dx * 5.2;
          telemetryRef.current.pendingMoveY += dy * 3.4;
        };

        const processFrame = () => {
          if (cancelled) return;
          const now = performance.now();

          if (
            landmarkerRef.current &&
            video.readyState >= 2 &&
            video.currentTime !== lastVideoTime
          ) {
            lastVideoTime = video.currentTime;
            const results = landmarkerRef.current.detectForVideo(video, now);
            const allHands = results.landmarks ?? [];
            const detectedCount = allHands.length;

            const previewCanvas = previewCanvasRef.current;
            if (showPreviewRef.current && previewCanvas) {
              const ctx = previewCanvas.getContext("2d");
              if (ctx) {
                const w = previewCanvas.width;
                const h = previewCanvas.height;
                ctx.save();
                ctx.clearRect(0, 0, w, h);
                if (mirrorPreviewRef.current) {
                  ctx.translate(w, 0);
                  ctx.scale(-1, 1);
                }
                ctx.drawImage(video, 0, 0, w, h);
                ctx.restore();
              }
            }

            if (detectedCount >= 2) {
              // TWO-HAND BIMANUAL MODE: Zoom In/Out + Relative Drag + Z-Tilt + Double-Fist Compress
              const handA = allHands[0];
              const handB = allHands[1];
              const palmA = handA[9];
              const palmB = handB[9];

              const ax = 1 - palmA.x;
              const bx = 1 - palmB.x;
              const span = Math.hypot(ax - bx, palmA.y - palmB.y);
              const midXMirrored = (ax + bx) * 0.5;
              const midY = (palmA.y + palmB.y) * 0.5;

              const leftPalm = ax <= bx ? { x: ax, y: palmA.y } : { x: bx, y: palmB.y };
              const rightPalm = ax <= bx ? { x: bx, y: palmB.y } : { x: ax, y: palmA.y };
              const rollAngle = Math.atan2(
                leftPalm.y - rightPalm.y,
                Math.max(0.05, rightPalm.x - leftPalm.x)
              );

              const twoHandScale = Math.max(0.5, Math.min(2.1, 0.25 + span * 2.75));

              const fistA =
                !isFingerExtended(handA, 8, 6) &&
                !isFingerExtended(handA, 12, 10) &&
                !isFingerExtended(handA, 16, 14) &&
                !isFingerExtended(handA, 20, 18);
              const fistB =
                !isFingerExtended(handB, 8, 6) &&
                !isFingerExtended(handB, 12, 10) &&
                !isFingerExtended(handB, 16, 14) &&
                !isFingerExtended(handB, 20, 18);

              palmHoldStart = null;
              wasPeace = false;
              wasThumbs = false;

              if (fistA && fistB) {
                activeDragMode = "none";
                telemetryRef.current.gesture = "closed_fist";
                telemetryRef.current.compressed = true;
                if (!wasFist && now - lastFistTrigger > 1300) {
                  lastFistTrigger = now;
                  onCycleThemeRef.current();
                }
                wasFist = true;
              } else {
                wasFist = false;
                telemetryRef.current.gesture = "two_hand_zoom";
                telemetryRef.current.compressed = false;
                telemetryRef.current.pinchScale = twoHandScale;
                telemetryRef.current.rollZ = Math.max(-0.85, Math.min(0.85, rollAngle));
                applyRelativeDrag("two_hand", midXMirrored, midY);
              }

              telemetryRef.current.handDetected = true;
              telemetryRef.current.handCount = detectedCount;
              telemetryRef.current.palmHoldProgress = 0;

              if (showPreviewRef.current && previewCanvas) {
                const ctx = previewCanvas.getContext("2d");
                if (ctx) {
                  const w = previewCanvas.width;
                  const h = previewCanvas.height;
                  const accent = THEMES[themeRef.current].accentHex;
                  ctx.save();
                  ctx.strokeStyle = accent;
                  ctx.lineWidth = 2;
                  ctx.shadowColor = accent;
                  ctx.shadowBlur = 8;

                  ctx.setLineDash([4, 4]);
                  ctx.beginPath();
                  ctx.moveTo((1 - palmA.x) * w, palmA.y * h);
                  ctx.lineTo((1 - palmB.x) * w, palmB.y * h);
                  ctx.stroke();
                  ctx.setLineDash([]);

                  for (const landmarks of allHands) {
                    for (const [aIdx, bIdx] of HAND_CONNECTIONS) {
                      const a = landmarks[aIdx];
                      const b = landmarks[bIdx];
                      ctx.beginPath();
                      ctx.moveTo((1 - a.x) * w, a.y * h);
                      ctx.lineTo((1 - b.x) * w, b.y * h);
                      ctx.stroke();
                    }
                    ctx.fillStyle = "#ffffff";
                    for (let i = 0; i < landmarks.length; i++) {
                      const pt = landmarks[i];
                      ctx.beginPath();
                      ctx.arc((1 - pt.x) * w, pt.y * h, i === 9 ? 3.8 : 2, 0, Math.PI * 2);
                      ctx.fill();
                    }
                  }
                  ctx.restore();
                }
              }
            } else if (detectedCount === 1 && allHands[0]?.length === 21) {
              // SINGLE-HAND MODE
              const landmarks = allHands[0];
              const indexExt = isFingerExtended(landmarks, 8, 6);
              const middleExt = isFingerExtended(landmarks, 12, 10);
              const ringExt = isFingerExtended(landmarks, 16, 14);
              const pinkyExt = isFingerExtended(landmarks, 20, 18);

              const palmCenter = landmarks[9];
              const indexTip = landmarks[8];
              const thumbTip = landmarks[4];
              const palmSize = Math.max(0.06, dist2D(landmarks[0], landmarks[9]));
              const pinchRatio = dist2D(thumbTip, indexTip) / palmSize;

              const palmX = (0.5 - palmCenter.x) * 2.0;
              const palmY = (palmCenter.y - 0.5) * 2.0;

              let gesture: GestureType = "open_palm";
              let compressed = false;

              // 1. Pinch-Grab & Drag (thumb + index closed together)
              if (pinchRatio < 0.42 && (indexExt || middleExt || ringExt)) {
                wasFist = false;
                wasPeace = false;
                wasThreeFinger = false;
                wasThumbs = false;
                palmHoldStart = null;
                dismissHoldStart = null;
                gesture = "pinch_drag";
                const pinchMidX = 1 - (thumbTip.x + indexTip.x) * 0.5;
                const pinchMidY = (thumbTip.y + indexTip.y) * 0.5;
                applyRelativeDrag("pinch", pinchMidX, pinchMidY);
              } else if (!indexExt && !middleExt && !ringExt && !pinkyExt) {
                activeDragMode = "none";
                dismissHoldStart = null;
                if (isThumbUp(landmarks)) {
                  gesture = "thumbs_reset";
                  palmHoldStart = null;
                  wasFist = false;
                  wasPeace = false;
                  wasThreeFinger = false;
                  if (!wasThumbs && now - lastThumbsTrigger > 1200) {
                    lastThumbsTrigger = now;
                    telemetryRef.current.rollZ = 0;
                    telemetryRef.current.pinchScale = 1;
                    onResetOrbRef.current();
                  }
                  wasThumbs = true;
                } else {
                  gesture = "closed_fist";
                  compressed = true;
                  palmHoldStart = null;
                  wasPeace = false;
                  wasThreeFinger = false;
                  wasThumbs = false;
                  if (!wasFist && now - lastFistTrigger > 1300) {
                    lastFistTrigger = now;
                    onCycleThemeRef.current();
                  }
                  wasFist = true;
                }
              } else {
                wasFist = false;
                wasThumbs = false;

                if (indexExt && middleExt && !ringExt && !pinkyExt) {
                  activeDragMode = "none";
                  gesture = "peace_spectrum";
                  palmHoldStart = null;
                  dismissHoldStart = null;
                  wasThreeFinger = false;
                  if (!wasPeace && now - lastPeaceTrigger > 1200) {
                    lastPeaceTrigger = now;
                    onToggleVisualizerRef.current();
                  }
                  wasPeace = true;
                } else if (indexExt && middleExt && ringExt && !pinkyExt) {
                  // Three fingers up: cycle card focus
                  activeDragMode = "none";
                  wasPeace = false;
                  palmHoldStart = null;
                  dismissHoldStart = null;
                  gesture = "three_finger_card";
                  if (!wasThreeFinger && now - lastThreeFingerTrigger > 1100) {
                    lastThreeFingerTrigger = now;
                    onCycleCardRef.current?.();
                  }
                  wasThreeFinger = true;
                } else if (indexExt && !middleExt && !ringExt && !pinkyExt) {
                  // Index point drag
                  wasPeace = false;
                  wasThreeFinger = false;
                  palmHoldStart = null;
                  dismissHoldStart = null;
                  gesture = "point_move";
                  applyRelativeDrag("point", 1 - indexTip.x, indexTip.y);
                } else if (pinchRatio < 0.95 && !ringExt && !pinkyExt) {
                  // Caliper thumb-index scale
                  activeDragMode = "none";
                  wasPeace = false;
                  wasThreeFinger = false;
                  palmHoldStart = null;
                  dismissHoldStart = null;
                  gesture = "pinch";
                  const normalizedPinch = Math.max(
                    0.55,
                    Math.min(1.85, 0.35 + pinchRatio * 1.45)
                  );
                  telemetryRef.current.pinchScale = normalizedPinch;
                } else if (indexExt && middleExt && ringExt && pinkyExt) {
                  activeDragMode = "none";
                  wasPeace = false;
                  wasThreeFinger = false;

                  // Distinguish Open Palm (thumb out) vs 4-Finger Thumb-Tucked (Dismiss Card)
                  const thumbSpreadRatio = dist2D(thumbTip, landmarks[5]) / palmSize;
                  const thumbToPinkyBase = dist2D(thumbTip, landmarks[17]) / palmSize;
                  const thumbTucked = thumbSpreadRatio < 0.56 || thumbToPinkyBase < 0.72;

                  const mirroredX = 1 - palmCenter.x;
                  swipeHistory.push({ x: mirroredX, y: palmCenter.y, t: now });
                  while (swipeHistory.length > 0 && now - swipeHistory[0].t > 260) {
                    swipeHistory.shift();
                  }

                  if (swipeHistory.length >= 3 && now - lastSwipeTrigger > 900) {
                    const oldest = swipeHistory[0];
                    const dx = mirroredX - oldest.x;
                    const dy = palmCenter.y - oldest.y;
                    if (Math.abs(dx) > 0.16 && Math.abs(dx) > Math.abs(dy) * 1.7) {
                      lastSwipeTrigger = now;
                      swipeHistory.length = 0;
                      palmHoldStart = null;
                      dismissHoldStart = null;
                      if (dx > 0) {
                        activeSwipeFlash = { dir: "swipe_right", until: now + 520 };
                        onSwipeRightRef.current?.();
                      } else {
                        activeSwipeFlash = { dir: "swipe_left", until: now + 520 };
                        onSwipeLeftRef.current?.();
                      }
                    }
                  }

                  if (activeSwipeFlash && now < activeSwipeFlash.until) {
                    gesture = activeSwipeFlash.dir;
                  } else if (thumbTucked && now > dismissCooldownUntil) {
                    palmHoldStart = null;
                    const movement = Math.hypot(
                      palmCenter.x - anchorPalmX,
                      palmCenter.y - anchorPalmY
                    );
                    if (dismissHoldStart === null || movement > 0.06) {
                      dismissHoldStart = now;
                      anchorPalmX = palmCenter.x;
                      anchorPalmY = palmCenter.y;
                    } else {
                      const heldMs = now - dismissHoldStart;
                      const progress = Math.min(1, heldMs / 550);
                      telemetryRef.current.palmHoldProgress = progress;
                      gesture = "dismiss_card";
                      if (heldMs >= 550) {
                        dismissHoldStart = null;
                        dismissCooldownUntil = now + 1350;
                        telemetryRef.current.palmHoldProgress = 0;
                        onDismissCardRef.current?.();
                      }
                    }
                  } else {
                    dismissHoldStart = null;
                    const movement = Math.hypot(
                      palmCenter.x - anchorPalmX,
                      palmCenter.y - anchorPalmY
                    );
                    if (now > palmHoldCooldownUntil) {
                      if (palmHoldStart === null || movement > 0.045) {
                        palmHoldStart = now;
                        anchorPalmX = palmCenter.x;
                        anchorPalmY = palmCenter.y;
                      } else {
                        const heldMs = now - palmHoldStart;
                        const progress = Math.min(1, heldMs / 2000);
                        telemetryRef.current.palmHoldProgress = progress;
                        if (progress >= 0.2) {
                          gesture = "palm_hold";
                        }
                        if (heldMs >= 2000) {
                          palmHoldStart = null;
                          palmHoldCooldownUntil = now + 2200;
                          telemetryRef.current.palmHoldProgress = 0;
                          onToggleMuteRef.current();
                        }
                      }
                    }
                  }
                } else {
                  activeDragMode = "none";
                  wasPeace = false;
                  wasThreeFinger = false;
                  palmHoldStart = null;
                  dismissHoldStart = null;
                  telemetryRef.current.palmHoldProgress = 0;
                }
              }

              if (gesture !== "palm_hold" && gesture !== "open_palm" && gesture !== "dismiss_card") {
                telemetryRef.current.palmHoldProgress = 0;
              }

              telemetryRef.current.handDetected = true;
              telemetryRef.current.handCount = 1;
              telemetryRef.current.gesture = gesture;
              telemetryRef.current.palmX = palmX;
              telemetryRef.current.palmY = palmY;
              telemetryRef.current.compressed = compressed;

              if (showPreviewRef.current && previewCanvas) {
                const ctx = previewCanvas.getContext("2d");
                if (ctx) {
                  const w = previewCanvas.width;
                  const h = previewCanvas.height;
                  const accent = THEMES[themeRef.current].accentHex;

                  ctx.save();
                  ctx.strokeStyle = accent;
                  ctx.lineWidth = 2;
                  ctx.shadowColor = accent;
                  ctx.shadowBlur = 8;

                  for (const [aIdx, bIdx] of HAND_CONNECTIONS) {
                    const a = landmarks[aIdx];
                    const b = landmarks[bIdx];
                    ctx.beginPath();
                    ctx.moveTo((1 - a.x) * w, a.y * h);
                    ctx.lineTo((1 - b.x) * w, b.y * h);
                    ctx.stroke();
                  }

                  // Highlight pinch grab point with a glowing ring
                  if (gesture === "pinch_drag") {
                    const gx = (1 - (thumbTip.x + indexTip.x) * 0.5) * w;
                    const gy = (thumbTip.y + indexTip.y) * 0.5 * h;
                    ctx.beginPath();
                    ctx.arc(gx, gy, 10, 0, Math.PI * 2);
                    ctx.strokeStyle = "#ffffff";
                    ctx.lineWidth = 2;
                    ctx.stroke();
                  }

                  ctx.fillStyle = "#ffffff";
                  for (let i = 0; i < landmarks.length; i++) {
                    const pt = landmarks[i];
                    ctx.beginPath();
                    ctx.arc(
                      (1 - pt.x) * w,
                      pt.y * h,
                      i === 4 || i === 8 ? 3.5 : 2.2,
                      0,
                      Math.PI * 2
                    );
                    ctx.fill();
                  }
                  ctx.restore();
                }
              }
            } else {
              activeDragMode = "none";
              wasFist = false;
              wasPeace = false;
              wasThumbs = false;
              palmHoldStart = null;
              telemetryRef.current.handDetected = false;
              telemetryRef.current.handCount = 0;
              telemetryRef.current.gesture = "none";
              telemetryRef.current.palmHoldProgress = 0;
              telemetryRef.current.compressed = false;
            }

            if (now - lastUiSync > 90) {
              lastUiSync = now;
              setHandDetected(telemetryRef.current.handDetected);
              setHandCount(telemetryRef.current.handCount);
              setActiveGesture(telemetryRef.current.gesture);
              setPalmHoldProgress(telemetryRef.current.palmHoldProgress);
            }
          }

          rafId = requestAnimationFrame(processFrame);
        };

        rafId = requestAnimationFrame(processFrame);
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : "Unable to initialize hand gesture tracking.";
        onErrorRef.current(msg);
      }
    }

    init();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stopTracking();
    };
  }, [enabled, previewCanvasRef, sharedVideoStream, stopTracking]);

  return {
    telemetryRef,
    handDetected,
    handCount,
    activeGesture,
    palmHoldProgress,
    modelReady,
  };
}
