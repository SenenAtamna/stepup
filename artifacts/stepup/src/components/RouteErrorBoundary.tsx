import { Component, ErrorInfo, ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";
import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";

interface Props {
  children: ReactNode;
  onNavigateHome: () => void;
  /** When this changes after a crash, the boundary recovers without remounting the tree. */
  resetKey: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Contained error boundary for a single routed page. A crash here shows a
 * friendly fallback while the app shell (providers, router, toaster) stays
 * mounted, so navigation keeps working. The root ErrorBoundary in main.tsx
 * remains as the last-resort full-app catch.
 */
class RouteErrorBoundaryInner extends Component<Props, State> {
  public state: State = { hasError: false, error: null };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, _errorInfo: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error("Uncaught error in route boundary:", error.message);
    }
  }

  public componentDidUpdate(prevProps: Props) {
    if (this.state.hasError && this.props.resetKey !== prevProps.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  public render() {
    if (this.state.hasError) {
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
                אירעה שגיאה בעמוד זה. שאר המערכת ממשיכה לעבוד כרגיל.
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Button onClick={this.handleReset} className="gap-2 rounded-xl h-11 text-sm">
                  <RotateCcw className="w-4 h-4" />
                  נסה שוב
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
      onNavigateHome={() => navigate("/")}
    >
      {children}
    </RouteErrorBoundaryInner>
  );
}
