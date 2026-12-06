import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const manifest = JSON.parse(
  readFileSync(new URL("../../public/manifest.json", import.meta.url), "utf8"),
);
const serviceWorker = readFileSync(
  new URL("../../public/sw.js", import.meta.url),
  "utf8",
);

describe("PWA navigation and API cache boundaries", () => {
  it("keeps every same-origin application route in the installed app scope", () => {
    expect(manifest.start_url).toBe("/dashboard");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
  });

  it("never serves API requests or no-store requests from the offline cache", () => {
    expect(serviceWorker).toContain("requestUrl.pathname.includes('/api/')");
    expect(serviceWorker).toContain("event.request.cache === 'no-store'");
    expect(serviceWorker).toContain("event.respondWith(fetch(event.request))");
  });

  it("activates the newest worker and removes stale StepUp caches", () => {
    expect(serviceWorker).toMatch(/const CACHE_NAME = 'stepup-v\d+'/);
    expect(serviceWorker).toContain("self.skipWaiting()");
    expect(serviceWorker).toContain("self.clients.claim()");
    expect(serviceWorker).toContain("caches.delete(cacheName)");
  });
});
