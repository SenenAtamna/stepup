export type ClientAiTimeoutRoute =
  | "/api/generate-smart-content"
  | "/api/goal-recommendations"
  | "/api/home-practice/children/:childId/suggestions";

export function reportClientAiRequestTimeout(route: ClientAiTimeoutRoute): void {
  try {
    void fetch(`${import.meta.env.BASE_URL}api/system-monitoring/client-ai-timeouts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ route }),
      keepalive: true,
    }).catch(() => {
      // Telemetry is best-effort and must not change the user's request result.
    });
  } catch {
    // Keep synchronous fetch setup failures from affecting the UI.
  }
}
