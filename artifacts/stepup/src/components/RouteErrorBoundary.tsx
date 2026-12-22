import { Component, ErrorInfo, ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";
import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";
import { isChunkLoadError } from "@/lib/lazyWithRetry";
import { reportClientCrash } from "@/lib/client-crash-reporting";

interface Props {
  children: ReactNode;
  onNavigateHome: () => void;
  routeLabel: string;
  /** When this changes after a crash, the boundary recovers without remounting the tree. */
  resetKey: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorCode: string | null;
}

function createErrorCode(error: Error): string {
  const value = `${error.name}:${error.message}`;
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0").slice(0, 8).toUpperCase();
}

function getSafeRouteLabel(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  if (segments[0] === "organization" && segments.length >= 3) {
    return "/organization/:id/child/:id";
  }
  if (segments[0] === "child" && segments.length >= 2) return "/child/:id";
  const firstSegment = segments[0];
  return firstSegment && /^[a-z-]{1,40}$/i.test(firstSegment)
    ? `/${firstSegment}`
    : "application page";
}

/**
 * Contained error boundary for a single routed page. A crash here shows a
 * friendly fallback while the app shell (providers, router, toaster) stays
 * mounted, so navigation keeps working. The root ErrorBoundary in main.tsx
 * remains as the last-resort full-app catch.
 */
class RouteErrorBoundaryInner extends Component<Props, State> {
  public state: State = { hasError: false, error: null, errorCode: null };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorCode: createErrorCode(error) };
  }

  public componentDidCatch(error: Error, _errorInfo: ErrorInfo) {
    reportClientCrash(this.props.routeLabel, "route");
    if (import.meta.env.DEV) {
      console.error("StepUp route boundary caught an error");
    } else {
      console.error("[StepUp route error]", {
        route: this.props.routeLabel,
        code: this.state.errorCode,
        type: error instanceof Error && /^[A-Za-z]+Error$/.test(error.name) ? error.name : "Error",
      });
    }
  }

  public componentDidUpdate(prevProps: Props) {
    if (this.state.hasError && this.props.resetKey !== prevProps.resetKey) {
      this.setState({ hasError: false, error: null, errorCode: null });
    }
  }

  private handleReset = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      const chunkLoadFailed = Boolean(this.state.error && isChunkLoadError(this.state.error));
      return (
        <div
          className="min-h-[60vh] flex items-center justify-center p-4 md:p-8 font-sans"
          dir="rtl"
        >
          <Card className="w-full max-w-md border-none shadow-xl overflow-hidden">
            <div className="bg-rose-500 p-5 text-white text-center space-y-2">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h2 className="text-lg md:text-xl font-bold">לא ניתן לטעון את העמוד</h2>
              <p className="text-white/80 text-xs">
                {chunkLoadFailed
                  ? "לא הצלחנו לטעון את העמוד. כדאי לרענן את הדף ולנסות שוב."
                  : "אירעה שגיאה בעמוד זה. שאר המערכת ממשיכה לעבוד כרגיל."}
              </p>
            </div>
            <CardContent className="p-5 md:p-6 space-y-5">
              {import.meta.env.DEV && this.state.error && (
                <pre
                  className="bg-slate-900 text-rose-400 p-3 rounded-xl text-[10px] overflow-auto max-h-[120px] font-mono leading-relaxed text-left"
                  dir="ltr"
                >
                  {this.state.error.toString()}
                </pre>
              )}
              {!import.meta.env.DEV && this.state.errorCode && (
                <p className="text-center text-xs text-slate-500" dir="ltr">
                  קוד תקלה: {this.state.errorCode}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Button onClick={this.handleReset} className="gap-2 rounded-xl h-11 text-sm">
                  <RotateCcw className="w-4 h-4" />
                  {chunkLoadFailed ? "רענון הדף" : "טען מחדש"}
                </Button>
                <Button
                  variant="outline"
                  onClick={this.props.onNavigateHome}
                  className="gap-2 rounded-xl h-11 text-slate-600 border-slate-200 text-sm"
                >
                  <Home className="w-4 h-4" />
                  חזרה לדף הבית
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}

export function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <RouteErrorBoundaryInner
      resetKey={`${location.pathname}${location.search}`}
      routeLabel={getSafeRouteLabel(location.pathname)}
      onNavigateHome={() => navigate("/")}
    >
      {children}
    </RouteErrorBoundaryInner>
  );
}
