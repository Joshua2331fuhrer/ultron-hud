import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  Camera,
  FileUp,
  Loader2,
  Monitor,
  ScanText,
  X,
} from "lucide-react";
import { THEMES, type ThemeId } from "../types/assistant";

interface DocumentScanModalProps {
  open: boolean;
  theme: ThemeId;
  visionActive: boolean;
  screenShareActive: boolean;
  scanning: boolean;
  onClose: () => void;
  onScanFile: (file: File) => Promise<void> | void;
  onScanLiveFeed: (source: "camera" | "screen") => Promise<void> | void;
}

export function DocumentScanModal({
  open,
  theme,
  visionActive,
  screenShareActive,
  scanning,
  onClose,
  onScanFile,
  onScanLiveFeed,
}: DocumentScanModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  if (!open) return null;

  const palette = THEMES[theme];

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void onScanFile(file);
    }
    e.target.value = "";
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && !scanning) {
      void onScanFile(file);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Document, Receipt & Note Vision Scanner"
        onClick={(e) => e.stopPropagation()}
        className="hud-panel-accent w-full max-w-md rounded-2xl border border-white/15 p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ScanText className="w-5 h-5 shrink-0" style={{ color: palette.accentHex }} />
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-white">
                Document &amp; Receipt Scanner
              </h2>
              <p className="text-xs text-slate-400">
                Extract structured fields, line items &amp; tasks from photos, PDFs, or live feeds
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="min-h-[36px] min-w-[36px] rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf,text/*,.csv,.md,.json,.txt"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Dropzone / Upload Trigger */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed p-5 text-center transition-colors ${
            dragging
              ? `${palette.bgSoftClass} ${palette.borderClass}`
              : "border-white/20 bg-white/[0.03]"
          }`}
        >
          {scanning ? (
            <div className="py-3 flex flex-col items-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin" style={{ color: palette.accentHex }} />
              <p className="text-xs font-medium text-white">
                Extracting structured fields &amp; text...
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex justify-center">
                <FileUp className="w-7 h-7" style={{ color: palette.accentHex }} />
              </div>
              <div>
                <p className="text-sm font-medium text-white">
                  Drop a receipt, invoice, note, or PDF
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Supports PNG, JPG, WebP, PDF (up to 8 MB), Markdown &amp; CSV
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-9 px-4 rounded-lg text-xs font-semibold text-slate-950 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-transform hover:scale-[1.02]"
                style={{ backgroundColor: palette.accentHex }}
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Choose File</span>
              </button>
            </div>
          )}
        </div>

        {/* Live Vision / Screen Scan Triggers */}
        <div className="space-y-2">
          <p className="text-[11px] font-mono-hud text-slate-400">
            Live Vision Capture
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!visionActive || scanning}
              onClick={() => void onScanLiveFeed("camera")}
              className="min-h-[44px] px-3 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/10 disabled:opacity-40 text-xs font-medium text-white flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <Camera className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
              <span>{visionActive ? "Scan Camera" : "Camera Off"}</span>
            </button>

            <button
              type="button"
              disabled={!screenShareActive || scanning}
              onClick={() => void onScanLiveFeed("screen")}
              className="min-h-[44px] px-3 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/10 disabled:opacity-40 text-xs font-medium text-white flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <Monitor className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
              <span>{screenShareActive ? "Scan Screen" : "Screen Off"}</span>
            </button>
          </div>
          {!visionActive && !screenShareActive && (
            <p className="text-[11px] text-slate-400">
              Turn on Camera Vision or Screen Share anytime to capture documents live.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
