import { useEffect, useState } from "react";
import {
  Calendar,
  Cloud,
  FolderSearch,
  LogOut,
  Mail,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { THEMES, type ThemeId, type UserProfileData } from "../types/assistant";
import { GoogleSignInButton } from "./WorkspaceActionConfirmModal";

interface ProfileBriefingModalProps {
  open: boolean;
  theme: ThemeId;
  userEmail?: string | null;
  userName?: string | null;
  userPhoto?: string | null;
  isSignedIn: boolean;
  hasWorkspaceToken: boolean;
  signingIn: boolean;
  profile: UserProfileData | null;
  syncedCardCount: number;
  syncedTranscriptCount: number;
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onConnectWorkspace: () => Promise<void>;
  onDisconnectWorkspace: () => void;
  onSignOut: () => Promise<void>;
  onSaveBriefingTopic: (topic: string) => Promise<void>;
  onRunBriefing: (topic?: string) => void;
  onWorkspaceQuickAction: (action: "calendar" | "gmail" | "drive") => void;
  onClearCloudTranscripts: () => Promise<void>;
}

export function ProfileBriefingModal({
  open,
  theme,
  userEmail,
  userName,
  userPhoto,
  isSignedIn,
  hasWorkspaceToken,
  signingIn,
  profile,
  syncedCardCount,
  syncedTranscriptCount,
  onClose,
  onSignIn,
  onConnectWorkspace,
  onDisconnectWorkspace,
  onSignOut,
  onSaveBriefingTopic,
  onRunBriefing,
  onWorkspaceQuickAction,
  onClearCloudTranscripts,
}: ProfileBriefingModalProps) {
  const palette = THEMES[theme];
  const [topicDraft, setTopicDraft] = useState(profile?.briefingTopic ?? "");
  const [savingTopic, setSavingTopic] = useState(false);

  useEffect(() => {
    setTopicDraft(profile?.briefingTopic ?? "");
  }, [profile?.briefingTopic]);

  if (!open) return null;

  const handleSaveTopic = async () => {
    setSavingTopic(true);
    try {
      await onSaveBriefingTopic(topicDraft.trim());
    } finally {
      setSavingTopic(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4">
      <div className="hud-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 space-y-5 max-h-[88dvh] overflow-y-auto hud-scrollbar">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5" style={{ color: palette.accentHex }} />
            <h2 className="font-display text-base font-semibold tracking-wide text-white">
              Memory, Briefing &amp; Workspace
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile dialog"
            className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isSignedIn ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-4 space-y-2 text-xs text-slate-300 leading-relaxed">
              <p className="font-medium text-white">
                Sync ULTRON Memory &amp; Google Workspace
              </p>
              <p>
                Sign in with Google to persist HUD cards and conversation logs across
                devices and connect Calendar, Gmail, and Google Drive directly inside
                ULTRON.
              </p>
            </div>

            <GoogleSignInButton
              label={signingIn ? "Signing in with Google..." : "Sign in with Google"}
              disabled={signingIn}
              onClick={() => void onSignIn()}
            />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] border border-white/10 p-3.5">
              <div className="flex items-center gap-3 min-w-0">
                {userPhoto ? (
                  <img
                    src={userPhoto}
                    alt={userName || "User avatar"}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border border-white/20 shrink-0"
                  />
                ) : (
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                    style={{ backgroundColor: palette.glowRgba, color: palette.accentHex }}
                  >
                    <UserCheck className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    {userName || profile?.displayName || "Operator"}
                  </p>
                  {userEmail && (
                    <p className="text-[11px] font-mono-hud text-slate-400 truncate">
                      {userEmail}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void onSignOut()}
                title="Sign Out"
                className="min-h-[40px] px-3 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 hover:text-white inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>

            {/* Google Workspace Integration Panel */}
            <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    className="w-4 h-4 shrink-0"
                    style={{ color: hasWorkspaceToken ? "#34d399" : palette.accentHex }}
                  />
                  <span className="text-xs font-semibold text-white">
                    Google Workspace (Calendar · Gmail · Drive)
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`text-[10px] font-mono-hud px-2 py-0.5 rounded-full border ${
                      hasWorkspaceToken
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/35"
                        : "bg-amber-500/15 text-amber-200 border-amber-400/35"
                    }`}
                  >
                    {hasWorkspaceToken ? "ACTIVE" : "NEEDS LINK"}
                  </span>
                  {hasWorkspaceToken && (
                    <button
                      type="button"
                      onClick={onDisconnectWorkspace}
                      title="Disable & disconnect Google Workspace access"
                      className="text-[10px] font-mono-hud px-2 py-0.5 rounded-full border border-rose-400/35 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 transition-colors cursor-pointer"
                    >
                      Disable
                    </button>
                  )}
                </div>
              </div>

              {!hasWorkspaceToken ? (
                <div className="space-y-2.5">
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Session tokens stay in memory only and clear automatically when you
                    sign out. Grant access to check Calendar events, read unread Gmail,
                    and search or save Drive notes.
                  </p>
                  <GoogleSignInButton
                    label={signingIn ? "Authorizing Workspace..." : "Sign in with Google"}
                    disabled={signingIn}
                    onClick={() => void onConnectWorkspace()}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onWorkspaceQuickAction("calendar");
                      onClose();
                    }}
                    className="min-h-[42px] px-2 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-xs text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" style={{ color: palette.accentHex }} />
                    <span>Schedule</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onWorkspaceQuickAction("gmail");
                      onClose();
                    }}
                    className="min-h-[42px] px-2 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-xs text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" style={{ color: palette.accentHex }} />
                    <span>Inbox</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onWorkspaceQuickAction("drive");
                      onClose();
                    }}
                    className="min-h-[42px] px-2 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-xs text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FolderSearch className="w-3.5 h-3.5" style={{ color: palette.accentHex }} />
                    <span>Drive</span>
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-white/[0.03] border border-white/10 px-3.5 py-2.5">
                <p className="text-[11px] text-slate-400">Saved HUD Cards</p>
                <p className="font-mono-hud text-base font-semibold text-white mt-0.5">
                  {syncedCardCount}
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.03] border border-white/10 px-3.5 py-2.5">
                <p className="text-[11px] text-slate-400">Saved Transcripts</p>
                <p className="font-mono-hud text-base font-semibold text-white mt-0.5">
                  {syncedTranscriptCount}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="briefing-topic-input"
                className="block text-xs font-medium text-slate-300"
              >
                Daily Briefing Focus (City, Weather, or Topic)
              </label>
              <div className="flex gap-2">
                <input
                  id="briefing-topic-input"
                  type="text"
                  value={topicDraft}
                  onChange={(e) => setTopicDraft(e.target.value)}
                  placeholder="e.g. San Francisco weather & AI news"
                  maxLength={160}
                  className="flex-1 min-h-[44px] h-10 px-3 rounded-xl bg-black/45 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/40"
                />
                <button
                  type="button"
                  disabled={savingTopic}
                  onClick={() => void handleSaveTopic()}
                  className="min-h-[44px] h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {savingTopic ? "Saving" : "Save"}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onRunBriefing(topicDraft.trim() || undefined);
                  onClose();
                }}
                className="flex-1 min-h-[44px] h-10 px-4 rounded-xl font-display text-xs font-semibold tracking-wider uppercase text-slate-950 flex items-center justify-center gap-2 cursor-pointer"
                style={{ backgroundColor: palette.accentHex }}
              >
                <Sparkles className="w-4 h-4" />
                <span>Run Daily Briefing</span>
              </button>

              {syncedTranscriptCount > 0 && (
                <button
                  type="button"
                  onClick={() => void onClearCloudTranscripts()}
                  title="Clear Cloud Transcript History"
                  className="min-h-[44px] h-10 px-3 rounded-xl border border-rose-400/30 bg-rose-500/10 hover:bg-rose-500/20 text-xs text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Log</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
