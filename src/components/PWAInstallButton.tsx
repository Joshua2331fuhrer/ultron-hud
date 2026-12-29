import { useState } from "react";
import { Download, Share, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";
import type { ThemeId } from "../types/assistant";
import { THEMES } from "../types/assistant";

interface PWAInstallButtonProps {
  theme: ThemeId;
}

export function PWAInstallButton({ theme }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const palette = THEMES[theme];

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Install ULTRON Core App"
        className={`h-10 px-3 rounded-lg flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`}
      >
        <Download className="w-4 h-4" />
        <span className="hidden xl:inline">Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="Install ULTRON on iOS"
          className="h-10 px-3 rounded-lg flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span className="hidden xl:inline">Install</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="hud-panel w-full max-w-sm rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-white">
                  Install ULTRON on iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close iOS install instructions"
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
                <li className="flex items-center gap-1.5">
                  <span>Tap the Safari</span>
                  <Share className="w-3.5 h-3.5 inline text-cyan-300" />
                  <strong>Share</strong>
                  <span>button.</span>
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full h-10 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
