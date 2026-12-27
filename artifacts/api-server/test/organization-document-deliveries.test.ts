import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  sendEmailViaProvider: vi.fn(),
  deliveryQuery: null as any,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

vi.mock("../src/lib/email-delivery", () => ({
  isEmailDeliveryDisabled: () => false,
  sendEmailViaProvider: mocks.sendEmailViaProvider,
}));

import {
  organizationDocumentDeliverySummary,
  processOrganizationDocumentDelivery,
} from "../src/lib/organization-document-deliveries";

beforeEach(() => {
  process.env.VITE_SUPABASE_URL = "https://supabase.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  mocks.sendEmailViaProvider.mockReset();

  const query: any = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    update: vi.fn(() => query),
    lt: vi.fn(() => query),
    lte: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({
      data: { organization_id: "org-1" },
      error: null,
    })),
    then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
      return Promise.resolve({ data: null, error: null }).then(resolve, reject);
    },
  };
  mocks.deliveryQuery = query;
  mocks.createClient.mockReturnValue({
    from: vi.fn(() => query),
    rpc: vi.fn(async (name: string) => {
      if (name !== "claim_school_clinic_organization_document_work") {
        throw new Error(`unexpected RPC ${name}`);
      }
      return { data: false, error: null };
    }),
  });
});

describe("organization document delivery work gate", () => {
  it("preserves already-normalized delivery fields when the report response maps them again", () => {
    expect(organizationDocumentDeliverySummary({
      id: "delivery-1",
      reportId: "report-1",
      status: "pending",
      sentAt: null,
      expiresAt: "2026-12-27T00:00:00.000Z",
      attemptCount: 0,
    })).toEqual({
      id: "delivery-1",
      reportId: "report-1",
      status: "pending",
      sentAt: null,
      expiresAt: "2026-12-27T00:00:00.000Z",
      attemptCount: 0,
    });
  });

  it("does not start a queued email after organization deletion closes the gate", async () => {
    await processOrganizationDocumentDelivery("delivery-1");

    expect(mocks.deliveryQuery.update).not.toHaveBeenCalled();
    expect(mocks.sendEmailViaProvider).not.toHaveBeenCalled();
  });
});
