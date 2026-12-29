import { useRef, useState, type ChangeEvent } from "react";
import {
  Camera,
  FileUp,
  GraduationCap,
  Loader2,
  Monitor,
  Sparkles,
  X,
} from "lucide-react";
import { THEMES, type ThemeId } from "../types/assistant";

interface FlashcardCreateModalProps {
  open: boolean;
  theme: ThemeId;
  visionActive: boolean;
  screenShareActive: boolean;
  generating: boolean;
  onClose: () => void;
  onGenerateFromInput: (opts: {
    topic?: string;
    sourceText?: string;
    count: number;
  }) => Promise<void> | void;
  onGenerateFromFile: (file: File, count: number) => Promise<void> | void;
  onGenerateFromLiveFeed: (
    source: "camera" | "screen",
    count: number
  ) => Promise<void> | void;
}

const COUNTS = [5, 8, 12];

export function FlashcardCreateModal({
  open,
  theme,
  visionActive,
  screenShareActive,
  generating,
  onClose,
  onGenerateFromInput,
  onGenerateFromFile,
  onGenerateFromLiveFeed,
}: FlashcardCreateModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [topic, setTopic] = useState("");
  const [sourceText, setSourceText] = useState("");
  const [count, setCount] = useState(8);

  if (!open) return null;

  const palette = THEMES[theme];
  const canSubmitText = Boolean(topic.trim() || sourceText.trim());

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void onGenerateFromFile(file, count);
    }
    e.target.value = "";
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Create Study & Voice Flashcard Deck"
        onClick={(e) => e.stopPropagation()}
        className="hud-panel-accent w-full max-w-md rounded-2xl border border-white/15 p-5 space-y-4 max-h-[88dvh] overflow-y-auto hud-scrollbar"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <GraduationCap className="w-5 h-5 shrink-0" style={{ color: palette.accentHex }} />
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-white">
                Study &amp; Voice Flashcards
              </h2>
              <p className="text-xs text-slate-400">
                Build an active-recall deck from any topic, notes, file, or live feed
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close flashcard creator"
            className="min-h-[36px] min-w-[36px] rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <label
              htmlFor="flashcard-topic-input"
              className="text-[11px] font-mono-hud text-slate-300 block"
            >
              Study Topic
            </label>
            <input
              id="flashcard-topic-input"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. TypeScript Utility Types, Romans 8, Organic Chemistry"
              className="w-full h-10 rounded-xl bg-black/50 border border-white/15 px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/35"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="flashcard-notes-input"
              className="text-[11px] font-mono-hud text-slate-300 block"
            >
              Or Paste Study Notes / Syllabus
            </label>
            <textarea
              id="flashcard-notes-input"
              rows={4}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="Paste lecture notes, textbook excerpts, or key concepts..."
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/35 resize-none hud-scrollbar"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono-hud text-slate-400">
              Card Count
            </span>
            <div className="flex items-center gap-1 rounded-lg bg-black/40 border border-white/10 p-0.5">
              {COUNTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCount(n)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono-hud tabular-nums cursor-pointer transition-colors ${
                    count === n
                      ? `${palette.bgSoftClass} ${palette.textClass}`
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={!canSubmitText || generating}
            onClick={() =>
              void onGenerateFromInput({
                topic: topic.trim() || undefined,
                sourceText: sourceText.trim() || undefined,
                count,
              })
            }
            className="w-full h-10 rounded-xl text-xs font-semibold text-slate-950 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-transform hover:scale-[1.01]"
            style={{ backgroundColor: palette.accentHex }}
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{generating ? "Generating Deck..." : "Generate Flashcard Deck"}</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf,text/*,.md,.txt,.csv"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="border-t border-white/10 pt-3 space-y-2">
          <p className="text-[11px] font-mono-hud text-slate-400">
            Generate From File or Live Vision
          </p>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={generating}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] px-2.5 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/10 disabled:opacity-40 text-[11px] font-medium text-white flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5 shrink-0" style={{ color: palette.accentHex }} />
              <span>File / PDF</span>
            </button>

            <button
              type="button"
              disabled={!visionActive || generating}
              onClick={() => void onGenerateFromLiveFeed("camera", count)}
              className="min-h-[42px] px-2.5 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/10 disabled:opacity-40 text-[11px] font-medium text-white flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              <Camera className="w-3.5 h-3.5 shrink-0" style={{ color: palette.accentHex }} />
              <span>{visionActive ? "Camera" : "Cam Off"}</span>
            </button>

            <button
              type="button"
              disabled={!screenShareActive || generating}
              onClick={() => void onGenerateFromLiveFeed("screen", count)}
              className="min-h-[42px] px-2.5 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/10 disabled:opacity-40 text-[11px] font-medium text-white flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              <Monitor className="w-3.5 h-3.5 shrink-0" style={{ color: palette.accentHex }} />
              <span>{screenShareActive ? "Screen" : "Scr Off"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
