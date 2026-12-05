import { createRoot } from "react-dom/client";
import { supabase } from "./integrations/supabase/client";
import { configureWebApiAuth } from "./lib/api-auth";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { DocxPreviewProvider } from "./components/DocxPreviewProvider";
import "./globals.css";

configureWebApiAuth(supabase);

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <DocxPreviewProvider>
      <App />
    </DocxPreviewProvider>
  </ErrorBoundary>
);