import { describe, expect, it } from "vitest";
import { sanitizeRequestUrl } from "../src/lib/request-log-sanitization";

describe("request log URL sanitization", () => {
  it("replaces UUIDs and removes query parameters before logging", () => {
    expect(sanitizeRequestUrl(
      "/api/adaptive-session-cycles/11111111-1111-4111-8111-111111111111/steps/22222222-2222-4222-8222-222222222222?token=private",
    )).toBe("/api/adaptive-session-cycles/:id/steps/:id");
  });
});
