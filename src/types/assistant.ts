export type ThemeId = "cyber-cyan" | "solar-gold" | "neon-crimson";

export type HudMode = "standard" | "focus" | "debug" | "briefing";

export interface UserProfileData {
  uid: string;
  displayName: string;
  email?: string;
  photoUrl?: string;
  preferredTheme: ThemeId;
  hudMode: HudMode;
  briefingTopic?: string;
  wakeWordArmed: boolean;
}

export type OrbState = "idle" | "listening" | "thinking" | "speaking";

export type LiveTransportMode = "offline" | "express-relay" | "ephemeral-token";

export interface GroundSource {
  title: string;
  uri: string;
}

export interface BackendHealthStatus {
  ok: boolean;
  runtime?: string;
  apiKeyConfigured?: boolean;
  mapsConfigured?: boolean;
  liveRelayAvailable?: boolean;
  ephemeralTokenSupported?: boolean;
  searchGroundingEnabled?: boolean;
  checkedAt?: number;
  error?: string;
}

export interface DisplayedImage {
  id: string;
  title: string;
  query: string;
  imageUrl: string;
  pageUrl?: string;
  sourceLabel?: string;
  createdAt: number;
}

export type GestureType =
  | "none"
  | "open_palm"
  | "point_move"
  | "pinch_drag"
  | "pinch"
  | "closed_fist"
  | "palm_hold"
  | "peace_spectrum"
  | "thumbs_reset"
  | "two_hand_zoom"
  | "swipe_left"
  | "swipe_right"
  | "three_finger_card"
  | "dismiss_card";

export interface ThemePalette {
  id: ThemeId;
  label: string;
  accentHex: string;
  secondaryHex: string;
  glowRgba: string;
  textClass: string;
  borderClass: string;
  bgSoftClass: string;
}

export const THEMES: Record<ThemeId, ThemePalette> = {
  "cyber-cyan": {
    id: "cyber-cyan",
    label: "Cyber Cyan",
    accentHex: "#22d3ee",
    secondaryHex: "#2563eb",
    glowRgba: "rgba(34, 211, 238, 0.25)",
    textClass: "text-cyan-300",
    borderClass: "border-cyan-400/40",
    bgSoftClass: "bg-cyan-500/15",
  },
  "solar-gold": {
    id: "solar-gold",
    label: "Solar Gold",
    accentHex: "#fbbf24",
    secondaryHex: "#ea580c",
    glowRgba: "rgba(251, 191, 36, 0.25)",
    textClass: "text-amber-300",
    borderClass: "border-amber-400/40",
    bgSoftClass: "bg-amber-500/15",
  },
  "neon-crimson": {
    id: "neon-crimson",
    label: "Neon Crimson",
    accentHex: "#fb7185",
    secondaryHex: "#dc2626",
    glowRgba: "rgba(251, 113, 133, 0.25)",
    textClass: "text-rose-300",
    borderClass: "border-rose-400/40",
    bgSoftClass: "bg-rose-500/15",
  },
};

export interface TranscriptEntry {
  id: string;
  speaker: "user" | "assistant" | "system";
  text: string;
  timestamp: number;
  isFinal?: boolean;
}

export interface NoteCardData {
  id: string;
  type: "note";
  title: string;
  content: string;
  category?: string;
  imagePreviewUrl?: string;
  fileName?: string;
  sources?: GroundSource[];
  searchQueries?: string[];
  createdAt: number;
}

export interface TimerCardData {
  id: string;
  type: "timer";
  label: string;
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
  createdAt: number;
}

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface ChecklistCardData {
  id: string;
  type: "checklist";
  title: string;
  items: ChecklistItem[];
  sources?: GroundSource[];
  createdAt: number;
}

export interface CalculationCardData {
  id: string;
  type: "calculation";
  expression: string;
  result: string;
  unit?: string;
  explanation?: string;
  sources?: GroundSource[];
  createdAt: number;
}

export interface CodeCardData {
  id: string;
  type: "code";
  title: string;
  language: string;
  code: string;
  explanation?: string;
  sources?: GroundSource[];
  createdAt: number;
}

export interface ChartSeriesPoint {
  label: string;
  value: number;
}

export interface ChartCardData {
  id: string;
  type: "chart";
  title: string;
  chartType: "bar" | "line" | "donut";
  unit?: string;
  summary?: string;
  series: ChartSeriesPoint[];
  sources?: GroundSource[];
  createdAt: number;
}

export interface MapPlaceResult {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  googleMapsUri?: string;
}

export interface MapCardData {
  id: string;
  type: "map";
  title: string;
  query: string;
  zoom: number;
  mapType: "roadmap" | "satellite" | "hybrid" | "terrain";
  places: MapPlaceResult[];
  loading: boolean;
  error?: string;
  sources?: GroundSource[];
  createdAt: number;
}

export interface TranslationCardData {
  id: string;
  type: "translation";
  title: string;
  sourceLanguage: string;
  targetLanguage: string;
  sourceText: string;
  translatedText: string;
  pronunciation?: string;
  sourceMode: "voice" | "camera" | "screen" | "text";
  sources?: GroundSource[];
  createdAt: number;
}

export interface DiagramNode {
  id: string;
  label: string;
  subtitle?: string;
  kind?: "core" | "step" | "decision" | "database" | "service" | "note";
  x?: number;
  y?: number;
}

export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
}

export interface WhiteboardStroke {
  id: string;
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
}

export interface DiagramCardData {
  id: string;
  type: "diagram";
  title: string;
  diagramType: "flowchart" | "architecture" | "mindmap" | "timeline" | "whiteboard";
  summary?: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  strokes?: WhiteboardStroke[];
  sources?: GroundSource[];
  createdAt: number;
}

export interface DocumentField {
  label: string;
  value: string;
}

export interface DocumentLineItem {
  description: string;
  quantity?: string;
  amount?: string;
}

export interface DocumentScanCardData {
  id: string;
  type: "document";
  title: string;
  documentType: "receipt" | "invoice" | "note" | "document" | "whiteboard" | "id_form";
  summary: string;
  fields: DocumentField[];
  lineItems?: DocumentLineItem[];
  actionItems?: string[];
  rawText?: string;
  fileName?: string;
  sourceMode: "camera" | "screen" | "upload";
  imagePreviewUrl?: string;
  sources?: GroundSource[];
  createdAt: number;
}

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  hint?: string;
  mastered: boolean;
  attempts?: number;
  correctCount?: number;
}

export interface FlashcardDeckCardData {
  id: string;
  type: "flashcards";
  title: string;
  topic: string;
  summary?: string;
  cards: FlashcardItem[];
  sourceType?: "topic" | "notes" | "document" | "camera" | "screen" | "custom";
  sources?: GroundSource[];
  createdAt: number;
}

export type ProtocolAction =
  | { type: "setHudMode"; mode: HudMode }
  | { type: "switchTheme"; theme: ThemeId }
  | { type: "startTimer"; label: string; durationSeconds: number }
  | { type: "createChecklist"; title: string; items: string[] }
  | { type: "workspaceAction"; action: "calendar" | "gmail" | "drive" }
  | { type: "clearCards" }
  | { type: "toggleWatchdog"; active: boolean; source?: "screen" | "camera"; goal?: string }
  | { type: "askUltron"; prompt: string };

export interface UltronProtocol {
  id: string;
  name: string;
  triggerPhrase: string;
  description: string;
  actions: ProtocolAction[];
  isBuiltIn?: boolean;
  createdAt: number;
}

export type ContextCardData =
  | NoteCardData
  | TimerCardData
  | ChecklistCardData
  | CalculationCardData
  | CodeCardData
  | ChartCardData
  | MapCardData
  | TranslationCardData
  | DiagramCardData
  | DocumentScanCardData
  | FlashcardDeckCardData;

export interface SmartDevice {
  id: string;
  name: string;
  room: string;
  kind: "workstation" | "light" | "lock" | "climate" | "audio";
  online: boolean;
  active: boolean;
  value?: number;
  unit?: string;
  webhookUrl?: string;
  webhookMethod?: "POST" | "PUT" | "PATCH";
  webhookAuthHeader?: string;
  entityId?: string;
  lastSynced?: number;
}

export type CameraFacingMode = "user" | "environment";

export type WatchdogSource = "screen" | "camera";

export type WatchdogSensitivity = "low" | "medium" | "high";

export interface WatchdogConfig {
  active: boolean;
  source: WatchdogSource;
  goal: string;
  sensitivity: WatchdogSensitivity;
  lastTriggeredAt?: number;
  triggerCount: number;
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  htmlLink?: string;
}

export interface GmailMessageItem {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export type PendingWorkspaceMutation =
  | {
      kind: "createCalendarEvent";
      summary: string;
      startIso: string;
      endIso: string;
      location?: string;
      description?: string;
    }
  | {
      kind: "saveDriveNote";
      title: string;
      content: string;
    };

export interface HandGestureTelemetry {
  handDetected: boolean;
  handCount: number;
  gesture: GestureType;
  palmX: number; // -1 to 1 (rotation)
  palmY: number; // -1 to 1 (rotation)
  pendingMoveX: number; // incremental world X drag delta
  pendingMoveY: number; // incremental world Y drag delta
  rollZ: number; // Z tilt from 2-hand angle
  pinchScale: number; // 0.5 to 2.1
  palmHoldProgress: number; // 0 to 1 (2s hold)
  compressed: boolean;
}
