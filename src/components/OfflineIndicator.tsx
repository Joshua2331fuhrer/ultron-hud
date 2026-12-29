import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 hud-panel border border-amber-400/40 text-amber-200 px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 shadow-lg">
      <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
      <span>Offline Mode — Cached HUD state active</span>
    </div>
  );
}
