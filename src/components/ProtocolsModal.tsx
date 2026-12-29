import { useState } from "react";
import { Play, Plus, Trash2, X, Zap } from "lucide-react";
import {
  THEMES,
  type HudMode,
  type ProtocolAction,
  type ThemeId,
  type UltronProtocol,
} from "../types/assistant";

interface ProtocolsModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeId;
  protocols: UltronProtocol[];
  onRunProtocol: (protocol: UltronProtocol) => void;
  onCreateProtocol: (protocol: UltronProtocol) => void;
  onDeleteProtocol: (id: string) => void;
}

function summarizeAction(action: ProtocolAction): string {
  switch (action.type) {
    case "setHudMode":
      return `Mode: ${action.mode}`;
    case "switchTheme":
      return `Theme: ${THEMES[action.theme]?.label ?? action.theme}`;
    case "startTimer":
      return `Timer: ${Math.max(1, Math.round(action.durationSeconds / 60))}m (${action.label})`;
    case "createChecklist":
      return `Checklist: ${action.title} (${action.items.length})`;
    case "workspaceAction":
      return `Workspace: ${action.action}`;
    case "clearCards":
      return "Clear HUD cards";
    case "toggleWatchdog":
      return action.active ? `Watchdog (${action.source ?? "screen"})` : "Stop Watchdog";
    case "askUltron":
      return `Ask: ${action.prompt.slice(0, 32)}${action.prompt.length > 32 ? "..." : ""}`;
  }
}

export function ProtocolsModal({
  open,
  onClose,
  theme,
  protocols,
  onRunProtocol,
  onCreateProtocol,
  onDeleteProtocol,
}: ProtocolsModalProps) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [triggerPhrase, setTriggerPhrase] = useState("");
  const [description, setDescription] = useState("");
  const [selectedMode, setSelectedMode] = useState<HudMode | "">("focus");
  const [selectedTheme, setSelectedTheme] = useState<ThemeId | "">("");
  const [timerMinutes, setTimerMinutes] = useState("25");
  const [timerLabel, setTimerLabel] = useState("Focus Block");
  const [workspaceAction, setWorkspaceAction] = useState<"calendar" | "gmail" | "drive" | "">("");
  const [clearCardsFirst, setClearCardsFirst] = useState(false);
  const [askPrompt, setAskPrompt] = useState("");

  if (!open) return null;
  const palette = THEMES[theme];

  const handleSave = () => {
    const cleanName = name.trim();
    if (!cleanName) return;

    const actions: ProtocolAction[] = [];
    if (clearCardsFirst) {
      actions.push({ type: "clearCards" });
    }
    if (selectedMode) {
      actions.push({ type: "setHudMode", mode: selectedMode });
    }
    if (selectedTheme) {
      actions.push({ type: "switchTheme", theme: selectedTheme });
    }
    const mins = Number(timerMinutes);
    if (Number.isFinite(mins) && mins > 0) {
      actions.push({
        type: "startTimer",
        label: timerLabel.trim() || cleanName,
        durationSeconds: Math.round(mins * 60),
      });
    }
    if (workspaceAction) {
      actions.push({ type: "workspaceAction", action: workspaceAction });
    }
    if (askPrompt.trim()) {
      actions.push({ type: "askUltron", prompt: askPrompt.trim() });
    }
    if (actions.length === 0) {
      actions.push({ type: "setHudMode", mode: "standard" });
    }

    onCreateProtocol({
      id: `proto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      triggerPhrase: (triggerPhrase.trim() || `run ${cleanName}`).toLowerCase(),
      description:
        description.trim() || actions.map(summarizeAction).join(" · "),
      actions,
      isBuiltIn: false,
      createdAt: Date.now(),
    });

    setName("");
    setTriggerPhrase("");
    setDescription("");
    setAskPrompt("");
    setCreating(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ULTRON Protocols & Voice Routines"
        onClick={(e) => e.stopPropagation()}
        className="hud-panel-accent rounded-2xl w-full max-w-2xl max-h-[86dvh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Zap className="w-5 h-5 shrink-0" style={{ color: palette.accentHex }} />
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Voice Routines &amp; Protocols
              </h2>
              <p className="text-[11px] font-mono-hud text-slate-400 truncate">
                Trigger multi-step HUD macros with one tap or voice command
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCreating((v) => !v)}
              className={`h-9 px-3 rounded-lg text-xs font-medium border flex items-center gap-1.5 cursor-pointer ${
                creating
                  ? "bg-white/10 border-white/20 text-white"
                  : `${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{creating ? "Back to List" : "New Protocol"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close protocols"
              className="h-9 w-9 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto hud-scrollbar space-y-4">
          {creating ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">Protocol Name</span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Evening Coding"
                    className="w-full h-10 px-3 rounded-lg bg-black/50 border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-white/40"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">Voice Trigger Phrase</span>
                  <input
                    type="text"
                    value={triggerPhrase}
                    onChange={(e) => setTriggerPhrase(e.target.value)}
                    placeholder="e.g. run evening coding"
                    className="w-full h-10 px-3 rounded-lg bg-black/50 border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-white/40"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs text-slate-300">Description (optional)</span>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short note on what this routine prepares"
                  className="w-full h-10 px-3 rounded-lg bg-black/50 border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-white/40"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">HUD Mode</span>
                  <select
                    value={selectedMode}
                    onChange={(e) => setSelectedMode(e.target.value as HudMode | "")}
                    className="w-full h-10 px-3 rounded-lg bg-black/60 border border-white/15 text-sm text-white focus:outline-none"
                  >
                    <option value="">No change</option>
                    <option value="standard">Standard</option>
                    <option value="focus">Focus</option>
                    <option value="debug">Debug</option>
                    <option value="briefing">Briefing</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">Theme</span>
                  <select
                    value={selectedTheme}
                    onChange={(e) => setSelectedTheme(e.target.value as ThemeId | "")}
                    className="w-full h-10 px-3 rounded-lg bg-black/60 border border-white/15 text-sm text-white focus:outline-none"
                  >
                    <option value="">Keep current</option>
                    <option value="cyber-cyan">Cyber Cyan</option>
                    <option value="solar-gold">Solar Gold</option>
                    <option value="neon-crimson">Neon Crimson</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">Workspace Pull</span>
                  <select
                    value={workspaceAction}
                    onChange={(e) =>
                      setWorkspaceAction(
                        e.target.value as "calendar" | "gmail" | "drive" | ""
                      )
                    }
                    className="w-full h-10 px-3 rounded-lg bg-black/60 border border-white/15 text-sm text-white focus:outline-none"
                  >
                    <option value="">None</option>
                    <option value="calendar">Calendar Agenda</option>
                    <option value="gmail">Unread Gmail</option>
                    <option value="drive">Recent Drive Files</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">Timer Duration (minutes, 0 = none)</span>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={timerMinutes}
                    onChange={(e) => setTimerMinutes(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-black/50 border border-white/15 text-sm text-white focus:outline-none"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">Timer Label</span>
                  <input
                    type="text"
                    value={timerLabel}
                    onChange={(e) => setTimerLabel(e.target.value)}
                    placeholder="Focus Block"
                    className="w-full h-10 px-3 rounded-lg bg-black/50 border border-white/15 text-sm text-white focus:outline-none"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs text-slate-300">Follow-up Command to ULTRON (optional)</span>
                <input
                  type="text"
                  value={askPrompt}
                  onChange={(e) => setAskPrompt(e.target.value)}
                  placeholder="e.g. Summarize today's top AI news"
                  className="w-full h-10 px-3 rounded-lg bg-black/50 border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none"
                />
              </label>

              <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearCardsFirst}
                  onChange={(e) => setClearCardsFirst(e.target.checked)}
                  className="rounded border-white/30 bg-black/50"
                />
                <span>Clear existing HUD cards before running steps</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="h-10 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!name.trim()}
                  onClick={handleSave}
                  className={`h-10 px-5 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-40 ${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`}
                >
                  Save Protocol
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {protocols.map((proto) => (
                <div
                  key={proto.id}
                  className="rounded-xl bg-white/[0.03] border border-white/10 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-sm font-semibold text-white truncate">
                        {proto.name}
                      </h3>
                      {!proto.isBuiltIn && (
                        <button
                          type="button"
                          onClick={() => onDeleteProtocol(proto.id)}
                          aria-label={`Delete ${proto.name}`}
                          className="p-1 rounded-md text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {proto.description}
                    </p>
                    <p className="text-[11px] font-mono-hud text-slate-400">
                      Say: &quot;{proto.triggerPhrase}&quot;
                    </p>
                    <p className="text-[11px] text-slate-400 pt-1">
                      {proto.actions.map(summarizeAction).join(" · ")}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onRunProtocol(proto);
                      onClose();
                    }}
                    className={`h-9 px-3.5 rounded-lg text-xs font-medium border flex items-center justify-center gap-1.5 cursor-pointer ${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`}
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Run Protocol</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
