const lastReportByKey = new Map<string, number>();
const REPORT_COOLDOWN_MS = 15 * 60_000;
const SAFE_ROUTE_SEGMENTS = new Set([
  "admin",
  "auth",
  "calendar",
  "child",
  "child-share",
  "dashboard",
  "document-download",
  "documents",
  "email-unsubscribe",
  "helpers",
  "home-practice",
  "install",
  "join",
  "messages",
  "organization",
  "organization-document-download",
  "organization-ecological-download",
  "organizations",
  "pricing",
  "privacy",
  "private-ecological",
  "private-shared-plans",
  "report-share",
  "session-preparation-docx-download",
  "settings",
  "shared-with-me",
  "sharing",
  "templates",
]);

function safeRouteLabel(value: string): string {
  if (value === "/" || value === "application page") return value;
  if (value.length > 180) return "application page";
  const segments = value.split(/[?#]/, 1)[0].split("/").filter(Boolean);
  const first = segments[0]?.toLowerCase();
  if (first === "child" && segments.length >= 2) return "/child/:id";
  if (first === "organization" && segments.length >= 3) {
    return "/organization/:id/child/:id";
  }
  return first && SAFE_ROUTE_SEGMENTS.has(first) ? `/${first}` : "application page";
}

export function reportClientCrash(route: string, boundary: "app" | "route"): void {
  const safeRoute = typeof route === "string" ? safeRouteLabel(route) : "application page";
  const key = `${boundary}:${safeRoute}`;
  const now = Date.now();
  if (now - (lastReportByKey.get(key) ?? 0) < REPORT_COOLDOWN_MS) return;
  lastReportByKey.set(key, now);
  if (lastReportByKey.size > 200) {
    const oldest = [...lastReportByKey.entries()].sort((a, b) => a[1] - b[1])[0]?.[0];
    if (oldest) lastReportByKey.delete(oldest);
  }
  try {
    void fetch(`${import.meta.env.BASE_URL}api/client-crashes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ route: safeRoute, boundary }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Crash reporting must never interfere with the recovery screen.
  }
}

export function resetClientCrashReportsForTests(): void {
  lastReportByKey.clear();
}
