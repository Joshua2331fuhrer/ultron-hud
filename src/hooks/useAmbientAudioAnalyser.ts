import { useEffect, useRef, useState } from "react";

/**
 * Provides a standalone Web Audio AnalyserNode for Visualizer / Spectrum Mode
 * whenever the primary Gemini Live microphone stream is offline or muted.
 */
export function useAmbientAudioAnalyser(active: boolean, primaryMicLive: boolean) {
  const analyserRef = useRef<AnalyserNode | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ambientActive, setAmbientActive] = useState(false);

  useEffect(() => {
    const shouldCaptureAmbient = active && !primaryMicLive;

    if (!shouldCaptureAmbient) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (ctxRef.current) {
        void ctxRef.current.close().catch(() => {});
        ctxRef.current = null;
      }
      analyserRef.current = null;
      setAmbientActive(false);
      return;
    }

    let cancelled = false;

    const startAmbient = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: true,
          },
          video: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        if (ctx.state === "suspended") {
          await ctx.resume().catch(() => {});
        }
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        src.connect(analyser);

        streamRef.current = stream;
        ctxRef.current = ctx;
        analyserRef.current = analyser;
        setAmbientActive(true);
      } catch {
        setAmbientActive(false);
      }
    };

    void startAmbient();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (ctxRef.current) {
        void ctxRef.current.close().catch(() => {});
        ctxRef.current = null;
      }
      analyserRef.current = null;
      setAmbientActive(false);
    };
  }, [active, primaryMicLive]);

  return { ambientAnalyserRef: analyserRef, ambientActive };
}
