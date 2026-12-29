import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ChevronDown, ChevronUp, MessageSquare, Paperclip, Send } from "lucide-react";
import type { ThemeId, TranscriptEntry } from "../types/assistant";
import { THEMES } from "../types/assistant";

interface TranscriptDrawerProps {
  entries: TranscriptEntry[];
  theme: ThemeId;
  connected: boolean;
  inspectingFile: boolean;
  askingQuestion: boolean;
  onSendText: (text: string) => void;
  onSelectFile: (file: File) => void;
}

export function TranscriptDrawer({
  entries,
  theme,
  connected,
  inspectingFile,
  askingQuestion,
  onSendText,
  onSelectFile,
}: TranscriptDrawerProps) {
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const palette = THEMES[theme];

  const latest = entries[entries.length - 1];
  const busy = inspectingFile || askingQuestion;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || busy) return;
    onSendText(draft.trim());
    setDraft("");
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectFile(file);
    }
    e.target.value = "";
  };

  return (
    <div className="fixed bottom-2.5 md:bottom-4 left-1/2 -translate-x-1/2 z-30 w-[min(720px,calc(100vw-1.25rem))] md:w-[min(720px,calc(100vw-2rem))] pointer-events-auto">
      <div className="hud-panel rounded-2xl overflow-hidden">
        {/* Expanded full transcript log */}
        {expanded && (
          <div className="max-h-[40dvh] md:max-h-52 overflow-y-auto hud-scrollbar px-3.5 md:px-4 pt-3 pb-2 border-b border-white/10 space-y-2">
            {entries.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                No conversation transcript yet. Ask any real-time question below, drop any file onto the orb, or connect the voice link.
              </p>
            ) : (
              entries.slice(-14).map((entry) => (
                <div key={entry.id} className="text-xs leading-relaxed flex gap-2.5">
                  <span
                    className={`font-mono-hud shrink-0 w-14 md:w-16 ${
                      entry.speaker === "assistant"
                        ? palette.textClass
                        : entry.speaker === "user"
                          ? "text-slate-300"
                          : "text-amber-300"
                    }`}
                  >
                    {entry.speaker === "assistant"
                      ? "ULTRON"
                      : entry.speaker === "user"
                        ? "USER"
                        : "SYSTEM"}
                  </span>
                  <span className="text-slate-200 break-words">{entry.text}</span>
                </div>
              ))
            )}
          </div>
        )}

        {/* Compact subtitle bar + file attach + search-grounded command */}
        <div className="px-3 md:px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer group focus-visible:outline-none min-h-[32px]"
          >
            <MessageSquare
              className="w-4 h-4 shrink-0"
              style={{ color: palette.accentHex }}
            />
            <span className="text-xs text-slate-200 truncate">
              {inspectingFile
                ? "ULTRON is inspecting dropped file..."
                : askingQuestion
                  ? "ULTRON is searching live knowledge..."
                  : latest
                    ? `${latest.speaker === "assistant" ? "ULTRON" : latest.speaker === "user" ? "You" : "System"}: ${latest.text}`
                    : connected
                      ? "Listening for voice, web queries, or Workspace commands..."
                      : "Ask a live question, check Calendar/Gmail/Drive, or connect voice"}
            </span>
            <span className="text-slate-400 group-hover:text-white shrink-0">
              {expanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf,text/*,.ts,.tsx,.js,.jsx,.py,.json,.md,.csv,.html,.css,.sql,.yaml,.yml"
            onChange={handleFileChange}
            className="hidden"
          />

          <form onSubmit={handleSubmit} className="flex items-center gap-1.5 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
              title="Inspect Image, Code, or PDF"
              aria-label="Inspect file or image"
              className="h-11 w-11 sm:h-9 sm:w-9 rounded-lg flex items-center justify-center bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
            >
              <Paperclip className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </button>
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={connected ? "Ask or command..." : "Ask live question..."}
              disabled={busy}
              className="h-11 sm:h-9 flex-1 sm:w-48 rounded-lg bg-white/5 border border-white/10 px-3 text-sm sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30 disabled:opacity-45"
            />
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              aria-label="Send query or command"
              className="h-11 w-11 sm:h-9 sm:w-9 rounded-lg flex items-center justify-center bg-white/10 hover:bg-white/15 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
