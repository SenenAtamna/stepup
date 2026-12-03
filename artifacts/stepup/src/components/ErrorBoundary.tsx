import React, { Component, ErrorInfo, ReactNode } from "react";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";
import { Button } from "./ui/button";
import { isChunkLoadError } from "@/lib/lazyWithRetry";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, _errorInfo: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error("Uncaught error in boundary:", error.message);
    }
  }

  private handleReset = () => {
    if (this.state.error && isChunkLoadError(this.state.error)) {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, error: null });
  };

  private handleHome = () => {
    window.history.pushState({}, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    this.setState({ hasError: false, error: null });
  };

  public render() {
    if (this.state.hasError) {
      const chunkLoadFailed = Boolean(this.state.error && isChunkLoadError(this.state.error));
      return (
        <div
          className="min-h-screen flex items-center justify-center bg-slate-50 p-6 md:p-8 font-sans"
          dir="rtl"
        >
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-xl border border-slate-100 overflow-hidden">
            <div className="bg-rose-500 p-6 text-white text-center space-y-3">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <h1 className="text-xl md:text-2xl font-bold">אופס! משהו השתבש</h1>
              <p className="text-white/80 text-xs md:text-sm">
                {chunkLoadFailed
                  ? "לא הצלחנו לטעון את העמוד. כדאי לרענן את הדף ולנסות שוב."
                  : "אירעה שגיאה בלתי צפויה במערכת. אל דאגה, המידע שלך שמור בבטחה."}
              </p>
            </div>

            <div className="p-6 md:p-8 space-y-6">
              {import.meta.env.DEV && this.state.error && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-500">פרטי השגיאה:</p>
                  <pre className="bg-slate-900 text-rose-400 p-4 rounded-xl text-[10px] md:text-xs overflow-auto max-h-[120px] font-mono leading-relaxed dir-ltr text-left">
                    {this.state.error.toString()}
                    {"\n"}
                  </pre>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Button
                  onClick={this.handleReset}
                  className="gap-2 rounded-xl h-11 text-sm md:text-base"
                >
                  <RotateCcw className="w-4 h-4" />
                  {chunkLoadFailed ? "רענון הדף" : "נסה שוב"}
                </Button>
                <Button
                  variant="outline"
                  onClick={this.handleHome}
                  className="gap-2 rounded-xl h-11 text-slate-600 border-slate-200 text-sm md:text-base"
                >
                  <Home className="w-4 h-4" />
                  חזרה לדף הבית
                </Button>
              </div>

            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
