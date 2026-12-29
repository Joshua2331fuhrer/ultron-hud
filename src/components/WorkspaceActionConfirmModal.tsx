import { CalendarPlus, FilePlus2, ShieldAlert, X } from "lucide-react";
import type { PendingWorkspaceMutation, ThemeId } from "../types/assistant";
import { THEMES } from "../types/assistant";

interface WorkspaceActionConfirmModalProps {
  pending: PendingWorkspaceMutation | null;
  theme: ThemeId;
  hasWorkspaceToken: boolean;
  signingIn: boolean;
  submitting: boolean;
  onConnectWorkspace: () => Promise<void>;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}

function formatDateTimeRange(startIso: string, endIso: string): string {
  try {
    const start = new Date(startIso);
    const end = new Date(endIso);
    if (Number.isNaN(start.getTime())) {
      return `${startIso} → ${endIso}`;
    }
    const datePart = start.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    const startTime = start.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
    const endTime = Number.isNaN(end.getTime())
      ? ""
      : end.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    return endTime ? `${datePart} · ${startTime} – ${endTime}` : `${datePart} · ${startTime}`;
  } catch {
    return `${startIso} → ${endIso}`;
  }
}

export function GoogleSignInButton({
  label = "Sign in with Google",
  disabled = false,
  onClick,
}: {
  label?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="w-full min-h-[44px] h-11 px-4 rounded-xl bg-white hover:bg-slate-100 text-[#1f1f1f] border border-[#747775]/40 font-sans text-sm font-medium flex items-center justify-center gap-3 shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
    >
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
        />
      </svg>
      <span>{label}</span>
    </button>
  );
}

export function WorkspaceActionConfirmModal({
  pending,
  theme,
  hasWorkspaceToken,
  signingIn,
  submitting,
  onConnectWorkspace,
  onConfirm,
  onCancel,
}: WorkspaceActionConfirmModalProps) {
  if (!pending) return null;

  const palette = THEMES[theme];
  const isCalendar = pending.kind === "createCalendarEvent";

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="workspace-confirm-title"
        className="hud-panel-accent w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 space-y-4 max-h-[88dvh] overflow-y-auto hud-scrollbar"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {isCalendar ? (
              <CalendarPlus className="w-5 h-5 shrink-0" style={{ color: palette.accentHex }} />
            ) : (
              <FilePlus2 className="w-5 h-5 shrink-0" style={{ color: palette.accentHex }} />
            )}
            <div>
              <h2
                id="workspace-confirm-title"
                className="font-display text-base font-semibold text-white"
              >
                {isCalendar ? "Confirm Calendar Event" : "Confirm Drive Note Save"}
              </h2>
              <p className="text-[11px] font-mono-hud text-slate-400">
                Explicit approval required before modifying Google Workspace
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            aria-label="Cancel Workspace action"
            className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-4 space-y-2.5 text-xs">
          {pending.kind === "createCalendarEvent" ? (
            <>
              <div>
                <p className="text-[10px] font-mono-hud uppercase tracking-wider text-slate-400">
                  Event Title
                </p>
                <p className="text-sm font-semibold text-white mt-0.5">{pending.summary}</p>
              </div>
              <div>
                <p className="text-[10px] font-mono-hud uppercase tracking-wider text-slate-400">
                  Scheduled Time
                </p>
                <p className="text-slate-200 mt-0.5">
                  {formatDateTimeRange(pending.startIso, pending.endIso)}
                </p>
              </div>
              {pending.location && (
                <div>
                  <p className="text-[10px] font-mono-hud uppercase tracking-wider text-slate-400">
                    Location
                  </p>
                  <p className="text-slate-200 mt-0.5">{pending.location}</p>
                </div>
              )}
              {pending.description && (
                <div>
                  <p className="text-[10px] font-mono-hud uppercase tracking-wider text-slate-400">
                    Notes
                  </p>
                  <p className="text-slate-300 mt-0.5 whitespace-pre-wrap">
                    {pending.description}
                  </p>
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <p className="text-[10px] font-mono-hud uppercase tracking-wider text-slate-400">
                  Drive Document Title
                </p>
                <p className="text-sm font-semibold text-white mt-0.5">{pending.title}</p>
              </div>
              <div>
                <p className="text-[10px] font-mono-hud uppercase tracking-wider text-slate-400">
                  Markdown Content Preview
                </p>
                <p className="text-slate-200 mt-1 max-h-40 overflow-y-auto hud-scrollbar whitespace-pre-wrap rounded-lg bg-black/40 p-2.5 border border-white/10">
                  {pending.content}
                </p>
              </div>
            </>
          )}
        </div>

        {!hasWorkspaceToken ? (
          <div className="space-y-3 rounded-xl bg-amber-500/10 border border-amber-400/30 p-3.5">
            <div className="flex items-start gap-2 text-xs text-amber-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <span>
                Authorize Google Workspace (Calendar, Gmail &amp; Drive) first so ULTRON can
                perform this action on your account.
              </span>
            </div>
            <GoogleSignInButton
              label={signingIn ? "Connecting Google Workspace..." : "Sign in with Google"}
              disabled={signingIn}
              onClick={() => void onConnectWorkspace()}
            />
          </div>
        ) : null}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="flex-1 min-h-[44px] h-11 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            disabled={!hasWorkspaceToken || submitting}
            className="flex-1 min-h-[44px] h-11 rounded-xl font-display text-xs font-semibold tracking-wider uppercase text-slate-950 transition-opacity disabled:opacity-45 cursor-pointer"
            style={{ backgroundColor: palette.accentHex }}
          >
            {submitting
              ? "Saving..."
              : isCalendar
                ? "Confirm & Create"
                : "Confirm & Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
