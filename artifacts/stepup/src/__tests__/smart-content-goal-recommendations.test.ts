import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: mockGetSession,
    },
  },
}));

import { fetchGoalRecommendations } from "@/lib/smartContent";

describe("web goal recommendation client", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "goal-test-token" } },
    });
  });

  it("calls the dedicated goal-recommendations route with the saved profile context", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          recommendations: [
            {
              id: "bank-1",
              description: "שיפור השתתפות בפעילות משותפת",
              category: "חברתי",
            },
          ],
          reason: "ok",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchGoalRecommendations({
      childId: "child-1",
      profession: " ריפוי בעיסוק ",
    });

    expect(result.recommendations).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toContain("api/goal-recommendations");
    expect(url).not.toContain("generate-smart-content");
    expect(request.headers.Authorization).toBe("Bearer goal-test-token");
    expect(JSON.parse(request.body)).toEqual({
      childId: "child-1",
      profession: "ריפוי בעיסוק",
    });
  });

  it("surfaces an API failure so the wizard can use its deterministic bank fallback", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: "לא ניתן ליצור המלצות כרגע. אפשר לבחור מטרות מבנק המטרות ידנית.",
          }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(
      fetchGoalRecommendations({ childId: "child-1", profession: "ריפוי בעיסוק" }),
    ).rejects.toThrow("לא ניתן ליצור המלצות כרגע");
  });
});