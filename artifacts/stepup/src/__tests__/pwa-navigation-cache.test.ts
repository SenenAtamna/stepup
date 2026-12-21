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
