import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { APIProvider } from "@vis.gl/react-google-maps";
import {
  AlertCircle,
  FileUp,
  Hand,
  Image as ImageIcon,
  Layers,
  Mic,
  Orbit,
  Radio,
  Sparkles,
  X,
} from "lucide-react";
import { CameraVisionPreviewOverlay } from "./components/CameraVisionPreviewOverlay";
import { ContextCards } from "./components/ContextCards";
import { DeviceHubModal } from "./components/DeviceHubModal";
import { DocumentScanModal } from "./components/DocumentScanModal";
import { EnergyOrbCanvas } from "./components/EnergyOrbCanvas";
import { FlashcardCreateModal } from "./components/FlashcardCreateModal";
import { HandPreviewOverlay } from "./components/HandPreviewOverlay";
import { HudModeStrip } from "./components/HudModeStrip";
import { ImageStageOverlay } from "./components/ImageStageOverlay";
import { MobileCommandSheet } from "./components/MobileCommandSheet";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { ProfileBriefingModal } from "./components/ProfileBriefingModal";
import { StatusDiagnosticsModal } from "./components/StatusDiagnosticsModal";
import { TopHudBar } from "./components/TopHudBar";
import { TranscriptDrawer } from "./components/TranscriptDrawer";
import { WorkspaceActionConfirmModal } from "./components/WorkspaceActionConfirmModal";
import { useFirebase } from "./contexts/FirebaseContext";
import { useAmbientAudioAnalyser } from "./hooks/useAmbientAudioAnalyser";
import { useGeminiLive, type LiveToolCall } from "./hooks/useGeminiLive";
import { useHandGestures } from "./hooks/useHandGestures";
import { useVisualWatchdog } from "./hooks/useVisualWatchdog";
import { useWakeWord } from "./hooks/useWakeWord";
import {
  createCalendarEvent,
  createDriveNoteFile,
  fetchUpcomingCalendarEvents,
  fetchUnreadPriorityEmails,
  searchDriveFiles,
  WorkspaceAuthError,
} from "./services/googleWorkspace";
import { apiUrl, parseJsonResponse } from "./utils/api";
import { processDroppedFile } from "./utils/fileUtils";
import {
  THEMES,
  type BackendHealthStatus,
  type CameraFacingMode,
  type ChartSeriesPoint,
  type ContextCardData,
  type DiagramCardData,
  type DiagramEdge,
  type DiagramNode,
  type DisplayedImage,
  type DocumentField,
  type DocumentLineItem,
  type DocumentScanCardData,
  type FlashcardDeckCardData,
  type FlashcardItem,
  type GroundSource,
  type HudMode,
  type MapPlaceResult,
  type PendingWorkspaceMutation,
  type SmartDevice,
  type ThemeId,
  type TranscriptEntry,
  type WatchdogConfig,
} from "./types/assistant";

const THEME_ORDER: ThemeId[] = ["cyber-cyan", "solar-gold", "neon-crimson"];
const DEVICES_STORAGE_KEY = "jarvis_connected_devices_v1";

const DEFAULT_DEVICES: SmartDevice[] = [
  {
    id: "dev-workstation",
    name: "Main Workstation",
    room: "Command Desk",
    kind: "workstation",
    online: true,
    active: true,
  },
  {
    id: "dev-lights",
    name: "Studio Key Lights",
    room: "Studio",
    kind: "light",
    online: true,
    active: true,
    value: 80,
    unit: "%",
  },
  {
    id: "dev-audio",
    name: "Acoustic Array",
    room: "Studio",
    kind: "audio",
    online: true,
    active: true,
    value: 65,
    unit: "%",
  },
  {
    id: "dev-lock",
    name: "Lab Smart Lock",
    room: "Perimeter",
    kind: "lock",
    online: true,
    active: true,
  },
  {
    id: "dev-climate",
    name: "Climate Node",
    room: "Lab",
    kind: "climate",
    online: true,
    active: true,
    value: 70,
    unit: "°F",
  },
];

function extractExplicitImageSubjectClient(rawText: string): string | null {
  const cleaned = rawText
    .replace(/^(?:hey\s+ultron|ultron|jarvis)[,\s:]+/i, "")
    .replace(/^(?:can you|could you|would you|please|kindly)\s+/i, "")
    .trim();

  const patterns = [
    /^(?:show|display|project|pull up|view|find)\s+(?:me\s+)?(?:an?\s+|the\s+)?(?:image|picture|photo|photograph|portrait|pic|wallpaper|illustration)\s+(?:of|for)\s+(.+?)[.?!]*$/i,
    /^(?:show|display|project|pull up)\s+(?:me\s+)?(.+?)(?:\s+(?:image|picture|photo|photograph|portrait|pic))?[.?!]*$/i,
  ];

  const nonImageHudTerms =
    /\b(map|maps|chart|charts|graph|code|script|snippet|calendar|schedule|agenda|email|emails|gmail|inbox|drive|file|files|note|notes|checklist|todo|to-do|timer|countdown|watchdog|device|devices|camera|screen|preview|card|cards|briefing|mode|weather|forecast|news|status|calculation|transcript|location|directions|route)\b/i;

  for (let i = 0; i < patterns.length; i++) {
    const match = cleaned.match(patterns[i]);
    if (!match?.[1]) continue;
    const subject = match[1]
      .replace(/^(?:a|an|the|some)\s+/i, "")
      .replace(/\b(?:please|right now|now|on the hud|on screen|on my screen)\b/gi, "")
      .trim();
    if (!subject || subject.length < 2) continue;
    if (i === 1 && nonImageHudTerms.test(subject)) continue;
    return subject;
  }

  return null;
}

function extractExplicitGenerateImagePromptClient(rawText: string): string | null {
  const cleaned = rawText
    .replace(/^(?:hey\s+ultron|ultron|jarvis)[,\s:]+/i, "")
    .replace(/^(?:can you|could you|would you|please|kindly)\s+/i, "")
    .trim();

  const patterns = [
    /^(?:create|generate|make|render|design|imagine|synthesize)\s+(?:me\s+)?(?:a\s+|an\s+|some\s+)?(?:free\s+|custom\s+|ai\s+|new\s+|original\s+)*(?:image|picture|photo|photograph|portrait|pic|wallpaper|illustration|artwork|painting|drawing|render|poster|avatar)\s+(?:of|showing|depicting|with|for)\s+(.+?)[.?!]*$/i,
    /^(?:draw|paint|sketch|illustrate)\s+(?:me\s+)?(.+?)[.?!]*$/i,
  ];

  const nonPhotoTerms =
    /\b(note|notes|checklist|todo|to-do|timer|countdown|code|script|snippet|chart|graph|map|calendar|event|schedule|email|gmail|drive|file|document|calculation|briefing|summary|plan|app|website|function)\b/i;

  for (const pat of patterns) {
    const match = cleaned.match(pat);
    if (!match?.[1]) continue;
    const subject = match[1]
      .replace(/^(?:a|an|the|some)\s+/i, "")
      .replace(/\b(?:please|for free|for me|right now|now|on the hud|on screen|on my screen)\b/gi, "")
      .trim();
    if (!subject || subject.length < 2) continue;
    if (nonPhotoTerms.test(subject)) continue;
    return subject;
  }

  return null;
}

async function brandPhotoWithUltronWatermark(
  imageUrl: string,
  cropBottomWatermark: boolean,
  accentHex: string
): Promise<string> {
  if (typeof document === "undefined") return imageUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || 512;
        const srcH = img.naturalHeight || 512;
        const cropH = cropBottomWatermark ? Math.max(64, Math.round(srcH * 0.9)) : srcH;

        const canvas = document.createElement("canvas");
        canvas.width = srcW;
        canvas.height = cropH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(imageUrl);
          return;
        }

        ctx.drawImage(img, 0, 0, srcW, cropH, 0, 0, srcW, cropH);

        // Stamp sleek ultron.ai HUD watermark badge in bottom-right corner
        const fontSize = Math.max(12, Math.round(srcW * 0.024));
        const label = "ultron.ai";
        ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        const textWidth = ctx.measureText(label).width;
        const padX = Math.round(fontSize * 0.72);
        const padY = Math.round(fontSize * 0.42);
        const dotR = Math.max(2.5, Math.round(fontSize * 0.2));
        const dotGap = Math.round(fontSize * 0.45);
        const boxW = Math.round(padX * 2 + dotR * 2 + dotGap + textWidth);
        const boxH = Math.round(fontSize + padY * 2);
        const margin = Math.max(10, Math.round(srcW * 0.022));
        const x = srcW - boxW - margin;
        const y = cropH - boxH - margin;
        const radius = Math.round(boxH * 0.35);

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x, y, boxW, boxH, radius);
        ctx.fillStyle = "rgba(6, 12, 22, 0.76)";
        ctx.fill();
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = accentHex;
        ctx.globalAlpha = 0.72;
        ctx.stroke();

        // Glowing accent dot
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(x + padX + dotR, y + boxH / 2, dotR, 0, Math.PI * 2);
        ctx.fillStyle = accentHex;
        ctx.fill();

        // ultron.ai label
        ctx.fillStyle = "#f1f5f9";
        ctx.textBaseline = "middle";
        ctx.fillText(label, x + padX + dotR * 2 + dotGap, y + boxH / 2 + 0.5);
        ctx.restore();

        resolve(canvas.toDataURL("image/webp", 0.92));
      } catch {
        resolve(imageUrl);
      }
    };
    img.onerror = () => resolve(imageUrl);
    img.src = imageUrl;
  });
}

function loadSavedDevices(): SmartDevice[] {
  try {
    const raw = localStorage.getItem(DEVICES_STORAGE_KEY);
    if (!raw) return DEFAULT_DEVICES;
    const parsed = JSON.parse(raw) as SmartDevice[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_DEVICES;
  } catch {
    return DEFAULT_DEVICES;
  }
}

export default function App() {
  const {
    user,
    signingIn,
    workspaceToken,
    profile,
    cloudCards,
    cloudTranscripts,
    cloudLoaded,
    signInWithGoogle,
    connectWorkspace,
    clearWorkspaceToken,
    signOutUser,
    updateProfilePrefs,
    saveCardToCloud,
    deleteCardFromCloud,
    saveTranscriptToCloud,
    clearCloudTranscripts,
  } = useFirebase();

  const [theme, setTheme] = useState<ThemeId>("cyber-cyan");
  const [hudMode, setHudMode] = useState<HudMode>("standard");
  const [visualizerMode, setVisualizerMode] = useState(false);
  const [watchdog, setWatchdog] = useState<WatchdogConfig>({
    active: false,
    source: "screen",
    goal: "",
    sensitivity: "medium",
    triggerCount: 0,
  });
  const [resetNonce, setResetNonce] = useState(0);
  const [gesturesActive, setGesturesActive] = useState(false);
  const [showGesturePreview, setShowGesturePreview] = useState(true);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileHudView, setMobileHudView] = useState<"orb" | "cards" | "stage">("orb");
  const [pendingWorkspaceMutation, setPendingWorkspaceMutation] =
    useState<PendingWorkspaceMutation | null>(null);
  const [submittingWorkspaceMutation, setSubmittingWorkspaceMutation] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [inspectingFile, setInspectingFile] = useState(false);
  const [askingQuestion, setAskingQuestion] = useState(false);
  const [backendHealth, setBackendHealth] = useState<BackendHealthStatus | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    () => (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || ""
  );
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [wakeWordArmed, setWakeWordArmed] = useState(false);

  const hydratedUidRef = useRef<string | null>(null);
  const dragDepthRef = useRef(0);
  const lastPreviewUrlRef = useRef<{ url: string; fileName: string } | null>(null);
  const uploadedImagesRef = useRef<DisplayedImage[]>([]);
  const pendingWakeCommandRef = useRef<string | null>(null);
  const pendingGroundingRef = useRef<{
    sources: GroundSource[];
    searchQueries: string[];
  } | null>(null);

  const [cards, setCards] = useState<ContextCardData[]>([]);
  const [focusedCardId, setFocusedCardId] = useState<string | null>(null);
  const [displayedImages, setDisplayedImages] = useState<DisplayedImage[]>([]);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [generatingImageTitle, setGeneratingImageTitle] = useState<string | null>(null);
  const [translatingView, setTranslatingView] = useState(false);
  const [retranslatingCardId, setRetranslatingCardId] = useState<string | null>(null);
  const [scanningDocument, setScanningDocument] = useState(false);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [creatingFlashcards, setCreatingFlashcards] = useState(false);
  const [flashcardModalOpen, setFlashcardModalOpen] = useState(false);
  const connectedRef = useRef(false);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const transcriptsRef = useRef<TranscriptEntry[]>(transcripts);
  useEffect(() => {
    transcriptsRef.current = transcripts;
  }, [transcripts]);

  const cardsRef = useRef<ContextCardData[]>(cards);
  useEffect(() => {
    cardsRef.current = cards;
  }, [cards]);

  const imagesRef = useRef<DisplayedImage[]>(displayedImages);
  useEffect(() => {
    imagesRef.current = displayedImages;
  }, [displayedImages]);

  const [devices, setDevices] = useState<SmartDevice[]>(loadSavedDevices);
  const [notice, setNotice] = useState<{ kind: "error" | "info"; text: string } | null>(
    null
  );
  const [muteBadgeText, setMuteBadgeText] = useState<string | null>(null);
  const [apiKeyMissing, setApiKeyMissing] = useState(false);

  const handPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeSpeakerTurnRef = useRef<"user" | "assistant" | null>(null);
  const lastLiveStreamSpeakerRef = useRef<"user" | "assistant" | null>(null);
  const lastUserVoiceTextRef = useRef<string>("");
  const showImageCalledInTurnRef = useRef<boolean>(false);
  const muteBadgeTimeoutRef = useRef<number | null>(null);
  const noticeTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(DEVICES_STORAGE_KEY, JSON.stringify(devices));
    } catch {
      // Ignore storage quota errors
    }
  }, [devices]);

  const showNotice = useCallback((text: string, kind: "error" | "info" = "info") => {
    setNotice({ kind, text });
    if (noticeTimeoutRef.current) window.clearTimeout(noticeTimeoutRef.current);
    noticeTimeoutRef.current = window.setTimeout(() => {
      setNotice(null);
    }, 6500);
  }, []);

  const refreshBackendHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const res = await fetch(apiUrl("/api/health"));
      if (!res.ok) {
        throw new Error(`Health check returned HTTP ${res.status}`);
      }
      const data = await parseJsonResponse<BackendHealthStatus>(res);
      setBackendHealth({ ...data, checkedAt: Date.now() });
      setApiKeyMissing(data.apiKeyConfigured === false);
    } catch (err) {
      setBackendHealth({
        ok: false,
        checkedAt: Date.now(),
        error:
          err instanceof Error
            ? err.message
            : "Backend proxy (/api/health) unreachable.",
      });
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    void refreshBackendHealth();
  }, [refreshBackendHealth]);

  useEffect(() => {
    if (mapsApiKey) return;
    void fetch(apiUrl("/api/maps/config"))
      .then((res) => (res.ok ? parseJsonResponse<{ ok?: boolean; apiKey?: string }>(res) : null))
      .then((data: { ok?: boolean; apiKey?: string } | null) => {
        if (data?.ok && data.apiKey) {
          setMapsApiKey(data.apiKey);
        }
      })
      .catch(() => {});
  }, [mapsApiKey]);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", onQuota);
    return () => window.removeEventListener("gmp-quota-exceeded", onQuota);
  }, []);

  // Countdown timer ticker
  useEffect(() => {
    const id = window.setInterval(() => {
      setCards((prev) => {
        let changed = false;
        const next = prev.map((card) => {
          if (card.type === "timer" && card.running && card.remainingSeconds > 0) {
            changed = true;
            const remaining = card.remainingSeconds - 1;
            return {
              ...card,
              remainingSeconds: remaining,
              running: remaining > 0,
            };
          }
          return card;
        });
        return changed ? next : prev;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const dispatchDeviceWebhook = useCallback(
    async (device: SmartDevice): Promise<{ ok: boolean; message: string }> => {
      if (!device.webhookUrl) {
        return { ok: true, message: "Updated local device state." };
      }
      try {
        const res = await fetch(apiUrl("/api/devices/webhook"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: device.webhookUrl,
            method: device.webhookMethod ?? "POST",
            authHeader: device.webhookAuthHeader ?? "",
            payload: {
              entity_id: device.entityId || undefined,
              device: device.name,
              active: device.active,
              value: device.value,
            },
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          status?: number;
          error?: string;
        };
        if (!data.ok) {
          return {
            ok: false,
            message: data.error ?? `Endpoint returned HTTP ${data.status ?? 500}`,
          };
        }
        return {
          ok: true,
          message: `Synced with endpoint (HTTP ${data.status ?? 200})`,
        };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : "Webhook dispatch failed",
        };
      }
    },
    []
  );

  const cycleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = THEME_ORDER[(THEME_ORDER.indexOf(prev) + 1) % THEME_ORDER.length];
      showNotice(`HUD Theme switched to ${THEMES[next].label}`, "info");
      void updateProfilePrefs({ preferredTheme: next });
      return next;
    });
  }, [showNotice, updateProfilePrefs]);

  // Hydrate cards, transcripts & user preferences once after Google Sign-In
  useEffect(() => {
    if (!user) {
      hydratedUidRef.current = null;
      return;
    }
    if (profile && hydratedUidRef.current !== user.uid) {
      setTheme(profile.preferredTheme);
      setHudMode(profile.hudMode);
      setWakeWordArmed(profile.wakeWordArmed);
      if (profile.hudMode === "debug") {
        setWatchdog((prev) => ({ ...prev, active: true, source: "screen" }));
      }
    }
    if (cloudLoaded && hydratedUidRef.current !== user.uid) {
      hydratedUidRef.current = user.uid;
      if (cloudCards.length > 0) {
        setCards((prev) => {
          const cloudIds = new Set(cloudCards.map((c) => c.id));
          const merged = [...cloudCards, ...prev.filter((c) => !cloudIds.has(c.id))];
          return merged.slice(0, 30);
        });
      }
      if (cloudTranscripts.length > 0) {
        setTranscripts((prev) => {
          const cloudIds = new Set(cloudTranscripts.map((t) => t.id));
          const merged = [...cloudTranscripts, ...prev.filter((t) => !cloudIds.has(t.id))];
          return merged.slice(-45);
        });
      }
      showNotice(
        `Cloud Memory synced (${cloudCards.length} saved card${cloudCards.length === 1 ? "" : "s"})`,
        "info"
      );
    }
  }, [cloudCards, cloudLoaded, cloudTranscripts, profile, showNotice, user]);

  const appendCardAndSync = useCallback(
    (card: ContextCardData) => {
      setCards((prev) => [card, ...prev]);
      setFocusedCardId(card.id);
      if (typeof window !== "undefined" && window.innerWidth < 768) {
        setMobileHudView("cards");
      }
      if (user) {
        void saveCardToCloud(card);
      }
    },
    [saveCardToCloud, user]
  );

  const dismissCardAndSync = useCallback(
    (id: string) => {
      setCards((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (next.length === 0) {
          setMobileHudView((curr) => (curr === "cards" ? "orb" : curr));
        }
        return next;
      });
      setFocusedCardId((curr) => (curr === id ? null : curr));
      if (user) {
        void deleteCardFromCloud(id);
      }
    },
    [deleteCardFromCloud, user]
  );

  const appendTranscript = useCallback(
    (speaker: "user" | "assistant", text: string) => {
      const trimmed = text;
      if (!trimmed) return;
      setTranscripts((prev) => {
        if (
          activeSpeakerTurnRef.current === speaker &&
          prev.length > 0 &&
          prev[prev.length - 1].speaker === speaker
        ) {
          const updated = [...prev];
          const last = updated[updated.length - 1];
          updated[updated.length - 1] = {
            ...last,
            text: `${last.text}${trimmed}`,
          };
          return updated;
        }
        activeSpeakerTurnRef.current = speaker;
        const nextEntry: TranscriptEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          speaker,
          text: trimmed.trimStart(),
          timestamp: Date.now(),
        };
        return [...prev.slice(-44), nextEntry];
      });
    },
    []
  );

  const executeWorkspaceReadTool = useCallback(
    async (
      name: string,
      args: Record<string, unknown>,
      tokenOverride?: string | null
    ): Promise<Record<string, unknown>> => {
      const token = tokenOverride ?? workspaceToken;
      if (!token) {
        showNotice(
          "Google Workspace access needed — open Profile & click Sign in with Google.",
          "info"
        );
        return {
          ok: false,
          authRequired: true,
          message:
            "Google Workspace access is not authorized yet. Ask the user to sign in with Google in the Memory & Workspace panel.",
        };
      }

      try {
        if (name === "getCalendarEvents") {
          const daysAhead =
            args.daysAhead !== undefined ? Number(args.daysAhead) : 7;
          const query = args.query ? String(args.query) : undefined;
          const events = await fetchUpcomingCalendarEvents(token, daysAhead, query);

          const lines =
            events.length === 0
              ? "No upcoming Calendar events found for this window."
              : events
                  .map((ev) => {
                    const startLabel = ev.start
                      ? new Date(ev.start).toLocaleString("en-US", {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      : "All day";
                    return `• ${ev.summary} (${startLabel})${ev.location ? ` @ ${ev.location}` : ""}`;
                  })
                  .join("\n");

          const sources: GroundSource[] = events
            .filter((ev) => Boolean(ev.htmlLink))
            .slice(0, 5)
            .map((ev) => ({ title: ev.summary, uri: ev.htmlLink! }));

          appendCardAndSync({
            id: `${Date.now()}-cal`,
            type: "note",
            title: query ? `Calendar · ${query}` : `Upcoming Schedule (${events.length})`,
            category: "Google Calendar",
            content: lines,
            sources: sources.length > 0 ? sources : undefined,
            createdAt: Date.now(),
          });

          return { ok: true, count: events.length, events };
        }

        if (name === "getUnreadEmails") {
          const query = args.query ? String(args.query) : "is:unread";
          const maxResults =
            args.maxResults !== undefined ? Number(args.maxResults) : 6;
          const messages = await fetchUnreadPriorityEmails(token, query, maxResults);

          const lines =
            messages.length === 0
              ? `No Gmail messages matched "${query}".`
              : messages
                  .map(
                    (m) =>
                      `• ${m.subject}\n  From: ${m.from}${m.snippet ? `\n  ${m.snippet.slice(0, 140)}` : ""}`
                  )
                  .join("\n\n");

          appendCardAndSync({
            id: `${Date.now()}-gmail`,
            type: "note",
            title: `Gmail · ${messages.length} Message${messages.length === 1 ? "" : "s"}`,
            category: "Gmail",
            content: lines,
            createdAt: Date.now(),
          });

          return { ok: true, count: messages.length, messages };
        }

        if (name === "searchDriveFiles") {
          const query = args.query ? String(args.query) : undefined;
          const files = await searchDriveFiles(token, query, 8);

          const lines =
            files.length === 0
              ? `No Google Drive files matched${query ? ` "${query}"` : ""}.`
              : files
                  .map(
                    (f) =>
                      `• ${f.name} (${f.mimeType.split(".").pop() || f.mimeType})`
                  )
                  .join("\n");

          const sources: GroundSource[] = files
            .filter((f) => Boolean(f.webViewLink))
            .slice(0, 5)
            .map((f) => ({ title: f.name, uri: f.webViewLink! }));

          appendCardAndSync({
            id: `${Date.now()}-drive`,
            type: "note",
            title: query ? `Drive · "${query}"` : `Recent Drive Files (${files.length})`,
            category: "Google Drive",
            content: lines,
            sources: sources.length > 0 ? sources : undefined,
            createdAt: Date.now(),
          });

          return { ok: true, count: files.length, files };
        }

        return { ok: false, error: `Unknown Workspace tool: ${name}` };
      } catch (err) {
        if (err instanceof WorkspaceAuthError) {
          clearWorkspaceToken();
          showNotice(err.message, "error");
          return { ok: false, authRequired: true, error: err.message };
        }
        const msg = err instanceof Error ? err.message : "Workspace query failed.";
        showNotice(msg, "error");
        return { ok: false, error: msg };
      }
    },
    [appendCardAndSync, clearWorkspaceToken, showNotice, workspaceToken]
  );

  const handleWorkspaceQuickAction = useCallback(
    async (action: "calendar" | "gmail" | "drive") => {
      let token = workspaceToken;
      if (!token) {
        try {
          token = await connectWorkspace();
          if (token) {
            showNotice("Google Workspace connected (Calendar · Gmail · Drive)", "info");
          }
        } catch (err) {
          showNotice(
            err instanceof Error ? err.message : "Google Workspace sign-in canceled.",
            "error"
          );
          return;
        }
      }
      if (!token) return;

      const toolName =
        action === "calendar"
          ? "getCalendarEvents"
          : action === "gmail"
            ? "getUnreadEmails"
            : "searchDriveFiles";
      await executeWorkspaceReadTool(toolName, {}, token);
    },
    [connectWorkspace, executeWorkspaceReadTool, showNotice, workspaceToken]
  );

  const triggerDailyBriefing = useCallback(
    async (topicOverride?: string) => {
      const openTasks = cardsRef.current
        .filter((c) => c.type === "checklist")
        .flatMap((c) =>
          c.type === "checklist"
            ? c.items.filter((i) => !i.done).map((i) => `${c.title}: ${i.label}`)
            : []
        )
        .slice(0, 8);
      const savedNotes = cardsRef.current
        .filter((c) => c.type === "note")
        .slice(0, 4)
        .map((c) => (c.type === "note" ? `${c.title}: ${c.content.slice(0, 140)}` : ""));
      const focusTopic =
        topicOverride?.trim() ||
        profile?.briefingTopic?.trim() ||
        "global technology & science highlights";

      let calendarSummary = "";
      let gmailSummary = "";
      if (workspaceToken) {
        const [calRes, mailRes] = await Promise.allSettled([
          fetchUpcomingCalendarEvents(workspaceToken, 2),
          fetchUnreadPriorityEmails(workspaceToken, "is:unread", 4),
        ]);
        if (calRes.status === "fulfilled" && calRes.value.length > 0) {
          calendarSummary =
            "Upcoming Google Calendar events:\n- " +
            calRes.value
              .slice(0, 5)
              .map((ev) => `${ev.summary} (${ev.start})`)
              .join("\n- ");
        }
        if (mailRes.status === "fulfilled" && mailRes.value.length > 0) {
          gmailSummary =
            "Recent unread Gmail messages:\n- " +
            mailRes.value
              .slice(0, 4)
              .map((m) => `${m.subject} from ${m.from}`)
              .join("\n- ");
        }
      }

      setAskingQuestion(true);
      try {
        const prompt = [
          `Compile my executive Daily Briefing right now in English (today is ${new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}).`,
          `Focus topic / weather / news: ${focusTopic}.`,
          calendarSummary,
          gmailSummary,
          openTasks.length > 0
            ? `My open saved tasks:\n- ${openTasks.join("\n- ")}`
            : "No pending checklist items currently pinned.",
          savedNotes.length > 0 ? `Recent saved notes:\n- ${savedNotes.join("\n- ")}` : "",
          "Use live web search for fresh updates on the focus topic, and call createNote with category 'Daily Briefing' containing concise bullet sections for Top Updates, Schedule/Inbox Highlights (if provided), and Action Priorities.",
        ]
          .filter(Boolean)
          .join("\n\n");

        const res = await fetch(apiUrl("/api/ask"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: prompt }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          answer?: string;
          sources?: GroundSource[];
          error?: string;
        };
        if (!data.ok) {
          throw new Error(data.error ?? "Briefing generation failed.");
        }

        const card: ContextCardData = {
          id: `${Date.now()}-briefing`,
          type: "note",
          title: `Daily Briefing · ${focusTopic.slice(0, 42)}`,
          category: "Daily Briefing",
          content: data.answer || "Briefing ready.",
          sources: data.sources && data.sources.length > 0 ? data.sources : undefined,
          createdAt: Date.now(),
        };
        appendCardAndSync(card);
        if (data.answer) {
          activeSpeakerTurnRef.current = null;
          appendTranscript("assistant", data.answer);
          activeSpeakerTurnRef.current = null;
          if (user) {
            void saveTranscriptToCloud({
              id: `${Date.now()}-brief-msg`,
              speaker: "assistant",
              text: data.answer,
              timestamp: Date.now(),
            });
          }
        }
        showNotice("Daily Briefing compiled", "info");
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Briefing failed.";
        showNotice(msg, "error");
      } finally {
        setAskingQuestion(false);
      }
    },
    [
      appendCardAndSync,
      appendTranscript,
      profile?.briefingTopic,
      saveTranscriptToCloud,
      showNotice,
      user,
      workspaceToken,
    ]
  );

  const applyHudMode = useCallback(
    (
      nextMode: HudMode,
      options?: { taskLabel?: string; focusMinutes?: number; silent?: boolean }
    ) => {
      setHudMode(nextMode);
      let nextTheme: ThemeId = theme;

      if (nextMode === "standard") {
        nextTheme = "cyber-cyan";
        setWatchdog((prev) => ({ ...prev, active: false }));
      } else if (nextMode === "focus") {
        nextTheme = "cyber-cyan";
        setWatchdog((prev) => ({ ...prev, active: false }));
        const mins = Math.max(5, Math.min(120, options?.focusMinutes ?? 25));
        const hasRunningTimer = cardsRef.current.some(
          (c) => c.type === "timer" && c.running
        );
        if (!hasRunningTimer) {
          appendCardAndSync({
            id: `${Date.now()}-focus-timer`,
            type: "timer",
            label: options?.taskLabel?.trim() || "Deep Focus Session",
            totalSeconds: mins * 60,
            remainingSeconds: mins * 60,
            running: true,
            createdAt: Date.now(),
          });
        }
      } else if (nextMode === "debug") {
        nextTheme = "neon-crimson";
        setWatchdog((prev) => ({
          ...prev,
          active: true,
          source: "screen",
          goal:
            prev.goal ||
            "Detect build errors, terminal tracebacks, or runtime exceptions.",
        }));
      } else if (nextMode === "briefing") {
        nextTheme = "solar-gold";
        setWatchdog((prev) => ({ ...prev, active: false }));
        void triggerDailyBriefing(options?.taskLabel);
      }

      setTheme(nextTheme);
      if (user) {
        void updateProfilePrefs({ hudMode: nextMode, preferredTheme: nextTheme });
      }
      if (!options?.silent) {
        showNotice(
          `Spatial HUD: ${nextMode.charAt(0).toUpperCase() + nextMode.slice(1)} Mode`,
          "info"
        );
      }
    },
    [appendCardAndSync, showNotice, theme, triggerDailyBriefing, updateProfilePrefs, user]
  );

  const handleToggleHudMode = useCallback(
    (clickedMode: HudMode) => {
      if (clickedMode !== "standard" && hudMode === clickedMode) {
        applyHudMode("standard", { silent: true });
        showNotice(
          `${clickedMode.charAt(0).toUpperCase() + clickedMode.slice(1)} disabled — Standard Mode restored`,
          "info"
        );
        return;
      }
      applyHudMode(clickedMode);
    },
    [applyHudMode, hudMode, showNotice]
  );

  const handleDisconnectWorkspace = useCallback(() => {
    clearWorkspaceToken();
    showNotice("Google Workspace disconnected", "info");
  }, [clearWorkspaceToken, showNotice]);

  const handleToolCall = useCallback(
    (calls: LiveToolCall[], attachedSources?: GroundSource[]) => {
      for (const call of calls) {
        const args = call.args ?? {};
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        if (call.name === "createNote") {
          const attached = lastPreviewUrlRef.current;
          const grounding = attachedSources ?? pendingGroundingRef.current?.sources;
          appendCardAndSync({
            id,
            type: "note",
            title: String(args.title ?? "Field Note"),
            content: String(args.content ?? ""),
            category: args.category ? String(args.category) : undefined,
            imagePreviewUrl: attached?.url,
            fileName: attached?.fileName,
            sources: grounding && grounding.length > 0 ? grounding : undefined,
            createdAt: Date.now(),
          });
          lastPreviewUrlRef.current = null;
          if (grounding && grounding.length > 0) {
            pendingGroundingRef.current = null;
          }
        } else if (call.name === "startTimer") {
          const duration = Math.max(1, Math.round(Number(args.durationSeconds ?? 60)));
          appendCardAndSync({
            id,
            type: "timer",
            label: String(args.label ?? "Countdown"),
            totalSeconds: duration,
            remainingSeconds: duration,
            running: true,
            createdAt: Date.now(),
          });
        } else if (call.name === "createChecklist") {
          const rawItems = Array.isArray(args.items) ? args.items : [];
          const grounding = attachedSources ?? pendingGroundingRef.current?.sources;
          appendCardAndSync({
            id,
            type: "checklist",
            title: String(args.title ?? "Checklist"),
            items: rawItems.map((label, idx) => ({
              id: `${id}-${idx}`,
              label: String(label),
              done: false,
            })),
            sources: grounding && grounding.length > 0 ? grounding : undefined,
            createdAt: Date.now(),
          });
          if (grounding && grounding.length > 0) {
            pendingGroundingRef.current = null;
          }
        } else if (call.name === "showCalculation") {
          const grounding = attachedSources ?? pendingGroundingRef.current?.sources;
          appendCardAndSync({
            id,
            type: "calculation",
            expression: String(args.expression ?? ""),
            result: String(args.result ?? ""),
            unit: args.unit ? String(args.unit) : undefined,
            explanation: args.explanation ? String(args.explanation) : undefined,
            sources: grounding && grounding.length > 0 ? grounding : undefined,
            createdAt: Date.now(),
          });
          if (grounding && grounding.length > 0) {
            pendingGroundingRef.current = null;
          }
        } else if (call.name === "setHudMode") {
          const rawMode = String(args.mode ?? "standard").toLowerCase();
          const validMode: HudMode =
            rawMode === "focus" || rawMode === "debug" || rawMode === "briefing"
              ? rawMode
              : "standard";
          applyHudMode(validMode, {
            taskLabel: args.taskLabel ? String(args.taskLabel) : undefined,
            focusMinutes:
              args.focusMinutes !== undefined ? Number(args.focusMinutes) : undefined,
          });
        } else if (call.name === "runBriefing") {
          void triggerDailyBriefing(args.topic ? String(args.topic) : undefined);
        } else if (call.name === "controlDevice") {
          const targetName = String(args.deviceName ?? "").toLowerCase();
          const action = String(args.action ?? "toggle").toLowerCase();
          const numVal =
            args.value !== undefined && !Number.isNaN(Number(args.value))
              ? Number(args.value)
              : undefined;

          setDevices((prev) =>
            prev.map((dev) => {
              if (!dev.name.toLowerCase().includes(targetName) && !targetName.includes(dev.name.toLowerCase())) {
                return dev;
              }
              const nextActive =
                action === "on"
                  ? true
                  : action === "off"
                    ? false
                    : action === "set"
                      ? true
                      : !dev.active;
              const updated: SmartDevice = {
                ...dev,
                active: nextActive,
                value: numVal !== undefined ? numVal : dev.value,
                lastSynced: Date.now(),
              };
              if (updated.webhookUrl) {
                void dispatchDeviceWebhook(updated);
              }
              showNotice(
                `${updated.name} set to ${updated.active ? "Active" : "Standby"}${
                  updated.value !== undefined ? ` (${updated.value}${updated.unit ?? ""})` : ""
                }`,
                "info"
              );
              return updated;
            })
          );
        } else if (call.name === "switchTheme") {
          const requested = String(args.theme ?? "") as ThemeId;
          if (THEME_ORDER.includes(requested)) {
            setTheme(requested);
            showNotice(`HUD Theme switched to ${THEMES[requested].label}`, "info");
          }
        } else if (call.name === "showImage") {
          showImageCalledInTurnRef.current = true;
          const query = String(args.query ?? "").trim();
          const title = args.title ? String(args.title).trim() : undefined;
          if (!query) continue;

          const qLower = query.toLowerCase();
          const matchedUpload =
            qLower.includes("upload") ||
            qLower.includes("dropped") ||
            qLower.includes("my image") ||
            qLower.includes("my photo")
              ? uploadedImagesRef.current[0]
              : uploadedImagesRef.current.find((u) =>
                  u.title.toLowerCase().includes(qLower)
                );

          if (matchedUpload) {
            const reprojected: DisplayedImage = {
              ...matchedUpload,
              id: `${Date.now()}-img`,
              title: title || matchedUpload.title,
              createdAt: Date.now(),
            };
            setDisplayedImages((prev) => [
              reprojected,
              ...prev.filter((p) => p.imageUrl !== reprojected.imageUrl).slice(0, 11),
            ]);
            setActiveImageIndex(0);
            if (typeof window !== "undefined" && window.innerWidth < 768) {
              setMobileHudView("stage");
            }
            showNotice(`Displaying image: ${reprojected.title}`, "info");
          } else {
            void fetch(apiUrl("/api/image-search"), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ query, title }),
            })
              .then(async (res) => {
                const imgData = (await res.json()) as {
                  ok?: boolean;
                  imageUrl?: string;
                  title?: string;
                  pageUrl?: string;
                  sourceLabel?: string;
                  error?: string;
                };
                if (!res.ok || !imgData.ok || !imgData.imageUrl) {
                  showNotice(
                    imgData.error ?? `No image found for "${query}".`,
                    "error"
                  );
                  return;
                }
                const entry: DisplayedImage = {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  title: imgData.title ?? title ?? query,
                  query,
                  imageUrl: imgData.imageUrl,
                  pageUrl: imgData.pageUrl,
                  sourceLabel: imgData.sourceLabel,
                  createdAt: Date.now(),
                };
                setDisplayedImages((prev) => [
                  entry,
                  ...prev.filter((p) => p.imageUrl !== entry.imageUrl).slice(0, 11),
                ]);
                setActiveImageIndex(0);
                if (typeof window !== "undefined" && window.innerWidth < 768) {
                  setMobileHudView("stage");
                }
                showNotice(`Displaying image: ${entry.title}`, "info");
              })
              .catch(() => {
                showNotice(`Failed to load image for "${query}".`, "error");
              });
          }
        } else if (call.name === "generateImage") {
          showImageCalledInTurnRef.current = true;
          const prompt = String(args.prompt ?? "").trim();
          const title = args.title ? String(args.title).trim() : undefined;
          const aspectRatio = args.aspectRatio ? String(args.aspectRatio).trim() : undefined;
          const style = args.style ? String(args.style).trim() : undefined;
          if (!prompt) continue;

          const label = title || (prompt.length > 42 ? `${prompt.slice(0, 39).trim()}...` : prompt);
          setGeneratingImageTitle(label);
          if (typeof window !== "undefined" && window.innerWidth < 768) {
            setMobileHudView("stage");
          }
          showNotice(`Creating free AI photo: ${label}...`, "info");

          void fetch(apiUrl("/api/image-generate"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prompt, title: label, aspectRatio, style }),
          })
            .then(async (res) => {
              const imgData = (await res.json()) as {
                ok?: boolean;
                imageUrl?: string;
                title?: string;
                sourceLabel?: string;
                hasUpstreamWatermark?: boolean;
                error?: string;
              };
              if (!res.ok || !imgData.ok || !imgData.imageUrl) {
                showNotice(
                  imgData.error ?? `Could not generate photo for "${label}".`,
                  "error"
                );
                return;
              }
              const activeThemeId =
                (document.documentElement.getAttribute("data-theme") as ThemeId) ||
                "cyber-cyan";
              const brandedUrl = await brandPhotoWithUltronWatermark(
                imgData.imageUrl,
                Boolean(imgData.hasUpstreamWatermark),
                THEMES[activeThemeId]?.accentHex ?? "#00f0ff"
              );
              const entry: DisplayedImage = {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                title: imgData.title ?? label,
                query: prompt,
                imageUrl: brandedUrl,
                sourceLabel: "ultron.ai",
                createdAt: Date.now(),
              };
              setDisplayedImages((prev) => [
                entry,
                ...prev.filter((p) => p.imageUrl !== entry.imageUrl).slice(0, 11),
              ]);
              setActiveImageIndex(0);
              if (typeof window !== "undefined" && window.innerWidth < 768) {
                setMobileHudView("stage");
              }
              showNotice(`Created free AI photo: ${entry.title}`, "info");
            })
            .catch(() => {
              showNotice(`Failed to generate photo for "${label}".`, "error");
            })
            .finally(() => {
              setGeneratingImageTitle((curr) => (curr === label ? null : curr));
            });
        } else if (call.name === "removeImage") {
          const target = String(args.target ?? "").trim().toLowerCase();
          const clearAllKeywords = new Set([
            "",
            "all",
            "current",
            "image",
            "images",
            "photo",
            "photos",
            "picture",
            "pictures",
            "this",
            "that",
            "it",
            "everything",
          ]);

          if (clearAllKeywords.has(target)) {
            setDisplayedImages([]);
            setActiveImageIndex(0);
            setCards((prev) =>
              prev.map((c) =>
                c.type === "note" && c.imagePreviewUrl
                  ? { ...c, imagePreviewUrl: undefined }
                  : c
              )
            );
            showNotice("Image removed from HUD.", "info");
          } else {
            setDisplayedImages((prev) => {
              const filtered = prev.filter(
                (img) =>
                  !img.title.toLowerCase().includes(target) &&
                  !img.query.toLowerCase().includes(target)
              );
              const next = filtered.length === prev.length ? prev.slice(1) : filtered;
              setActiveImageIndex((idx) => Math.max(0, Math.min(idx, next.length - 1)));
              return next;
            });
            setCards((prev) =>
              prev.map((c) =>
                c.type === "note" &&
                c.imagePreviewUrl &&
                (c.title.toLowerCase().includes(target) ||
                  (c.fileName ?? "").toLowerCase().includes(target))
                  ? { ...c, imagePreviewUrl: undefined }
                  : c
              )
            );
            showNotice(`Removed image matching "${args.target}"`, "info");
          }
        } else if (call.name === "showCode") {
          const grounding = attachedSources ?? pendingGroundingRef.current?.sources;
          appendCardAndSync({
            id,
            type: "code",
            title: String(args.title ?? "Code Projection"),
            language: String(args.language ?? "typescript"),
            code: String(args.code ?? ""),
            explanation: args.explanation ? String(args.explanation) : undefined,
            sources: grounding && grounding.length > 0 ? grounding : undefined,
            createdAt: Date.now(),
          });
          if (grounding && grounding.length > 0) {
            pendingGroundingRef.current = null;
          }
        } else if (call.name === "showChart") {
          const grounding = attachedSources ?? pendingGroundingRef.current?.sources;
          const rawChartType = String(args.chartType ?? "bar").toLowerCase();
          const chartType: "bar" | "line" | "donut" =
            rawChartType === "line" || rawChartType === "donut" ? rawChartType : "bar";
          const rawSeries = Array.isArray(args.series) ? args.series : [];
          const series: ChartSeriesPoint[] = rawSeries
            .map((item) => {
              const rec = (item ?? {}) as { label?: unknown; value?: unknown };
              return {
                label: String(rec.label ?? "Item"),
                value: Number(rec.value ?? 0),
              };
            })
            .filter((pt) => !Number.isNaN(pt.value));

          appendCardAndSync({
            id,
            type: "chart",
            title: String(args.title ?? "Data Telemetry"),
            chartType,
            unit: args.unit ? String(args.unit) : undefined,
            summary: args.summary ? String(args.summary) : undefined,
            series,
            sources: grounding && grounding.length > 0 ? grounding : undefined,
            createdAt: Date.now(),
          });
          if (grounding && grounding.length > 0) {
            pendingGroundingRef.current = null;
          }
        } else if (call.name === "showMap") {
          const query = String(args.query ?? "").trim();
          if (!query) continue;
          const title = args.title ? String(args.title).trim() : query;
          const zoom = Math.max(
            3,
            Math.min(18, Number(args.zoom ?? 13) || 13)
          );
          const rawMapType = String(args.mapType ?? "roadmap").toLowerCase();
          const mapType: "roadmap" | "satellite" | "hybrid" | "terrain" =
            rawMapType === "satellite" ||
            rawMapType === "hybrid" ||
            rawMapType === "terrain"
              ? rawMapType
              : "roadmap";
          const grounding = attachedSources ?? pendingGroundingRef.current?.sources;

          setCards((prev) => [
            {
              id,
              type: "map",
              title,
              query,
              zoom,
              mapType,
              places: [],
              loading: true,
              sources: grounding && grounding.length > 0 ? grounding : undefined,
              createdAt: Date.now(),
            },
            ...prev,
          ]);
          setFocusedCardId(id);
          if (grounding && grounding.length > 0) {
            pendingGroundingRef.current = null;
          }

          void fetch(apiUrl("/api/maps/search"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query }),
          })
            .then(async (res) => {
              const mapData = (await res.json()) as {
                ok?: boolean;
                places?: MapPlaceResult[];
                quotaExceeded?: boolean;
                error?: string;
              };
              if (res.status === 429 || mapData.quotaExceeded) {
                window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
              }
              setCards((prev) =>
                prev.map((c) => {
                  if (c.id !== id || c.type !== "map") return c;
                  if (!res.ok || !mapData.ok || !mapData.places?.length) {
                    const failedCard: ContextCardData = {
                      ...c,
                      loading: false,
                      error:
                        mapData.error ??
                        `Unable to resolve Google Maps coordinates for "${query}".`,
                    };
                    return failedCard;
                  }
                  const resolvedCard: ContextCardData = {
                    ...c,
                    loading: false,
                    places: mapData.places,
                    title: args.title ? title : mapData.places[0].name || title,
                  };
                  if (user) {
                    void saveCardToCloud(resolvedCard);
                  }
                  return resolvedCard;
                })
              );
            })
            .catch(() => {
              setCards((prev) =>
                prev.map((c) =>
                  c.id === id && c.type === "map"
                    ? {
                        ...c,
                        loading: false,
                        error: `Failed to reach Google Maps Places proxy for "${query}".`,
                      }
                    : c
                )
              );
            });
        } else if (call.name === "removeMap") {
          const target = String(args.target ?? "").trim().toLowerCase();
          const clearAllKeywords = new Set([
            "",
            "all",
            "current",
            "map",
            "maps",
            "location",
            "locations",
            "this",
            "that",
            "it",
            "everything",
          ]);

          const currentMaps = cardsRef.current.filter((c) => c.type === "map");
          if (currentMaps.length === 0) {
            showNotice("No active map cards on HUD.", "info");
            continue;
          }

          let idsToRemove: string[];
          if (clearAllKeywords.has(target)) {
            idsToRemove = currentMaps.map((m) => m.id);
          } else {
            const matched = currentMaps.filter(
              (m) =>
                m.type === "map" &&
                (m.title.toLowerCase().includes(target) ||
                  m.query.toLowerCase().includes(target) ||
                  m.places.some((p) => p.name.toLowerCase().includes(target)))
            );
            idsToRemove =
              matched.length > 0 ? matched.map((m) => m.id) : [currentMaps[0].id];
          }

          const removeSet = new Set(idsToRemove);
          setCards((prev) => prev.filter((c) => !removeSet.has(c.id)));
          setFocusedCardId((curr) => (curr && removeSet.has(curr) ? null : curr));
          if (user) {
            idsToRemove.forEach((mapId) => {
              void deleteCardFromCloud(mapId);
            });
          }
          showNotice(
            clearAllKeywords.has(target)
              ? "Map removed from HUD."
              : `Removed map matching "${args.target}"`,
            "info"
          );
        } else if (call.name === "removeCard") {
          const target = String(args.target ?? "").trim().toLowerCase();
          const rawType = String(args.cardType ?? "any").trim().toLowerCase();
          const currentCards = cardsRef.current;

          if (currentCards.length === 0) {
            showNotice("No active cards on HUD.", "info");
            continue;
          }

          const clearAllWords = new Set([
            "all",
            "everything",
            "all cards",
            "cards",
          ]);
          const currentWords = new Set(["", "current", "this", "that", "it", "focused", "latest"]);

          const matchesCardType = (c: ContextCardData, typeFilter: string): boolean => {
            if (!typeFilter || typeFilter === "any" || typeFilter === "all") return true;
            if (c.type === typeFilter) return true;
            if (c.type === "note") {
              const cat = (c.category ?? "").toLowerCase();
              const ttl = c.title.toLowerCase();
              if (typeFilter === "briefing") {
                return cat.includes("briefing") || ttl.includes("briefing");
              }
              if (typeFilter === "calendar") {
                return cat.includes("calendar") || ttl.includes("calendar") || ttl.includes("schedule");
              }
              if (typeFilter === "gmail") {
                return cat.includes("gmail") || ttl.includes("gmail");
              }
              if (typeFilter === "drive") {
                return cat.includes("drive") || ttl.includes("drive");
              }
              if (typeFilter === "watchdog") {
                return cat.includes("watchdog") || ttl.includes("watchdog");
              }
              if (typeFilter === "search") {
                return cat.includes("search");
              }
            }
            if (
              (typeFilter === "translation" ||
                typeFilter === "translate" ||
                typeFilter === "translator") &&
              c.type === "translation"
            ) {
              return true;
            }
            if (
              (typeFilter === "diagram" ||
                typeFilter === "diagrams" ||
                typeFilter === "flowchart" ||
                typeFilter === "architecture" ||
                typeFilter === "mindmap" ||
                typeFilter === "timeline" ||
                typeFilter === "whiteboard") &&
              c.type === "diagram"
            ) {
              return true;
            }
            if (
              (typeFilter === "document" ||
                typeFilter === "receipt" ||
                typeFilter === "invoice" ||
                typeFilter === "scan" ||
                typeFilter === "scanner") &&
              c.type === "document"
            ) {
              return true;
            }
            if (
              (typeFilter === "flashcard" ||
                typeFilter === "flashcards" ||
                typeFilter === "deck" ||
                typeFilter === "study" ||
                typeFilter === "quiz") &&
              c.type === "flashcards"
            ) {
              return true;
            }
            return false;
          };

          const cardSearchText = (c: ContextCardData): string => {
            if (c.type === "note") {
              return `${c.title} ${c.category ?? ""} ${c.content} ${c.fileName ?? ""}`.toLowerCase();
            }
            if (c.type === "timer") {
              return `timer countdown ${c.label}`.toLowerCase();
            }
            if (c.type === "checklist") {
              return `checklist tasks ${c.title} ${c.items.map((i) => i.label).join(" ")}`.toLowerCase();
            }
            if (c.type === "calculation") {
              return `calculation math ${c.expression} ${c.result} ${c.explanation ?? ""}`.toLowerCase();
            }
            if (c.type === "code") {
              return `code ${c.title} ${c.language} ${c.explanation ?? ""}`.toLowerCase();
            }
            if (c.type === "chart") {
              return `chart graph ${c.title} ${c.summary ?? ""}`.toLowerCase();
            }
            if (c.type === "translation") {
              return `translation translate ${c.title} ${c.sourceLanguage} ${c.targetLanguage} ${c.sourceText} ${c.translatedText}`.toLowerCase();
            }
            if (c.type === "diagram") {
              return `diagram whiteboard flowchart architecture mindmap timeline ${c.title} ${c.diagramType} ${c.summary ?? ""} ${c.nodes.map((n) => n.label).join(" ")}`.toLowerCase();
            }
            if (c.type === "document") {
              return `document receipt invoice scan scanner ${c.title} ${c.documentType} ${c.summary} ${c.fields.map((f) => `${f.label} ${f.value}`).join(" ")}`.toLowerCase();
            }
            if (c.type === "flashcards") {
              return `flashcard flashcards study quiz deck ${c.title} ${c.topic} ${c.summary ?? ""} ${c.cards.map((f) => `${f.front} ${f.back}`).join(" ")}`.toLowerCase();
            }
            return `map location ${c.title} ${c.query} ${c.places.map((p) => p.name).join(" ")}`.toLowerCase();
          };

          let idsToRemove: string[] = [];

          if (rawType === "all" || (clearAllWords.has(target) && (rawType === "any" || rawType === ""))) {
            idsToRemove = currentCards.map((c) => c.id);
          } else {
            const typeCandidates = currentCards.filter((c) => matchesCardType(c, rawType));
            const pool = typeCandidates.length > 0 ? typeCandidates : currentCards;

            if (clearAllWords.has(target)) {
              idsToRemove = pool.map((c) => c.id);
            } else if (currentWords.has(target)) {
              const focused =
                focusedCardId && pool.some((c) => c.id === focusedCardId)
                  ? focusedCardId
                  : pool[0].id;
              idsToRemove = [focused];
            } else {
              const matched = pool.filter((c) => cardSearchText(c).includes(target));
              if (matched.length > 0) {
                idsToRemove = matched.map((c) => c.id);
              } else if (typeCandidates.length > 0) {
                idsToRemove = [typeCandidates[0].id];
              } else {
                idsToRemove = [currentCards[0].id];
              }
            }
          }

          const removeSet = new Set(idsToRemove);
          setCards((prev) => {
            const next = prev.filter((c) => !removeSet.has(c.id));
            if (next.length === 0) {
              setMobileHudView((curr) => (curr === "cards" ? "orb" : curr));
            }
            return next;
          });
          setFocusedCardId((curr) => (curr && removeSet.has(curr) ? null : curr));
          if (user) {
            idsToRemove.forEach((cid) => {
              void deleteCardFromCloud(cid);
            });
          }
          showNotice(
            idsToRemove.length === currentCards.length
              ? "Cleared all HUD cards."
              : `Removed ${idsToRemove.length} HUD card${idsToRemove.length === 1 ? "" : "s"}.`,
            "info"
          );
        } else if (
          call.name === "getCalendarEvents" ||
          call.name === "getUnreadEmails" ||
          call.name === "searchDriveFiles"
        ) {
          void executeWorkspaceReadTool(call.name, args);
        } else if (call.name === "createCalendarEvent") {
          const summary = String(args.summary ?? "ULTRON Scheduled Event").trim();
          const defaultStart = new Date(Date.now() + 3600_000).toISOString();
          const startIso = String(args.startIso ?? defaultStart);
          const endIso = String(
            args.endIso ??
              new Date(new Date(startIso).getTime() + 3600_000).toISOString()
          );
          setPendingWorkspaceMutation({
            kind: "createCalendarEvent",
            summary,
            startIso,
            endIso,
            location: args.location ? String(args.location) : undefined,
            description: args.description ? String(args.description) : undefined,
          });
          showNotice("Review Calendar event details to confirm", "info");
        } else if (call.name === "saveDriveNote") {
          setPendingWorkspaceMutation({
            kind: "saveDriveNote",
            title: String(args.title ?? "ULTRON Note").trim(),
            content: String(args.content ?? "").trim(),
          });
          showNotice("Review Drive note details to confirm", "info");
        } else if (call.name === "setVisualWatchdog") {
          const active = Boolean(args.active ?? args.enabled ?? true);
          const rawSource = String(args.source ?? watchdog.source).toLowerCase();
          const source = rawSource === "camera" ? "camera" : "screen";
          const rawSens = String(args.sensitivity ?? "medium").toLowerCase();
          const sensitivity =
            rawSens === "high" || rawSens === "low" ? rawSens : "medium";
          const goal = args.goal !== undefined ? String(args.goal) : undefined;
          setWatchdog((prev) => ({
            ...prev,
            active,
            source,
            sensitivity,
            goal: goal !== undefined ? goal : prev.goal,
          }));
          showNotice(
            active
              ? `Visual Watchdog armed on ${source} feed`
              : "Visual Watchdog disarmed",
            "info"
          );
        } else if (call.name === "showTranslation") {
          const sourceText = String(args.sourceText ?? "").trim();
          const translatedText = String(args.translatedText ?? "").trim();
          if (!sourceText && !translatedText) continue;
          const rawMode = String(args.sourceMode ?? "").toLowerCase();
          const sourceMode: "voice" | "camera" | "screen" | "text" =
            rawMode === "camera" ||
            rawMode === "screen" ||
            rawMode === "voice" ||
            rawMode === "text"
              ? rawMode
              : connectedRef.current
                ? "voice"
                : "text";
          const sourceLanguage = String(args.sourceLanguage ?? "Detected").trim() || "Detected";
          const targetLanguage = String(args.targetLanguage ?? "English").trim() || "English";
          const title =
            String(args.title ?? "").trim() || `${targetLanguage} Translation`;
          const pronunciation = args.pronunciation
            ? String(args.pronunciation).trim()
            : undefined;
          const grounding = attachedSources ?? pendingGroundingRef.current?.sources;

          appendCardAndSync({
            id,
            type: "translation",
            title,
            sourceLanguage,
            targetLanguage,
            sourceText: sourceText || translatedText,
            translatedText: translatedText || sourceText,
            pronunciation: pronunciation || undefined,
            sourceMode,
            sources: grounding && grounding.length > 0 ? grounding : undefined,
            createdAt: Date.now(),
          });
          if (grounding && grounding.length > 0) {
            pendingGroundingRef.current = null;
          }
        } else if (call.name === "showDiagram") {
          const rawType = String(args.diagramType ?? "flowchart").toLowerCase();
          const diagramType: DiagramCardData["diagramType"] =
            rawType === "architecture" ||
            rawType === "mindmap" ||
            rawType === "timeline" ||
            rawType === "whiteboard"
              ? rawType
              : "flowchart";
          const rawNodes = Array.isArray(args.nodes) ? args.nodes : [];
          const allowedKinds = new Set([
            "core",
            "step",
            "decision",
            "database",
            "service",
            "note",
          ]);
          const nodes: DiagramNode[] = rawNodes.slice(0, 18).map((item, idx) => {
            const rec = (item ?? {}) as {
              id?: unknown;
              label?: unknown;
              subtitle?: unknown;
              kind?: unknown;
            };
            const rawKind = String(rec.kind ?? "step").toLowerCase();
            return {
              id: String(rec.id ?? `n${idx + 1}`).trim() || `n${idx + 1}`,
              label: String(rec.label ?? `Node ${idx + 1}`).trim() || `Node ${idx + 1}`,
              subtitle: rec.subtitle ? String(rec.subtitle).trim() : undefined,
              kind: (allowedKinds.has(rawKind)
                ? rawKind
                : "step") as DiagramNode["kind"],
            };
          });
          const rawEdges = Array.isArray(args.edges) ? args.edges : [];
          const edges: DiagramEdge[] = rawEdges
            .slice(0, 32)
            .map((item) => {
              const rec = (item ?? {}) as {
                from?: unknown;
                to?: unknown;
                label?: unknown;
              };
              return {
                from: String(rec.from ?? "").trim(),
                to: String(rec.to ?? "").trim(),
                label: rec.label ? String(rec.label).trim() : undefined,
              };
            })
            .filter((e) => e.from && e.to);
          const grounding = attachedSources ?? pendingGroundingRef.current?.sources;

          appendCardAndSync({
            id,
            type: "diagram",
            title:
              String(args.title ?? "").trim() ||
              (diagramType === "whiteboard" ? "Interactive Whiteboard" : "System Diagram"),
            diagramType,
            summary: args.summary ? String(args.summary).trim() : undefined,
            nodes,
            edges,
            strokes: [],
            sources: grounding && grounding.length > 0 ? grounding : undefined,
            createdAt: Date.now(),
          });
          if (grounding && grounding.length > 0) {
            pendingGroundingRef.current = null;
          }
        } else if (call.name === "showDocumentScan") {
          const rawDocType = String(args.documentType ?? "document").toLowerCase().trim();
          const documentType: DocumentScanCardData["documentType"] =
            rawDocType === "receipt" ||
            rawDocType === "invoice" ||
            rawDocType === "note" ||
            rawDocType === "whiteboard" ||
            rawDocType === "id_form"
              ? rawDocType
              : "document";
          const rawMode = String(args.sourceMode ?? "camera").toLowerCase().trim();
          const sourceMode: DocumentScanCardData["sourceMode"] =
            rawMode === "screen" || rawMode === "upload" ? rawMode : "camera";
          const fields: DocumentField[] = (Array.isArray(args.fields) ? args.fields : [])
            .slice(0, 24)
            .map((item) => {
              const rec = (item ?? {}) as { label?: unknown; value?: unknown };
              return {
                label: String(rec.label ?? "").trim(),
                value: String(rec.value ?? "").trim(),
              };
            })
            .filter((f) => f.label && f.value);
          const lineItems: DocumentLineItem[] = (
            Array.isArray(args.lineItems) ? args.lineItems : []
          )
            .slice(0, 40)
            .map((item) => {
              const rec = (item ?? {}) as {
                description?: unknown;
                quantity?: unknown;
                amount?: unknown;
              };
              return {
                description: String(rec.description ?? "").trim(),
                quantity: rec.quantity ? String(rec.quantity).trim() : undefined,
                amount: rec.amount ? String(rec.amount).trim() : undefined,
              };
            })
            .filter((li) => li.description);
          const actionItems: string[] = (
            Array.isArray(args.actionItems) ? args.actionItems : []
          )
            .slice(0, 20)
            .map((a) => String(a ?? "").trim())
            .filter(Boolean);
          const grounding = attachedSources ?? pendingGroundingRef.current?.sources;

          appendCardAndSync({
            id,
            type: "document",
            title: String(args.title ?? "").trim() || "Scanned Document",
            documentType,
            summary: String(args.summary ?? "Document scanned and structured.").trim(),
            fields,
            lineItems: lineItems.length > 0 ? lineItems : undefined,
            actionItems: actionItems.length > 0 ? actionItems : undefined,
            rawText: args.rawText ? String(args.rawText).trim() : undefined,
            sourceMode,
            sources: grounding && grounding.length > 0 ? grounding : undefined,
            createdAt: Date.now(),
          });
          if (grounding && grounding.length > 0) {
            pendingGroundingRef.current = null;
          }
        } else if (call.name === "showFlashcards") {
          const rawCards = Array.isArray(args.cards) ? args.cards : [];
          const deckCards: FlashcardItem[] = rawCards
            .slice(0, 32)
            .map((item, idx) => {
              const rec = (item ?? {}) as { front?: unknown; back?: unknown; hint?: unknown };
              return {
                id: `${id}-fc-${idx}`,
                front: String(rec.front ?? "").trim(),
                back: String(rec.back ?? "").trim(),
                hint: rec.hint ? String(rec.hint).trim() : undefined,
                mastered: false,
                attempts: 0,
                correctCount: 0,
              };
            })
            .filter((c) => c.front && c.back);
          if (deckCards.length === 0) continue;

          const rawSource = String(args.sourceType ?? "topic").toLowerCase().trim();
          const sourceType: FlashcardDeckCardData["sourceType"] =
            rawSource === "notes" ||
            rawSource === "document" ||
            rawSource === "camera" ||
            rawSource === "screen"
              ? rawSource
              : "topic";
          const topic = String(args.topic ?? args.title ?? "Study Topic").trim();
          const grounding = attachedSources ?? pendingGroundingRef.current?.sources;

          appendCardAndSync({
            id,
            type: "flashcards",
            title: String(args.title ?? "").trim() || `${topic} Deck`,
            topic,
            summary: args.summary ? String(args.summary).trim() : undefined,
            cards: deckCards,
            sourceType,
            sources: grounding && grounding.length > 0 ? grounding : undefined,
            createdAt: Date.now(),
          });
          if (grounding && grounding.length > 0) {
            pendingGroundingRef.current = null;
          }
        } else if (call.name === "swapCamera") {
          const requested = String(args.facingMode ?? "").toLowerCase();
          const targetMode: CameraFacingMode | undefined =
            requested === "user" || requested === "environment"
              ? requested
              : undefined;
          void swapCameraRef.current?.(targetMode);
        }
      }
    },
    [
      appendCardAndSync,
      applyHudMode,
      deleteCardFromCloud,
      dispatchDeviceWebhook,
      executeWorkspaceReadTool,
      focusedCardId,
      saveCardToCloud,
      showNotice,
      triggerDailyBriefing,
      user,
      watchdog.source,
    ]
  );

  const swapCameraRef = useRef<((target?: CameraFacingMode) => Promise<void>) | null>(
    null
  );

  const handleAsyncToolCall = useCallback(
    async (
      calls: LiveToolCall[]
    ): Promise<Array<{ id?: string; name: string; response: Record<string, unknown> }>> => {
      return Promise.all(
        calls.map(async (call) => ({
          id: call.id,
          name: call.name,
          response: await executeWorkspaceReadTool(call.name, call.args ?? {}),
        }))
      );
    },
    [executeWorkspaceReadTool]
  );

  const handleLiveGrounding = useCallback(
    (sources: GroundSource[], searchQueries: string[], summary?: string) => {
      if (sources.length === 0) return;
      pendingGroundingRef.current = { sources, searchQueries };
      const latestEntries = transcriptsRef.current;
      const lastAssistant = [...latestEntries]
        .reverse()
        .find((entry) => entry.speaker === "assistant");
      const queryTitle = searchQueries[0] || "Live Web Search";

      const recent = cardsRef.current[0];
      if (
        recent &&
        Date.now() - recent.createdAt < 12000 &&
        (recent.type === "note" || recent.type === "checklist" || recent.type === "calculation") &&
        (!recent.sources || recent.sources.length === 0)
      ) {
        const updatedCard = { ...recent, sources };
        setCards((prev) => {
          const next = [...prev];
          if (next[0]?.id === recent.id) next[0] = updatedCard;
          return next;
        });
        if (user) void saveCardToCloud(updatedCard);
        pendingGroundingRef.current = null;
        return;
      }

      appendCardAndSync({
        id: `${Date.now()}-grounding`,
        type: "note",
        title: queryTitle,
        category: "Live Search",
        content:
          summary?.trim() ||
          lastAssistant?.text ||
          "Real-time search results retrieved for your active query.",
        sources,
        searchQueries,
        createdAt: Date.now(),
      });
    },
    [appendCardAndSync, saveCardToCloud, user]
  );

  const {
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
  } = useGeminiLive({
    onInputTranscript: (text) => {
      if (lastLiveStreamSpeakerRef.current !== "user") {
        lastLiveStreamSpeakerRef.current = "user";
        lastUserVoiceTextRef.current = text.trimStart();
        showImageCalledInTurnRef.current = false;
      } else {
        lastUserVoiceTextRef.current = `${lastUserVoiceTextRef.current}${text}`;
      }
      appendTranscript("user", text);
    },
    onOutputTranscript: (text) => {
      lastLiveStreamSpeakerRef.current = "assistant";
      appendTranscript("assistant", text);
    },
    onTurnComplete: () => {
      if (!showImageCalledInTurnRef.current && lastUserVoiceTextRef.current.trim()) {
        const genPrompt = extractExplicitGenerateImagePromptClient(lastUserVoiceTextRef.current);
        if (genPrompt) {
          handleToolCall([
            {
              id: `voice-gen-${Date.now()}`,
              name: "generateImage",
              args: { prompt: genPrompt, title: genPrompt, style: "photorealistic" },
            },
          ]);
        } else {
          const subject = extractExplicitImageSubjectClient(lastUserVoiceTextRef.current);
          if (subject) {
            handleToolCall([
              {
                id: `voice-img-${Date.now()}`,
                name: "showImage",
                args: { query: subject, title: subject },
              },
            ]);
          }
        }
      }
      lastLiveStreamSpeakerRef.current = null;
      lastUserVoiceTextRef.current = "";
      showImageCalledInTurnRef.current = false;
      activeSpeakerTurnRef.current = null;
      pendingGroundingRef.current = null;
      if (user) {
        const recent = transcriptsRef.current.slice(-2);
        recent.forEach((entry) => {
          void saveTranscriptToCloud(entry);
        });
      }
    },
    onToolCall: (calls) => handleToolCall(calls),
    onAsyncToolCall: handleAsyncToolCall,
    onGrounding: handleLiveGrounding,
    onError: (msg) => showNotice(msg, "error"),
  });

  useEffect(() => {
    connectedRef.current = connected;
  }, [connected]);

  useEffect(() => {
    swapCameraRef.current = swapCamera;
  }, [swapCamera]);

  const { ambientAnalyserRef } = useAmbientAudioAnalyser(
    visualizerMode,
    connected && micActive && !isMuted
  );

  const speakAlert = useCallback(
    (text: string) => {
      if (connected && sendTextCommand(`Announce this alert concisely in English: ${text}`)) {
        return;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.lang = "en-US";
          utterance.rate = 1.02;
          window.speechSynthesis.speak(utterance);
        } catch {
          // Ignore SpeechSynthesis errors
        }
      }
    },
    [connected, sendTextCommand]
  );

  const { checking: watchdogScanning, checkNow: checkWatchdogNow } = useVisualWatchdog({
    config: watchdog,
    screenShareActive,
    visionActive,
    captureScreenFrame: captureLatestScreenFrame,
    captureCameraFrame: captureLatestCameraFrame,
    onAlert: ({ summary, source, calls, sources }) => {
      setWatchdog((prev) => ({
        ...prev,
        lastTriggeredAt: Date.now(),
        triggerCount: prev.triggerCount + 1,
      }));
      if (calls.length > 0) {
        handleToolCall(calls, sources);
      } else {
        const timeStr = new Date().toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
        appendCardAndSync({
          id: `${Date.now()}-watchdog`,
          type: "note",
          title: `Watchdog · ${source === "camera" ? "Camera" : "Screen"} Alert`,
          category: `Visual Watchdog · ${timeStr}`,
          content: summary,
          sources: sources.length > 0 ? sources : undefined,
          createdAt: Date.now(),
        });
      }
      activeSpeakerTurnRef.current = null;
      appendTranscript("assistant", `[Watchdog · ${source}] ${summary}`);
      activeSpeakerTurnRef.current = null;
      showNotice(`Watchdog alert (${source}): ${summary.slice(0, 70)}`, "info");
      speakAlert(`Visual Watchdog alert on ${source}: ${summary}`);
    },
    onError: (msg) => showNotice(msg, "error"),
  });

  const handleTranslateView = useCallback(
    async (preferredSource?: "camera" | "screen", targetLanguage = "English") => {
      const sourceMode: "camera" | "screen" | null =
        preferredSource === "camera"
          ? visionActive
            ? "camera"
            : null
          : preferredSource === "screen"
            ? screenShareActive
              ? "screen"
              : null
            : watchdog.source === "camera" && visionActive
              ? "camera"
              : screenShareActive
                ? "screen"
                : visionActive
                  ? "camera"
                  : null;

      if (!sourceMode) {
        showNotice("Enable Camera Vision or Screen Share first to translate a live view.", "error");
        return;
      }

      const frame =
        sourceMode === "camera"
          ? captureLatestCameraFrame()
          : captureLatestScreenFrame();

      if (!frame?.base64) {
        showNotice(`Unable to capture ${sourceMode} frame right now.`, "error");
        return;
      }

      setTranslatingView(true);
      try {
        const res = await fetch(apiUrl("/api/translate"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: frame.base64,
            mimeType: "image/jpeg",
            targetLanguage,
            sourceMode,
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          title?: string;
          sourceLanguage?: string;
          targetLanguage?: string;
          sourceText?: string;
          translatedText?: string;
          pronunciation?: string;
          error?: string;
        };

        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? "Live view translation failed.");
        }

        const resolvedTarget = data.targetLanguage || targetLanguage;
        const card: ContextCardData = {
          id: `${Date.now()}-translation`,
          type: "translation",
          title: data.title || `${sourceMode === "camera" ? "Camera" : "Screen"} Translation`,
          sourceLanguage: data.sourceLanguage || "Detected",
          targetLanguage: resolvedTarget,
          sourceText: data.sourceText || "",
          translatedText: data.translatedText || "",
          pronunciation: data.pronunciation || undefined,
          sourceMode,
          createdAt: Date.now(),
        };
        appendCardAndSync(card);
        activeSpeakerTurnRef.current = null;
        appendTranscript(
          "assistant",
          `[${sourceMode === "camera" ? "Camera" : "Screen"} Translation · ${card.sourceLanguage} → ${card.targetLanguage}] ${card.translatedText}`
        );
        activeSpeakerTurnRef.current = null;
        showNotice(`Translated ${sourceMode} text → ${card.targetLanguage}`, "info");
      } catch (err) {
        showNotice(
          err instanceof Error ? err.message : "Live view translation failed.",
          "error"
        );
      } finally {
        setTranslatingView(false);
      }
    },
    [
      appendCardAndSync,
      appendTranscript,
      captureLatestCameraFrame,
      captureLatestScreenFrame,
      screenShareActive,
      showNotice,
      visionActive,
      watchdog.source,
    ]
  );

  const handleRetranslateCard = useCallback(
    async (cardId: string, targetLanguage: string) => {
      const existing = cardsRef.current.find(
        (c) => c.id === cardId && c.type === "translation"
      );
      if (!existing || existing.type !== "translation" || !existing.sourceText.trim()) {
        return;
      }

      setRetranslatingCardId(cardId);
      try {
        const res = await fetch(apiUrl("/api/translate"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: existing.sourceText,
            targetLanguage,
            sourceMode: existing.sourceMode,
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          title?: string;
          sourceLanguage?: string;
          targetLanguage?: string;
          translatedText?: string;
          pronunciation?: string;
          error?: string;
        };

        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? "Retranslation failed.");
        }

        let updatedCard: ContextCardData | null = null;
        setCards((prev) =>
          prev.map((c) => {
            if (c.id !== cardId || c.type !== "translation") return c;
            updatedCard = {
              ...c,
              title: data.title || `${targetLanguage} Translation`,
              sourceLanguage: data.sourceLanguage || c.sourceLanguage,
              targetLanguage: data.targetLanguage || targetLanguage,
              translatedText: data.translatedText || c.translatedText,
              pronunciation: data.pronunciation || undefined,
            };
            return updatedCard;
          })
        );
        if (user && updatedCard) {
          void saveCardToCloud(updatedCard);
        }
        showNotice(`Switched translation → ${targetLanguage}`, "info");
      } catch (err) {
        showNotice(
          err instanceof Error ? err.message : "Failed to switch translation language.",
          "error"
        );
      } finally {
        setRetranslatingCardId(null);
      }
    },
    [saveCardToCloud, showNotice, user]
  );

  const handleOpenWhiteboard = useCallback(() => {
    appendCardAndSync({
      id: `${Date.now()}-whiteboard`,
      type: "diagram",
      title: "Interactive Whiteboard",
      diagramType: "whiteboard",
      summary: "Sketch freely, drop linked nodes, zoom/pan, and export PNG.",
      nodes: [],
      edges: [],
      strokes: [],
      createdAt: Date.now(),
    });
    showNotice("Interactive Whiteboard opened on HUD.", "info");
  }, [appendCardAndSync, showNotice]);

  const handleUpdateDiagram = useCallback(
    (
      cardId: string,
      patch: Partial<Pick<DiagramCardData, "nodes" | "edges" | "strokes" | "diagramType">>
    ) => {
      let updatedCard: ContextCardData | null = null;
      setCards((prev) =>
        prev.map((c) => {
          if (c.id !== cardId || c.type !== "diagram") return c;
          updatedCard = { ...c, ...patch };
          return updatedCard;
        })
      );
      if (user && updatedCard) {
        void saveCardToCloud(updatedCard);
      }
    },
    [saveCardToCloud, user]
  );

  const handleScanDocumentFromView = useCallback(
    async (preferredSource?: "camera" | "screen") => {
      const sourceMode: "camera" | "screen" | null =
        preferredSource === "camera"
          ? visionActive
            ? "camera"
            : null
          : preferredSource === "screen"
            ? screenShareActive
              ? "screen"
              : null
            : visionActive
              ? "camera"
              : screenShareActive
                ? "screen"
                : null;

      if (!sourceMode) {
        showNotice("Enable Camera Vision or Screen Share first to scan live.", "error");
        return;
      }

      const frame =
        sourceMode === "camera"
          ? captureLatestCameraFrame()
          : captureLatestScreenFrame();

      if (!frame?.base64) {
        showNotice(`Unable to capture ${sourceMode} frame right now.`, "error");
        return;
      }

      setScanningDocument(true);
      try {
        const res = await fetch(apiUrl("/api/scan-document"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            base64Data: frame.base64,
            mimeType: "image/jpeg",
            sourceMode,
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          title?: string;
          documentType?: DocumentScanCardData["documentType"];
          summary?: string;
          fields?: DocumentField[];
          lineItems?: DocumentLineItem[];
          actionItems?: string[];
          rawText?: string;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? "Document scan failed.");
        }

        const previewUrl = `data:image/jpeg;base64,${frame.base64}`;
        const card: DocumentScanCardData = {
          id: `${Date.now()}-doc`,
          type: "document",
          title: data.title || `Scanned ${sourceMode === "camera" ? "Camera" : "Screen"} Item`,
          documentType: data.documentType || "document",
          summary: data.summary || "Document extracted.",
          fields: data.fields ?? [],
          lineItems: data.lineItems?.length ? data.lineItems : undefined,
          actionItems: data.actionItems?.length ? data.actionItems : undefined,
          rawText: data.rawText || undefined,
          sourceMode,
          imagePreviewUrl: previewUrl.length <= 58000 ? previewUrl : undefined,
          createdAt: Date.now(),
        };
        appendCardAndSync(card);
        activeSpeakerTurnRef.current = null;
        appendTranscript("assistant", `[Document Scan · ${card.title}] ${card.summary}`);
        activeSpeakerTurnRef.current = null;
        setScannerModalOpen(false);
        showNotice(`Scanned: ${card.title}`, "info");
      } catch (err) {
        showNotice(
          err instanceof Error ? err.message : "Failed to scan document.",
          "error"
        );
      } finally {
        setScanningDocument(false);
      }
    },
    [
      appendCardAndSync,
      appendTranscript,
      captureLatestCameraFrame,
      captureLatestScreenFrame,
      screenShareActive,
      showNotice,
      visionActive,
    ]
  );

  const handleScanDocumentFromFile = useCallback(
    async (file: File) => {
      setScanningDocument(true);
      try {
        const processed = await processDroppedFile(file);
        const res = await fetch(apiUrl("/api/scan-document"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: processed.fileName,
            mimeType: processed.mimeType,
            base64Data: processed.base64Data,
            textContent: processed.textContent,
            sourceMode: "upload",
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          title?: string;
          documentType?: DocumentScanCardData["documentType"];
          summary?: string;
          fields?: DocumentField[];
          lineItems?: DocumentLineItem[];
          actionItems?: string[];
          rawText?: string;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? "Document scan failed.");
        }

        const card: DocumentScanCardData = {
          id: `${Date.now()}-doc`,
          type: "document",
          title: data.title || processed.fileName,
          documentType: data.documentType || "document",
          summary: data.summary || "Document extracted.",
          fields: data.fields ?? [],
          lineItems: data.lineItems?.length ? data.lineItems : undefined,
          actionItems: data.actionItems?.length ? data.actionItems : undefined,
          rawText: data.rawText || undefined,
          fileName: processed.fileName,
          sourceMode: "upload",
          imagePreviewUrl:
            processed.previewDataUrl && processed.previewDataUrl.length <= 58000
              ? processed.previewDataUrl
              : undefined,
          createdAt: Date.now(),
        };
        appendCardAndSync(card);
        activeSpeakerTurnRef.current = null;
        appendTranscript("assistant", `[Document Scan · ${card.title}] ${card.summary}`);
        activeSpeakerTurnRef.current = null;
        setScannerModalOpen(false);
        showNotice(`Scanned: ${card.title}`, "info");
      } catch (err) {
        showNotice(
          err instanceof Error ? err.message : "Failed to scan file.",
          "error"
        );
      } finally {
        setScanningDocument(false);
      }
    },
    [appendCardAndSync, appendTranscript, showNotice]
  );

  const handleUpdateDocument = useCallback(
    (
      cardId: string,
      patch: Partial<
        Pick<DocumentScanCardData, "title" | "summary" | "fields" | "lineItems" | "actionItems">
      >
    ) => {
      let updatedCard: ContextCardData | null = null;
      setCards((prev) =>
        prev.map((c) => {
          if (c.id !== cardId || c.type !== "document") return c;
          updatedCard = { ...c, ...patch };
          return updatedCard;
        })
      );
      if (user && updatedCard) {
        void saveCardToCloud(updatedCard);
      }
    },
    [saveCardToCloud, user]
  );

  const handleExportDocumentChecklist = useCallback(
    (docCard: DocumentScanCardData) => {
      const itemsFromActions = (docCard.actionItems ?? []).filter(Boolean);
      const itemsFromLines = (docCard.lineItems ?? []).map((li) =>
        li.amount ? `${li.description} (${li.amount})` : li.description
      );
      const itemsFromFields = (docCard.fields ?? []).map((f) => `${f.label}: ${f.value}`);
      const rawItems =
        itemsFromActions.length > 0
          ? itemsFromActions
          : itemsFromLines.length > 0
            ? itemsFromLines
            : itemsFromFields;

      if (rawItems.length === 0) {
        showNotice("No checklist items available in this scan.", "error");
        return;
      }

      appendCardAndSync({
        id: `${Date.now()}-doc-check`,
        type: "checklist",
        title: `${docCard.title} Tasks`,
        items: rawItems.slice(0, 25).map((label, idx) => ({
          id: `${Date.now()}-di-${idx}`,
          label,
          done: false,
        })),
        createdAt: Date.now(),
      });
      showNotice("Created HUD Checklist from scanned document.", "info");
    },
    [appendCardAndSync, showNotice]
  );

  const formatScannedDocMarkdown = (docCard: DocumentScanCardData): string => {
    const sections: string[] = [docCard.summary];
    if (docCard.fields?.length) {
      sections.push(
        "Key Fields:\n" + docCard.fields.map((f) => `- ${f.label}: ${f.value}`).join("\n")
      );
    }
    if (docCard.lineItems?.length) {
      sections.push(
        "Line Items:\n" +
          docCard.lineItems
            .map(
              (li) =>
                `- ${li.description}${li.quantity ? ` (${li.quantity})` : ""}${li.amount ? ` — ${li.amount}` : ""}`
            )
            .join("\n")
      );
    }
    if (docCard.actionItems?.length) {
      sections.push(
        "Action Items:\n" + docCard.actionItems.map((a) => `- ${a}`).join("\n")
      );
    }
    if (docCard.rawText) {
      sections.push("Extracted Text:\n" + docCard.rawText);
    }
    return sections.join("\n\n");
  };

  const handleExportDocumentNote = useCallback(
    (docCard: DocumentScanCardData) => {
      appendCardAndSync({
        id: `${Date.now()}-doc-note`,
        type: "note",
        title: docCard.title,
        category: "Scanned Document",
        content: formatScannedDocMarkdown(docCard),
        fileName: docCard.fileName,
        createdAt: Date.now(),
      });
      showNotice("Pinned formatted Note card from scan.", "info");
    },
    [appendCardAndSync, showNotice]
  );

  const handleSaveDocumentToDrive = useCallback(
    (docCard: DocumentScanCardData) => {
      setPendingWorkspaceMutation({
        kind: "saveDriveNote",
        title: `${docCard.title} (Scanned)`,
        content: formatScannedDocMarkdown(docCard),
      });
      showNotice("Review Drive note details to confirm", "info");
    },
    [showNotice]
  );

  const handleUpdateFlashcards = useCallback(
    (
      cardId: string,
      patch: Partial<Pick<FlashcardDeckCardData, "cards" | "title" | "topic">>
    ) => {
      let updatedCard: ContextCardData | null = null;
      setCards((prev) =>
        prev.map((c) => {
          if (c.id !== cardId || c.type !== "flashcards") return c;
          updatedCard = { ...c, ...patch };
          return updatedCard;
        })
      );
      if (user && updatedCard) {
        void saveCardToCloud(updatedCard);
      }
    },
    [saveCardToCloud, user]
  );

  const createFlashcardDeckRequest = useCallback(
    async (
      payload: {
        topic?: string;
        sourceText?: string;
        base64Data?: string;
        mimeType?: string;
        count?: number;
      },
      sourceType: FlashcardDeckCardData["sourceType"]
    ) => {
      setCreatingFlashcards(true);
      try {
        const res = await fetch(apiUrl("/api/flashcards"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          ok: boolean;
          title?: string;
          topic?: string;
          summary?: string;
          cards?: Array<{ front: string; back: string; hint?: string }>;
          error?: string;
        };

        if (!res.ok || !data.ok || !data.cards?.length) {
          throw new Error(data.error ?? "Failed to generate flashcards.");
        }

        const baseId = `${Date.now()}-deck`;
        const deckCard: FlashcardDeckCardData = {
          id: baseId,
          type: "flashcards",
          title: data.title || payload.topic || "Study Deck",
          topic: data.topic || payload.topic || "Study Topic",
          summary: data.summary,
          cards: data.cards.map((item, idx) => ({
            id: `${baseId}-${idx}`,
            front: item.front,
            back: item.back,
            hint: item.hint,
            mastered: false,
            attempts: 0,
            correctCount: 0,
          })),
          sourceType,
          createdAt: Date.now(),
        };

        appendCardAndSync(deckCard);
        activeSpeakerTurnRef.current = null;
        appendTranscript(
          "assistant",
          `[Study Deck · ${deckCard.title}] Built ${deckCard.cards.length} active-recall flashcards on ${deckCard.topic}.`
        );
        activeSpeakerTurnRef.current = null;
        setFlashcardModalOpen(false);
        showNotice(`Created ${deckCard.cards.length} flashcards: ${deckCard.title}`, "info");
      } catch (err) {
        showNotice(
          err instanceof Error ? err.message : "Flashcard generation failed.",
          "error"
        );
      } finally {
        setCreatingFlashcards(false);
      }
    },
    [appendCardAndSync, appendTranscript, showNotice]
  );

  const handleGenerateFlashcardsFromInput = useCallback(
    async (opts: { topic?: string; sourceText?: string; count: number }) => {
      await createFlashcardDeckRequest(
        {
          topic: opts.topic,
          sourceText: opts.sourceText,
          count: opts.count,
        },
        opts.sourceText ? "notes" : "topic"
      );
    },
    [createFlashcardDeckRequest]
  );

  const handleGenerateFlashcardsFromFile = useCallback(
    async (file: File, count: number) => {
      try {
        const processed = await processDroppedFile(file);
        await createFlashcardDeckRequest(
          {
            topic: processed.fileName,
            sourceText: processed.textContent,
            base64Data: processed.base64Data,
            mimeType: processed.mimeType,
            count,
          },
          "document"
        );
      } catch (err) {
        showNotice(
          err instanceof Error ? err.message : "Failed to read study file.",
          "error"
        );
      }
    },
    [createFlashcardDeckRequest, showNotice]
  );

  const handleGenerateFlashcardsFromLiveFeed = useCallback(
    async (source: "camera" | "screen", count: number) => {
      const frame =
        source === "camera"
          ? captureLatestCameraFrame()
          : captureLatestScreenFrame();
      if (!frame?.base64) {
        showNotice(`Unable to capture ${source} frame right now.`, "error");
        return;
      }
      await createFlashcardDeckRequest(
        {
          base64Data: frame.base64,
          mimeType: "image/jpeg",
          count,
        },
        source
      );
    },
    [captureLatestCameraFrame, captureLatestScreenFrame, createFlashcardDeckRequest, showNotice]
  );

  const handleExportDocumentStudyDeck = useCallback(
    (docCard: DocumentScanCardData) => {
      const sourceText = formatScannedDocMarkdown(docCard);
      void createFlashcardDeckRequest(
        {
          topic: docCard.title,
          sourceText,
          count: 8,
        },
        "document"
      );
    },
    [createFlashcardDeckRequest]
  );

  const handleInspectFile = useCallback(
    async (file: File) => {
      setInspectingFile(true);
      try {
        const processed = await processDroppedFile(file);
        activeSpeakerTurnRef.current = null;
        appendTranscript("user", `[Dropped file: ${processed.fileName}]`);
        activeSpeakerTurnRef.current = null;

        if (processed.previewDataUrl) {
          lastPreviewUrlRef.current = {
            url: processed.previewDataUrl,
            fileName: processed.fileName,
          };
          const uploadedEntry: DisplayedImage = {
            id: `${Date.now()}-upload`,
            title: processed.fileName,
            query: processed.fileName,
            imageUrl: processed.previewDataUrl,
            sourceLabel: "Uploaded Image",
            createdAt: Date.now(),
          };
          uploadedImagesRef.current = [
            uploadedEntry,
            ...uploadedImagesRef.current.slice(0, 4),
          ];
          setDisplayedImages((prev) => [
            uploadedEntry,
            ...prev.filter((p) => p.imageUrl !== uploadedEntry.imageUrl).slice(0, 11),
          ]);
          setActiveImageIndex(0);
          if (typeof window !== "undefined" && window.innerWidth < 768) {
            setMobileHudView("stage");
          }
        } else {
          lastPreviewUrlRef.current = null;
        }

        // Route directly into live voice session when connected (for images & text/code)
        if (connected && processed.kind === "image" && processed.base64Data) {
          const sent = sendMediaInspection({
            data: processed.base64Data,
            mimeType: processed.mimeType,
            fileName: processed.fileName,
          });
          if (sent) {
            showNotice(`Inspecting ${processed.fileName} via live voice link`, "info");
            return;
          }
        }

        if (connected && processed.kind === "text" && processed.textContent !== undefined) {
          const sent = sendTextFileInspection({
            textContent: processed.textContent,
            fileName: processed.fileName,
          });
          if (sent) {
            showNotice(`Inspecting ${processed.fileName} via live voice link`, "info");
            return;
          }
        }

        // Standby mode or PDF: analyze via /api/inspect and pin structured Context Card
        const res = await fetch(apiUrl("/api/inspect"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: processed.fileName,
            mimeType: processed.mimeType,
            base64Data: processed.base64Data,
            textContent: processed.textContent,
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          summary?: string;
          sources?: GroundSource[];
          calls?: LiveToolCall[];
          error?: string;
        };

        if (!data.ok) {
          throw new Error(data.error ?? "File inspection failed.");
        }

        if (data.calls && data.calls.length > 0) {
          handleToolCall(data.calls, data.sources);
        } else {
          const attached = lastPreviewUrlRef.current;
          appendCardAndSync({
            id: `${Date.now()}-inspect`,
            type: "note",
            title: processed.fileName,
            content: data.summary ?? "Inspection complete.",
            category: "File Inspection",
            imagePreviewUrl: attached?.url,
            fileName: attached?.fileName ?? processed.fileName,
            sources: data.sources && data.sources.length > 0 ? data.sources : undefined,
            createdAt: Date.now(),
          });
          lastPreviewUrlRef.current = null;
        }

        if (data.summary) {
          activeSpeakerTurnRef.current = null;
          appendTranscript("assistant", data.summary);
          activeSpeakerTurnRef.current = null;
          if (connected) {
            sendTextCommand(
              `I just dropped "${processed.fileName}" for inspection. Here is the summary: ${data.summary}. Acknowledge briefly if needed.`
            );
          }
        }
      } catch (err) {
        lastPreviewUrlRef.current = null;
        const msg = err instanceof Error ? err.message : "Failed to inspect file.";
        showNotice(msg, "error");
      } finally {
        setInspectingFile(false);
      }
    },
    [
      appendTranscript,
      connected,
      handleToolCall,
      sendMediaInspection,
      sendTextCommand,
      sendTextFileInspection,
      showNotice,
    ]
  );

  const handleDragEnter = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  }, []);

  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const handleDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFile(false);
    }
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFile(false);
      const file = e.dataTransfer?.files?.[0];
      if (file) {
        void handleInspectFile(file);
      }
    },
    [handleInspectFile]
  );

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      const label = next ? "MICROPHONE MUTED" : "MICROPHONE ACTIVE";
      setMuteBadgeText(label);
      if (muteBadgeTimeoutRef.current) window.clearTimeout(muteBadgeTimeoutRef.current);
      muteBadgeTimeoutRef.current = window.setTimeout(() => {
        setMuteBadgeText(null);
      }, 2400);
      return next;
    });
  }, [setIsMuted]);

  const handleToggleVisualizerGesture = useCallback(() => {
    setVisualizerMode((prev) => {
      const next = !prev;
      showNotice(`3D Spectrum Ring ${next ? "Enabled" : "Disabled"}`, "info");
      return next;
    });
  }, [showNotice]);

  const handleResetOrb = useCallback(() => {
    setResetNonce((n) => n + 1);
    showNotice("Orb position and zoom centered", "info");
  }, [showNotice]);

  const handleCycleCardGesture = useCallback(() => {
    const list = cardsRef.current;
    if (list.length > 0) {
      setFocusedCardId((prev) => {
        if (!prev) return list[0].id;
        const idx = list.findIndex((c) => c.id === prev);
        const nextIdx = idx === -1 ? 0 : (idx + 1) % list.length;
        return list[nextIdx].id;
      });
      showNotice("Gesture: Cycled focused HUD card", "info");
    } else if (imagesRef.current.length > 1) {
      setActiveImageIndex((idx) => (idx + 1) % imagesRef.current.length);
      showNotice("Gesture: Next projected image", "info");
    }
  }, [showNotice]);

  const handleDismissCardGesture = useCallback(() => {
    const list = cardsRef.current;
    if (list.length > 0) {
      const targetId =
        focusedCardId && list.some((c) => c.id === focusedCardId)
          ? focusedCardId
          : list[0].id;
      const remaining = list.filter((c) => c.id !== targetId);
      dismissCardAndSync(targetId);
      setFocusedCardId(remaining[0]?.id ?? null);
      showNotice("Gesture: Dismissed HUD card", "info");
      return;
    }
    const imgs = imagesRef.current;
    if (imgs.length > 0) {
      const safeIdx = Math.max(0, Math.min(activeImageIndex, imgs.length - 1));
      const targetImg = imgs[safeIdx];
      setDisplayedImages((prev) => prev.filter((img) => img.id !== targetImg.id));
      setActiveImageIndex((idx) => Math.max(0, Math.min(idx, imgs.length - 2)));
      showNotice("Gesture: Removed projected image", "info");
    }
  }, [activeImageIndex, dismissCardAndSync, focusedCardId, showNotice]);

  const handleSwipeLeftGesture = useCallback(() => {
    if (imagesRef.current.length > 1) {
      setActiveImageIndex(
        (idx) => (idx - 1 + imagesRef.current.length) % imagesRef.current.length
      );
      showNotice("Swipe Left: Previous image", "info");
    } else if (cardsRef.current.length > 1) {
      const list = cardsRef.current;
      setFocusedCardId((prev) => {
        const idx = list.findIndex((c) => c.id === prev);
        const nextIdx = idx <= 0 ? list.length - 1 : idx - 1;
        return list[nextIdx].id;
      });
      showNotice("Swipe Left: Previous card", "info");
    }
  }, [showNotice]);

  const handleSwipeRightGesture = useCallback(() => {
    if (imagesRef.current.length > 1) {
      setActiveImageIndex((idx) => (idx + 1) % imagesRef.current.length);
      showNotice("Swipe Right: Next image", "info");
    } else if (cardsRef.current.length > 1) {
      const list = cardsRef.current;
      setFocusedCardId((prev) => {
        const idx = list.findIndex((c) => c.id === prev);
        const nextIdx = idx === -1 ? 0 : (idx + 1) % list.length;
        return list[nextIdx].id;
      });
      showNotice("Swipe Right: Next card", "info");
    }
  }, [showNotice]);

  const {
    telemetryRef: handTelemetryRef,
    handDetected,
    handCount,
    activeGesture,
    palmHoldProgress,
  } = useHandGestures({
    enabled: gesturesActive,
    showPreview: showGesturePreview,
    mirrorPreview: cameraFacingMode === "user",
    theme,
    previewCanvasRef: handPreviewCanvasRef,
    sharedVideoStream: cameraStream,
    onCycleTheme: cycleTheme,
    onToggleMute: handleToggleMute,
    onToggleVisualizer: handleToggleVisualizerGesture,
    onResetOrb: handleResetOrb,
    onCycleCard: handleCycleCardGesture,
    onDismissCard: handleDismissCardGesture,
    onSwipeLeft: handleSwipeLeftGesture,
    onSwipeRight: handleSwipeRightGesture,
    onError: (msg) => {
      showNotice(msg, "error");
      setGesturesActive(false);
    },
  });

  const handleSendText = useCallback(
    async (text: string) => {
      activeSpeakerTurnRef.current = null;
      appendTranscript("user", text);
      activeSpeakerTurnRef.current = null;

      if (connected) {
        lastUserVoiceTextRef.current = text;
        showImageCalledInTurnRef.current = false;
        if (sendTextCommand(text)) {
          return;
        }
      }

      // Standby Search-Grounded Q&A via /api/ask
      setAskingQuestion(true);
      try {
        const recentHistory = transcriptsRef.current
          .slice(-4)
          .map((e) => `${e.speaker === "assistant" ? "ULTRON" : "User"}: ${e.text}`)
          .join("\n");

        const res = await fetch(apiUrl("/api/ask"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question: text,
            historySummary: recentHistory || undefined,
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          answer?: string;
          sources?: GroundSource[];
          searchQueries?: string[];
          calls?: LiveToolCall[];
          error?: string;
        };

        if (!data.ok) {
          throw new Error(data.error ?? "Failed to fetch live answer.");
        }

        const sources = data.sources ?? [];
        const hasCardTool = data.calls?.some(
          (c) =>
            c.name === "createNote" ||
            c.name === "createChecklist" ||
            c.name === "showCalculation" ||
            c.name === "showCode" ||
            c.name === "showChart" ||
            c.name === "showMap" ||
            c.name === "showTranslation" ||
            c.name === "showDiagram" ||
            c.name === "showDocumentScan" ||
            c.name === "showFlashcards" ||
            c.name === "showImage" ||
            c.name === "generateImage" ||
            c.name === "getCalendarEvents" ||
            c.name === "getUnreadEmails" ||
            c.name === "searchDriveFiles"
        );

        if (data.calls && data.calls.length > 0) {
          handleToolCall(data.calls, sources);
        }

        if (sources.length > 0 && !hasCardTool && data.answer) {
          appendCardAndSync({
            id: `${Date.now()}-search`,
            type: "note",
            title: data.searchQueries?.[0] || text.slice(0, 48),
            category: "Live Search",
            content: data.answer ?? "",
            sources,
            searchQueries: data.searchQueries,
            createdAt: Date.now(),
          });
        }

        if (data.answer) {
          activeSpeakerTurnRef.current = null;
          appendTranscript("assistant", data.answer);
          activeSpeakerTurnRef.current = null;
          if (user) {
            void saveTranscriptToCloud({
              id: `${Date.now()}-user-q`,
              speaker: "user",
              text,
              timestamp: Date.now() - 10,
            });
            void saveTranscriptToCloud({
              id: `${Date.now()}-assistant-a`,
              speaker: "assistant",
              text: data.answer,
              timestamp: Date.now(),
            });
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Query failed.";
        showNotice(msg, "error");
      } finally {
        setAskingQuestion(false);
      }
    },
    [
      appendCardAndSync,
      appendTranscript,
      connected,
      handleToolCall,
      saveTranscriptToCloud,
      sendTextCommand,
      showNotice,
      user,
    ]
  );

  const handleWakeDetected = useCallback(
    (trailingCommand?: string) => {
      if (connected && isMuted) {
        setIsMuted(false);
        showNotice("Wake word 'Hey Ultron' detected — microphone active", "info");
        if (trailingCommand) {
          sendTextCommand(trailingCommand);
        }
        return;
      }
      if (!connected && !connecting) {
        if (trailingCommand) {
          pendingWakeCommandRef.current = trailingCommand;
        }
        showNotice("Wake word 'Hey Ultron' detected — initializing voice link", "info");
        void connect();
      }
    },
    [connect, connected, connecting, isMuted, sendTextCommand, setIsMuted, showNotice]
  );

  useEffect(() => {
    if (connected && pendingWakeCommandRef.current) {
      const cmd = pendingWakeCommandRef.current;
      pendingWakeCommandRef.current = null;
      window.setTimeout(() => {
        void handleSendText(cmd);
      }, 400);
    }
  }, [connected, handleSendText]);

  const { supported: wakeWordSupported, listening: wakeWordListening } = useWakeWord({
    armed: wakeWordArmed,
    paused: connected && !isMuted,
    onWakeDetected: handleWakeDetected,
    onError: (msg) => {
      showNotice(msg, "error");
      setWakeWordArmed(false);
    },
  });

  const handleToggleDevice = useCallback(
    (id: string) => {
      setDevices((prev) =>
        prev.map((dev) => {
          if (dev.id !== id) return dev;
          const updated = { ...dev, active: !dev.active, lastSynced: Date.now() };
          if (updated.webhookUrl) {
            void dispatchDeviceWebhook(updated).then((res) => {
              if (!res.ok) showNotice(`${updated.name}: ${res.message}`, "error");
            });
          }
          return updated;
        })
      );
    },
    [dispatchDeviceWebhook, showNotice]
  );

  const handleChangeDeviceValue = useCallback((id: string, value: number) => {
    setDevices((prev) =>
      prev.map((dev) => (dev.id === id ? { ...dev, value, active: true } : dev))
    );
  }, []);

  const handleSaveWebhook = useCallback(
    (
      id: string,
      config: {
        webhookUrl: string;
        webhookMethod: "POST" | "PUT" | "PATCH";
        webhookAuthHeader: string;
        entityId: string;
      }
    ) => {
      setDevices((prev) =>
        prev.map((dev) => (dev.id === id ? { ...dev, ...config } : dev))
      );
      showNotice("Device endpoint configuration saved.", "info");
    },
    [showNotice]
  );

  const handleConfirmWorkspaceMutation = useCallback(async () => {
    if (!pendingWorkspaceMutation) return;
    if (!workspaceToken) {
      showNotice("Authorize Google Workspace first before saving.", "error");
      return;
    }
    setSubmittingWorkspaceMutation(true);
    try {
      if (pendingWorkspaceMutation.kind === "createCalendarEvent") {
        const created = await createCalendarEvent(workspaceToken, pendingWorkspaceMutation);
        appendCardAndSync({
          id: `${Date.now()}-cal-created`,
          type: "note",
          title: `Scheduled · ${created.summary}`,
          category: "Google Calendar",
          content: `Event created for ${created.start}${created.location ? ` at ${created.location}` : ""}.`,
          sources: created.htmlLink
            ? [{ title: "Open in Google Calendar", uri: created.htmlLink }]
            : undefined,
          createdAt: Date.now(),
        });
        showNotice(`Calendar event created: ${created.summary}`, "info");
      } else {
        const created = await createDriveNoteFile(workspaceToken, pendingWorkspaceMutation);
        appendCardAndSync({
          id: `${Date.now()}-drive-created`,
          type: "note",
          title: `Saved to Drive · ${created.name}`,
          category: "Google Drive",
          content: pendingWorkspaceMutation.content.slice(0, 400),
          sources: created.webViewLink
            ? [{ title: "Open in Google Drive", uri: created.webViewLink }]
            : undefined,
          createdAt: Date.now(),
        });
        showNotice(`Saved note "${created.name}" to Google Drive`, "info");
      }
      setPendingWorkspaceMutation(null);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        clearWorkspaceToken();
        showNotice(err.message, "error");
      } else {
        showNotice(
          err instanceof Error ? err.message : "Failed to save to Google Workspace.",
          "error"
        );
      }
    } finally {
      setSubmittingWorkspaceMutation(false);
    }
  }, [
    appendCardAndSync,
    clearWorkspaceToken,
    pendingWorkspaceMutation,
    showNotice,
    workspaceToken,
  ]);

  const handleToggleWatchdog = useCallback(() => {
    setWatchdog((prev) => {
      const nextActive = !prev.active;
      const nextSource =
        nextActive && !screenShareActive && visionActive ? "camera" : prev.source;
      showNotice(
        nextActive
          ? `Visual Watchdog armed on ${nextSource} feed`
          : "Visual Watchdog disarmed",
        "info"
      );
      return { ...prev, active: nextActive, source: nextSource };
    });
  }, [screenShareActive, showNotice, visionActive]);

  const palette = THEMES[theme];
  const effectiveOrbState =
    inspectingFile || askingQuestion || scanningDocument || creatingFlashcards
      ? "thinking"
      : orbState;
  const hasMobileLayers =
    cards.length > 0 || displayedImages.length > 0 || Boolean(generatingImageTitle);

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative w-full h-full overflow-hidden bg-[var(--hud-bg)]"
    >
      {/* Demo Key Quota Exceeded Banner (Required when quota exceeded) */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{" "}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{" "}
            for instructions to update your account.
          </span>
        </div>
      )}
      {/* 1. Interactive 3D Three.js Energy Orb */}
      <EnergyOrbCanvas
        orbState={effectiveOrbState}
        theme={theme}
        visualizerMode={visualizerMode}
        resetNonce={resetNonce}
        inputAnalyserRef={inputAnalyserRef}
        outputAnalyserRef={outputAnalyserRef}
        ambientAnalyserRef={ambientAnalyserRef}
        isMuted={isMuted}
        handTelemetryRef={handTelemetryRef}
      />

      {/* Drag-and-Drop Targeting Reticle Overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center bg-black/50">
          <div
            className="hud-panel-accent rounded-3xl px-8 py-7 flex flex-col items-center gap-3 text-center max-w-sm border-2 border-dashed"
            style={{ borderColor: palette.accentHex }}
          >
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: palette.glowRgba, color: palette.accentHex }}
            >
              <FileUp className="w-6 h-6" />
            </div>
            <h2 className="font-display text-base font-semibold text-white tracking-wide">
              Drop onto ULTRON Core
            </h2>
            <p className="text-xs text-slate-300">
              Analyze images, screenshots, code files, documents, or PDFs immediately
            </p>
          </div>
        </div>
      )}

      {/* 2. Top Minimal HUD Bar */}
      <TopHudBar
        connected={connected}
        connecting={connecting}
        orbState={effectiveOrbState}
        isMuted={isMuted}
        micActive={micActive}
        visionActive={visionActive}
        cameraFacingMode={cameraFacingMode}
        cameraPreviewVisible={cameraPreviewVisible}
        gesturesActive={gesturesActive}
        showGesturePreview={showGesturePreview}
        handDetected={handDetected}
        screenShareActive={screenShareActive}
        visualizerMode={visualizerMode}
        watchdogActive={watchdog.active}
        theme={theme}
        deviceCount={devices.filter((d) => d.active).length}
        transportMode={transportMode}
        backendHealth={backendHealth}
        lastWsError={lastError}
        wakeWordArmed={wakeWordArmed}
        wakeWordListening={wakeWordListening}
        wakeWordSupported={wakeWordSupported}
        isSignedIn={Boolean(user)}
        userPhotoUrl={user?.photoURL}
        userName={user?.displayName || profile?.displayName}
        onToggleConnect={connected ? disconnect : connect}
        onToggleMute={handleToggleMute}
        onToggleVision={() => void toggleVision()}
        onSwapCamera={() => void swapCamera()}
        onToggleCameraPreview={() => setCameraPreviewVisible((prev) => !prev)}
        onToggleGestures={() => setGesturesActive((prev) => !prev)}
        onToggleGesturePreview={() => setShowGesturePreview((prev) => !prev)}
        onToggleScreenShare={() => void toggleScreenShare()}
        onToggleVisualizer={() => setVisualizerMode((prev) => !prev)}
        onToggleWakeWord={() =>
          setWakeWordArmed((prev) => {
            const next = !prev;
            void updateProfilePrefs({ wakeWordArmed: next });
            showNotice(
              next
                ? "Wake word armed: say 'Hey Ultron' anytime"
                : "Wake word standby disabled",
              "info"
            );
            return next;
          })
        }
        onCycleTheme={cycleTheme}
        onOpenDevices={() => setDevicesOpen(true)}
        onOpenStatus={() => setStatusModalOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
        onOpenMobileSheet={() => setMobileSheetOpen(true)}
      />

      {/* 2b. Spatial HUD Workspace Modes + Proactive Visual Watchdog Strip (Desktop md+) */}
      <HudModeStrip
        mode={hudMode}
        theme={theme}
        screenShareActive={screenShareActive}
        visionActive={visionActive}
        watchdog={watchdog}
        watchdogScanning={watchdogScanning}
        translatingView={translatingView}
        hasWorkspaceToken={Boolean(workspaceToken)}
        onSelectMode={handleToggleHudMode}
        onToggleWatchdog={handleToggleWatchdog}
        onSetWatchdogSource={(source) =>
          setWatchdog((prev) => ({ ...prev, source }))
        }
        onSetWatchdogGoal={(goal) =>
          setWatchdog((prev) => ({ ...prev, goal }))
        }
        onScanNow={checkWatchdogNow}
        onTranslateView={() => void handleTranslateView()}
        onOpenWhiteboard={handleOpenWhiteboard}
        onOpenDocScanner={() => setScannerModalOpen(true)}
        onOpenFlashcardCreator={() => setFlashcardModalOpen(true)}
        onQuickCalendar={() => void handleWorkspaceQuickAction("calendar")}
        onDisconnectWorkspace={handleDisconnectWorkspace}
      />

      {/* 3. Graceful API Key / Error Notification (Centered top-mid so it never overlaps side panels) */}
      {(apiKeyMissing || notice) && (
        <div className="fixed top-[4.1rem] left-2.5 right-2.5 md:top-[7.65rem] md:left-1/2 md:right-auto md:-translate-x-1/2 md:w-[24rem] z-40 pointer-events-auto space-y-2">
          {apiKeyMissing && (
            <div className="hud-panel rounded-xl px-4 py-3 border border-amber-400/35 flex items-start justify-between gap-2.5 text-xs text-amber-200">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-amber-100">Backend Secret Required</p>
                  <p className="text-amber-200/80 mt-0.5">
                    Configure GEMINI_API_KEY in Settings &gt; Secrets or Firebase Secret Manager.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStatusModalOpen(true)}
                className="px-2 py-1 rounded bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 font-mono-hud text-[10px] shrink-0 cursor-pointer"
              >
                Setup
              </button>
            </div>
          )}

          {notice && (
            <div
              className={`hud-panel rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs ${
                notice.kind === "error"
                  ? "border border-rose-400/40 text-rose-200"
                  : "border border-white/15 text-slate-200"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle
                  className="w-4 h-4 shrink-0"
                  style={{
                    color: notice.kind === "error" ? "#fb7185" : palette.accentHex,
                  }}
                />
                <span className="leading-snug">{notice.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Dismiss notification"
                className="p-1 text-slate-400 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* 4. Non-obtrusive Onboarding Prompt when Disconnected */}
      {!connected && !connecting && (!hasMobileLayers || mobileHudView === "orb") && (
        <div
          className={`fixed ${
            hasMobileLayers ? "bottom-[11rem]" : "bottom-[8rem]"
          } md:bottom-24 left-1/2 -translate-x-1/2 z-20 pointer-events-auto flex flex-col items-center gap-2.5 text-center px-3 md:px-4 w-full max-w-xl`}
        >
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={connect}
              className="h-11 px-5 md:px-6 rounded-xl font-display text-xs font-semibold tracking-wider uppercase text-slate-950 flex items-center gap-2 shadow-lg transition-transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              style={{ backgroundColor: palette.accentHex }}
            >
              <Mic className="w-4 h-4" />
              <span>Initialize Voice Link</span>
            </button>

            {!gesturesActive && (
              <button
                type="button"
                onClick={() => setGesturesActive(true)}
                className="h-11 px-4 rounded-xl hud-panel text-xs font-medium text-slate-200 hover:text-white flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Hand className="w-4 h-4" style={{ color: palette.accentHex }} />
                <span>Hand Gestures</span>
              </button>
            )}

            {wakeWordSupported && !wakeWordArmed && (
              <button
                type="button"
                onClick={() => {
                  setWakeWordArmed(true);
                  showNotice("Wake word armed: say 'Hey Ultron' anytime", "info");
                }}
                className="hidden sm:flex h-11 px-4 rounded-xl hud-panel text-xs font-medium text-slate-200 hover:text-white items-center gap-2 transition-colors cursor-pointer"
              >
                <Radio className="w-4 h-4" style={{ color: palette.accentHex }} />
                <span>&quot;Hey Ultron&quot;</span>
              </button>
            )}
          </div>
          <p className="hidden sm:flex text-[11px] font-mono-hud text-slate-400 items-center gap-1.5">
            <Sparkles className="w-3 h-3 opacity-70 shrink-0" />
            <span>
              Drag to rotate · Ask for code, charts, maps, photos &amp; Google Workspace
            </span>
          </p>
        </div>
      )}

      {/* 4b. Mobile Non-Overlapping Layer Switcher (Orb / Cards / Stage) */}
      {hasMobileLayers && (
        <div className="fixed bottom-[7.75rem] left-1/2 -translate-x-1/2 z-30 flex md:hidden items-center gap-1 hud-panel rounded-xl p-1 pointer-events-auto">
          <button
            type="button"
            onClick={() => setMobileHudView("orb")}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
              mobileHudView === "orb"
                ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
                : "text-slate-300"
            }`}
          >
            <Orbit className="w-3.5 h-3.5" />
            <span>Orb</span>
          </button>

          {cards.length > 0 && (
            <button
              type="button"
              onClick={() => setMobileHudView("cards")}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                mobileHudView === "cards"
                  ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
                  : "text-slate-300"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Cards ({cards.length})</span>
            </button>
          )}

          {(displayedImages.length > 0 || Boolean(generatingImageTitle)) && (
            <button
              type="button"
              onClick={() => setMobileHudView("stage")}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                mobileHudView === "stage"
                  ? `${palette.bgSoftClass} ${palette.textClass} border ${palette.borderClass}`
                  : "text-slate-300"
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Photos ({displayedImages.length || "..."})</span>
            </button>
          )}
        </div>
      )}

      {/* 5a. Unified Single-Slot Projected Image Viewport (Show / Remove / Carousel) */}
      <ImageStageOverlay
        images={displayedImages}
        activeIndex={activeImageIndex}
        theme={theme}
        mobileVisible={mobileHudView === "stage"}
        generatingTitle={generatingImageTitle}
        onSelectIndex={setActiveImageIndex}
        onRemoveImage={(id) => {
          setDisplayedImages((prev) => {
            const next = prev.filter((img) => img.id !== id);
            setActiveImageIndex((idx) => Math.max(0, Math.min(idx, next.length - 1)));
            if (next.length === 0) {
              setMobileHudView((curr) => (curr === "stage" ? "orb" : curr));
            }
            return next;
          });
        }}
        onClearAll={() => {
          setDisplayedImages([]);
          setActiveImageIndex(0);
          setMobileHudView((curr) => (curr === "stage" ? "orb" : curr));
        }}
      />

      {/* 5b. Right-side Dynamic Context Cards (Notes, Timers, Checklists, Math, Code, Charts, Translations, Diagrams & Maps) */}
      {mapsApiKey ? (
        <APIProvider apiKey={mapsApiKey} language="en" region="US">
          <ContextCards
            cards={cards}
            focusedCardId={focusedCardId}
            theme={theme}
            mapsApiReady={true}
            mobileVisible={mobileHudView === "cards"}
            retranslatingCardId={retranslatingCardId}
            onFocusCard={setFocusedCardId}
            onDismiss={dismissCardAndSync}
            onRetranslateCard={(cardId, targetLang) =>
              void handleRetranslateCard(cardId, targetLang)
            }
            onUpdateDiagram={handleUpdateDiagram}
            onUpdateDocument={handleUpdateDocument}
            onExportDocumentChecklist={handleExportDocumentChecklist}
            onExportDocumentNote={handleExportDocumentNote}
            onSaveDocumentToDrive={handleSaveDocumentToDrive}
            onExportDocumentStudyDeck={handleExportDocumentStudyDeck}
            onUpdateFlashcards={handleUpdateFlashcards}
            onToggleChecklistItem={(cardId, itemId) =>
              setCards((prev) =>
                prev.map((c) => {
                  if (c.id !== cardId || c.type !== "checklist") return c;
                  const updated: ContextCardData = {
                    ...c,
                    items: c.items.map((it) =>
                      it.id === itemId ? { ...it, done: !it.done } : it
                    ),
                  };
                  if (user) void saveCardToCloud(updated);
                  return updated;
                })
              )
            }
            onToggleTimer={(cardId) =>
              setCards((prev) =>
                prev.map((c) =>
                  c.id === cardId && c.type === "timer"
                    ? { ...c, running: !c.running }
                    : c
                )
              )
            }
            onResetTimer={(cardId) =>
              setCards((prev) =>
                prev.map((c) =>
                  c.id === cardId && c.type === "timer"
                    ? { ...c, remainingSeconds: c.totalSeconds, running: false }
                    : c
                )
              )
            }
          />
        </APIProvider>
      ) : (
        <ContextCards
          cards={cards}
          focusedCardId={focusedCardId}
          theme={theme}
          mapsApiReady={false}
          mobileVisible={mobileHudView === "cards"}
          retranslatingCardId={retranslatingCardId}
          onFocusCard={setFocusedCardId}
          onDismiss={dismissCardAndSync}
          onRetranslateCard={(cardId, targetLang) =>
            void handleRetranslateCard(cardId, targetLang)
          }
          onUpdateDiagram={handleUpdateDiagram}
          onUpdateDocument={handleUpdateDocument}
          onExportDocumentChecklist={handleExportDocumentChecklist}
          onExportDocumentNote={handleExportDocumentNote}
          onSaveDocumentToDrive={handleSaveDocumentToDrive}
          onExportDocumentStudyDeck={handleExportDocumentStudyDeck}
          onUpdateFlashcards={handleUpdateFlashcards}
          onToggleChecklistItem={(cardId, itemId) =>
            setCards((prev) =>
              prev.map((c) => {
                if (c.id !== cardId || c.type !== "checklist") return c;
                const updated: ContextCardData = {
                  ...c,
                  items: c.items.map((it) =>
                    it.id === itemId ? { ...it, done: !it.done } : it
                  ),
                };
                if (user) void saveCardToCloud(updated);
                return updated;
              })
            )
          }
          onToggleTimer={(cardId) =>
            setCards((prev) =>
              prev.map((c) =>
                c.id === cardId && c.type === "timer"
                  ? { ...c, running: !c.running }
                  : c
              )
            )
          }
          onResetTimer={(cardId) =>
            setCards((prev) =>
              prev.map((c) =>
                c.id === cardId && c.type === "timer"
                  ? { ...c, remainingSeconds: c.totalSeconds, running: false }
                  : c
              )
            )
          }
        />
      )}

      {/* 6a. Camera Vision Preview & Front/Back Swap Controls */}
      <CameraVisionPreviewOverlay
        visionActive={visionActive}
        cameraStream={cameraStream}
        facingMode={cameraFacingMode}
        previewVisible={cameraPreviewVisible}
        watchdogActive={watchdog.active && watchdog.source === "camera"}
        translatingCamera={translatingView}
        scanningDocument={scanningDocument}
        theme={theme}
        offsetAboveHandPreview={gesturesActive && showGesturePreview}
        mobileVisible={mobileHudView === "orb"}
        onSwapCamera={() => void swapCamera()}
        onTogglePreview={() => setCameraPreviewVisible((prev) => !prev)}
        onTranslateCamera={() => void handleTranslateView("camera")}
        onScanCamera={() => void handleScanDocumentFromView("camera")}
        onToggleCameraWatchdog={() =>
          setWatchdog((prev) => {
            const nextActive = !(prev.active && prev.source === "camera");
            showNotice(
              nextActive
                ? "Visual Watchdog armed on camera feed"
                : "Camera Watchdog paused",
              "info"
            );
            return { ...prev, active: nextActive, source: "camera" };
          })
        }
      />

      {/* 6b. Hand Skeleton Corner Preview & Palm-Hold Mute Confirmation Badge */}
      <HandPreviewOverlay
        gesturesActive={gesturesActive}
        showPreview={showGesturePreview}
        handDetected={handDetected}
        handCount={handCount}
        activeGesture={activeGesture}
        palmHoldProgress={palmHoldProgress}
        theme={theme}
        previewCanvasRef={handPreviewCanvasRef}
        muteBadgeText={muteBadgeText}
        mobileVisible={mobileHudView === "orb"}
      />

      {/* 7. Bottom Collapsible Live Transcript Drawer */}
      <TranscriptDrawer
        entries={transcripts}
        theme={theme}
        connected={connected}
        inspectingFile={inspectingFile}
        askingQuestion={askingQuestion}
        onSendText={(text) => void handleSendText(text)}
        onSelectFile={(file) => void handleInspectFile(file)}
      />

      {/* 8. Mobile Command Deck Sheet */}
      <MobileCommandSheet
        open={mobileSheetOpen}
        onClose={() => setMobileSheetOpen(false)}
        theme={theme}
        hudMode={hudMode}
        connected={connected}
        connecting={connecting}
        isMuted={isMuted}
        micActive={micActive}
        visionActive={visionActive}
        cameraFacingMode={cameraFacingMode}
        cameraPreviewVisible={cameraPreviewVisible}
        screenShareActive={screenShareActive}
        gesturesActive={gesturesActive}
        showGesturePreview={showGesturePreview}
        visualizerMode={visualizerMode}
        wakeWordArmed={wakeWordArmed}
        wakeWordSupported={wakeWordSupported}
        deviceCount={devices.filter((d) => d.active).length}
        isSignedIn={Boolean(user)}
        hasWorkspaceToken={Boolean(workspaceToken)}
        watchdog={watchdog}
        watchdogScanning={watchdogScanning}
        translatingView={translatingView}
        onToggleConnect={connected ? disconnect : connect}
        onToggleMute={handleToggleMute}
        onToggleVision={() => void toggleVision()}
        onSwapCamera={() => void swapCamera()}
        onToggleCameraPreview={() => setCameraPreviewVisible((prev) => !prev)}
        onToggleScreenShare={() => void toggleScreenShare()}
        onToggleGestures={() => setGesturesActive((prev) => !prev)}
        onToggleGesturePreview={() => setShowGesturePreview((prev) => !prev)}
        onToggleVisualizer={() => setVisualizerMode((prev) => !prev)}
        onToggleWakeWord={() =>
          setWakeWordArmed((prev) => {
            const next = !prev;
            void updateProfilePrefs({ wakeWordArmed: next });
            return next;
          })
        }
        onCycleTheme={cycleTheme}
        onSelectMode={handleToggleHudMode}
        onToggleWatchdog={handleToggleWatchdog}
        onSetWatchdogSource={(source) =>
          setWatchdog((prev) => ({ ...prev, source }))
        }
        onSetWatchdogGoal={(goal) =>
          setWatchdog((prev) => ({ ...prev, goal }))
        }
        onCheckWatchdogNow={checkWatchdogNow}
        onTranslateView={() => void handleTranslateView()}
        onOpenWhiteboard={handleOpenWhiteboard}
        onOpenDocScanner={() => setScannerModalOpen(true)}
        onOpenFlashcardCreator={() => setFlashcardModalOpen(true)}
        onWorkspaceQuickAction={(action) => void handleWorkspaceQuickAction(action)}
        onDisconnectWorkspace={handleDisconnectWorkspace}
        onOpenDevices={() => setDevicesOpen(true)}
        onOpenStatus={() => setStatusModalOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
      />

      {/* 9. Connected Devices & Webhook Configuration Drawer */}
      <DeviceHubModal
        open={devicesOpen}
        devices={devices}
        theme={theme}
        onClose={() => setDevicesOpen(false)}
        onToggleDevice={handleToggleDevice}
        onChangeDeviceValue={handleChangeDeviceValue}
        onSaveWebhook={handleSaveWebhook}
        onTestWebhook={dispatchDeviceWebhook}
      />

      {/* 10. Connection & API Status Diagnostics Modal */}
      <StatusDiagnosticsModal
        open={statusModalOpen}
        theme={theme}
        connected={connected}
        connecting={connecting}
        transportMode={transportMode}
        lastWsError={lastError}
        backendHealth={backendHealth}
        checkingHealth={checkingHealth}
        onClose={() => setStatusModalOpen(false)}
        onRefreshHealth={() => void refreshBackendHealth()}
        onConnectLive={() => void connect()}
      />

      {/* 11. Cloud Memory Profile, Workspace & Daily Briefing Modal */}
      <ProfileBriefingModal
        open={profileOpen}
        theme={theme}
        userEmail={user?.email}
        userName={user?.displayName}
        userPhoto={user?.photoURL}
        isSignedIn={Boolean(user)}
        hasWorkspaceToken={Boolean(workspaceToken)}
        signingIn={signingIn}
        profile={profile}
        syncedCardCount={cloudCards.length}
        syncedTranscriptCount={cloudTranscripts.length}
        onClose={() => setProfileOpen(false)}
        onSignIn={async () => {
          try {
            await signInWithGoogle();
            showNotice("Signed in — Cloud Memory & Workspace active", "info");
          } catch (err) {
            showNotice(
              err instanceof Error ? err.message : "Google Sign-In failed.",
              "error"
            );
          }
        }}
        onConnectWorkspace={async () => {
          try {
            const tok = await connectWorkspace();
            if (tok) {
              showNotice("Google Workspace connected (Calendar · Gmail · Drive)", "info");
            }
          } catch (err) {
            showNotice(
              err instanceof Error ? err.message : "Google Workspace authorization failed.",
              "error"
            );
          }
        }}
        onDisconnectWorkspace={handleDisconnectWorkspace}
        onSignOut={async () => {
          await signOutUser();
          showNotice("Signed out of Cloud Memory & Workspace", "info");
        }}
        onSaveBriefingTopic={async (topic) => {
          await updateProfilePrefs({ briefingTopic: topic });
          showNotice("Briefing focus saved", "info");
        }}
        onRunBriefing={(topic) => void triggerDailyBriefing(topic)}
        onWorkspaceQuickAction={(action) => void handleWorkspaceQuickAction(action)}
        onClearCloudTranscripts={async () => {
          await clearCloudTranscripts();
          setTranscripts([]);
          showNotice("Cloud transcript log cleared", "info");
        }}
      />

      {/* 12. Explicit Confirmation Modal for Workspace Writes */}
      <WorkspaceActionConfirmModal
        pending={pendingWorkspaceMutation}
        theme={theme}
        hasWorkspaceToken={Boolean(workspaceToken)}
        signingIn={signingIn}
        submitting={submittingWorkspaceMutation}
        onConnectWorkspace={async () => {
          try {
            const tok = await connectWorkspace();
            if (tok) {
              showNotice("Google Workspace authorized — ready to save", "info");
            }
          } catch (err) {
            showNotice(
              err instanceof Error ? err.message : "Google Workspace authorization failed.",
              "error"
            );
          }
        }}
        onConfirm={handleConfirmWorkspaceMutation}
        onCancel={() => {
          setPendingWorkspaceMutation(null);
          showNotice("Workspace action canceled", "info");
        }}
      />

      {/* 12b. Document, Receipt & Note Vision Scanner Modal */}
      <DocumentScanModal
        open={scannerModalOpen}
        theme={theme}
        visionActive={visionActive}
        screenShareActive={screenShareActive}
        scanning={scanningDocument}
        onClose={() => setScannerModalOpen(false)}
        onScanFile={handleScanDocumentFromFile}
        onScanLiveFeed={handleScanDocumentFromView}
      />

      {/* 12c. Study & Voice Flashcard Deck Modal */}
      <FlashcardCreateModal
        open={flashcardModalOpen}
        theme={theme}
        visionActive={visionActive}
        screenShareActive={screenShareActive}
        generating={creatingFlashcards}
        onClose={() => setFlashcardModalOpen(false)}
        onGenerateFromInput={handleGenerateFlashcardsFromInput}
        onGenerateFromFile={handleGenerateFlashcardsFromFile}
        onGenerateFromLiveFeed={handleGenerateFlashcardsFromLiveFeed}
      />

      {/* 13. Offline PWA Indicator */}
      <OfflineIndicator />
    </div>
  );
}
