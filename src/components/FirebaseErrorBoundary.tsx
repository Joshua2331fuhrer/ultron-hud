import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: "",
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || "Unexpected application error.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("HUD ErrorBoundary caught error:", error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: "" });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      let displayDetail = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as {
          error?: string;
          operationType?: string;
          path?: string;
        };
        if (parsed?.error) {
          displayDetail = `${parsed.error} (${parsed.operationType ?? "op"} on ${parsed.path ?? "firestore"})`;
        }
      } catch {
        // Keep plain string message
      }

      return (
        <div className="min-h-screen w-full bg-[#04080f] text-slate-100 flex items-center justify-center p-6">
          <div className="hud-panel max-w-md w-full rounded-2xl p-6 space-y-4 border border-rose-400/35">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
              <h1 className="font-display text-base font-semibold tracking-wide text-white">
                HUD System Recovery
              </h1>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed break-words">
              {displayDetail}
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="h-10 px-4 rounded-xl bg-cyan-400 text-slate-950 font-medium text-xs inline-flex items-center gap-2 hover:bg-cyan-300 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reload Core</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
