import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("StepUp promo video root element was not found.");
}

// The static introduction is for crawlers and the pre-hydration loading state.
// Remove it before mounting so it cannot remain alongside the video UI.
rootElement.querySelector("#seo-fallback")?.remove();

createRoot(rootElement).render(<App />);
