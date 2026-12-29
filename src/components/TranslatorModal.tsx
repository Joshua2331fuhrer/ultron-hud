import { useState } from "react";
import { Camera, Languages, MonitorUp, Send, X } from "lucide-react";
import { THEMES, type ThemeId } from "../types/assistant";

interface TranslatorModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeId;
  visionActive: boolean;
  screenShareActive: boolean;
  translating: boolean;
  onTranslateText: (text: string, targetLanguage: string) => void;
  onTranslateCamera: (targetLanguage: string) => void;
  onTranslateScreen: (targetLanguage: string) => void;
}

const TARGET_LANGUAGES = [
  "English",
  "Spanish",
  "Japanese",
  "French",
  "German",
  "Korean",
  "Mandarin Chinese",
  "Arabic",
  "Hindi",
  "Tagalog",
  "Portuguese",
];

export function TranslatorModal({
  open,
  onClose,
  theme,
  visionActive,
  screenShareActive,
  translating,
  onTranslateText,
  onTranslateCamera,
  onTranslateScreen,
}: TranslatorModalProps) {
  const [targetLanguage, setTargetLanguage] = useState("English");
  const [customLanguage, setCustomLanguage] = useState("");
  const [textInput, setTextInput] = useState("");

  if (!open) return null;
  const palette = THEMES[theme];
  const resolvedTarget = customLanguage.trim() || targetLanguage;

  const handleSubmit = () => {
    if (!textInput.trim()) return;
    onTranslateText(textInput.trim(), resolvedTarget);
    setTextInput("");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Live Translator Overlay"
        onClick={(e) => e.stopPropagation()}
        className="hud-panel-accent rounded-2xl w-full max-w-lg flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Languages className="w-5 h-5 shrink-0" style={{ color: palette.accentHex }} />
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Live Camera &amp; Voice Translator
              </h2>
              <p className="text-[11px] font-mono-hud text-slate-400 truncate">
                Translate text, camera signs, or screen content onto your HUD
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close translator"
            className="h-9 w-9 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-2">
            <span className="text-xs text-slate-300">Target Language</span>
            <div className="flex flex-wrap gap-1.5">
              {TARGET_LANGUAGES.map((lang) => {
                const active = !customLanguage.trim() && targetLanguage === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      setCustomLanguage("");
                      setTargetLanguage(lang);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                      active
                        ? `${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`
                        : "bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={customLanguage}
              onChange={(e) => setCustomLanguage(e.target.value)}
              placeholder="Or type any language (e.g. Italian, Thai, Russian)..."
              className="w-full h-10 px-3 rounded-lg bg-black/50 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/40"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={translating}
              onClick={() => {
                onTranslateCamera(resolvedTarget);
                onClose();
              }}
              className={`h-11 px-3.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 ${
                visionActive
                  ? `${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`
                  : "bg-white/[0.05] border-white/15 text-slate-200 hover:bg-white/10"
              }`}
            >
              <Camera className="w-4 h-4" />
              <span>{visionActive ? "Scan Camera Sign" : "Enable Cam & Scan"}</span>
            </button>

            <button
              type="button"
              disabled={translating || !screenShareActive}
              onClick={() => {
                onTranslateScreen(resolvedTarget);
                onClose();
              }}
              className="h-11 px-3.5 rounded-xl border bg-white/[0.05] border-white/15 text-slate-200 hover:bg-white/10 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <MonitorUp className="w-4 h-4" />
              <span>Scan Shared Screen</span>
            </button>
          </div>

          <div className="space-y-2 pt-1 border-t border-white/10">
            <label className="block text-xs text-slate-300">
              Translate Phrase or Text to {resolvedTarget}
            </label>
            <textarea
              rows={3}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Type or paste a sentence, sign text, or phrase..."
              className="w-full p-3 rounded-xl bg-black/50 border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-white/40 resize-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={translating || !textInput.trim()}
                onClick={handleSubmit}
                className={`h-10 px-4 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>{translating ? "Translating..." : `Translate to ${resolvedTarget}`}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
