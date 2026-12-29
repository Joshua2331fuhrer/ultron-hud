import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Calculator,
  Check,
  CheckSquare,
  ExternalLink,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  StickyNote,
  Timer,
  X,
} from "lucide-react";
import type {
  ContextCardData,
  DiagramCardData,
  DocumentScanCardData,
  FlashcardDeckCardData,
  GroundSource,
  ThemeId,
  ThemePalette,
} from "../types/assistant";
import { THEMES } from "../types/assistant";
import { ChartProjectionCard } from "./ChartProjectionCard";
import { CodeProjectionCard } from "./CodeProjectionCard";
import { DiagramProjectionCard } from "./DiagramProjectionCard";
import { DocumentScannerProjectionCard } from "./DocumentScannerProjectionCard";
import { FlashcardDeckProjectionCard } from "./FlashcardDeckProjectionCard";
import { MapProjectionCard } from "./MapProjectionCard";
import { TranslationProjectionCard } from "./TranslationProjectionCard";

interface ContextCardsProps {
  cards: ContextCardData[];
  focusedCardId?: string | null;
  theme: ThemeId;
  mapsApiReady: boolean;
  mobileVisible?: boolean;
  retranslatingCardId?: string | null;
  onFocusCard?: (id: string) => void;
  onDismiss: (id: string) => void;
  onToggleChecklistItem: (cardId: string, itemId: string) => void;
  onToggleTimer: (cardId: string) => void;
  onResetTimer: (cardId: string) => void;
  onRetranslateCard?: (cardId: string, targetLanguage: string) => void;
  onUpdateDiagram?: (
    cardId: string,
    patch: Partial<Pick<DiagramCardData, "nodes" | "edges" | "strokes" | "diagramType">>
  ) => void;
  onUpdateDocument?: (
    cardId: string,
    patch: Partial<
      Pick<DocumentScanCardData, "title" | "summary" | "fields" | "lineItems" | "actionItems">
    >
  ) => void;
  onExportDocumentChecklist?: (card: DocumentScanCardData) => void;
  onExportDocumentNote?: (card: DocumentScanCardData) => void;
  onSaveDocumentToDrive?: (card: DocumentScanCardData) => void;
  onExportDocumentStudyDeck?: (card: DocumentScanCardData) => void;
  onUpdateFlashcards?: (
    cardId: string,
    patch: Partial<Pick<FlashcardDeckCardData, "cards" | "title" | "topic">>
  ) => void;
}

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatSourceHost(uri: string): string {
  try {
    return new URL(uri).hostname.replace(/^www\./, "");
  } catch {
    return uri;
  }
}

function GroundedSourcesBlock({
  sources,
  palette,
}: {
  sources?: GroundSource[];
  palette: ThemePalette;
}) {
  if (!sources || sources.length === 0) return null;

  return (
    <div className="mt-3 pt-2.5 border-t border-white/10">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono-hud uppercase tracking-wider border ${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`}
        >
          <ShieldCheck className="w-3 h-3 shrink-0" />
          <span>Sources / Verified Data</span>
        </span>
        <span className="text-[10px] font-mono-hud text-slate-400">
          {sources.length} {sources.length === 1 ? "link" : "links"}
        </span>
      </div>
      <ul className="space-y-1">
        {sources.slice(0, 5).map((src, idx) => (
          <li key={`${src.uri}-${idx}`}>
            <a
              href={src.uri}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-[11px] text-slate-300 hover:text-white bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 hover:border-white/15 transition-colors"
            >
              <span className="truncate">
                {src.title && src.title !== src.uri
                  ? src.title
                  : formatSourceHost(src.uri)}
              </span>
              <span className="flex items-center gap-1 shrink-0 text-[10px] font-mono-hud text-slate-400 group-hover:text-slate-200">
                <span className="hidden sm:inline">{formatSourceHost(src.uri)}</span>
                <ExternalLink className="w-3 h-3" />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ContextCards({
  cards,
  focusedCardId,
  theme,
  mapsApiReady,
  mobileVisible = true,
  retranslatingCardId = null,
  onFocusCard,
  onDismiss,
  onToggleChecklistItem,
  onToggleTimer,
  onResetTimer,
  onRetranslateCard,
  onUpdateDiagram,
  onUpdateDocument,
  onExportDocumentChecklist,
  onExportDocumentNote,
  onSaveDocumentToDrive,
  onExportDocumentStudyDeck,
  onUpdateFlashcards,
}: ContextCardsProps) {
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!focusedCardId) return;
    const el = cardRefs.current[focusedCardId];
    el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [focusedCardId]);

  if (cards.length === 0) return null;

  const palette = THEMES[theme];
  const hasRichCard = cards.some(
    (c) =>
      c.type === "code" ||
      c.type === "chart" ||
      c.type === "map" ||
      c.type === "translation" ||
      c.type === "diagram" ||
      c.type === "document" ||
      c.type === "flashcards"
  );

  return (
    <aside
      aria-label="Dynamic Context Cards"
      className={`${
        mobileVisible ? "flex" : "hidden md:flex"
      } fixed top-16 left-2.5 right-2.5 bottom-[10.25rem] md:left-auto md:top-[4.85rem] md:right-4 md:bottom-24 z-20 ${
        hasRichCard ? "md:w-88 lg:w-96" : "md:w-80"
      } pointer-events-none flex-col gap-3 overflow-y-auto hud-scrollbar pr-0.5 transition-[width] duration-200`}
    >
      <AnimatePresence initial={false}>
        {cards.map((card) => {
          const isFocused = Boolean(focusedCardId && card.id === focusedCardId);
          return (
            <motion.div
              key={card.id}
              ref={(el) => {
                cardRefs.current[card.id] = el;
              }}
              onClick={() => onFocusCard?.(card.id)}
              initial={{ opacity: 0, x: 28, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 28, scale: 0.95 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className={`hud-panel-accent rounded-xl p-4 pointer-events-auto transition-shadow ${
                isFocused ? "ring-2 ring-white/50 shadow-xl" : ""
              }`}
            >
              {isFocused && cards.length > 1 && (
                <div className="mb-2 flex items-center justify-between text-[9px] font-mono-hud uppercase tracking-widest text-slate-400">
                  <span style={{ color: palette.accentHex }}>Focused Card</span>
                  <span>4 Fingers · Dismiss</span>
                </div>
              )}

              {card.type === "note" && (
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <StickyNote className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
                      <h3 className="font-display text-sm font-semibold text-white truncate">
                        {card.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDismiss(card.id)}
                      aria-label="Dismiss note"
                      className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {card.imagePreviewUrl && (
                    <div className="mb-2.5 rounded-lg overflow-hidden border border-white/10 bg-black/40">
                      <img
                        src={card.imagePreviewUrl}
                        alt={card.fileName ?? card.title}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-36 object-cover"
                      />
                    </div>
                  )}
                  {(card.category || card.fileName) && (
                    <p className="text-[11px] font-mono-hud text-slate-400 mb-1.5 truncate">
                      {[card.category, card.fileName].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {card.content}
                  </p>
                  <GroundedSourcesBlock sources={card.sources} palette={palette} />
                </div>
              )}

              {card.type === "timer" && (
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Timer className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
                      <h3 className="font-display text-sm font-semibold text-white truncate">
                        {card.label}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDismiss(card.id)}
                      aria-label="Dismiss timer"
                      className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-3 my-2">
                    <span
                      className="font-mono-hud text-3xl font-semibold tracking-tight"
                      style={{
                        color: card.remainingSeconds === 0 ? "#fb7185" : "#f8fafc",
                      }}
                    >
                      {formatTimer(card.remainingSeconds)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onToggleTimer(card.id)}
                        aria-label={card.running ? "Pause timer" : "Resume timer"}
                        className="h-9 w-9 rounded-lg bg-white/10 hover:bg-white/15 flex items-center justify-center text-white transition-colors cursor-pointer"
                      >
                        {card.running ? (
                          <Pause className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onResetTimer(card.id)}
                        aria-label="Reset timer"
                        className="h-9 w-9 rounded-lg bg-white/10 hover:bg-white/15 flex items-center justify-center text-slate-200 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full transition-all duration-300"
                      style={{
                        width: `${
                          card.totalSeconds > 0
                            ? (card.remainingSeconds / card.totalSeconds) * 100
                            : 0
                        }%`,
                        backgroundColor: palette.accentHex,
                      }}
                    />
                  </div>
                </div>
              )}

              {card.type === "checklist" && (
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckSquare
                        className="w-4 h-4 shrink-0"
                        style={{ color: palette.accentHex }}
                      />
                      <h3 className="font-display text-sm font-semibold text-white truncate">
                        {card.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDismiss(card.id)}
                      aria-label="Dismiss checklist"
                      className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <ul className="space-y-1.5">
                    {card.items.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => onToggleChecklistItem(card.id, item.id)}
                          className="w-full flex items-start gap-2.5 text-left py-1 px-1.5 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                        >
                          <span
                            className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                              item.done
                                ? "border-transparent text-slate-950"
                                : "border-white/25 bg-transparent"
                            }`}
                            style={
                              item.done
                                ? { backgroundColor: palette.accentHex }
                                : undefined
                            }
                          >
                            {item.done && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                          <span
                            className={`text-sm leading-snug ${
                              item.done ? "line-through text-slate-500" : "text-slate-200"
                            }`}
                          >
                            {item.label}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <GroundedSourcesBlock sources={card.sources} palette={palette} />
                </div>
              )}

              {card.type === "calculation" && (
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Calculator
                        className="w-4 h-4 shrink-0"
                        style={{ color: palette.accentHex }}
                      />
                      <h3 className="font-display text-sm font-semibold text-white truncate">
                        Calculation
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDismiss(card.id)}
                      aria-label="Dismiss calculation"
                      className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="font-mono-hud text-xs text-slate-400 mb-1 truncate">
                    {card.expression}
                  </p>
                  <div className="flex items-baseline gap-2 mb-1.5">
                    <span
                      className="font-mono-hud text-2xl font-semibold"
                      style={{ color: palette.accentHex }}
                    >
                      {card.result}
                    </span>
                    {card.unit && (
                      <span className="text-xs font-mono-hud text-slate-300">
                        {card.unit}
                      </span>
                    )}
                  </div>
                  {card.explanation && (
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {card.explanation}
                    </p>
                  )}
                  <GroundedSourcesBlock sources={card.sources} palette={palette} />
                </div>
              )}

              {card.type === "code" && (
                <div>
                  <CodeProjectionCard card={card} palette={palette} onDismiss={onDismiss} />
                  <GroundedSourcesBlock sources={card.sources} palette={palette} />
                </div>
              )}

              {card.type === "chart" && (
                <div>
                  <ChartProjectionCard card={card} palette={palette} onDismiss={onDismiss} />
                  <GroundedSourcesBlock sources={card.sources} palette={palette} />
                </div>
              )}

              {card.type === "map" && (
                <div>
                  <MapProjectionCard
                    card={card}
                    palette={palette}
                    mapsApiReady={mapsApiReady}
                    onDismiss={onDismiss}
                  />
                  <GroundedSourcesBlock sources={card.sources} palette={palette} />
                </div>
              )}

              {card.type === "translation" && (
                <div>
                  <TranslationProjectionCard
                    card={card}
                    palette={palette}
                    retranslating={retranslatingCardId === card.id}
                    onDismiss={onDismiss}
                    onRetranslate={onRetranslateCard}
                  />
                  <GroundedSourcesBlock sources={card.sources} palette={palette} />
                </div>
              )}

              {card.type === "diagram" && (
                <div>
                  <DiagramProjectionCard
                    card={card}
                    palette={palette}
                    onDismiss={onDismiss}
                    onUpdateDiagram={(cardId, patch) => onUpdateDiagram?.(cardId, patch)}
                  />
                  <GroundedSourcesBlock sources={card.sources} palette={palette} />
                </div>
              )}

              {card.type === "document" && (
                <div>
                  <DocumentScannerProjectionCard
                    card={card}
                    palette={palette}
                    onDismiss={onDismiss}
                    onUpdateDocument={(cardId, patch) => onUpdateDocument?.(cardId, patch)}
                    onExportChecklist={(docCard) => onExportDocumentChecklist?.(docCard)}
                    onExportNote={(docCard) => onExportDocumentNote?.(docCard)}
                    onSaveToDrive={(docCard) => onSaveDocumentToDrive?.(docCard)}
                    onExportStudyDeck={onExportDocumentStudyDeck}
                  />
                  <GroundedSourcesBlock sources={card.sources} palette={palette} />
                </div>
              )}

              {card.type === "flashcards" && (
                <div>
                  <FlashcardDeckProjectionCard
                    card={card}
                    palette={palette}
                    onDismiss={onDismiss}
                    onUpdateDeck={(cardId, patch) => onUpdateFlashcards?.(cardId, patch)}
                  />
                  <GroundedSourcesBlock sources={card.sources} palette={palette} />
                </div>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </aside>
  );
}
