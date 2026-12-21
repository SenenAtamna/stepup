import { createRoot } from "react-dom/client";
import { supabase } from "./integrations/supabase/client";
import { configureWebApiAuth } from "./lib/api-auth";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { DocxPreviewProvider } from "./components/DocxPreviewProvider";
import { installPwaInstallListeners } from "./lib/pwa-install";
import "./globals.css";

if ("serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
}

installPwaInstallListeners();
configureWebApiAuth(supabase);

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <DocxPreviewProvider>
      <App />
    </DocxPreviewProvider>
  </ErrorBoundary>
);