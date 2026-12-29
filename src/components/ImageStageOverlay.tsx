import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Minimize2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { DisplayedImage, ThemeId } from "../types/assistant";
import { THEMES } from "../types/assistant";

interface ImageStageOverlayProps {
  images: DisplayedImage[];
  activeIndex: number;
  theme: ThemeId;
  mobileVisible?: boolean;
  generatingTitle?: string | null;
  onSelectIndex: (index: number) => void;
  onRemoveImage: (id: string) => void;
  onClearAll: () => void;
}

export function ImageStageOverlay({
  images,
  activeIndex,
  theme,
  mobileVisible = true,
  generatingTitle = null,
  onSelectIndex,
  onRemoveImage,
  onClearAll,
}: ImageStageOverlayProps) {
  const [expanded, setExpanded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const palette = THEMES[theme];

  const safeIndex = images.length > 0 ? Math.max(0, Math.min(activeIndex, images.length - 1)) : 0;
  const activeImage = images[safeIndex];

  useEffect(() => {
    setImgError(false);
  }, [activeImage?.id, activeImage?.imageUrl]);

  useEffect(() => {
    if (images.length === 0) {
      setExpanded(false);
    }
  }, [images.length]);

  if (images.length === 0 && !generatingTitle) return null;

  const goPrev = () => {
    if (images.length <= 1) return;
    onSelectIndex((safeIndex - 1 + images.length) % images.length);
  };

  const goNext = () => {
    if (images.length <= 1) return;
    onSelectIndex((safeIndex + 1) % images.length);
  };

  const safeDownloadName = (title: string) =>
    `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "ultron-photo"}.webp`;

  return (
    <>
      {/* Unified Single-Slot Projection Stage — fixed generous dimensions regardless of photo count */}
      <aside
        aria-label="Projected HUD Image Stage"
        className={`${
          mobileVisible ? "block" : "hidden md:block"
        } fixed top-16 left-2.5 right-2.5 md:right-auto md:top-[7.5rem] md:left-4 z-20 md:w-[21rem] lg:w-96 pointer-events-auto`}
      >
        <motion.div
          initial={{ opacity: 0, x: -24, scale: 0.96 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: -24, scale: 0.94 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="hud-panel-accent rounded-xl overflow-hidden flex flex-col"
        >
          {/* Header */}
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-white/10">
            <div className="flex items-center gap-2 min-w-0">
              {generatingTitle && !activeImage ? (
                <Loader2
                  className="w-4 h-4 shrink-0 animate-spin"
                  style={{ color: palette.accentHex }}
                />
              ) : (
                <ImageIcon
                  className="w-4 h-4 shrink-0"
                  style={{ color: palette.accentHex }}
                />
              )}
              <h3 className="font-display text-xs font-semibold text-white truncate">
                {activeImage?.title || generatingTitle || "Synthesizing Photo"}
              </h3>
              {images.length > 1 && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono-hud shrink-0 border ${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`}
                >
                  {safeIndex + 1}/{images.length}
                </span>
              )}
            </div>
            {activeImage && (
              <div className="flex items-center gap-1 shrink-0">
                <a
                  href={activeImage.imageUrl}
                  download={safeDownloadName(activeImage.title)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Download image"
                  title="Download image"
                  className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  aria-label="Expand image"
                  title="Expand image"
                  className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveImage(activeImage.id)}
                  aria-label="Remove current image"
                  title="Remove current image"
                  className="p-1 rounded-md text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {generatingTitle && activeImage && (
            <div
              className={`px-3.5 py-1.5 border-b border-white/10 flex items-center gap-2 text-[10px] font-mono-hud ${palette.bgSoftClass} ${palette.textClass}`}
            >
              <Loader2 className="w-3 h-3 animate-spin shrink-0" />
              <span className="truncate">Creating free AI photo: {generatingTitle}</span>
            </div>
          )}

          {/* Primary Fixed-Size Hero Image Frame */}
          <div className="relative h-48 sm:h-52 md:h-48 lg:h-56 w-full bg-black/75 flex items-center justify-center overflow-hidden group">
            {!activeImage && generatingTitle ? (
              <div className="flex flex-col items-center justify-center gap-2.5 px-5 text-center">
                <div
                  className={`w-11 h-11 rounded-full flex items-center justify-center border ${palette.bgSoftClass} ${palette.borderClass}`}
                >
                  <Sparkles className="w-5 h-5 animate-pulse" style={{ color: palette.accentHex }} />
                </div>
                <p className="text-xs font-display font-medium text-white line-clamp-2">
                  {generatingTitle}
                </p>
                <p className="text-[10px] font-mono-hud text-slate-400">
                  Rendering free AI photo... (~8s)
                </p>
              </div>
            ) : activeImage ? (
              <AnimatePresence mode="wait">
                {imgError ? (
                  <motion.div
                    key={`${activeImage.id}-fallback`}
                    initial={{ opacity: 0.25 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0.2 }}
                    className="flex flex-col items-center justify-center gap-2 px-4 text-center"
                  >
                    <ImageIcon
                      className="w-7 h-7 opacity-60"
                      style={{ color: palette.accentHex }}
                    />
                    <p className="text-[11px] font-mono-hud text-slate-300">
                      Remote host blocked inline preview
                    </p>
                    {activeImage.pageUrl && (
                      <a
                        href={activeImage.pageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-mono-hud border ${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`}
                      >
                        <span>Open Source Page</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </motion.div>
                ) : (
                  <motion.img
                    key={activeImage.id}
                    src={activeImage.imageUrl}
                    alt={activeImage.title}
                    referrerPolicy="no-referrer"
                    initial={{ opacity: 0.25, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0.2, scale: 0.98 }}
                    transition={{ duration: 0.18 }}
                    onClick={() => setExpanded(true)}
                    onError={() => setImgError(true)}
                    className="w-full h-full object-contain cursor-pointer"
                  />
                )}
              </AnimatePresence>
            ) : null}

            {images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Previous image"
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 border border-white/15 flex items-center justify-center text-white opacity-80 sm:opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Next image"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 border border-white/15 flex items-center justify-center text-white opacity-80 sm:opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          {/* Compact Single-Row Thumbnail Switcher when multiple photos exist */}
          {images.length > 1 && (
            <div className="px-2.5 py-2 border-t border-white/10 bg-black/45 flex items-center gap-1.5 overflow-x-auto hud-scrollbar">
              {images.map((img, idx) => {
                const isSelected = idx === safeIndex;
                return (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => onSelectIndex(idx)}
                    title={img.title}
                    className={`relative w-11 h-9 rounded-md overflow-hidden shrink-0 border transition-all cursor-pointer ${
                      isSelected
                        ? "ring-1 ring-white/40 scale-[1.03]"
                        : "border-white/15 opacity-60 hover:opacity-100"
                    }`}
                    style={
                      isSelected
                        ? { borderColor: palette.accentHex }
                        : undefined
                    }
                  >
                    <img
                      src={img.imageUrl}
                      alt={img.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          )}

          {/* Footer */}
          <div className="px-3.5 py-2 flex items-center justify-between gap-2 text-[10px] font-mono-hud text-slate-400 border-t border-white/10">
            <span className="truncate">
              {activeImage?.sourceLabel ?? "ultron.ai"}
            </span>
            <div className="flex items-center gap-2.5 shrink-0">
              {activeImage?.pageUrl && (
                <a
                  href={activeImage.pageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 hover:text-white transition-colors"
                >
                  <span>Source</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
              {images.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    onClearAll();
                  }}
                  className="inline-flex items-center gap-1 text-rose-300/85 hover:text-rose-200 cursor-pointer"
                >
                  <Trash2 className="w-2.5 h-2.5" />
                  <span>Clear all</span>
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </aside>

      {/* Lightbox Expanded View */}
      <AnimatePresence>
        {expanded && activeImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setExpanded(false)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="hud-panel-accent rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <ImageIcon className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
                  <h3 className="font-display text-sm font-semibold text-white truncate">
                    {activeImage.title}
                  </h3>
                  {images.length > 1 && (
                    <span className="text-[11px] font-mono-hud text-slate-400 shrink-0">
                      ({safeIndex + 1} of {images.length})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {images.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={goPrev}
                        aria-label="Previous image"
                        className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={goNext}
                        aria-label="Next image"
                        className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <a
                    href={activeImage.imageUrl}
                    download={safeDownloadName(activeImage.title)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => onRemoveImage(activeImage.id)}
                    className="h-8 px-2.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-rose-200 text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpanded(false)}
                    aria-label="Minimize image"
                    className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
                  >
                    <Minimize2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-3 bg-black/60 flex items-center justify-center overflow-hidden">
                {imgError ? (
                  <div className="py-12 px-6 flex flex-col items-center gap-2 text-center">
                    <ImageIcon
                      className="w-9 h-9 opacity-60"
                      style={{ color: palette.accentHex }}
                    />
                    <p className="text-xs font-mono-hud text-slate-300">
                      Remote host blocked inline image preview.
                    </p>
                    {activeImage.pageUrl && (
                      <a
                        href={activeImage.pageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono-hud border ${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`}
                      >
                        <span>Open Source Page</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ) : (
                  <img
                    src={activeImage.imageUrl}
                    alt={activeImage.title}
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="max-h-[72vh] w-auto object-contain rounded-lg"
                  />
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
