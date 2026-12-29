import { AnimatePresence, motion } from "motion/react";
import {
  CheckCircle2,
  Globe,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wifi,
  X,
} from "lucide-react";
import type {
  BackendHealthStatus,
  LiveTransportMode,
  ThemeId,
} from "../types/assistant";
import { THEMES } from "../types/assistant";

interface StatusDiagnosticsModalProps {
  open: boolean;
  theme: ThemeId;
  connected: boolean;
  connecting: boolean;
  transportMode: LiveTransportMode;
  lastWsError: string | null;
  backendHealth: BackendHealthStatus | null;
  checkingHealth: boolean;
  onClose: () => void;
  onRefreshHealth: () => void;
  onConnectLive: () => void;
}

export function StatusDiagnosticsModal({
  open,
  theme,
  connected,
  connecting,
  transportMode,
  lastWsError,
  backendHealth,
  checkingHealth,
  onClose,
  onRefreshHealth,
  onConnectLive,
}: StatusDiagnosticsModalProps) {
  const palette = THEMES[theme];
  const isSecure =
    typeof window !== "undefined" &&
    (window.isSecureContext ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1");

  const apiReady = Boolean(backendHealth?.ok && backendHealth?.apiKeyConfigured);
  const needsSetup = !backendHealth?.ok || backendHealth?.apiKeyConfigured === false;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="hud-panel-accent rounded-2xl w-full max-w-lg max-h-[86vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Wifi className="w-5 h-5" style={{ color: palette.accentHex }} />
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    Connection &amp; API Status
                  </h2>
                  <p className="text-xs text-slate-400">
                    WebSocket transport, Firebase backend proxy, and HTTPS hardware readiness
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close status diagnostics"
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto hud-scrollbar space-y-3">
              {/* 1. Gemini Live WebSocket Check */}
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  {connected ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : lastWsError ? (
                    <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  ) : (
                    <Wifi className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      Voice Live WebSocket
                    </p>
                    <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                      {connecting
                        ? "Establishing encrypted WebSocket handshake..."
                        : connected
                          ? `Connected via ${
                              transportMode === "ephemeral-token"
                                ? "Ephemeral Token (Firebase Live)"
                                : "Backend WebSocket Relay"
                            }`
                          : lastWsError
                            ? lastWsError
                            : "Standby. Initialize Voice Link to open the low-latency audio/vision stream."}
                    </p>
                  </div>
                </div>
                {!connected && !connecting && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onConnectLive();
                    }}
                    className="h-8 px-3 rounded-lg text-xs font-medium text-slate-950 shrink-0 cursor-pointer"
                    style={{ backgroundColor: palette.accentHex }}
                  >
                    Connect
                  </button>
                )}
              </div>

              {/* 2. Backend Proxy & Search Grounding */}
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  {apiReady ? (
                    <Server className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">
                      Backend Proxy &amp; Google Search Grounding
                    </p>
                    <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                      {!backendHealth
                        ? "Checking /api/health endpoint..."
                        : !backendHealth.ok
                          ? backendHealth.error ||
                            "Unable to reach /api/health. Verify Firebase Hosting rewrites and Cloud Functions deployment."
                          : backendHealth.apiKeyConfigured
                            ? `Online (${backendHealth.runtime ?? "backend"}) · Search Grounding & Ephemeral Tokens active.`
                            : "Backend reachable, but GEMINI_API_KEY secret is missing."}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRefreshHealth}
                  disabled={checkingHealth}
                  title="Re-verify backend API status"
                  className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-slate-200 flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingHealth ? "animate-spin" : ""}`} />
                  <span>Recheck</span>
                </button>
              </div>

              {/* 3. HTTPS & Mobile Hardware Compatibility */}
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5 flex items-start gap-2.5">
                {isSecure ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">
                    HTTPS &amp; Media Permissions
                  </p>
                  <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                    {isSecure
                      ? "Secure context verified. Microphone, Camera Vision, MediaPipe hand tracking, and Screen Share APIs are unlocked."
                      : "Non-HTTPS origin detected. Browsers block microphone, camera, and screen sharing until deployed over HTTPS (such as Firebase Hosting .web.app)."}
                  </p>
                </div>
              </div>

              {/* 4. Firebase Hosting & Secret Setup Guide */}
              <div
                className={`rounded-xl p-3.5 border ${
                  needsSetup
                    ? "bg-amber-500/10 border-amber-400/35"
                    : "bg-white/[0.03] border-white/10"
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Terminal
                    className="w-4 h-4 shrink-0"
                    style={{ color: needsSetup ? "#fbbf24" : palette.accentHex }}
                  />
                  <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-white">
                    {needsSetup
                      ? "Setup Instructions (Backend / Secret Required)"
                      : "Firebase Production Deployment Checklist"}
                  </h3>
                </div>
                <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
                  <li>
                    Set your project ID in <code className="font-mono-hud text-white">.firebaserc</code>.
                  </li>
                  <li>
                    Store the server key in Firebase Secret Manager (never in client code):
                    <pre className="mt-1 rounded-lg bg-black/50 border border-white/10 px-2.5 py-1.5 font-mono-hud text-[11px] text-cyan-200 overflow-x-auto">
                      firebase functions:secrets:set GEMINI_API_KEY
                    </pre>
                  </li>
                  <li>
                    Install Cloud Functions deps, build frontend <code className="font-mono-hud text-white">dist/</code>, and deploy:
                    <pre className="mt-1 rounded-lg bg-black/50 border border-white/10 px-2.5 py-1.5 font-mono-hud text-[11px] text-cyan-200 overflow-x-auto">
                      cd functions &amp;&amp; npm install &amp;&amp; cd .. &amp;&amp; npm run build &amp;&amp; firebase deploy
                    </pre>
                  </li>
                </ol>
                <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    In local preview, configure <code className="font-mono-hud text-slate-200">GEMINI_API_KEY</code> in Settings &gt; Secrets.
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
