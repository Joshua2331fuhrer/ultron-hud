import { useCallback, useEffect, useRef, useState } from "react";
import type { GroundSource, WatchdogConfig } from "../types/assistant";
import type { LiveToolCall } from "./useGeminiLive";
import { apiUrl, parseJsonResponse } from "../utils/api";

interface UseVisualWatchdogOptions {
  config: WatchdogConfig;
  screenShareActive: boolean;
  visionActive: boolean;
  captureScreenFrame: () => { base64: string; signature: string } | null;
  captureCameraFrame: () => { base64: string; signature: string } | null;
  onAlert: (payload: {
    summary: string;
    source: "screen" | "camera";
    calls: LiveToolCall[];
    sources: GroundSource[];
  }) => void;
  onError?: (message: string) => void;
}

function signatureDelta(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return 64;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a.charCodeAt(i) - b.charCodeAt(i)) >= 2) {
      diff++;
    }
  }
  return diff;
}

const SENSITIVITY_THRESHOLDS: Record<WatchdogConfig["sensitivity"], number> = {
  high: 4,
  medium: 7,
  low: 12,
};

export function useVisualWatchdog({
  config,
  screenShareActive,
  visionActive,
  captureScreenFrame,
  captureCameraFrame,
  onAlert,
  onError,
}: UseVisualWatchdogOptions) {
  const [checking, setChecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const lastSignatureRef = useRef<string>("");
  const checkingRef = useRef(false);
  const lastAlertAtRef = useRef<number>(0);

  const feedReady =
    config.source === "camera" ? visionActive : screenShareActive;

  const runCheck = useCallback(
    async (force = false) => {
      if (!feedReady || checkingRef.current) return;
      if (!force && Date.now() - lastAlertAtRef.current < 14_000) {
        return;
      }

      const captured =
        config.source === "camera" ? captureCameraFrame() : captureScreenFrame();
      if (!captured) return;

      const threshold = SENSITIVITY_THRESHOLDS[config.sensitivity] ?? 7;
      if (!force) {
        if (!lastSignatureRef.current) {
          // Capture initial baseline signature cleanly before firing alerts
          lastSignatureRef.current = captured.signature;
          return;
        }
        const delta = signatureDelta(captured.signature, lastSignatureRef.current);
        if (delta < threshold) {
          return;
        }
      }

      lastSignatureRef.current = captured.signature;
      checkingRef.current = true;
      setChecking(true);

      const goalText =
        config.goal.trim() ||
        (config.source === "camera"
          ? "Detect notable movement, a person entering frame, or visual activity."
          : "Detect build/task completion, terminal errors, runtime exceptions, or key state changes.");

      try {
        const res = await fetch(apiUrl("/api/inspect"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName:
              config.source === "camera"
                ? "watchdog-camera-frame.jpg"
                : "watchdog-screen-frame.jpg",
            mimeType: "image/jpeg",
            base64Data: captured.base64,
            prompt:
              `Proactive Visual Watchdog check on ${config.source} feed. Watch goal: "${goalText}". ` +
              "Evaluate strictly whether the watch goal condition is met, a notable event happened, or a clear error/completion appeared. " +
              "If nothing relevant to the watch goal occurred, respond with the exact token NO_TRIGGER and do not call any tool. " +
              "Otherwise respond in 1-2 crisp English sentences describing what triggered the watchdog.",
          }),
        });

        const data = await parseJsonResponse<{
          ok?: boolean;
          summary?: string;
          calls?: LiveToolCall[];
          sources?: GroundSource[];
          error?: string;
        }>(res);

        setLastCheckedAt(Date.now());
        if (!res.ok || !data.ok) {
          if (force && data.error) onError?.(data.error);
          return;
        }

        const summary = (data.summary ?? "").trim();
        const calls = data.calls ?? [];
        if (
          summary &&
          !/^NO_TRIGGER\b/i.test(summary) &&
          !/^NO_ISSUES\b/i.test(summary) &&
          (calls.length > 0 || summary.length > 10)
        ) {
          lastAlertAtRef.current = Date.now();
          onAlert({
            summary,
            source: config.source,
            calls,
            sources: data.sources ?? [],
          });
        }
      } catch {
        if (force) {
          onError?.("Visual Watchdog failed to reach inspection service.");
        }
      } finally {
        checkingRef.current = false;
        setChecking(false);
      }
    },
    [
      captureCameraFrame,
      captureScreenFrame,
      config.goal,
      config.sensitivity,
      config.source,
      feedReady,
      onAlert,
      onError,
    ]
  );

  useEffect(() => {
    if (!config.active || !feedReady) {
      lastSignatureRef.current = "";
      return;
    }

    const initialTimer = window.setTimeout(() => {
      const baseline =
        config.source === "camera" ? captureCameraFrame() : captureScreenFrame();
      if (baseline) {
        lastSignatureRef.current = baseline.signature;
      }
    }, 800);

    const intervalId = window.setInterval(() => {
      void runCheck(false);
    }, 2500);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [
    captureCameraFrame,
    captureScreenFrame,
    config.active,
    config.source,
    feedReady,
    runCheck,
  ]);

  return {
    checking,
    feedReady,
    lastCheckedAt,
    checkNow: () => void runCheck(true),
  };
}
