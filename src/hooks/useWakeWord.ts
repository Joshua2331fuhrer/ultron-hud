import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface UseWakeWordOptions {
  armed: boolean;
  paused: boolean;
  onWakeDetected: (trailingCommand?: string) => void;
  onError?: (message: string) => void;
}

function playWakeChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = "sine";
    osc2.type = "triangle";
    osc1.frequency.setValueAtTime(520, now);
    osc1.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    osc2.frequency.setValueAtTime(780, now + 0.08);
    osc2.frequency.exponentialRampToValueAtTime(1180, now + 0.24);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now + 0.08);
    osc1.stop(now + 0.36);
    osc2.stop(now + 0.36);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Audio chime optional
  }
}

function extractWakeCommand(transcript: string): { matched: boolean; trailing?: string } {
  const normalized = transcript.toLowerCase().trim();
  const match = normalized.match(/\b(?:hey|okay|ok|wake up|hi|hello)?\s*ultron\b[\s,.:;-]*(.*)$/i);
  if (!match) {
    return { matched: false };
  }
  const rawAfter = (match[1] ?? "").trim();
  return {
    matched: true,
    trailing: rawAfter.length >= 3 ? rawAfter : undefined,
  };
}

export function useWakeWord({
  armed,
  paused,
  onWakeDetected,
  onError,
}: UseWakeWordOptions) {
  const [supported] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  });

  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const lastTriggerRef = useRef(0);
  const restartTimerRef = useRef<number | null>(null);
  const callbacksRef = useRef({ onWakeDetected, onError });

  useEffect(() => {
    callbacksRef.current = { onWakeDetected, onError };
  }, [onWakeDetected, onError]);

  const stopRecognition = useCallback(() => {
    if (restartTimerRef.current) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    setListening(false);
  }, []);

  useEffect(() => {
    if (!armed || paused || !supported) {
      stopRecognition();
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;

    let cancelled = false;

    const startListener = () => {
      if (cancelled) return;
      try {
        const rec = new Ctor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = "en-US";

        rec.onresult = (event: SpeechRecognitionEventLike) => {
          const now = Date.now();
          if (now - lastTriggerRef.current < 2600) return;

          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            const phrase = res?.[0]?.transcript ?? "";
            const { matched, trailing } = extractWakeCommand(phrase);
            if (matched) {
              // Wait briefly for final transcript if user is still speaking a trailing command
              if (!res.isFinal && trailing && trailing.length < 12) {
                continue;
              }
              lastTriggerRef.current = now;
              playWakeChime();
              callbacksRef.current.onWakeDetected(res.isFinal ? trailing : undefined);
              break;
            }
          }
        };

        rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
          if (event.error === "not-allowed" || event.error === "service-not-allowed") {
            cancelled = true;
            setListening(false);
            callbacksRef.current.onError?.(
              "Microphone permission required for hands-free 'Hey Ultron' wake word."
            );
          }
        };

        rec.onend = () => {
          setListening(false);
          if (!cancelled) {
            restartTimerRef.current = window.setTimeout(() => {
              startListener();
            }, 450);
          }
        };

        recognitionRef.current = rec;
        rec.start();
        setListening(true);
      } catch {
        setListening(false);
      }
    };

    startListener();

    return () => {
      cancelled = true;
      stopRecognition();
    };
  }, [armed, paused, supported, stopRecognition]);

  return {
    supported,
    listening,
  };
}
