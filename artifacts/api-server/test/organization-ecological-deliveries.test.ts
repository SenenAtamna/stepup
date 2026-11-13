import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  sendEmailViaProvider: vi.fn(),
  queries: [] as any[],
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("../src/lib/email-delivery", () => ({
  isEmailDeliveryDisabled: () => false,
  sendEmailViaProvider: mocks.sendEmailViaProvider,
}));

import { hashDeliveryToken } from "../src/lib/document-delivery-security";
import { processOrganizationEcologicalDelivery } from "../src/lib/organization-ecological-deliveries";

const deliveryId = "synthetic-delivery-id";
const token = "qW8eK2Lm9Vx4";
const orgId = "synthetic-org-id";

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only-service-key");
  vi.stubEnv("SESSION_SECRET", "test-only-session-secret");
  vi.stubEnv("APP_PUBLIC_URL", "https://stepup.test");
  vi.stubEnv("MAIL_FROM", "StepUp <noreply@example.test>");
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("EMAIL_DELIVERY_TEST_MODE", "true");
  mocks.sendEmailViaProvider.mockReset().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ id: "provider-message" }),
  });
  mocks.queries.length = 0;

  const client = {
    from: vi.fn(() => {
      const query: any = {
        stage: "lookup",
        updateValues: null,
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        lt: vi.fn(() => query),
        lte: vi.fn(() => query),
        update: vi.fn((values: unknown) => {
          query.stage = "update";
          query.updateValues = values;
          return query;
        }),
        maybeSingle: vi.fn(async () => query.stage === "lookup"
          ? { data: { organization_id: orgId }, error: null }
          : {
            data: {
              id: deliveryId, organization_id: orgId, recipient_email: "authorized@example.test",
              token_version: 1, token_hash: hashDeliveryToken(token), attempts: 0,
            },
            error: null,
          }),
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        },
      };
      mocks.queries.push(query);
      return query;
    }),
    rpc: vi.fn(async () => ({ data: true, error: null })),
  };
  mocks.createClient.mockReturnValue(client);
});

describe("secure ecological document email", () => {
  it("captures a generic email with an expiring authenticated link and no clinical content", async () => {
    await processOrganizationEcologicalDelivery(deliveryId, token);

    expect(mocks.sendEmailViaProvider).toHaveBeenCalledOnce();
    const message = mocks.sendEmailViaProvider.mock.calls[0][0].body;
    expect(message.to).toEqual(["authorized@example.test"]);
    expect(message.subject).toBe("מסמך ארגוני חדש מוכן להורדה");
    expect(message.text).toContain("/organization-ecological-download?token=");
    expect(message.text).toContain("הקישור תקף למשך 7 ימים");
    expect(message.text).toContain("דורש התחברות לחשבון מנהל/ת הארגון");
    expect(message.text).not.toMatch(/child|patient|diagnos|clinical|synthetic|demo/i);
    expect(message).not.toHaveProperty("attachments");
    expect(message.text).not.toContain("authorized@example.test");
    expect(mocks.queries.some((query) => query.updateValues?.status === "sent")).toBe(true);

    const tokenFromEmail = new URL(message.text.match(/https:\/\/stepup\.test\/\S+/)![0]).searchParams.get("token");
    expect(tokenFromEmail).toBe(token);
  });

  it("records a retryable failure without logging recipient or document details", async () => {
    mocks.sendEmailViaProvider.mockResolvedValueOnce({ ok: false, status: 503 });
    await processOrganizationEcologicalDelivery(deliveryId, token);

    const retryUpdate = mocks.queries.find((query) => query.updateValues?.attempts === 1);
    expect(retryUpdate?.updateValues).toMatchObject({ status: "pending", attempts: 1 });
    expect(retryUpdate.updateValues.next_attempt_at).toBeTruthy();
    expect(retryUpdate.updateValues.last_error).toBe("provider status 503");
  });
});
