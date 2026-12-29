import { useState } from "react";
import {
  ArrowRight,
  Camera,
  Check,
  Copy,
  Languages,
  Loader2,
  Mic,
  Monitor,
  Type,
  Volume2,
  X,
} from "lucide-react";
import type { ThemePalette, TranslationCardData } from "../types/assistant";

interface TranslationProjectionCardProps {
  card: TranslationCardData;
  palette: ThemePalette;
  retranslating?: boolean;
  onDismiss: (id: string) => void;
  onRetranslate?: (cardId: string, targetLanguage: string) => void;
}

const TARGET_LANGUAGES = [
  "English",
  "Spanish",
  "French",
  "German",
  "Japanese",
  "Korean",
  "Chinese",
  "Hindi",
  "Arabic",
  "Portuguese",
  "Italian",
  "Russian",
];

const LANGUAGE_TO_BCP47: Array<{ match: RegExp; lang: string }> = [
  { match: /japanese/i, lang: "ja-JP" },
  { match: /spanish/i, lang: "es-ES" },
  { match: /french/i, lang: "fr-FR" },
  { match: /german/i, lang: "de-DE" },
  { match: /korean/i, lang: "ko-KR" },
  { match: /chinese|mandarin/i, lang: "zh-CN" },
  { match: /hindi/i, lang: "hi-IN" },
  { match: /arabic/i, lang: "ar-SA" },
  { match: /portuguese/i, lang: "pt-BR" },
  { match: /italian/i, lang: "it-IT" },
  { match: /russian/i, lang: "ru-RU" },
  { match: /english/i, lang: "en-US" },
];

function resolveSpeechLang(langName: string): string {
  for (const item of LANGUAGE_TO_BCP47) {
    if (item.match.test(langName)) return item.lang;
  }
  return "en-US";
}

function ModeBadge({ mode }: { mode: TranslationCardData["sourceMode"] }) {
  if (mode === "camera") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-mono-hud text-slate-300">
        <Camera className="w-3 h-3" />
        <span>Camera</span>
      </span>
    );
  }
  if (mode === "screen") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-mono-hud text-slate-300">
        <Monitor className="w-3 h-3" />
        <span>Screen</span>
      </span>
    );
  }
  if (mode === "voice") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-mono-hud text-slate-300">
        <Mic className="w-3 h-3" />
        <span>Voice</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-mono-hud text-slate-300">
      <Type className="w-3 h-3" />
      <span>Text</span>
    </span>
  );
}

export function TranslationProjectionCard({
  card,
  palette,
  retranslating = false,
  onDismiss,
  onRetranslate,
}: TranslationProjectionCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(card.translatedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleSpeak = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(card.translatedText);
      utterance.lang = resolveSpeechLang(card.targetLanguage);
      utterance.rate = 0.96;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore browser TTS error
    }
  };

  const languageOptions = TARGET_LANGUAGES.includes(card.targetLanguage)
    ? TARGET_LANGUAGES
    : [card.targetLanguage, ...TARGET_LANGUAGES];

  return (
    <div>
      {/* Header */}
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Languages className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
          <h3 className="font-display text-sm font-semibold text-white truncate">
            {card.title}
          </h3>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleSpeak}
            aria-label="Speak translation"
            title="Speak translation"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label="Copy translation"
            title="Copy translation"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onDismiss(card.id)}
            aria-label="Dismiss translation"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Source -> Target language & mode bar */}
      <div className="mb-2.5 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 text-[11px] font-mono-hud">
          <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300">
            {card.sourceLanguage}
          </span>
          <ArrowRight className="w-3 h-3 text-slate-400" />
          {onRetranslate ? (
            <select
              aria-label="Target translation language"
              value={card.targetLanguage}
              disabled={retranslating}
              onChange={(e) => onRetranslate(card.id, e.target.value)}
              className={`px-2 py-0.5 rounded border text-[11px] font-mono-hud bg-slate-950/80 ${palette.textClass} ${palette.borderClass} focus:outline-none cursor-pointer`}
            >
              {languageOptions.map((lang) => (
                <option key={lang} value={lang} className="bg-slate-900 text-slate-100">
                  {lang}
                </option>
              ))}
            </select>
          ) : (
            <span
              className={`px-2 py-0.5 rounded border ${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`}
            >
              {card.targetLanguage}
            </span>
          )}
          {retranslating && <Loader2 className="w-3 h-3 animate-spin text-slate-300" />}
        </div>
        <ModeBadge mode={card.sourceMode} />
      </div>

      {/* Original & Translated Panels */}
      <div className="space-y-2">
        <div className="rounded-lg bg-white/[0.03] border border-white/10 px-3 py-2">
          <p className="text-[10px] font-mono-hud uppercase tracking-wider text-slate-400 mb-0.5">
            Original
          </p>
          <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
            {card.sourceText}
          </p>
        </div>

        <div
          className={`rounded-lg border px-3 py-2.5 ${palette.bgSoftClass} ${palette.borderClass}`}
        >
          <p
            className="text-[10px] font-mono-hud uppercase tracking-wider mb-0.5"
            style={{ color: palette.accentHex }}
          >
            Translation
          </p>
          <p className="text-sm font-medium text-white leading-relaxed whitespace-pre-wrap">
            {card.translatedText}
          </p>
          {card.pronunciation && (
            <p className="mt-1.5 pt-1.5 border-t border-white/10 text-[11px] font-mono-hud text-slate-300">
              Pronunciation: {card.pronunciation}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
