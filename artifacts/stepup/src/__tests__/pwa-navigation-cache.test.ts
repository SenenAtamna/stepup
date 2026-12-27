import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const manifest = JSON.parse(
  readFileSync(new URL("../../public/manifest.json", import.meta.url), "utf8"),
);
const serviceWorker = readFileSync(
  new URL("../../public/sw.js", import.meta.url),
  "utf8",
);
const indexHtml = readFileSync(
  new URL("../../index.html", import.meta.url),
  "utf8",
);
const mainTs = readFileSync(
  new URL("../main.tsx", import.meta.url),
  "utf8",
);
const supabaseClient = readFileSync(
  new URL("../integrations/supabase/client.ts", import.meta.url),
  "utf8",
);

describe("PWA navigation and API cache boundaries", () => {
  it("keeps every same-origin application route in the installed app scope", () => {
    expect(manifest.name).toBe("StepUp");
    expect(manifest.short_name).toBe("StepUp");
    expect(manifest.dir).toBe("rtl");
    expect(manifest.lang).toBe("he");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons).toEqual(expect.arrayContaining([
      expect.objectContaining({ sizes: "192x192" }),
      expect.objectContaining({ sizes: "512x512" }),
    ]));
    expect(indexHtml).toContain('rel="manifest"');
    expect(indexHtml).toContain('rel="apple-touch-icon"');
    expect(indexHtml).toContain('name="apple-mobile-web-app-capable" content="yes"');
  });

  it("registers the service worker for installed app updates", () => {
    expect(mainTs).toContain('navigator.serviceWorker.register("/sw.js", { scope: "/" })');
  });

  it("uses network-first navigation and never caches APIs, Supabase, or private requests", () => {
    expect(serviceWorker).toContain("event.request.mode === 'navigate'");
    expect(serviceWorker).toContain("fetch(event.request).catch(async () =>");
    expect(serviceWorker).toContain("cache.match(APP_SHELL_URL)");
    expect(serviceWorker).toContain("requestUrl.origin !== self.location.origin");
    expect(serviceWorker).toContain("auth|rest|storage|functions|realtime");
    expect(serviceWorker).toContain("event.request.method !== 'GET'");
    expect(serviceWorker).toContain("event.request.headers.has('authorization')");
    expect(serviceWorker).toContain("event.request.cache === 'no-store'");
    expect(serviceWorker).toContain("event.respondWith(fetch(event.request))");
  });

  it("activates the newest worker and removes stale StepUp caches", () => {
    expect(serviceWorker).toContain("const CACHE_NAME = 'stepup-v18'");
    expect(serviceWorker).toContain("self.skipWaiting()");
    expect(serviceWorker).toContain("self.clients.claim()");
    expect(serviceWorker).toContain(
      ".filter((cacheName) => cacheName.startsWith('stepup-') && cacheName !== CACHE_NAME)",
    );
    expect(serviceWorker).toContain("caches.delete(cacheName)");
  });

  it("keeps Supabase sessions persistent and refreshable when the app resumes", () => {
    expect(supabaseClient).toContain("persistSession: true");
    expect(supabaseClient).toContain("autoRefreshToken: true");
  });
});
