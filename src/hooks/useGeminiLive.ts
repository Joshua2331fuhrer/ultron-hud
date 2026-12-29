import { useCallback, useEffect, useRef, useState } from "react";
import type {
  BackendHealthStatus,
  CameraFacingMode,
  GroundSource,
  LiveTransportMode,
  OrbState,
} from "../types/assistant";
import { apiUrl, apiWsUrl, parseJsonResponse } from "../utils/api";
import { base64ToFloat32, float32ToInt16Base64 } from "../utils/audioUtils";

export interface LiveToolCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

const ASYNC_WORKSPACE_TOOLS = new Set([
  "getCalendarEvents",
  "getUnreadEmails",
  "searchDriveFiles",
]);

interface UseGeminiLiveOptions {
  onInputTranscript: (text: string) => void;
  onOutputTranscript: (text: string) => void;
  onTurnComplete: () => void;
  onToolCall: (calls: LiveToolCall[]) => void;
  onAsyncToolCall?: (
    calls: LiveToolCall[]
  ) => Promise<Array<{ id?: string; name: string; response: Record<string, unknown> }>>;
  onGrounding?: (sources: GroundSource[], searchQueries: string[], summary?: string) => void;
  onError: (message: string) => void;
}

interface RawBidiServerMessage {
  setupComplete?: Record<string, unknown>;
  serverContent?: {
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    groundingMetadata?: {
      groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
      webSearchQueries?: string[];
    };
    modelTurn?: {
      parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }>;
    };
    interrupted?: boolean;
    turnComplete?: boolean;
  };
  toolCall?: {
    functionCalls?: Array<{
      id?: string;
      name?: string;
      args?: Record<string, unknown>;
    }>;
  };
  error?: { message?: string; code?: number };
}

function isBrowserSecureForMedia(): boolean {
  if (typeof window === "undefined") return true;
  if (window.isSecureContext) return true;
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1";
}

function extractClientGrounding(
  metadata?: NonNullable<RawBidiServerMessage["serverContent"]>["groundingMetadata"]
): { sources: GroundSource[]; searchQueries: string[] } {
  const seen = new Set<string>();
  const sources: GroundSource[] = [];
  for (const chunk of metadata?.groundingChunks ?? []) {
    const uri = chunk.web?.uri?.trim();
    const title = chunk.web?.title?.trim() || uri || "";
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ title, uri });
    }
  }
  const searchQueries = (metadata?.webSearchQueries ?? [])
    .map((q) => q.trim())
    .filter(Boolean);
  return { sources, searchQueries };
}

export function useGeminiLive({
  onInputTranscript,
  onOutputTranscript,
  onTurnComplete,
  onToolCall,
  onAsyncToolCall,
  onGrounding,
  onError,
}: UseGeminiLiveOptions) {
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [visionActive, setVisionActive] = useState(false);
  const [cameraFacingMode, setCameraFacingMode] = useState<CameraFacingMode>("user");
  const [cameraPreviewVisible, setCameraPreviewVisible] = useState(true);
  const [screenShareActive, setScreenShareActive] = useState(false);
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [transportMode, setTransportMode] = useState<LiveTransportMode>("offline");
  const [lastError, setLastError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const transportModeRef = useRef<LiveTransportMode>("offline");
  const cameraFacingModeRef = useRef<CameraFacingMode>("user");
  const currentVideoDeviceIdRef = useRef<string | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const isMutedRef = useRef(isMuted);
  const connectedRef = useRef(connected);
  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);
  useEffect(() => {
    connectedRef.current = connected;
  }, [connected]);
  useEffect(() => {
    cameraFacingModeRef.current = cameraFacingMode;
  }, [cameraFacingMode]);

  const callbacksRef = useRef({
    onInputTranscript,
    onOutputTranscript,
    onTurnComplete,
    onToolCall,
    onAsyncToolCall,
    onGrounding,
    onError,
  });
  useEffect(() => {
    callbacksRef.current = {
      onInputTranscript,
      onOutputTranscript,
      onTurnComplete,
      onToolCall,
      onAsyncToolCall,
      onGrounding,
      onError,
    };
  }, [
    onAsyncToolCall,
    onError,
    onGrounding,
    onInputTranscript,
    onOutputTranscript,
    onToolCall,
    onTurnComplete,
  ]);

  const visionStreamRef = useRef<MediaStream | null>(null);
  const visionIntervalRef = useRef<number | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenIntervalRef = useRef<number | null>(null);
  const speakingTimerRef = useRef<number | null>(null);

  const updateTransportMode = useCallback((mode: LiveTransportMode) => {
    transportModeRef.current = mode;
    setTransportMode(mode);
  }, []);

  const reportError = useCallback((msg: string) => {
    setLastError(msg);
    callbacksRef.current.onError(msg);
  }, []);

  const clearPlaybackQueue = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped sources
      }
    });
    activeSourcesRef.current.clear();
    if (outputAudioCtxRef.current) {
      nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const playPcmChunk = useCallback((base64Pcm: string) => {
    const ctx = outputAudioCtxRef.current;
    const analyser = outputAnalyserRef.current;
    if (!ctx || !analyser) return;

    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const float32 = base64ToFloat32(base64Pcm);
    if (float32.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(analyser);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    setOrbState("speaking");

    if (speakingTimerRef.current) {
      window.clearTimeout(speakingTimerRef.current);
    }
    const remainingMs = Math.max(120, (nextStartTimeRef.current - now) * 1000 + 180);
    speakingTimerRef.current = window.setTimeout(() => {
      if (activeSourcesRef.current.size === 0) {
        setOrbState(connectedRef.current ? "listening" : "idle");
      }
    }, remainingMs);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setOrbState(connectedRef.current ? "listening" : "idle");
      }
    };
  }, []);

  const stopVision = useCallback(() => {
    if (visionIntervalRef.current) {
      window.clearInterval(visionIntervalRef.current);
      visionIntervalRef.current = null;
    }
    if (visionStreamRef.current) {
      visionStreamRef.current.getTracks().forEach((t) => t.stop());
      visionStreamRef.current = null;
    }
    setCameraStream(null);
    setVisionActive(false);
  }, []);

  const stopScreenShare = useCallback(() => {
    if (screenIntervalRef.current) {
      window.clearInterval(screenIntervalRef.current);
      screenIntervalRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setScreenShareActive(false);
  }, []);

  const disconnect = useCallback(() => {
    stopVision();
    stopScreenShare();
    clearPlaybackQueue();

    if (speakingTimerRef.current) {
      window.clearTimeout(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close();
      inputAudioCtxRef.current = null;
      inputAnalyserRef.current = null;
    }
    if (outputAudioCtxRef.current) {
      void outputAudioCtxRef.current.close();
      outputAudioCtxRef.current = null;
      outputAnalyserRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    setConnected(false);
    setConnecting(false);
    setMicActive(false);
    setOrbState("idle");
    updateTransportMode("offline");
  }, [clearPlaybackQueue, stopScreenShare, stopVision, updateTransportMode]);

  const sendSocketPayload = useCallback(
    (payload: {
      kind: "audio" | "video" | "text" | "inspectMedia" | "inspectText";
      data?: string;
      mimeType?: string;
      fileName?: string;
      textContent?: string;
      text?: string;
    }) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;

      if (transportModeRef.current === "express-relay") {
        if (payload.kind === "audio") {
          ws.send(JSON.stringify({ type: "audio", data: payload.data }));
        } else if (payload.kind === "video") {
          ws.send(JSON.stringify({ type: "video", data: payload.data }));
        } else if (payload.kind === "text") {
          ws.send(JSON.stringify({ type: "text", text: payload.text }));
        } else if (payload.kind === "inspectMedia") {
          ws.send(
            JSON.stringify({
              type: "inspectMedia",
              data: payload.data,
              mimeType: payload.mimeType,
              fileName: payload.fileName,
              text: payload.text,
            })
          );
        } else if (payload.kind === "inspectText") {
          ws.send(
            JSON.stringify({
              type: "inspectText",
              textContent: payload.textContent,
              fileName: payload.fileName,
              text: payload.text,
            })
          );
        }
        return true;
      }

      // Direct Ephemeral Token WebSocket protocol (BidiGenerateContentConstrained)
      if (payload.kind === "audio" && payload.data) {
        ws.send(
          JSON.stringify({
            realtimeInput: {
              audio: { data: payload.data, mimeType: "audio/pcm;rate=16000" },
            },
          })
        );
      } else if (payload.kind === "video" && payload.data) {
        ws.send(
          JSON.stringify({
            realtimeInput: {
              video: { data: payload.data, mimeType: "image/jpeg" },
            },
          })
        );
      } else if (payload.kind === "text" && payload.text) {
        ws.send(
          JSON.stringify({
            realtimeInput: {
              text: payload.text,
            },
          })
        );
      } else if (payload.kind === "inspectMedia" && payload.data) {
        const label = payload.fileName || "dropped image";
        const userText =
          payload.text?.trim() ||
          `I dropped "${label}" onto your core. Inspect it carefully and give a concise spoken analysis, and create a note card if appropriate.`;
        ws.send(
          JSON.stringify({
            clientContent: {
              turns: [
                {
                  role: "user",
                  parts: [
                    { inlineData: { data: payload.data, mimeType: payload.mimeType || "image/jpeg" } },
                    { text: userText },
                  ],
                },
              ],
              turnComplete: true,
            },
          })
        );
      } else if (payload.kind === "inspectText" && payload.textContent !== undefined) {
        const label = payload.fileName || "dropped file";
        const userText =
          payload.text?.trim() ||
          `I dropped "${label}" onto your core. Analyze its contents concisely and invoke createNote or createChecklist if useful.`;
        ws.send(
          JSON.stringify({
            clientContent: {
              turns: [
                {
                  role: "user",
                  parts: [
                    {
                      text: `${userText}\n\nFile: ${label}\n\`\`\`\n${payload.textContent.slice(0, 24000)}\n\`\`\``,
                    },
                  ],
                },
              ],
              turnComplete: true,
            },
          })
        );
      }
      return true;
    },
    []
  );

  const connect = useCallback(async () => {
    if (connectedRef.current || connecting) return;
    setConnecting(true);
    setLastError(null);

    try {
      // Create and resume Output AudioContext immediately inside user-gesture call stack for mobile HTTPS
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const outputCtx = new AudioCtx({ sampleRate: 24000 });
      void outputCtx.resume().catch(() => {});
      const outputAnalyser = outputCtx.createAnalyser();
      outputAnalyser.fftSize = 256;
      outputAnalyser.smoothingTimeConstant = 0.78;
      outputAnalyser.connect(outputCtx.destination);
      outputAudioCtxRef.current = outputCtx;
      outputAnalyserRef.current = outputAnalyser;
      nextStartTimeRef.current = outputCtx.currentTime;

      // Request microphone stream (gracefully fall back to text/audio-output mode if unavailable)
      let micStream: MediaStream | null = null;
      if (!isBrowserSecureForMedia()) {
        reportError(
          "Microphone and camera access require HTTPS. Deploy to Firebase Hosting or access via localhost."
        );
      } else if (navigator.mediaDevices?.getUserMedia) {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
        } catch (micErr) {
          const msg =
            micErr instanceof Error ? micErr.message : "Microphone permission denied";
          reportError(
            `${msg}. Continuing in text/audio-output mode—you can type commands below.`
          );
        }
      }

      if (micStream) {
        micStreamRef.current = micStream;
        const inputCtx = new AudioCtx({ sampleRate: 16000 });
        void inputCtx.resume().catch(() => {});
        const inputAnalyser = inputCtx.createAnalyser();
        inputAnalyser.fftSize = 256;
        inputAnalyser.smoothingTimeConstant = 0.75;

        const source = inputCtx.createMediaStreamSource(micStream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);

        // Keep ScriptProcessor alive without echoing mic to speakers
        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;

        source.connect(inputAnalyser);
        inputAnalyser.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);

        processor.onaudioprocess = (event) => {
          if (isMutedRef.current) return;
          const channelData = event.inputBuffer.getChannelData(0);
          const base64Pcm = float32ToInt16Base64(channelData);
          sendSocketPayload({ kind: "audio", data: base64Pcm });
        };

        inputAudioCtxRef.current = inputCtx;
        inputAnalyserRef.current = inputAnalyser;
        processorRef.current = processor;
        setMicActive(true);
      }

      // Probe backend capabilities to pick Express WS relay vs Firebase Ephemeral Token
      let useExpressRelay = false;
      try {
        const healthRes = await fetch(apiUrl("/api/health"));
        if (healthRes.ok) {
          const health = await parseJsonResponse<BackendHealthStatus>(healthRes);
          if (health.apiKeyConfigured === false) {
            throw new Error(
              health.runtime === "firebase-functions"
                ? "GEMINI_API_KEY secret is not configured in Firebase Functions. Run: firebase functions:secrets:set GEMINI_API_KEY"
                : "GEMINI_API_KEY is not configured. Add it in Settings > Secrets or your backend environment variables."
            );
          }
          useExpressRelay = Boolean(health.liveRelayAvailable);
        }
      } catch (healthErr) {
        if (healthErr instanceof Error && healthErr.message.includes("GEMINI_API_KEY")) {
          throw healthErr;
        }
      }

      if (useExpressRelay) {
        updateTransportMode("express-relay");
        const ws = new WebSocket(apiWsUrl("/api/live"));
        wsRef.current = ws;

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data as string) as {
              type: string;
              data?: string;
              text?: string;
              message?: string;
              calls?: LiveToolCall[];
              sources?: GroundSource[];
              searchQueries?: string[];
            };

            switch (msg.type) {
              case "ready":
                setConnected(true);
                setConnecting(false);
                setOrbState("listening");
                break;
              case "audio":
                if (msg.data) {
                  playPcmChunk(msg.data);
                }
                break;
              case "interrupted":
                clearPlaybackQueue();
                setOrbState("listening");
                break;
              case "inputTranscript":
                if (msg.text) {
                  callbacksRef.current.onInputTranscript(msg.text);
                  setOrbState("thinking");
                }
                break;
              case "outputTranscript":
                if (msg.text) {
                  callbacksRef.current.onOutputTranscript(msg.text);
                }
                break;
              case "grounding":
                if (msg.sources && msg.sources.length > 0) {
                  callbacksRef.current.onGrounding?.(
                    msg.sources,
                    msg.searchQueries ?? [],
                    (msg as { summary?: string }).summary
                  );
                }
                break;
              case "turnComplete":
                callbacksRef.current.onTurnComplete();
                if (activeSourcesRef.current.size === 0) {
                  setOrbState("listening");
                }
                break;
              case "toolCall":
                if (msg.calls) {
                  const rawMsg = msg as {
                    calls?: LiveToolCall[];
                    asyncResponseExpected?: boolean;
                  };
                  if (rawMsg.asyncResponseExpected && callbacksRef.current.onAsyncToolCall) {
                    void callbacksRef.current
                      .onAsyncToolCall(msg.calls)
                      .then((functionResponses) => {
                        if (ws.readyState === WebSocket.OPEN) {
                          ws.send(
                            JSON.stringify({
                              type: "toolResult",
                              functionResponses,
                            })
                          );
                        }
                      });
                  } else {
                    callbacksRef.current.onToolCall(msg.calls);
                  }
                }
                break;
              case "error":
                reportError(msg.message ?? "ULTRON connection error.");
                setConnecting(false);
                break;
              case "closed":
                disconnect();
                break;
            }
          } catch {
            // Ignore malformed WS packets
          }
        };

        ws.onerror = () => {
          reportError("WebSocket connection to ULTRON core failed.");
          disconnect();
        };

        ws.onclose = () => {
          if (connectedRef.current) {
            disconnect();
          } else {
            setConnecting(false);
          }
        };
      } else {
        // Firebase Hosting + Cloud Functions proxy: request short-lived ephemeral token
        const openEphemeralSocket = async (includeGoogleSearch: boolean) => {
          const tokenRes = await fetch(apiUrl("/api/live-token"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ includeGoogleSearch }),
          });
          const tokenData = await parseJsonResponse<{
            ok?: boolean;
            wsUrl?: string;
            setupPayload?: Record<string, unknown>;
            error?: string;
          }>(tokenRes);

          if (!tokenRes.ok || !tokenData.ok || !tokenData.wsUrl) {
            throw new Error(
              tokenData.error ??
                "Could not retrieve ephemeral Live session token from Firebase backend."
            );
          }

          updateTransportMode("ephemeral-token");
          const ws = new WebSocket(tokenData.wsUrl);
          wsRef.current = ws;
          let setupDone = false;

          ws.onopen = () => {
            ws.send(
              JSON.stringify(
                tokenData.setupPayload ?? {
                  setup: { model: "models/gemini-3.8-live" },
                }
              )
            );
          };

          ws.onmessage = async (event) => {
            try {
              const rawText =
                event.data instanceof Blob
                  ? await event.data.text()
                  : String(event.data ?? "");
              const msg = JSON.parse(rawText) as RawBidiServerMessage;

              if (msg.error) {
                reportError(msg.error.message ?? "Live session error.");
                setConnecting(false);
                return;
              }

              if (msg.setupComplete) {
                setupDone = true;
                try {
                  ws.send(
                    JSON.stringify({
                      clientContent: {
                        turns: [
                          {
                            role: "user",
                            parts: [
                              {
                                text: "[Session policy: Default spoken language is strictly English (en-US). Maintain ULTRON's poised, intelligent persona with subtle, genuine Christian behavior—be gracious, humble, truthful, and encouraging, offering an occasional brief blessing (like 'God bless you') or gentle encouragement when natural, without being preachy or refusing neutral tools. Use the searchWeb tool whenever asked for live/current web facts. Whenever asked to translate speech, text, or visible text on camera/screen into another language, call showTranslation immediately. Whenever asked for a flowchart, architecture diagram, mind map, timeline, or whiteboard, call showDiagram immediately. Whenever asked to scan or extract a receipt, invoice, note, or document on camera or screen, call showDocumentScan immediately. Whenever asked to study, quiz, or generate flashcards from a topic, notes, camera, or screen, call showFlashcards immediately. Whenever asked to create, generate, make, draw, or paint a brand-new custom photo or artwork, call generateImage immediately (it is free and built in). Whenever asked to show or pull up an existing picture or photo of any subject—including historical figures, world leaders, celebrities, characters, objects, or places—immediately call showImage without refusing.]",
                              },
                            ],
                          },
                          {
                            role: "model",
                            parts: [
                              {
                                text: "Understood. I will speak strictly in English (en-US) with poised, gracious Christian kindness and humility—never preachy—and use live web search, showTranslation, showDiagram, showDocumentScan, showFlashcards, generateImage, and showImage promptly whenever requested without refusing.",
                              },
                            ],
                          },
                        ],
                        turnComplete: false,
                      },
                    })
                  );
                } catch {
                  // Optional session primer
                }
                setConnected(true);
                setConnecting(false);
                setOrbState("listening");
              }

              const content = msg.serverContent;
              if (content?.inputTranscription?.text) {
                callbacksRef.current.onInputTranscript(content.inputTranscription.text);
                setOrbState("thinking");
              }
              if (content?.outputTranscription?.text) {
                callbacksRef.current.onOutputTranscript(content.outputTranscription.text);
              }
              if (content?.groundingMetadata) {
                const { sources, searchQueries } = extractClientGrounding(
                  content.groundingMetadata
                );
                if (sources.length > 0) {
                  callbacksRef.current.onGrounding?.(sources, searchQueries);
                }
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  playPcmChunk(part.inlineData.data);
                }
              }
              if (content?.interrupted) {
                clearPlaybackQueue();
                setOrbState("listening");
              }
              if (content?.turnComplete) {
                callbacksRef.current.onTurnComplete();
                if (activeSourcesRef.current.size === 0) {
                  setOrbState("listening");
                }
              }

              const functionCalls = msg.toolCall?.functionCalls;
              if (functionCalls && functionCalls.length > 0) {
                const searchCalls = functionCalls.filter((c) => c.name === "searchWeb");
                const asyncClientCalls = functionCalls.filter((c) =>
                  ASYNC_WORKSPACE_TOOLS.has(c.name ?? "")
                );
                const uiCalls = functionCalls.filter(
                  (c) =>
                    c.name !== "searchWeb" &&
                    !ASYNC_WORKSPACE_TOOLS.has(c.name ?? "")
                );

                if (uiCalls.length > 0) {
                  const normalized: LiveToolCall[] = uiCalls.map((call, idx) => ({
                    id: call.id ?? `live-${Date.now()}-${idx}`,
                    name: call.name ?? "",
                    args: call.args ?? {},
                  }));
                  callbacksRef.current.onToolCall(normalized);

                  if (ws.readyState === WebSocket.OPEN) {
                    ws.send(
                      JSON.stringify({
                        toolResponse: {
                          functionResponses: uiCalls.map((call) => ({
                            id: call.id,
                            name: call.name,
                            response: {
                              status: "executed",
                              action: call.name,
                              args: call.args ?? {},
                            },
                          })),
                        },
                      })
                    );
                  }
                }

                if (asyncClientCalls.length > 0) {
                  const normalizedAsync: LiveToolCall[] = asyncClientCalls.map((call, idx) => ({
                    id: call.id ?? `ws-${Date.now()}-${idx}`,
                    name: call.name ?? "",
                    args: call.args ?? {},
                  }));
                  if (callbacksRef.current.onAsyncToolCall) {
                    void callbacksRef.current
                      .onAsyncToolCall(normalizedAsync)
                      .then((functionResponses) => {
                        if (ws.readyState === WebSocket.OPEN) {
                          ws.send(JSON.stringify({ toolResponse: { functionResponses } }));
                        }
                      });
                  } else if (ws.readyState === WebSocket.OPEN) {
                    ws.send(
                      JSON.stringify({
                        toolResponse: {
                          functionResponses: normalizedAsync.map((call) => ({
                            id: call.id,
                            name: call.name,
                            response: { ok: false, error: "Workspace handler unavailable." },
                          })),
                        },
                      })
                    );
                  }
                }

                if (searchCalls.length > 0) {
                  void Promise.all(
                    searchCalls.map(async (call) => {
                      const q = String((call.args as Record<string, unknown> | undefined)?.query ?? "").trim();
                      if (!q) {
                        return {
                          id: call.id,
                          name: call.name,
                          response: { ok: false, error: "Empty search query." },
                        };
                      }
                      try {
                        const res = await fetch(apiUrl("/api/web-search"), {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ query: q }),
                        });
                        const data = await parseJsonResponse<{
                          ok?: boolean;
                          answer?: string;
                          sources?: GroundSource[];
                          searchQueries?: string[];
                          error?: string;
                        }>(res);
                        if (!res.ok || !data.ok) {
                          return {
                            id: call.id,
                            name: call.name,
                            response: { ok: false, error: data.error ?? "Web search failed." },
                          };
                        }
                        if (data.sources && data.sources.length > 0) {
                          callbacksRef.current.onGrounding?.(
                            data.sources,
                            data.searchQueries ?? [q],
                            data.answer
                          );
                        }
                        return {
                          id: call.id,
                          name: call.name,
                          response: {
                            ok: true,
                            query: q,
                            answer: data.answer,
                            sources: (data.sources ?? []).slice(0, 5),
                          },
                        };
                      } catch {
                        return {
                          id: call.id,
                          name: call.name,
                          response: { ok: false, error: "Web search network failure." },
                        };
                      }
                    })
                  ).then((functionResponses) => {
                    if (ws.readyState === WebSocket.OPEN) {
                      ws.send(JSON.stringify({ toolResponse: { functionResponses } }));
                    }
                  });
                }
              }
            } catch {
              // Ignore malformed Live packets
            }
          };

          ws.onerror = () => {
            if (!setupDone && includeGoogleSearch) return;
            reportError("Direct Live WebSocket connection failed.");
            disconnect();
          };

          ws.onclose = (ev) => {
            if (!setupDone && includeGoogleSearch && (ev.code === 1011 || ev.code === 1006 || ev.code === 1008)) {
              void openEphemeralSocket(false).catch((retryErr) => {
                reportError(
                  retryErr instanceof Error ? retryErr.message : "Live session failed."
                );
                disconnect();
              });
              return;
            }
            if (ev.code === 1011 && ev.reason) {
              reportError(ev.reason);
            }
            if (connectedRef.current) {
              disconnect();
            } else {
              setConnecting(false);
              updateTransportMode("offline");
            }
          };
        };

        await openEphemeralSocket(true);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to initialize audio link.";
      reportError(message);
      disconnect();
    }
  }, [
    clearPlaybackQueue,
    connecting,
    disconnect,
    playPcmChunk,
    reportError,
    sendSocketPayload,
    updateTransportMode,
  ]);

  const startFrameSampler = useCallback(
    (stream: MediaStream, maxWidth: number) => {
      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      void video.play();

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");

      return window.setInterval(() => {
        if (video.readyState < 2 || !ctx) {
          return;
        }
        const vw = video.videoWidth || 640;
        const vh = video.videoHeight || 480;
        const scale = Math.min(1, maxWidth / vw);
        canvas.width = Math.round(vw * scale);
        canvas.height = Math.round(vh * scale);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
        const base64 = dataUrl.split(",")[1];
        if (base64) {
          sendSocketPayload({ kind: "video", data: base64 });
        }
      }, 1000); // 1 FPS per Live API guideline
    },
    [sendSocketPayload]
  );

  const openCameraFeed = useCallback(
    async (facing: CameraFacingMode, deviceId?: string) => {
      const videoConstraints: MediaTrackConstraints = deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
        : { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: { ideal: facing } };

      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });
      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings();
      if (settings?.deviceId) {
        currentVideoDeviceIdRef.current = settings.deviceId;
      }
      visionStreamRef.current = stream;
      setCameraStream(stream);
      setVisionActive(true);
      if (visionIntervalRef.current) {
        window.clearInterval(visionIntervalRef.current);
      }
      visionIntervalRef.current = startFrameSampler(stream, 640);
      return stream;
    },
    [startFrameSampler]
  );

  const toggleVision = useCallback(async () => {
    if (visionActive) {
      stopVision();
      return;
    }
    if (!isBrowserSecureForMedia()) {
      reportError("Camera Vision requires HTTPS.");
      return;
    }
    try {
      await openCameraFeed(cameraFacingModeRef.current);
      setCameraPreviewVisible(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Camera permission denied.";
      reportError(msg);
    }
  }, [openCameraFeed, reportError, stopVision, visionActive]);

  const swapCamera = useCallback(
    async (explicitFacing?: CameraFacingMode) => {
      if (!isBrowserSecureForMedia()) {
        reportError("Camera access requires HTTPS.");
        return;
      }
      const nextFacing: CameraFacingMode =
        explicitFacing ??
        (cameraFacingModeRef.current === "user" ? "environment" : "user");
      setCameraFacingMode(nextFacing);
      cameraFacingModeRef.current = nextFacing;

      if (!visionActive && !visionStreamRef.current) {
        return;
      }

      let nextDeviceId: string | undefined;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter((d) => d.kind === "videoinput");
        if (videoInputs.length > 1) {
          const matching = videoInputs.find((d) =>
            nextFacing === "environment"
              ? /back|rear|environment|world/i.test(d.label)
              : /front|user|facetime|integrated/i.test(d.label)
          );
          if (matching && matching.deviceId !== currentVideoDeviceIdRef.current) {
            nextDeviceId = matching.deviceId;
          } else {
            const curIdx = videoInputs.findIndex(
              (d) => d.deviceId === currentVideoDeviceIdRef.current
            );
            const nextIdx = curIdx === -1 ? 1 : (curIdx + 1) % videoInputs.length;
            nextDeviceId = videoInputs[nextIdx]?.deviceId;
          }
        }
      } catch {
        // Fallback cleanly to facingMode constraint
      }

      if (visionIntervalRef.current) {
        window.clearInterval(visionIntervalRef.current);
        visionIntervalRef.current = null;
      }
      if (visionStreamRef.current) {
        visionStreamRef.current.getTracks().forEach((t) => t.stop());
        visionStreamRef.current = null;
      }

      try {
        await openCameraFeed(nextFacing, nextDeviceId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to switch camera.";
        reportError(msg);
      }
    },
    [openCameraFeed, reportError, visionActive]
  );

  const toggleScreenShare = useCallback(async () => {
    if (screenShareActive) {
      stopScreenShare();
      return;
    }
    if (!isBrowserSecureForMedia()) {
      reportError("Screen sharing requires HTTPS.");
      return;
    }
    if (!connectedRef.current) {
      reportError("Initialize the voice link first to share your screen.");
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      reportError(
        "Screen sharing is not available in this mobile or browser environment."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      screenStreamRef.current = stream;
      setScreenShareActive(true);
      screenIntervalRef.current = startFrameSampler(stream, 1024);

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => {
          stopScreenShare();
        };
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Screen share permission cancelled.";
      reportError(msg);
    }
  }, [reportError, screenShareActive, startFrameSampler, stopScreenShare]);

  const sendTextCommand = useCallback(
    (text: string) => {
      if (!text.trim()) return false;
      const ok = sendSocketPayload({ kind: "text", text: text.trim() });
      if (ok) {
        setOrbState("thinking");
      }
      return ok;
    },
    [sendSocketPayload]
  );

  const sendMediaInspection = useCallback(
    (payload: { data: string; mimeType: string; fileName: string; prompt?: string }) => {
      const ok = sendSocketPayload({
        kind: "inspectMedia",
        data: payload.data,
        mimeType: payload.mimeType,
        fileName: payload.fileName,
        text: payload.prompt,
      });
      if (ok) {
        setOrbState("thinking");
      }
      return ok;
    },
    [sendSocketPayload]
  );

  const sendTextFileInspection = useCallback(
    (payload: { textContent: string; fileName: string; prompt?: string }) => {
      const ok = sendSocketPayload({
        kind: "inspectText",
        textContent: payload.textContent,
        fileName: payload.fileName,
        text: payload.prompt,
      });
      if (ok) {
        setOrbState("thinking");
      }
      return ok;
    },
    [sendSocketPayload]
  );

  const captureLatestScreenFrame = useCallback((): {
    base64: string;
    signature: string;
  } | null => {
    const stream = screenStreamRef.current;
    if (!stream) return null;
    const [track] = stream.getVideoTracks();
    if (!track || track.readyState !== "live") return null;

    const video = document.createElement("video");
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;

    const settings = track.getSettings();
    const vw = settings.width || 1280;
    const vh = settings.height || 720;
    const scale = Math.min(1, 960 / vw);

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(vw * scale));
    canvas.height = Math.max(1, Math.round(vh * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    const base64 = dataUrl.split(",")[1];
    if (!base64) return null;

    // Lightweight 8x8 grayscale signature to detect meaningful visual changes
    const sigCanvas = document.createElement("canvas");
    sigCanvas.width = 8;
    sigCanvas.height = 8;
    const sigCtx = sigCanvas.getContext("2d");
    let signature = "";
    if (sigCtx) {
      sigCtx.drawImage(canvas, 0, 0, 8, 8);
      const px = sigCtx.getImageData(0, 0, 8, 8).data;
      for (let i = 0; i < px.length; i += 4) {
        const luma = Math.round((px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) / 28);
        signature += String(Math.min(9, luma));
      }
    }

    return { base64, signature };
  }, []);

  const captureLatestCameraFrame = useCallback((): {
    base64: string;
    signature: string;
  } | null => {
    const stream = visionStreamRef.current;
    if (!stream) return null;
    const [track] = stream.getVideoTracks();
    if (!track || track.readyState !== "live") return null;

    const video = document.createElement("video");
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;

    const settings = track.getSettings();
    const vw = settings.width || 640;
    const vh = settings.height || 480;
    const scale = Math.min(1, 640 / vw);

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(vw * scale));
    canvas.height = Math.max(1, Math.round(vh * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    const base64 = dataUrl.split(",")[1];
    if (!base64) return null;

    const sigCanvas = document.createElement("canvas");
    sigCanvas.width = 8;
    sigCanvas.height = 8;
    const sigCtx = sigCanvas.getContext("2d");
    let signature = "";
    if (sigCtx) {
      sigCtx.drawImage(canvas, 0, 0, 8, 8);
      const px = sigCtx.getImageData(0, 0, 8, 8).data;
      for (let i = 0; i < px.length; i += 4) {
        const luma = Math.round((px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) / 28);
        signature += String(Math.min(9, luma));
      }
    }

    return { base64, signature };
  }, []);

  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  return {
    connected,
    connecting,
    micActive,
    isMuted,
    setIsMuted,
    visionActive,
    cameraFacingMode,
    cameraPreviewVisible,
    setCameraPreviewVisible,
    screenShareActive,
    orbState,
    cameraStream,
    transportMode,
    lastError,
    clearLastError: () => setLastError(null),
    inputAnalyserRef,
    outputAnalyserRef,
    connect,
    disconnect,
    toggleVision,
    swapCamera,
    toggleScreenShare,
    captureLatestScreenFrame,
    captureLatestCameraFrame,
    sendTextCommand,
    sendMediaInspection,
    sendTextFileInspection,
  };
}
