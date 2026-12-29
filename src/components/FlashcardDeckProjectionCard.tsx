import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  GraduationCap,
  HelpCircle,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  Shuffle,
  Volume2,
  X,
} from "lucide-react";
import type {
  FlashcardDeckCardData,
  FlashcardItem,
  ThemePalette,
} from "../types/assistant";

interface FlashcardDeckProjectionCardProps {
  card: FlashcardDeckCardData;
  palette: ThemePalette;
  onDismiss: (id: string) => void;
  onUpdateDeck: (
    cardId: string,
    patch: Partial<Pick<FlashcardDeckCardData, "cards" | "title" | "topic">>
  ) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results?: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function normalizeAnswerTokens(text: string): string[] {
  const stopWords = new Set([
    "a",
    "an",
    "the",
    "is",
    "are",
    "was",
    "were",
    "be",
    "been",
    "to",
    "of",
    "in",
    "on",
    "for",
    "and",
    "or",
    "with",
    "by",
    "it",
    "that",
    "this",
  ]);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 1 && !stopWords.has(w));
}

function evaluateQuizAnswer(guess: string, expected: string): {
  matched: boolean;
  score: number;
} {
  const cleanGuess = guess.toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim();
  const cleanExpected = expected.toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim();
  if (!cleanGuess || !cleanExpected) return { matched: false, score: 0 };

  if (
    cleanExpected === cleanGuess ||
    (cleanGuess.length >= 4 && cleanExpected.includes(cleanGuess)) ||
    (cleanExpected.length >= 4 && cleanGuess.includes(cleanExpected))
  ) {
    return { matched: true, score: 100 };
  }

  const guessTokens = normalizeAnswerTokens(guess);
  const expectedTokens = normalizeAnswerTokens(expected);
  if (expectedTokens.length === 0) {
    return { matched: cleanGuess === cleanExpected, score: cleanGuess === cleanExpected ? 100 : 0 };
  }

  const guessSet = new Set(guessTokens);
  let hits = 0;
  for (const tok of expectedTokens) {
    if (
      guessSet.has(tok) ||
      guessTokens.some((g) => g.startsWith(tok.slice(0, 4)) && tok.length >= 4)
    ) {
      hits += 1;
    }
  }

  const ratio = hits / expectedTokens.length;
  const pct = Math.round(ratio * 100);
  return { matched: ratio >= 0.55, score: pct };
}

export function FlashcardDeckProjectionCard({
  card,
  palette,
  onDismiss,
  onUpdateDeck,
}: FlashcardDeckProjectionCardProps) {
  const [studyMode, setStudyMode] = useState<"study" | "quiz">("study");
  const [filterMode, setFilterMode] = useState<"all" | "review">("all");
  const [activeIndex, setActiveIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [addingCard, setAddingCard] = useState(false);
  const [newFront, setNewFront] = useState("");
  const [newBack, setNewBack] = useState("");
  const [newHint, setNewHint] = useState("");

  // Quiz state
  const [quizInput, setQuizInput] = useState("");
  const [quizResult, setQuizResult] = useState<{
    checked: boolean;
    matched: boolean;
    score: number;
  } | null>(null);
  const [listeningVoice, setListeningVoice] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);

  const speechSupported =
    typeof window !== "undefined" &&
    Boolean(
      (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor })
          .webkitSpeechRecognition
    );

  const visibleCards = useMemo(() => {
    if (filterMode === "review") {
      const unmastered = card.cards.filter((c) => !c.mastered);
      return unmastered.length > 0 ? unmastered : card.cards;
    }
    return card.cards;
  }, [card.cards, filterMode]);

  const safeIndex = Math.max(0, Math.min(activeIndex, Math.max(0, visibleCards.length - 1)));
  const currentCard: FlashcardItem | undefined = visibleCards[safeIndex];
  const masteredCount = card.cards.filter((c) => c.mastered).length;
  const reviewCount = Math.max(0, card.cards.length - masteredCount);
  const masteryPct =
    card.cards.length > 0 ? Math.round((masteredCount / card.cards.length) * 100) : 0;

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const speakText = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-US";
      utterance.rate = 0.98;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore SpeechSynthesis failures
    }
  }, []);

  const goToIndex = useCallback(
    (nextIdx: number) => {
      if (visibleCards.length === 0) return;
      const wrapped = (nextIdx + visibleCards.length) % visibleCards.length;
      setActiveIndex(wrapped);
      setFlipped(false);
      setShowHint(false);
      setQuizInput("");
      setQuizResult(null);
    },
    [visibleCards.length]
  );

  const handleMarkMastery = useCallback(
    (itemId: string, mastered: boolean, advance = true) => {
      const nextCards = card.cards.map((item) => {
        if (item.id !== itemId) return item;
        const attempts = (item.attempts ?? 0) + 1;
        const correctCount = (item.correctCount ?? 0) + (mastered ? 1 : 0);
        return {
          ...item,
          mastered,
          attempts,
          correctCount,
        };
      });
      onUpdateDeck(card.id, { cards: nextCards });
      if (advance && visibleCards.length > 1) {
        goToIndex(safeIndex + 1);
      } else {
        setFlipped(false);
        setShowHint(false);
      }
    },
    [card.cards, card.id, goToIndex, onUpdateDeck, safeIndex, visibleCards.length]
  );

  const handleShuffle = useCallback(() => {
    const copy = [...card.cards];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    onUpdateDeck(card.id, { cards: copy });
    setActiveIndex(0);
    setFlipped(false);
    setShowHint(false);
    setQuizInput("");
    setQuizResult(null);
  }, [card.cards, card.id, onUpdateDeck]);

  const handleResetProgress = useCallback(() => {
    const resetCards = card.cards.map((item) => ({
      ...item,
      mastered: false,
      attempts: 0,
      correctCount: 0,
    }));
    onUpdateDeck(card.id, { cards: resetCards });
    setFilterMode("all");
    setActiveIndex(0);
    setFlipped(false);
    setShowHint(false);
    setQuizInput("");
    setQuizResult(null);
  }, [card.cards, card.id, onUpdateDeck]);

  const handleAddCard = useCallback(() => {
    const front = newFront.trim();
    const back = newBack.trim();
    if (!front || !back) return;
    const hint = newHint.trim();
    const added: FlashcardItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      front,
      back,
      hint: hint || undefined,
      mastered: false,
      attempts: 0,
      correctCount: 0,
    };
    onUpdateDeck(card.id, { cards: [...card.cards, added] });
    setNewFront("");
    setNewBack("");
    setNewHint("");
    setAddingCard(false);
    setFilterMode("all");
    setActiveIndex(card.cards.length);
    setFlipped(false);
  }, [card.cards, card.id, newBack, newFront, newHint, onUpdateDeck]);

  const handleExportTsv = useCallback(() => {
    const rows = card.cards.map((c) => {
      const clean = (v: string) => v.replace(/\t+/g, " ").replace(/\r?\n+/g, " ");
      return [clean(c.front), clean(c.back), clean(c.hint ?? "")].join("\t");
    });
    const blob = new Blob([rows.join("\n")], { type: "text/tab-separated-values;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${card.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "flashcards"}.tsv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [card.cards, card.title]);

  const handleCheckQuizAnswer = useCallback(
    (overrideText?: string) => {
      if (!currentCard) return;
      const guess = (overrideText ?? quizInput).trim();
      if (!guess) return;
      const evaluated = evaluateQuizAnswer(guess, currentCard.back);
      setQuizResult({
        checked: true,
        matched: evaluated.matched,
        score: evaluated.score,
      });
    },
    [currentCard, quizInput]
  );

  const handleToggleVoiceAnswer = useCallback(() => {
    if (listeningVoice) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      setListeningVoice(false);
      return;
    }

    const Ctor =
      (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor })
        .webkitSpeechRecognition;
    if (!Ctor) return;

    try {
      const recognition = new Ctor();
      recognition.lang = "en-US";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (ev) => {
        const spoken = ev.results?.[0]?.[0]?.transcript?.trim() ?? "";
        if (spoken) {
          setQuizInput(spoken);
          handleCheckQuizAnswer(spoken);
        }
      };
      recognition.onerror = () => {
        setListeningVoice(false);
      };
      recognition.onend = () => {
        setListeningVoice(false);
      };
      recognitionRef.current = recognition;
      setListeningVoice(true);
      recognition.start();
    } catch {
      setListeningVoice(false);
    }
  }, [handleCheckQuizAnswer, listeningVoice]);

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <GraduationCap
            className="w-4 h-4 shrink-0 mt-0.5"
            style={{ color: palette.accentHex }}
          />
          <div className="min-w-0">
            <h3 className="font-display text-sm font-semibold text-white truncate">
              {card.title}
            </h3>
            <p className="text-[11px] font-mono-hud tabular-nums text-slate-400 truncate">
              {card.topic} · {masteredCount}/{card.cards.length} mastered
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setAddingCard((v) => !v)}
            title="Add custom flashcard"
            aria-label="Add custom flashcard"
            className={`p-1 rounded-md transition-colors cursor-pointer ${
              addingCard
                ? `${palette.bgSoftClass} ${palette.textClass}`
                : "text-slate-400 hover:text-white hover:bg-white/10"
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleShuffle}
            title="Shuffle deck"
            aria-label="Shuffle deck"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleResetProgress}
            title="Reset mastery progress"
            aria-label="Reset mastery progress"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDismiss(card.id)}
            aria-label="Dismiss flashcard deck"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mastery Progress Bar */}
      <div className="space-y-1">
        <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${masteryPct}%`,
              backgroundColor: palette.accentHex,
            }}
          />
        </div>
      </div>

      {/* Mode & Filter Bar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 rounded-lg bg-black/35 border border-white/10 p-0.5">
          <button
            type="button"
            onClick={() => {
              setStudyMode("study");
              setQuizResult(null);
            }}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              studyMode === "study"
                ? `${palette.bgSoftClass} ${palette.textClass}`
                : "text-slate-400 hover:text-white"
            }`}
          >
            Study
          </button>
          <button
            type="button"
            onClick={() => {
              setStudyMode("quiz");
              setFlipped(false);
            }}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              studyMode === "quiz"
                ? `${palette.bgSoftClass} ${palette.textClass}`
                : "text-slate-400 hover:text-white"
            }`}
          >
            Voice Quiz
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setFilterMode("all");
              setActiveIndex(0);
              setFlipped(false);
              setQuizResult(null);
            }}
            className={`px-2 py-1 rounded-md text-[11px] font-mono-hud tabular-nums whitespace-nowrap shrink-0 cursor-pointer ${
              filterMode === "all"
                ? "bg-white/15 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            All ({card.cards.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setFilterMode("review");
              setActiveIndex(0);
              setFlipped(false);
              setQuizResult(null);
            }}
            className={`px-2 py-1 rounded-md text-[11px] font-mono-hud tabular-nums whitespace-nowrap shrink-0 cursor-pointer ${
              filterMode === "review"
                ? "bg-amber-500/20 text-amber-200"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Review ({reviewCount})
          </button>
        </div>
      </div>

      {/* Add Card Form */}
      {addingCard && (
        <div className="rounded-lg border border-white/15 bg-black/40 p-2.5 space-y-2">
          <input
            type="text"
            value={newFront}
            onChange={(e) => setNewFront(e.target.value)}
            placeholder="Front (question or term)"
            className="w-full rounded bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/35"
          />
          <input
            type="text"
            value={newBack}
            onChange={(e) => setNewBack(e.target.value)}
            placeholder="Back (answer or definition)"
            className="w-full rounded bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/35"
          />
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newHint}
              onChange={(e) => setNewHint(e.target.value)}
              placeholder="Optional hint"
              className="flex-1 min-w-0 rounded bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/35"
            />
            <button
              type="button"
              disabled={!newFront.trim() || !newBack.trim()}
              onClick={handleAddCard}
              className="h-7 px-3 rounded-md text-[11px] font-semibold text-slate-950 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
              style={{ backgroundColor: palette.accentHex }}
            >
              Add
            </button>
          </div>
        </div>
      )}

      {/* Active Card Stage */}
      {currentCard ? (
        studyMode === "study" ? (
          <div className="space-y-2.5">
            <div
              role="button"
              tabIndex={0}
              onClick={() => setFlipped((f) => !f)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setFlipped((f) => !f);
                }
              }}
              className="rounded-xl border border-white/15 bg-black/40 hover:bg-black/50 p-3.5 min-h-[126px] flex flex-col justify-between gap-2.5 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono-hud uppercase tracking-wider text-slate-400">
                  {flipped ? "Answer" : "Question · Tap to flip"}
                </span>
                <div className="flex items-center gap-1.5">
                  {currentCard.mastered && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono-hud text-emerald-300">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Mastered</span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      speakText(flipped ? currentCard.back : currentCard.front);
                    }}
                    aria-label="Read card aloud"
                    title="Read aloud"
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <p
                className={`text-sm leading-relaxed ${
                  flipped ? "text-slate-100" : "text-white font-medium"
                }`}
              >
                {flipped ? currentCard.back : currentCard.front}
              </p>

              <div className="flex items-center justify-between gap-2 pt-1">
                {currentCard.hint && !flipped ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowHint((h) => !h);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    <HelpCircle className="w-3 h-3" />
                    <span>{showHint ? currentCard.hint : "Show hint"}</span>
                  </button>
                ) : (
                  <span className="text-[10px] font-mono-hud text-slate-500">
                    {flipped ? "Tap to see question" : ""}
                  </span>
                )}
                <span className="text-[10px] font-mono-hud tabular-nums text-slate-400">
                  {safeIndex + 1} / {visibleCards.length}
                </span>
              </div>
            </div>

            {/* Study Navigation & Spaced Mastery */}
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={() => goToIndex(safeIndex - 1)}
                aria-label="Previous flashcard"
                className="h-8 w-8 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1.5 flex-1 justify-center">
                <button
                  type="button"
                  onClick={() => handleMarkMastery(currentCard.id, false)}
                  className="h-8 px-2.5 rounded-lg border border-amber-400/25 bg-amber-500/10 hover:bg-amber-500/20 text-[11px] font-medium text-amber-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Needs Review</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleMarkMastery(currentCard.id, true)}
                  className="h-8 px-2.5 rounded-lg border border-emerald-400/30 bg-emerald-500/15 hover:bg-emerald-500/25 text-[11px] font-medium text-emerald-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Got It</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => goToIndex(safeIndex + 1)}
                aria-label="Next flashcard"
                className="h-8 w-8 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          /* Voice & Typed Quiz Mode */
          <div className="space-y-2.5">
            <div className="rounded-xl border border-white/15 bg-black/40 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono-hud uppercase tracking-wider text-slate-400">
                  Prompt {safeIndex + 1} / {visibleCards.length}
                </span>
                <div className="flex items-center gap-1">
                  {currentCard.hint && (
                    <button
                      type="button"
                      onClick={() => setShowHint((h) => !h)}
                      className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer px-1.5 py-0.5 rounded hover:bg-white/10"
                    >
                      <HelpCircle className="w-3 h-3" />
                      <span>Hint</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => speakText(currentCard.front)}
                    aria-label="Speak quiz question"
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <p className="text-sm font-medium text-white leading-relaxed">
                {currentCard.front}
              </p>

              {showHint && currentCard.hint && (
                <p className="text-xs text-slate-400 border-t border-white/10 pt-1.5">
                  Hint: {currentCard.hint}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={quizInput}
                onChange={(e) => {
                  setQuizInput(e.target.value);
                  if (quizResult) setQuizResult(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleCheckQuizAnswer();
                  }
                }}
                placeholder="Speak or type your answer..."
                className="flex-1 min-w-0 h-8 rounded-lg bg-black/50 border border-white/15 px-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/35"
              />
              {speechSupported && (
                <button
                  type="button"
                  onClick={handleToggleVoiceAnswer}
                  title={listeningVoice ? "Stop voice answer" : "Speak your answer"}
                  aria-label={listeningVoice ? "Stop voice answer" : "Speak your answer"}
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    listeningVoice
                      ? "border-rose-400/40 bg-rose-500/20 text-rose-200"
                      : "border-white/15 bg-white/[0.06] hover:bg-white/15 text-slate-200"
                  }`}
                >
                  {listeningVoice ? (
                    <MicOff className="w-3.5 h-3.5" />
                  ) : (
                    <Mic className="w-3.5 h-3.5" style={{ color: palette.accentHex }} />
                  )}
                  <span className="hidden sm:inline">
                    {listeningVoice ? "Listening" : "Speak"}
                  </span>
                </button>
              )}
              <button
                type="button"
                disabled={!quizInput.trim()}
                onClick={() => handleCheckQuizAnswer()}
                className="h-8 px-3 rounded-lg text-[11px] font-semibold text-slate-950 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                style={{ backgroundColor: palette.accentHex }}
              >
                Check
              </button>
            </div>

            {quizResult?.checked && (
              <div
                className={`rounded-lg border p-2.5 space-y-2 ${
                  quizResult.matched
                    ? "border-emerald-400/30 bg-emerald-500/10"
                    : "border-amber-400/30 bg-amber-500/10"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 font-medium ${
                      quizResult.matched ? "text-emerald-200" : "text-amber-200"
                    }`}
                  >
                    {quizResult.matched ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {quizResult.matched ? "Strong recall" : "Needs another look"}
                    </span>
                  </span>
                  <span className="font-mono-hud tabular-nums text-[11px] text-slate-300">
                    {quizResult.score}% match
                  </span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  Expected: {currentCard.back}
                </p>
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleMarkMastery(currentCard.id, false)}
                    className="h-7 px-2.5 rounded-md bg-white/10 hover:bg-white/15 text-[11px] text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Review Later</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMarkMastery(currentCard.id, true)}
                    className="h-7 px-2.5 rounded-md bg-emerald-500/25 hover:bg-emerald-500/35 text-[11px] font-medium text-emerald-100 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>Mark Mastered</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => goToIndex(safeIndex - 1)}
                className="h-7 px-2 rounded-md border border-white/10 bg-white/[0.04] hover:bg-white/10 text-[11px] text-slate-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              {!quizResult?.checked && (
                <button
                  type="button"
                  onClick={() =>
                    setQuizResult({ checked: true, matched: false, score: 0 })
                  }
                  className="h-7 px-2 rounded-md text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Reveal Answer</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => goToIndex(safeIndex + 1)}
                className="h-7 px-2 rounded-md border border-white/10 bg-white/[0.04] hover:bg-white/10 text-[11px] text-slate-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )
      ) : (
        <p className="text-xs text-slate-400">No flashcards in this deck yet.</p>
      )}

      {/* Footer Export */}
      <div className="border-t border-white/10 pt-2 flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono-hud text-slate-500 truncate">
          {card.summary || "Active Recall · Voice Quiz"}
        </span>
        <button
          type="button"
          onClick={handleExportTsv}
          className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/15 border border-white/10 text-[11px] font-medium text-slate-200 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Download className="w-3 h-3 text-slate-300" />
          <span>Export TSV</span>
        </button>
      </div>
    </div>
  );
}
