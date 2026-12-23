import { createHash } from "node:crypto";
import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/ai-usage-caps", () => ({
  enforceAiUsageCap: async () => true,
}));

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  callOpenAIWithRetry: vi.fn(),
  providerResponses: [] as Array<{
    ok: boolean;
    status: number;
    json?: () => Promise<unknown>;
  }>,
  providerRequests: [] as Array<Record<string, unknown>>,
  providerHeaders: [] as Array<Record<string, string>>,
  providerAcceptedMessages: [] as Array<{
    idempotencyKey: string | null;
    body: Record<string, unknown>;
  }>,
  unsubscribeTokenRows: [] as Array<{ token_hash: string; user_id: string }>,
  auditRows: [] as Array<Record<string, unknown>>,
  logPayloads: [] as unknown[],
  callerId: "44444444-4444-4444-8444-444444444444",
  recipientResultPersistenceFailures: 0,
  campaignFailureGroups: [] as Array<{
    campaign_id: string;
    failure_code: string;
    failure_count: number;
  }>,
  campaignFailureAggregationCalls: [] as string[][],
}));

const PROFILE_IDS = {
  therapistA: "11111111-1111-4111-8111-111111111111",
  therapistB: "22222222-2222-4222-8222-222222222222",
  withoutEmail: "33333333-3333-4333-8333-333333333333",
  admin: "44444444-4444-4444-8444-444444444444",
  testAddress: "55555555-5555-4555-8555-555555555555",
  unverified: "66666666-6666-4666-8666-666666666666",
  banned: "77777777-7777-4777-8777-777777777777",
  duplicateEmail: "88888888-8888-4888-8888-888888888888",
  exampleAddress: "99999999-9999-4999-8999-999999999999",
  optedOut: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  noConsent: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  selectionExtra: "cccccccc-1111-4111-8111-cccccccccccc",
  secondAdmin: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
} as const;

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

vi.mock("../src/routes/smart-content/engine", () => ({
  callOpenAIWithRetry: mocks.callOpenAIWithRetry,
}));

vi.mock("@replit/connectors-sdk", () => ({
  ReplitConnectors: class {
    proxy(
      _provider: string,
      _path: string,
      request: { body: Record<string, unknown>; headers?: Record<string, string> },
    ) {
      mocks.providerRequests.push(request.body);
      const headers = request.headers ?? {};
      mocks.providerHeaders.push(headers);
      const response =
        mocks.providerResponses.shift() ?? { ok: true, status: 200 };
      const idempotencyKey = headers["Idempotency-Key"] ?? null;
      if (
        response.ok &&
        (!idempotencyKey ||
          !mocks.providerAcceptedMessages.some(
            (message) => message.idempotencyKey === idempotencyKey,
          ))
      ) {
        mocks.providerAcceptedMessages.push({ idempotencyKey, body: request.body });
      }
      return Promise.resolve(response);
    }
  },
}));

import adminEmailMessagesRouter from "../src/routes/admin-email-messages";
import { markEmailProviderMockedForTests } from "../src/lib/email-delivery";
import {
  buildPwaInstallInviteEmail,
  createPwaInstallInviteDraftBody,
  PWA_INSTALL_INVITE_SUBJECT,
  PWA_INSTALL_INVITE_TEMPLATE_KEY,
} from "../src/lib/pwa-install-invite-email";

function expectOneStepUpLogo(html: string, appOrigin = "https://stepupapp.co") {
  const logos = [...html.matchAll(/<img\b[^>]*>/g)];
  expect(logos).toHaveLength(1);
  expect(logos[0][0]).toContain(`src="${appOrigin}/favicon.png"`);
  expect(logos[0][0]).toContain('alt="STEPUP logo"');
}

type Profile = {
  id: string;
  full_name: string;
  email: string | null;
  profession: string | null;
  is_admin: boolean;
  pwa_installed_at?: string | null;
  pwa_last_standalone_at?: string | null;
};

type EmailTemplate = {
  id: string;
  admin_id: string;
  name: string;
  subject: string;
  content: string;
  created_at: string;
  updated_at: string;
};

const profiles: Profile[] = [
  {
    id: PROFILE_IDS.therapistA,
    full_name: "מטפלת א",
    email: "a@clinic.org",
    profession: "ריפוי בעיסוק",
    is_admin: false,
  },
  {
    id: PROFILE_IDS.therapistB,
    full_name: "מטפל ב",
    email: "b@clinic.org",
    profession: "קלינאות תקשורת",
    is_admin: false,
  },
  {
    id: PROFILE_IDS.withoutEmail,
    full_name: "מטפל ללא אימייל",
    email: null,
    profession: "חינוך מיוחד",
    is_admin: false,
  },
  {
    id: PROFILE_IDS.admin,
    full_name: "מנהל",
    email: "admin@clinic.org",
    profession: null,
    is_admin: true,
  },
  {
    id: PROFILE_IDS.secondAdmin,
    full_name: "מנהל נוסף",
    email: "admin-second@clinic.org",
    profession: null,
    is_admin: true,
  },
  {
    id: PROFILE_IDS.testAddress,
    full_name: "מטפל כתובת בדיקה",
    email: "qa+test@clinic.org",
    profession: "חינוך מיוחד",
    is_admin: false,
  },
  {
    id: PROFILE_IDS.unverified,
    full_name: "מטפל לא מאומת",
    email: "unverified@clinic.org",
    profession: "חינוך מיוחד",
    is_admin: false,
  },
  {
    id: PROFILE_IDS.banned,
    full_name: "מטפל חסום",
    email: "banned@clinic.org",
    profession: "חינוך מיוחד",
    is_admin: false,
  },
  {
    id: PROFILE_IDS.duplicateEmail,
    full_name: "כפילות אימייל",
    email: "A@CLINIC.ORG",
    profession: "ריפוי בעיסוק",
    is_admin: false,
  },
  {
    id: PROFILE_IDS.exampleAddress,
    full_name: "כתובת דוגמה",
    email: "user@example.com",
    profession: "חינוך מיוחד",
    is_admin: false,
  },
  {
    id: PROFILE_IDS.optedOut,
    full_name: "מטפל שביטל הסכמה",
    email: "opted-out@clinic.org",
    profession: "חינוך מיוחד",
    is_admin: false,
  },
  {
    id: PROFILE_IDS.noConsent,
    full_name: "מטפל ללא העדפה",
    email: "no-consent@clinic.org",
    profession: "חינוך מיוחד",
    is_admin: false,
  },
];
const authUsers = [
  {
    id: PROFILE_IDS.therapistA,
    email: "a@clinic.org",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    confirmed_at: "2026-01-01T00:00:00Z",
    banned_until: null,
    deleted_at: null,
  },
  {
    id: PROFILE_IDS.therapistB,
    email: "b@clinic.org",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    confirmed_at: "2026-01-01T00:00:00Z",
    banned_until: null,
    deleted_at: null,
  },
  {
    id: PROFILE_IDS.admin,
    email: "admin@clinic.org",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    confirmed_at: "2026-01-01T00:00:00Z",
    banned_until: null,
    deleted_at: null,
  },
  {
    id: PROFILE_IDS.secondAdmin,
    email: "admin-second@clinic.org",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    confirmed_at: "2026-01-01T00:00:00Z",
    banned_until: null,
    deleted_at: null,
  },
  {
    id: PROFILE_IDS.testAddress,
    email: "qa+test@clinic.org",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    confirmed_at: "2026-01-01T00:00:00Z",
    banned_until: null,
    deleted_at: null,
  },
  {
    id: PROFILE_IDS.unverified,
    email: "unverified@clinic.org",
    email_confirmed_at: null,
    confirmed_at: null,
    banned_until: null,
    deleted_at: null,
  },
  {
    id: PROFILE_IDS.banned,
    email: "banned@clinic.org",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    confirmed_at: "2026-01-01T00:00:00Z",
    banned_until: "2099-01-01T00:00:00Z",
    deleted_at: null,
  },
  {
    id: PROFILE_IDS.duplicateEmail,
    email: "a@clinic.org",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    confirmed_at: "2026-01-01T00:00:00Z",
    banned_until: null,
    deleted_at: null,
  },
  {
    id: PROFILE_IDS.exampleAddress,
    email: "user@example.com",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    confirmed_at: "2026-01-01T00:00:00Z",
    banned_until: null,
    deleted_at: null,
  },
  {
    id: PROFILE_IDS.optedOut,
    email: "opted-out@clinic.org",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    confirmed_at: "2026-01-01T00:00:00Z",
    banned_until: null,
    deleted_at: null,
  },
  {
    id: PROFILE_IDS.noConsent,
    email: "no-consent@clinic.org",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    confirmed_at: "2026-01-01T00:00:00Z",
    banned_until: null,
    deleted_at: null,
  },
];
const emailTemplates: EmailTemplate[] = [];
const campaignHistoryRows: Array<Record<string, unknown>> = [];
const emailDraftRows: Array<Record<string, any>> = [];
const subscribedProfileIds = new Set<string>();
const unsubscribedProfileIds = new Set<string>();
const invalidConsentProfileIds = new Set<string>();
const campaignStates = new Map<
  string,
  {
    adminId: string;
    payloadHash: string;
    recipientCount: number;
    status: string;
    createdAt: number;
  }
>();
const campaignRecipientStates = new Map<
  string,
  { status: string; failureCode?: string; updatedAt: number }
>();
const unsubscribeAfterCampaignClaim = new Set<string>();

function queryResult<T>(value: T) {
  const chain: Record<string, any> = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({ data: value, error: null }),
    then: (resolve: (result: { data: T; error: null }) => unknown) =>
      Promise.resolve({ data: value, error: null }).then(resolve),
  };
  return chain;
}

function fakeSupabase() {
  const admin = {
    auth: {
      admin: {
        listUsers: async () => ({ data: { users: authUsers }, error: null }),
        getUserById: async (id: string) => ({
          data: { user: authUsers.find((user) => user.id === id) ?? null },
          error: null,
        }),
      },
    },
    async rpc(name: string, args: Record<string, any>) {
      if (name === "schedule_admin_email_campaign") {
        campaignStates.set(args.p_campaign_id, {
          adminId: args.p_admin_id,
          payloadHash: args.p_payload_hash,
          recipientCount: args.p_recipient_count,
          status: "scheduled",
          createdAt: Date.now(),
        });
        campaignHistoryRows.push({
          campaign_id: args.p_campaign_id,
          admin_id: args.p_admin_id,
          subject: args.p_subject,
          status: "scheduled",
          recipient_count: args.p_recipient_count,
          sent_count: 0,
          skipped_count: 0,
          failed_count: 0,
          scheduled_at: args.p_scheduled_at,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
        return { data: "scheduled", error: null };
      }
      if (name === "cancel_admin_email_campaign_schedule") {
        const campaign = campaignStates.get(args.p_campaign_id);
        if (!campaign || campaign.adminId !== args.p_admin_id || campaign.status !== "scheduled") {
          return { data: false, error: null };
        }
        campaign.status = "cancelled";
        const history = campaignHistoryRows.find(
          (row) => row.campaign_id === args.p_campaign_id,
        );
        if (history) history.status = "cancelled";
        return { data: true, error: null };
      }
      if (name === "get_admin_email_campaign_failure_counts") {
        const campaignIds = args.p_campaign_ids as string[];
        mocks.campaignFailureAggregationCalls.push(campaignIds);
        return {
          data: mocks.campaignFailureGroups.filter((group) =>
            campaignIds.includes(group.campaign_id),
          ),
          error: null,
        };
      }
      if (name === "claim_admin_email_campaign") {
        const existing = campaignStates.get(args.p_campaign_id);
        if (existing) {
          if (
            existing.adminId !== args.p_admin_id ||
            existing.payloadHash !== args.p_payload_hash ||
            existing.recipientCount !== args.p_recipient_count
          ) return { data: "conflict", error: null };
          if (existing.status === "completed") return { data: "completed", error: null };
          existing.status = "processing";
          return { data: "resumed", error: null };
        }
        const recentCampaign = [...campaignStates.values()].some(
          (campaign) =>
            campaign.adminId === args.p_admin_id &&
            Date.now() - campaign.createdAt < args.p_rate_limit_seconds * 1_000,
        );
        if (recentCampaign) return { data: "rate_limited", error: null };
        campaignStates.set(args.p_campaign_id, {
          adminId: args.p_admin_id,
          payloadHash: args.p_payload_hash,
          recipientCount: args.p_recipient_count,
          status: "processing",
          createdAt: Date.now(),
        });
        campaignHistoryRows.push({
          campaign_id: args.p_campaign_id,
          admin_id: args.p_admin_id,
          subject: null,
          status: "processing",
          recipient_count: args.p_recipient_count,
          sent_count: 0,
          skipped_count: 0,
          failed_count: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
        for (const id of unsubscribeAfterCampaignClaim) {
          subscribedProfileIds.delete(id);
        }
        return { data: "started", error: null };
      }
      if (name === "claim_admin_email_campaign_recipient") {
        const key = `${args.p_campaign_id}:${args.p_recipient_key}`;
        const current = campaignRecipientStates.get(key);
        if (!current) {
          campaignRecipientStates.set(key, { status: "sending", updatedAt: Date.now() });
          return { data: "claimed", error: null };
        }
        if (current.status === "sent") return { data: "sent", error: null };
        if (current.status === "skipped") return { data: "skipped", error: null };
        if (
          current.status === "sending" &&
          Date.now() - current.updatedAt < 5 * 60 * 1_000
        ) {
          return { data: "in_progress", error: null };
        }
        campaignRecipientStates.set(key, {
          status: "sending",
          updatedAt: Date.now(),
        });
        return { data: "claimed", error: null };
      }
      if (name === "finish_admin_email_campaign_recipient") {
        if (mocks.recipientResultPersistenceFailures > 0) {
          mocks.recipientResultPersistenceFailures -= 1;
          return { data: null, error: { code: "test_persistence_failure" } };
        }
        const key = `${args.p_campaign_id}:${args.p_recipient_key}`;
        campaignRecipientStates.set(key, {
          status: args.p_status,
          failureCode: args.p_failure_code,
          updatedAt: Date.now(),
        });
        return { data: true, error: null };
      }
      if (name === "finish_admin_email_campaign") {
        const campaign = campaignStates.get(args.p_campaign_id);
        if (!campaign) return { data: { status: "missing" }, error: null };
        const states = [...campaignRecipientStates.entries()]
          .filter(([key]) => key.startsWith(`${args.p_campaign_id}:`))
          .map(([, value]) => value.status);
        const sent = states.filter((status) => status === "sent").length;
        const skipped = states.filter((status) => status === "skipped").length;
        const failed = states.filter((status) => status === "failed").length;
        const processing =
          states.length < campaign.recipientCount || states.includes("sending");
        campaign.status = processing
          ? "processing"
          : failed > 0
            ? "partial"
            : "completed";
        const historyRow = campaignHistoryRows.find(
          (row) => row.campaign_id === args.p_campaign_id,
        );
        if (historyRow) {
          Object.assign(historyRow, {
            status: campaign.status,
            sent_count: sent,
            skipped_count: skipped,
            failed_count: failed,
          });
        }
        return { data: { status: campaign.status, sent, skipped, failed }, error: null };
      }
      throw new Error(`unexpected rpc ${name}`);
    },
    from(table: string) {
      if (table === "profiles") {
        return {
          select(selection: string) {
            if (selection === "is_admin") {
              return queryResult({
                is_admin:
                  mocks.callerId === PROFILE_IDS.admin ||
                  mocks.callerId === PROFILE_IDS.secondAdmin,
              });
            }

            const chain = queryResult<Profile[]>([]);
            chain.eq = (column: string, value: unknown) => {
              if (column === "is_admin") {
                chain.then = (resolve: (result: { data: Profile[]; error: null }) => unknown) =>
                  Promise.resolve({
                    data: profiles.filter((profile) => profile.is_admin === value),
                    error: null,
                  }).then(resolve);
              }
              return chain;
            };
            chain.in = (_column: string, ids: string[]) => {
              chain.then = (resolve: (result: { data: Profile[]; error: null }) => unknown) =>
                Promise.resolve({
                  data: profiles.filter(
                    (profile) =>
                      ids.includes(profile.id) &&
                      profile.is_admin === false,
                  ),
                  error: null,
                }).then(resolve);
              return chain;
            };
            return chain;
          },
        };
      }

      if (table === "audit_log") {
        return {
          insert: async (row: Record<string, unknown>) => {
            mocks.auditRows.push(row);
            return { error: null };
          },
        };
      }

      if (table === "email_marketing_unsubscribe_tokens") {
        return {
          insert: async (row: { token_hash: string; user_id: string }) => {
            mocks.unsubscribeTokenRows.push(row);
            return { error: null };
          },
        };
      }

      if (table === "email_marketing_preferences") {
        let selectedIds: string[] | null = null;
        let selectedUserId: string | null = null;
        const makeRows = (ids: string[]) =>
          ids.flatMap((user_id) => {
            if (subscribedProfileIds.has(user_id)) {
              return [{
                user_id,
                is_subscribed: true,
                consented_at: "2026-01-01T00:00:00Z",
                consent_source: invalidConsentProfileIds.has(user_id)
                  ? "   "
                  : "profile_settings",
                unsubscribed_at: null,
              }];
            }
            if (unsubscribedProfileIds.has(user_id)) {
              return [{
                user_id,
                is_subscribed: false,
                consented_at: "2026-01-01T00:00:00Z",
                consent_source: "profile_settings",
                unsubscribed_at: "2026-02-01T00:00:00Z",
              }];
            }
            return [];
          });
        const chain = queryResult(makeRows([]));
        chain.eq = (column: string, value: unknown) => {
          if (column === "user_id") selectedUserId = String(value);
          return chain;
        };
        chain.in = (column: string, ids: string[]) => {
          if (column === "user_id") selectedIds = ids;
          chain.then = (resolve: (result: { data: ReturnType<typeof makeRows>; error: null }) => unknown) =>
            Promise.resolve({
              data: makeRows(
                [...new Set([...subscribedProfileIds, ...unsubscribedProfileIds])].filter(
                  (id) => selectedIds?.includes(id),
                ),
              ),
              error: null,
            }).then(resolve);
          return chain;
        };
        chain.limit = () => {
          chain.then = (resolve: (result: { data: ReturnType<typeof makeRows>; error: null }) => unknown) =>
            Promise.resolve({ data: makeRows([...subscribedProfileIds]), error: null }).then(resolve);
          return chain;
        };
        chain.maybeSingle = async () => ({
          data:
            selectedUserId && subscribedProfileIds.has(selectedUserId)
              ? makeRows([selectedUserId])[0]
              : null,
          error: null,
        });
        return chain;
      }

      if (table === "admin_email_templates") {
        let operation: "select" | "insert" | "update" | "delete" = "select";
        let inserted: Record<string, unknown> | null = null;
        let patch: Record<string, unknown> | null = null;
        const filters: Array<[string, unknown]> = [];
        const chain: Record<string, any> = {
          select: () => chain,
          eq: (column: string, value: unknown) => {
            filters.push([column, value]);
            return chain;
          },
          is: (column: string, value: unknown) => {
            filters.push([column, value]);
            return chain;
          },
          in: (column: string, values: unknown[]) => {
            filters.push([column, values]);
            return chain;
          },
          order: () => chain,
          insert: (row: Record<string, unknown>) => {
            operation = "insert";
            inserted = row;
            return chain;
          },
          update: (nextPatch: Record<string, unknown>) => {
            operation = "update";
            patch = nextPatch;
            return chain;
          },
          delete: () => {
            operation = "delete";
            return chain;
          },
          single: async () => {
            const now = new Date().toISOString();
            const template: EmailTemplate = {
              id: `template-${emailTemplates.length + 1}`,
              admin_id: String(inserted?.admin_id),
              name: String(inserted?.name),
              subject: String(inserted?.subject),
              content: String(inserted?.content),
              created_at: now,
              updated_at: now,
            };
            emailTemplates.push(template);
            return { data: template, error: null };
          },
          maybeSingle: async () => {
            const index = emailTemplates.findIndex((template) =>
              filters.every(([column, value]) => template[column as keyof EmailTemplate] === value),
            );
            if (operation === "delete") {
              if (index < 0) return { data: null, error: null };
              const [deleted] = emailTemplates.splice(index, 1);
              return { data: { id: deleted.id }, error: null };
            }
            if (index < 0) return { data: null, error: null };
            if (operation === "update" && patch) {
              emailTemplates[index] = {
                ...emailTemplates[index],
                ...patch,
              } as EmailTemplate;
            }
            return { data: emailTemplates[index], error: null };
          },
          then: (resolve: (result: { data: EmailTemplate[]; error: null }) => unknown) => {
            const rows = emailTemplates.filter((template) =>
              filters.every(([column, value]) => template[column as keyof EmailTemplate] === value),
            );
            return Promise.resolve({ data: rows, error: null }).then(resolve);
          },
        };
        return chain;
      }

      if (table === "admin_email_campaigns") {
        let selectedFields: string[] | null = null;
        let patch: Record<string, unknown> | null = null;
        const filters: Array<[string, unknown]> = [];
        const chain: Record<string, any> = {
          select: (columns: string) => {
            selectedFields = columns.split(",").map((column) => column.trim());
            return chain;
          },
          update: (nextPatch: Record<string, unknown>) => {
            patch = nextPatch;
            return chain;
          },
          eq: (column: string, value: unknown) => {
            filters.push([column, value]);
            return chain;
          },
          in: (column: string, values: unknown[]) => {
            filters.push([column, values]);
            return chain;
          },
          order: () => chain,
          limit: () => chain,
          maybeSingle: async () => {
            const row = campaignHistoryRows.find((campaign) =>
              filters.every(([column, value]) =>
                Array.isArray(value)
                  ? value.includes(campaign[column])
                  : campaign[column] === value,
              ),
            );
            if (!row) return { data: null, error: null };
            if (selectedFields) {
              return {
                data: Object.fromEntries(selectedFields.map((field) => [field, row[field]])),
                error: null,
              };
            }
            return { data: row, error: null };
          },
          then: (resolve: (result: { data: Record<string, unknown>[]; error: null }) => unknown) => {
            let rows = campaignHistoryRows.filter((row) =>
              filters.every(([column, value]) =>
                Array.isArray(value)
                  ? value.includes(row[column])
                  : row[column] === value,
              ),
            );
            if (patch) {
              rows.forEach((row) => Object.assign(row, patch));
            }
            if (selectedFields) {
              rows = rows.map((row) =>
                Object.fromEntries(
                  selectedFields!.map((field) => [field, row[field]]),
                ),
              );
            }
            return Promise.resolve({ data: rows, error: null }).then(resolve);
          },
        };
        return chain;
      }

      if (table === "admin_email_campaign_drafts") {
        let operation: "select" | "insert" | "update" = "select";
        let inserted: Record<string, unknown> | null = null;
        let patch: Record<string, unknown> | null = null;
        let selectedFields: string[] | null = null;
        const filters: Array<[string, unknown]> = [];
        const chain: Record<string, any> = {
          select: (columns: string) => {
            selectedFields = columns.split(",").map((column) => column.trim());
            return chain;
          },
          insert: (row: Record<string, unknown>) => {
            operation = "insert";
            inserted = row;
            return chain;
          },
          update: (nextPatch: Record<string, unknown>) => {
            operation = "update";
            patch = nextPatch;
            return chain;
          },
          eq: (column: string, value: unknown) => {
            filters.push([column, value]);
            return chain;
          },
          is: (column: string, value: unknown) => {
            filters.push([column, value]);
            return chain;
          },
          order: () => chain,
          limit: () => chain,
          maybeSingle: async () => {
            if (operation === "insert") return { data: null, error: null };
            const index = emailDraftRows.findIndex((draft) =>
              filters.every(([column, value]) => draft[column] === value),
            );
            if (index < 0) return { data: null, error: null };
            if (operation === "update" && patch) {
              Object.assign(emailDraftRows[index], patch);
            }
            const row = emailDraftRows[index];
            return {
              data: selectedFields
                ? Object.fromEntries(selectedFields.map((field) => [field, row[field]]))
                : row,
              error: null,
            };
          },
          single: async () => {
            if (operation !== "insert" || !inserted) {
              return { data: null, error: { code: "test_insert_missing" } };
            }
            const row = {
              id: `00000000-0000-4000-8000-${String(emailDraftRows.length + 1).padStart(12, "0")}`,
              ...inserted,
              campaign_id: null,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
            emailDraftRows.push(row);
            return {
              data: selectedFields
                ? Object.fromEntries(selectedFields.map((field) => [field, row[field]]))
                : row,
              error: null,
            };
          },
          then: (resolve: (result: { data: Record<string, unknown>[]; error: null }) => unknown) => {
            let rows = emailDraftRows.filter((draft) =>
              filters.every(([column, value]) => draft[column] === value),
            );
            if (operation === "update" && patch) {
              rows.forEach((row) => Object.assign(row, patch));
            }
            if (selectedFields) {
              rows = rows.map((row) =>
                Object.fromEntries(selectedFields!.map((field) => [field, row[field]])),
              );
            }
            return Promise.resolve({ data: rows, error: null }).then(resolve);
          },
        };
        return chain;
      }

      throw new Error(`unexpected table ${table}`);
    },
  };

  const caller = {
    auth: {
      getUser: async () => ({
        data: {
          user: {
            id: mocks.callerId,
            email: authUsers.find((user) => user.id === mocks.callerId)?.email,
          },
        },
        error: null,
      }),
    },
  };

  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "service-role-key" ? admin : caller,
  );
}

async function startRoute() {
  fakeSupabase();
  process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.MAIL_FROM = "StepUp <no-reply@example.com>";
  process.env.APP_PUBLIC_URL = "https://stepupapp.co";
  process.env.EMAIL_DELIVERY_TEST_MODE = "1";
  process.env.EMAIL_DELIVERY_DISABLED = "0";
  markEmailProviderMockedForTests();

  const app = express();
  app.use(express.json());
  app.use((_req, _res, next) => {
    const warn = vi.fn((payload: unknown) => mocks.logPayloads.push(payload));
    const error = vi.fn((payload: unknown) => mocks.logPayloads.push(payload));
    (_req as typeof _req & {
      log: { warn: typeof vi.fn; error: typeof vi.fn };
    }).log = { warn, error };
    next();
  });
  app.use(adminEmailMessagesRouter);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("test server did not expose a port");
  }
  return {
    server,
    url: `http://127.0.0.1:${address.port}/admin/email-messages`,
  };
}

async function stopServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

describe("POST /admin/email-messages", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.providerResponses.length = 0;
    mocks.providerRequests.length = 0;
    mocks.providerHeaders.length = 0;
    mocks.providerAcceptedMessages.length = 0;
    mocks.unsubscribeTokenRows.length = 0;
    mocks.auditRows.length = 0;
    mocks.logPayloads.length = 0;
    mocks.recipientResultPersistenceFailures = 0;
    mocks.campaignFailureGroups.length = 0;
    mocks.campaignFailureAggregationCalls.length = 0;
    emailTemplates.length = 0;
    campaignHistoryRows.length = 0;
    emailDraftRows.length = 0;
    campaignStates.clear();
    campaignRecipientStates.clear();
    unsubscribeAfterCampaignClaim.clear();
    invalidConsentProfileIds.clear();
    subscribedProfileIds.clear();
    unsubscribedProfileIds.clear();
    subscribedProfileIds.add(PROFILE_IDS.therapistA);
    subscribedProfileIds.add(PROFILE_IDS.therapistB);
    subscribedProfileIds.add(PROFILE_IDS.testAddress);
    subscribedProfileIds.add(PROFILE_IDS.unverified);
    subscribedProfileIds.add(PROFILE_IDS.banned);
    subscribedProfileIds.add(PROFILE_IDS.duplicateEmail);
    subscribedProfileIds.add(PROFILE_IDS.exampleAddress);
    unsubscribedProfileIds.add(PROFILE_IDS.optedOut);
    mocks.callerId = PROFILE_IDS.admin;
    mocks.callOpenAIWithRetry.mockReset();
    for (const profile of profiles) {
      profile.pwa_installed_at = null;
      profile.pwa_last_standalone_at = null;
    }
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
    const extraProfileIndex = profiles.findIndex(
      (profile) => profile.id === PROFILE_IDS.selectionExtra,
    );
    if (extraProfileIndex >= 0) profiles.splice(extraProfileIndex, 1);
    const extraAuthIndex = authUsers.findIndex(
      (user) => user.id === PROFILE_IDS.selectionExtra,
    );
    if (extraAuthIndex >= 0) authUsers.splice(extraAuthIndex, 1);
    delete process.env.MAIL_FROM;
    delete process.env.APP_PUBLIC_URL;
    process.env.EMAIL_DELIVERY_DISABLED = "1";
  });

  it("rejects unauthenticated callers before reading marketing recipients", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "marketing_recipients" }),
    });

    expect(response.status).toBe(401);
  });

  it("rejects non-admin callers before returning recipients", async () => {
    mocks.callerId = PROFILE_IDS.therapistA;
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer therapist-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "marketing_recipients" }),
    });

    expect(response.status).toBe(403);
  });

  it("allows admins to read campaign summaries without recipient details", async () => {
    campaignHistoryRows.push({
      campaign_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      admin_id: PROFILE_IDS.admin,
      subject: "עדכון ל-a@clinic.org",
      status: "partial",
      recipient_count: 12,
      sent_count: 9,
      skipped_count: 1,
      failed_count: 2,
      failure_codes: { provider_unavailable: 1, rate_limited: 1 },
      created_at: "2026-11-20T10:00:00.000Z",
      updated_at: "2026-11-20T10:02:00.000Z",
      recipient_email: "private@clinic.org",
      recipient_id: PROFILE_IDS.therapistA,
    });
    mocks.campaignFailureGroups.push(
      {
        campaign_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        failure_code: "provider_unavailable",
        failure_count: 1,
      },
      {
        campaign_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        failure_code: "rate_limited",
        failure_count: 1,
      },
    );
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "campaign_history" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(json.campaigns).toEqual([
      {
        subject: "עדכון ל-[כתובת הוסרה]",
        status: "partial",
        recipient_count: 12,
        sent_count: 9,
        skipped_count: 1,
        failed_count: 2,
        failure_codes: { provider_unavailable: 1, rate_limited: 1 },
        scheduled_at: null,
        created_at: "2026-11-20T10:00:00.000Z",
        updated_at: "2026-11-20T10:02:00.000Z",
      },
    ]);
    expect(JSON.stringify(json)).not.toContain("private@clinic.org");
    expect(JSON.stringify(json)).not.toContain(PROFILE_IDS.therapistA);
    expect(JSON.stringify(json)).not.toContain("campaign_id");
    expect(mocks.campaignFailureAggregationCalls).toEqual([
      ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
    ]);
  });

  it("rejects non-admin callers before reading campaign history", async () => {
    mocks.callerId = PROFILE_IDS.therapistA;
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer therapist-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "campaign_history" }),
    });

    expect(response.status).toBe(403);
    expect(campaignHistoryRows).toHaveLength(0);
    expect(mocks.campaignFailureAggregationCalls).toHaveLength(0);
  });

  it("stores and lists admin-owned campaign drafts without exposing recipient data", async () => {
    const route = await startRoute();
    server = route.server;
    const headers = {
      Authorization: "Bearer admin-token",
      "Content-Type": "application/json",
    };
    const createResponse = await fetch(route.url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        action: "create_draft",
        subject: "עדכון STEPUP",
        body: "שלום רב,\n\nעדכון חדש במערכת STEPUP.",
      }),
    });
    const created = await createResponse.json();
    expect(createResponse.status).toBe(201);
    expect(created.draft).toMatchObject({
      subject: "עדכון STEPUP",
      status: "draft",
    });
    expect(created.draft).not.toHaveProperty("admin_id");

    emailDraftRows.push({
      id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      admin_id: PROFILE_IDS.therapistA,
      subject: "טיוטה פרטית",
      body: "לא להציג",
      status: "draft",
      campaign_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    const listResponse = await fetch(route.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "drafts" }),
    });
    const listed = await listResponse.json();
    expect(listResponse.status).toBe(200);
    expect(listed.drafts).toHaveLength(1);
    expect(listed.drafts[0].id).toBe(created.draft.id);
    expect(JSON.stringify(listed)).not.toContain("@clinic.org");
    expect(JSON.stringify(listed)).not.toContain(PROFILE_IDS.therapistA);
  });

  it("prepares one editable launch announcement draft without sending", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "feature_announcement_draft" }),
    });
    const json = await response.json();

    expect(response.status).toBe(201);
    expect(json.draft.subject).toContain("STEPUP");
    expect(json.draft.body).toContain("תוכנית עבודה שנתית מותאמת אישית");
    expect(json.draft.body).toContain("STEPUP");
    expect(json.draft.body).not.toContain("<html");
    expect(emailDraftRows).toHaveLength(1);
    expect(mocks.providerRequests).toHaveLength(0);
  });

  it("refuses to schedule a campaign from Preview or a test environment", async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    const route = await startRoute();
    server = route.server;

    try {
      const response = await fetch(route.url, {
        method: "POST",
        headers: {
          Authorization: "Bearer admin-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "schedule_draft" }),
      });
      const json = await response.json();

      expect(response.status).toBe(503);
      expect(json.code).toBe("scheduled_campaign_production_only");
      expect(mocks.providerRequests).toHaveLength(0);
    } finally {
      if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it("queues a confirmed scheduled campaign and permits cancellation before sending", async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    const route = await startRoute();
    server = route.server;

    try {
      const headers = {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      };
      const draftResponse = await fetch(route.url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "create_draft",
          subject: "עדכון STEPUP",
          body: "שלום רב,\n\nעדכון חדש בעברית במערכת STEPUP.",
        }),
      });
      const createdDraft = await draftResponse.json();
      expect(draftResponse.status).toBe(201);
      const campaignId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
      const scheduledAt = new Date(Date.now() + 20 * 60_000).toISOString();
      const scheduleResponse = await fetch(route.url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "schedule_draft",
          draft_id: createdDraft.draft.id,
          campaign_id: campaignId,
          scheduled_at: scheduledAt,
          marketing_confirmed: true,
          recipient_ids: [PROFILE_IDS.therapistA],
        }),
      });
      const scheduled = await scheduleResponse.json();
      expect(scheduleResponse.status).toBe(200);
      expect(scheduled).toMatchObject({
        success: true,
        campaign_id: campaignId,
        recipient_count: 1,
      });
      expect(emailDraftRows[0].campaign_id).toBe(campaignId);
      expect(mocks.providerRequests).toHaveLength(0);
      expect(mocks.unsubscribeTokenRows).toHaveLength(0);

      const cancelResponse = await fetch(route.url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "cancel_scheduled_campaign",
          campaign_id: campaignId,
        }),
      });
      expect(cancelResponse.status).toBe(200);
      expect(await cancelResponse.json()).toMatchObject({ success: true });
      expect(campaignStates.get(campaignId)?.status).toBe("cancelled");
      expect(emailDraftRows[0].campaign_id).toBeNull();
      expect(mocks.providerRequests).toHaveLength(0);
    } finally {
      if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it("lists only the admin's sent drafts and copies a selected message into a new draft", async () => {
    const sentDraftId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    emailDraftRows.push(
      {
        id: sentDraftId,
        admin_id: PROFILE_IDS.admin,
        subject: "עדכון שנשלח ב-STEPUP",
        body: "שלום רב,\n\nעדכון שנשלח בעבר ב-STEPUP.",
        status: "sent",
        created_via: "admin_ui",
        campaign_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        created_at: "2026-11-21T20:00:00.000Z",
        updated_at: "2026-11-21T20:30:45.662Z",
      },
      {
        id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
        admin_id: PROFILE_IDS.therapistA,
        subject: "הודעה של משתמש אחר",
        body: "אין להחזיר",
        status: "sent",
        created_via: "admin_ui",
        campaign_id: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    );
    const route = await startRoute();
    server = route.server;
    const headers = {
      Authorization: "Bearer admin-token",
      "Content-Type": "application/json",
    };

    const listResponse = await fetch(route.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "sent_drafts" }),
    });
    const listed = await listResponse.json();
    expect(listResponse.status).toBe(200);
    expect(listed.sent_drafts).toHaveLength(1);
    expect(listed.sent_drafts[0]).toMatchObject({
      id: sentDraftId,
      status: "sent",
      subject: "עדכון שנשלח ב-STEPUP",
    });
    expect(listed.sent_drafts[0]).not.toHaveProperty("body");
    expect(JSON.stringify(listed)).not.toContain("הודעה של משתמש אחר");

    const reuseResponse = await fetch(route.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "reuse_sent_draft", draft_id: sentDraftId }),
    });
    const reused = await reuseResponse.json();
    expect(reuseResponse.status).toBe(201);
    expect(reused.draft).toMatchObject({
      subject: "עדכון שנשלח ב-STEPUP",
      body: "שלום רב,\n\nעדכון שנשלח בעבר ב-STEPUP.",
      status: "draft",
      campaign_id: null,
    });
    expect(reused.draft).not.toHaveProperty("admin_id");
    expect(emailDraftRows.find((row) => row.id === sentDraftId)?.status).toBe("sent");
    expect(emailDraftRows.find((row) => row.id === reused.draft.id)?.status).toBe("draft");
    expect(mocks.providerRequests).toHaveLength(0);
  });

  it("restores only the locked recipient count for a draft campaign", async () => {
    const campaignId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    emailDraftRows.push({
      id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      admin_id: PROFILE_IDS.admin,
      subject: "עדכון STEPUP",
      body: "שלום רב,\n\nעדכון חדש במערכת STEPUP.",
      status: "draft",
      campaign_id: campaignId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    campaignHistoryRows.push({
      campaign_id: campaignId,
      admin_id: PROFILE_IDS.admin,
      recipient_count: 2,
      status: "processing",
    });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "drafts" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.drafts[0].selected_recipient_count).toBe(2);
    expect(JSON.stringify(json)).not.toContain("@");
    expect(JSON.stringify(json)).not.toContain(PROFILE_IDS.therapistA);
  });

  it("accepts valid Hebrew RTL copy with Hebrew quotes, bullets, the app URL and uppercase brand", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "create_draft",
        subject: "עדכונים חדשים ב-STEPUP",
        body: [
          "שלום רב,",
          "",
          "״עדכונים חדשים ב-STEPUP״",
          "• יכולות חדשות זמינות.",
          "כניסה למערכת: https://stepupapp.co",
        ].join("\n"),
      }),
    });

    expect(response.status).toBe(201);
    expect((await response.json()).draft.body).toContain("https://stepupapp.co");
  });

  it("rejects lowercase or mixed-case STEPUP brand spelling in campaign copy", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "create_draft",
        subject: "עדכון חדש ב-STEPUP",
        body: "שלום רב,\n\nמידע על StepUp זמין ב-https://stepupapp.co.",
      }),
    });

    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("STEPUP");
  });

  it("rejects non-admin draft access before reading private draft records", async () => {
    emailDraftRows.push({
      id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      admin_id: PROFILE_IDS.admin,
      subject: "עדכון STEPUP",
      body: "שלום רב,\n\nתוכן STEPUP.",
      status: "draft",
    });
    mocks.callerId = PROFILE_IDS.therapistA;
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer therapist-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "drafts" }),
    });

    expect(response.status).toBe(403);
    expect(emailDraftRows).toHaveLength(1);
  });

  it("updates and archives only the current administrator's pending draft", async () => {
    const route = await startRoute();
    server = route.server;
    const id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    emailDraftRows.push({
      id,
      admin_id: PROFILE_IDS.admin,
      subject: "עדכון ישן STEPUP",
      body: "שלום רב,\n\nתוכן ישן ב-STEPUP.",
      status: "draft",
      campaign_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    const headers = {
      Authorization: "Bearer admin-token",
      "Content-Type": "application/json",
    };
    const updateResponse = await fetch(route.url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        action: "update_draft",
        draft_id: id,
        subject: "עדכון חדש STEPUP",
        body: "שלום רב,\n\nתוכן חדש ב-STEPUP.",
      }),
    });
    const updated = await updateResponse.json();
    expect(updateResponse.status).toBe(200);
    expect(updated.draft.subject).toBe("עדכון חדש STEPUP");

    const archiveResponse = await fetch(route.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "archive_draft", draft_id: id }),
    });
    expect(archiveResponse.status).toBe(200);
    expect(emailDraftRows[0].status).toBe("archived");
  });

  it("returns only aggregate consent, verification, duplicate and exclusion counts", async () => {
    const route = await startRoute();
    server = route.server;
    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "marketing_summary" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      eligible_count: 1,
      eligible_total_count: 1,
      not_sent: {
        no_consent: 1,
        opted_out: 1,
        unverified: 2,
        duplicate: 2,
        invalid_address: 3,
        over_limit: 0,
      },
    });
    expect(JSON.stringify(json)).not.toContain("@");
    expect(JSON.stringify(json)).not.toContain(PROFILE_IDS.therapistA);
  });

  it("creates one reusable PWA invitation draft and hides its internal marker", async () => {
    const route = await startRoute();
    server = route.server;

    const request = () =>
      fetch(route.url, {
        method: "POST",
        headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "pwa_install_invite_draft" }),
      });
    const firstResponse = await request();
    const firstJson = await firstResponse.json();
    const secondResponse = await request();
    const secondJson = await secondResponse.json();

    expect(firstResponse.status).toBe(201);
    expect(firstJson.draft).toMatchObject({
      subject: PWA_INSTALL_INVITE_SUBJECT,
      body: buildPwaInstallInviteEmail().text,
      template_key: PWA_INSTALL_INVITE_TEMPLATE_KEY,
    });
    expect(emailDraftRows).toHaveLength(1);
    expect(emailDraftRows[0].body).toBe(createPwaInstallInviteDraftBody());
    expect(secondResponse.status).toBe(200);
    expect(secondJson.draft.id).toBe(firstJson.draft.id);
  });

  it("previews the PWA invitation inside the admin campaign flow with the unsubscribe placeholder", async () => {
    const route = await startRoute();
    server = route.server;
    const invite = buildPwaInstallInviteEmail();

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "preview_draft",
        email_template: PWA_INSTALL_INVITE_TEMPLATE_KEY,
        subject: invite.subject,
        content: invite.text,
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.html).toContain('href="https://stepupapp.co/install"');
    expect(json.html).toContain("token=preview");
    expect(json.html).toContain("להסרה מרשימת העדכונים");
  });

  it("keeps edited PWA drafts editable and previews their saved content", async () => {
    const draftId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    emailDraftRows.push({
      id: draftId,
      admin_id: PROFILE_IDS.admin,
      subject: PWA_INSTALL_INVITE_SUBJECT,
      body: createPwaInstallInviteDraftBody(),
      status: "draft",
      campaign_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    const route = await startRoute();
    server = route.server;

    const subject = "הזמנת התקנה ל-STEPUP";
    const content = "שלום רב,\n\nהוסיפו את STEPUP למסך הבית: https://stepupapp.co/install";
    const updateResponse = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_draft",
        draft_id: draftId,
        subject,
        body: content,
      }),
    });
    const updated = await updateResponse.json();

    expect(updateResponse.status).toBe(200);
    expect(updated.draft).toMatchObject({
      id: draftId,
      subject,
      body: content,
      template_key: PWA_INSTALL_INVITE_TEMPLATE_KEY,
    });
    expect(emailDraftRows[0].body).toContain("[[STEPUP_PWA_INSTALL_INVITE_V1]]\n");
    expect(emailDraftRows[0].body).toContain(content);
    expect(JSON.stringify(updated)).not.toContain("[[STEPUP_PWA_INSTALL_INVITE_V1]]");

    const previewResponse = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "preview_draft",
        email_template: PWA_INSTALL_INVITE_TEMPLATE_KEY,
        subject,
        content,
      }),
    });
    const preview = await previewResponse.json();

    expect(previewResponse.status).toBe(200);
    expect(preview.html).toContain("הוסיפו את STEPUP למסך הבית");
    expect(preview.html).toContain("token=preview");
  });

  it("returns only consent-eligible identities to an authenticated admin for manual selection", async () => {
    const route = await startRoute();
    server = route.server;
    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "marketing_recipients" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(json.recipients).toEqual([
      {
        id: PROFILE_IDS.therapistB,
        full_name: "מטפל ב",
        email: "b@clinic.org",
      },
    ]);
    expect(JSON.stringify(json)).not.toContain("a@clinic.org");
    expect(JSON.stringify(json)).not.toContain("out@clinic.org");
  });

  it("sends a selected draft only to the current consent-eligible audience and marks it sent", async () => {
    const draftId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const campaignId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    emailDraftRows.push({
      id: draftId,
      admin_id: PROFILE_IDS.admin,
      subject: "עדכון STEPUP",
      body: "שלום רב,\n\nעדכון חדש במערכת STEPUP.",
      status: "draft",
      campaign_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    process.env.MAIL_FROM = "STEPUP <no-reply@example.com>";
    process.env.EMAIL_DELIVERY_DISABLED = "0";
    mocks.providerResponses.push({ ok: true, status: 200 });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_draft",
        draft_id: draftId,
        campaign_id: campaignId,
        recipient_ids: [PROFILE_IDS.therapistB],
        marketing_confirmed: true,
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      success: true,
      sent: 1,
      skipped: 0,
      failed: 0,
      draft_marked_sent: true,
      results: [],
    });
    expect(emailDraftRows[0].status).toBe("sent");
    expect(emailDraftRows[0].campaign_id).toBe(campaignId);
    expect(mocks.providerRequests).toHaveLength(1);
    expect(mocks.providerRequests[0].to).toEqual(["b@clinic.org"]);
    expect(JSON.stringify(json)).not.toContain("@clinic.org");
  });

  it("sends the PWA template through the consent-gated campaign path with personalized unsubscribe", async () => {
    const draftId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const campaignId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    emailDraftRows.push({
      id: draftId,
      admin_id: PROFILE_IDS.admin,
      subject: PWA_INSTALL_INVITE_SUBJECT,
      body: createPwaInstallInviteDraftBody(),
      status: "draft",
      campaign_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    process.env.MAIL_FROM = "STEPUP <no-reply@example.com>";
    process.env.EMAIL_DELIVERY_DISABLED = "0";
    mocks.providerResponses.push({ ok: true, status: 200 });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_draft",
        draft_id: draftId,
        campaign_id: campaignId,
        recipient_ids: [PROFILE_IDS.therapistB],
        marketing_confirmed: true,
      }),
    });
    const json = await response.json();
    const sentEmail = mocks.providerRequests[0];
    const sentHtml = String(sentEmail.html);
    const sentText = String(sentEmail.text);

    expect(response.status).toBe(200);
    expect(json).toMatchObject({ sent: 1, skipped: 0, failed: 0 });
    expect(mocks.providerRequests).toHaveLength(1);
    expect(sentEmail.to).toEqual(["b@clinic.org"]);
    expect(sentEmail.subject).toBe(PWA_INSTALL_INVITE_SUBJECT);
    expect(sentHtml).toContain('href="https://stepupapp.co/install"');
    expect(sentHtml).toContain("להסרה מרשימת העדכונים");
    expect(sentHtml).toContain("token=");
    expect(sentText).toContain("View More");
    expect(sentText).toContain("להסרה מרשימת העדכונים");
    expect(sentHtml).not.toContain("[[STEPUP_PWA_INSTALL_INVITE_V1]]");
    expect(sentEmail.headers).toMatchObject({
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(mocks.providerHeaders[0]["Idempotency-Key"]).toBe(
      `admin-email/${campaignId}/${createHash("sha256").update(PROFILE_IDS.therapistB).digest("hex")}`,
    );
  });

  it("skips PWA invitation emails for recipients with install telemetry", async () => {
    const draftId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const campaignId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const recipientProfile = profiles.find(
      (profile) => profile.id === PROFILE_IDS.therapistB,
    );
    if (!recipientProfile) throw new Error("test recipient fixture missing");
    recipientProfile.pwa_last_standalone_at = "2026-12-01T00:00:00.000Z";
    emailDraftRows.push({
      id: draftId,
      admin_id: PROFILE_IDS.admin,
      subject: PWA_INSTALL_INVITE_SUBJECT,
      body: createPwaInstallInviteDraftBody(),
      status: "draft",
      campaign_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    process.env.MAIL_FROM = "STEPUP <no-reply@example.com>";
    process.env.EMAIL_DELIVERY_DISABLED = "0";
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_draft",
        draft_id: draftId,
        campaign_id: campaignId,
        recipient_ids: [PROFILE_IDS.therapistB],
        marketing_confirmed: true,
      }),
    });
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result).toMatchObject({ sent: 0, skipped: 1, failed: 0 });
    expect(mocks.providerRequests).toHaveLength(0);
  });

  it("sends edited PWA template content through the standard consent-gated campaign renderer", async () => {
    const draftId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const campaignId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const subject = "הזמנת התקנה ל-STEPUP";
    const content = "שלום רב,\n\nהוסיפו את STEPUP למסך הבית: https://stepupapp.co/install";
    emailDraftRows.push({
      id: draftId,
      admin_id: PROFILE_IDS.admin,
      subject: PWA_INSTALL_INVITE_SUBJECT,
      body: createPwaInstallInviteDraftBody(),
      status: "draft",
      campaign_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    process.env.MAIL_FROM = "STEPUP <no-reply@example.com>";
    process.env.EMAIL_DELIVERY_DISABLED = "0";
    mocks.providerResponses.push({ ok: true, status: 200 });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_draft",
        draft_id: draftId,
        campaign_id: campaignId,
        recipient_ids: [PROFILE_IDS.therapistB],
        marketing_confirmed: true,
        subject,
        content,
      }),
    });
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result).toMatchObject({ sent: 1, skipped: 0, failed: 0 });
    expect(mocks.providerRequests).toHaveLength(1);
    expect(mocks.providerRequests[0].to).toEqual(["b@clinic.org"]);
    expect(mocks.providerRequests[0].subject).toBe(subject);
    expect(mocks.providerRequests[0].text).toContain(content);
    expect(mocks.providerRequests[0].text).toContain("להסרה מרשימת העדכונים");
    expect(mocks.providerRequests[0].html).toContain("הוסיפו את STEPUP למסך הבית");
  });

  it("sends only to the exact manually selected consent-eligible recipient", async () => {
    profiles.push({
      id: PROFILE_IDS.selectionExtra,
      full_name: "נמען נוסף",
      email: "extra@clinic.org",
      profession: "קלינאות תקשורת",
      is_admin: false,
    });
    authUsers.push({
      id: PROFILE_IDS.selectionExtra,
      email: "extra@clinic.org",
      email_confirmed_at: "2026-01-01T00:00:00Z",
      confirmed_at: "2026-01-01T00:00:00Z",
      banned_until: null,
      deleted_at: null,
    });
    subscribedProfileIds.add(PROFILE_IDS.selectionExtra);

    const draftId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const campaignId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    emailDraftRows.push({
      id: draftId,
      admin_id: PROFILE_IDS.admin,
      subject: "עדכון STEPUP",
      body: "שלום רב,\n\nעדכון חדש במערכת STEPUP.",
      status: "draft",
      campaign_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    process.env.MAIL_FROM = "STEPUP <no-reply@example.com>";
    process.env.EMAIL_DELIVERY_DISABLED = "0";
    mocks.providerResponses.push({ ok: true, status: 200 });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_draft",
        draft_id: draftId,
        campaign_id: campaignId,
        recipient_ids: [PROFILE_IDS.selectionExtra],
        marketing_confirmed: true,
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      success: true,
      sent: 1,
      skipped: 0,
      failed: 0,
      draft_marked_sent: true,
    });
    expect(mocks.providerRequests).toHaveLength(1);
    expect(mocks.providerRequests[0].to).toEqual(["extra@clinic.org"]);
    expect(campaignHistoryRows[0].recipient_count).toBe(1);
    expect(JSON.stringify(json)).not.toContain("@");
    expect(JSON.stringify(json)).not.toContain(PROFILE_IDS.selectionExtra);
  });

  it("rejects quantity-only sends without an explicit recipient selection", async () => {
    const draftId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    emailDraftRows.push({
      id: draftId,
      admin_id: PROFILE_IDS.admin,
      subject: "עדכון STEPUP",
      body: "שלום רב,\n\nעדכון חדש במערכת STEPUP.",
      status: "draft",
      campaign_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_draft",
        draft_id: draftId,
        campaign_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        recipient_limit: 1,
        marketing_confirmed: true,
      }),
    });

    expect(response.status).toBe(400);
    expect(mocks.providerRequests).toHaveLength(0);
  });

  it("does not allow changing selected identities after a campaign attempt begins", async () => {
    const draftId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const campaignId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    emailDraftRows.push({
      id: draftId,
      admin_id: PROFILE_IDS.admin,
      subject: "עדכון STEPUP",
      body: "שלום רב,\n\nעדכון חדש במערכת STEPUP.",
      status: "draft",
      campaign_id: campaignId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    profiles.push({
      id: PROFILE_IDS.selectionExtra,
      full_name: "נמען נוסף",
      email: "extra@clinic.org",
      profession: "קלינאות תקשורת",
      is_admin: false,
    });
    authUsers.push({
      id: PROFILE_IDS.selectionExtra,
      email: "extra@clinic.org",
      email_confirmed_at: "2026-01-01T00:00:00Z",
      confirmed_at: "2026-01-01T00:00:00Z",
      banned_until: null,
      deleted_at: null,
    });
    subscribedProfileIds.add(PROFILE_IDS.selectionExtra);
    campaignStates.set(campaignId, {
      adminId: PROFILE_IDS.admin,
      payloadHash: "previous-selection-hash",
      recipientCount: 1,
      status: "processing",
      createdAt: Date.now(),
    });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_draft",
        draft_id: draftId,
        campaign_id: campaignId,
        recipient_ids: [PROFILE_IDS.selectionExtra],
        marketing_confirmed: true,
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(409);
    expect(json.code).toBe("campaign_conflict");
    expect(mocks.providerRequests).toHaveLength(0);
  });

  it("keeps a partially failed draft locked to the same campaign until retry succeeds", async () => {
    const draftId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const campaignId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    emailDraftRows.push({
      id: draftId,
      admin_id: PROFILE_IDS.admin,
      subject: "עדכון STEPUP",
      body: "שלום רב,\n\nעדכון חדש במערכת STEPUP.",
      status: "draft",
      campaign_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    process.env.MAIL_FROM = "STEPUP <no-reply@example.com>";
    process.env.EMAIL_DELIVERY_DISABLED = "0";
    mocks.providerResponses.push(
      { ok: false, status: 429, json: async () => ({ name: "rate_limit_exceeded" }) },
      { ok: true, status: 200 },
    );
    const route = await startRoute();
    server = route.server;
    const request = () =>
      fetch(route.url, {
        method: "POST",
        headers: {
          Authorization: "Bearer admin-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "send_draft",
          draft_id: draftId,
          campaign_id: campaignId,
          recipient_ids: [PROFILE_IDS.therapistB],
          marketing_confirmed: true,
        }),
      });

    const firstResponse = await request();
    const first = await firstResponse.json();
    expect(firstResponse.status).toBe(200);
    expect(first).toMatchObject({
      sent: 0,
      skipped: 0,
      failed: 1,
      processing: false,
      draft_marked_sent: false,
    });
    expect(emailDraftRows[0]).toMatchObject({
      status: "draft",
      campaign_id: campaignId,
    });

    const retryResponse = await request();
    const retry = await retryResponse.json();
    expect(retryResponse.status).toBe(200);
    expect(retry).toMatchObject({
      sent: 1,
      skipped: 0,
      failed: 0,
      draft_marked_sent: true,
    });
    expect(emailDraftRows[0].status).toBe("sent");
    expect(mocks.providerAcceptedMessages).toHaveLength(1);
    expect(mocks.providerAcceptedMessages[0]?.idempotencyKey).toMatch(
      new RegExp(`^admin-email/${campaignId}/[a-f0-9]{64}$`),
    );
  });

  it("releases a completed draft for editing when no message was sent", async () => {
    const draftId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const campaignId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    emailDraftRows.push({
      id: draftId,
      admin_id: PROFILE_IDS.admin,
      subject: "עדכון STEPUP",
      body: "שלום רב,\n\nעדכון חדש במערכת STEPUP.",
      status: "draft",
      campaign_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    process.env.MAIL_FROM = "STEPUP <no-reply@example.com>";
    process.env.EMAIL_DELIVERY_DISABLED = "0";
    unsubscribeAfterCampaignClaim.add(PROFILE_IDS.therapistA);
    unsubscribeAfterCampaignClaim.add(PROFILE_IDS.therapistB);
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "send_draft",
        draft_id: draftId,
        campaign_id: campaignId,
        recipient_ids: [PROFILE_IDS.therapistB],
        marketing_confirmed: true,
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({
      sent: 0,
      skipped: 1,
      failed: 0,
      draft_marked_sent: false,
      draft_released_for_edit: true,
    });
    expect(emailDraftRows[0]).toMatchObject({
      status: "draft",
      campaign_id: null,
    });
    expect(mocks.providerRequests).toHaveLength(0);
  });

  it("rejects non-admin callers before generating an AI draft", async () => {
    mocks.callerId = PROFILE_IDS.therapistA;
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer therapist-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "draft", prompt: "כתבו עדכון קצר" }),
    });

    expect(response.status).toBe(403);
    expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
  });

  it("rejects non-admin callers before reading or writing templates", async () => {
    mocks.callerId = PROFILE_IDS.therapistA;
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer therapist-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_template",
        name: "עדכון",
        subject: "נושא",
        content: "תוכן",
      }),
    });

    expect(response.status).toBe(403);
    expect(emailTemplates).toHaveLength(0);
  });

  it("lets an administrator create, list, update, and delete only their templates", async () => {
    const route = await startRoute();
    server = route.server;

    const createResponse = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_template",
        name: "עדכון שבועי",
        subject: "עדכון חשוב",
        content: "שלום,\nזהו עדכון.",
      }),
    });
    const created = await createResponse.json();
    expect(createResponse.status).toBe(201);
    expect(created.template).toMatchObject({
      admin_id: PROFILE_IDS.admin,
      name: "עדכון שבועי",
      subject: "עדכון חשוב",
      content: "שלום,\nזהו עדכון.",
    });

    emailTemplates.push({
      id: "other-admin-template",
      admin_id: PROFILE_IDS.therapistA,
      name: "תבנית של מנהל אחר",
      subject: "לא להציג",
      content: "לא להציג",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const listResponse = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "list_templates" }),
    });
    const listed = await listResponse.json();
    expect(listResponse.status).toBe(200);
    expect(listed.templates).toHaveLength(1);
    expect(listed.templates[0]).toMatchObject({ name: "עדכון שבועי" });

    const id = created.template.id as string;
    const updateResponse = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_template",
        id,
        name: "עדכון שבועי מעודכן",
        subject: "נושא חדש",
        content: "תוכן חדש",
      }),
    });
    const updated = await updateResponse.json();
    expect(updateResponse.status).toBe(200);
    expect(updated.template).toMatchObject({
      id,
      name: "עדכון שבועי מעודכן",
      subject: "נושא חדש",
      content: "תוכן חדש",
    });

    const deleteResponse = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_template", id }),
    });
    expect(deleteResponse.status).toBe(200);
    expect(emailTemplates).toEqual([
      expect.objectContaining({ id: "other-admin-template" }),
    ]);
  });

  it("generates a bounded editable draft without sending email", async () => {
    mocks.callOpenAIWithRetry.mockResolvedValue({
      subject: "עדכון חשוב למטפלים",
      body: "שלום,\nזהו גוף ההודעה שה-AI הציע.",
    });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "draft",
        prompt: "נסחו הודעה קצרה בעברית על עדכון חשוב למטפלים",
        language: "hebrew",
        tone: "professional",
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      draft: {
        subject: "עדכון חשוב למטפלים",
        body: "שלום,\nזהו גוף ההודעה שה-AI הציע.",
      },
    });
    expect(mocks.callOpenAIWithRetry).toHaveBeenCalledWith(
      expect.stringContaining("plain-text email draft"),
      expect.stringContaining("Requested language: hebrew"),
      { model: "gpt-6-luna", temperature: 0.4, maxTokens: 4_000 },
      "admin_email_draft",
      {},
      expect.objectContaining({
        maxAttempts: 2,
        overallTimeoutMs: 45_000,
        usageContext: { taskType: "admin_email_draft" },
      }),
    );
    expect(mocks.providerRequests).toHaveLength(0);
  });

  it("passes the selected language and tone into the AI draft instructions", async () => {
    mocks.callOpenAIWithRetry.mockResolvedValue({
      subject: "Friendly update",
      body: "Hi therapists,\nHere is a short update.",
    });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "draft",
        prompt: "Write an update about next week's meeting",
        language: "english",
        tone: "friendly",
      }),
    });

    expect(response.status).toBe(200);
    expect(mocks.callOpenAIWithRetry).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining("Requested language: english"),
      expect.any(Object),
      "admin_email_draft",
      {},
      expect.any(Object),
    );
    expect(mocks.callOpenAIWithRetry.mock.calls[0][1]).toContain(
      "Requested tone: friendly",
    );
  });

  it("defaults omitted draft options to Hebrew and professional", async () => {
    mocks.callOpenAIWithRetry.mockResolvedValue({
      subject: "עדכון",
      body: "שלום, זהו עדכון.",
    });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "draft", prompt: "נסחו עדכון קצר" }),
    });

    expect(response.status).toBe(200);
    const draftPrompt = mocks.callOpenAIWithRetry.mock.calls[0][1] as string;
    expect(draftPrompt).toContain("Requested language: hebrew");
    expect(draftPrompt).toContain("Requested tone: professional");
  });

  it("rejects unsupported draft options before calling the provider", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "draft",
        prompt: "נסחו עדכון",
        language: "french",
      }),
    });

    expect(response.status).toBe(400);
    expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
  });

  it("rejects empty or oversized AI writing requests before calling the provider", async () => {
    const route = await startRoute();
    server = route.server;

    const emptyResponse = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "draft", prompt: "   " }),
    });
    expect(emptyResponse.status).toBe(400);

    const oversizedResponse = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "draft", prompt: "א".repeat(4_001) }),
    });
    expect(oversizedResponse.status).toBe(400);
    expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
  });

  it("returns a clear error for malformed AI drafts", async () => {
    mocks.callOpenAIWithRetry.mockResolvedValue({
      subject: "נושא בלבד",
      body: "",
    });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "draft", prompt: "נסחו הודעה" }),
    });
    const json = await response.json();

    expect(response.status).toBe(502);
    expect(json.error).toContain("טיוטה שאינה תקינה");
  });

  it("does not expose individual recipient details", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "recipients" }),
    });
    const json = await response.json();

    expect(response.status).toBe(410);
    expect(json.code).toBe("recipient_details_unavailable");
    expect(JSON.stringify(json)).not.toContain("@clinic.org");
  });

  it("counts only valid consent records without exposing recipient details", async () => {
    invalidConsentProfileIds.add(PROFILE_IDS.therapistA);
    invalidConsentProfileIds.add(PROFILE_IDS.duplicateEmail);
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "marketing_summary" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.eligible_count).toBe(1);
    expect(JSON.stringify(json)).not.toContain("@clinic.org");
  });

  it("renders the exact campaign template and returns the currently eligible recipient count", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "preview",
        recipient_ids: [PROFILE_IDS.therapistA],
        subject: "עדכון קמפיין",
        content: "שלום,\n\n1. סעיף ראשון\n\n• נקודה חשובה",
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.eligible_count).toBe(1);
    expect(json.html).toContain('<html lang="he" dir="rtl">');
    expect(json.html).toContain('<a href="https://stepupapp.co"');
    expectOneStepUpLogo(json.html);
    expect(json.html).toContain("STEPUP");
    expect(json.html).toContain("StepUp");
    expect(json.html).toContain('dir="rtl" lang="he" style="margin:0 0 14px;text-align:right;direction:rtl;');
    expect(json.html).toContain('<bdi dir="ltr" style="unicode-bidi:isolate;">1.</bdi>');
    expect(json.html).toContain('overflow-wrap:break-word;">כלים שעוזרים להתקדם</div>');
    expect(json.html).toContain(">STEPUP</div>");
    expect(json.html).toContain(
      "<p style=\"margin:0;\">מערכת מקצועית לתכנון, תיעוד ומעקב בעבודה הטיפולית והחינוכית.</p>",
    );
    expect(json.html).not.toContain(">כניסה ל-StepUp<");
    expect(json.html).toContain(
      'href="https://stepupapp.co/email-unsubscribe#token=preview"',
    );
    expect(json.html).toContain("אפשר להסיר את ההרשמה בכל עת, ללא צורך בהתחברות");
    expect(json.html).toContain('min-height:48px');
    expect(json.html).toContain(
      'href="https://wa.me/972549397798?text=%D7%A9%D7%9C%D7%95%D7%9D%2C%20%D7%90%D7%A9%D7%9E%D7%97%20%D7%9C%D7%A7%D7%91%D7%9C%20%D7%9E%D7%99%D7%93%D7%A2%20%D7%A0%D7%95%D7%A1%D7%A3%20%D7%A2%D7%9C%20STEPUP"',
    );
    expect(json.html).toContain("עדכון קמפיין");
    expect(json.html).toContain("נקודה חשובה");
  });

  it("refuses a campaign preview if a selected recipient is no longer opted in", async () => {
    subscribedProfileIds.delete(PROFILE_IDS.therapistA);
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "preview",
        recipient_ids: [PROFILE_IDS.therapistA],
        subject: "עדכון קמפיין",
        content: "תוכן",
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(409);
    expect(json.error).toContain("אינם פעילים");
  });

  it("sends a single branded test message only to the verified admin account", async () => {
    emailDraftRows.push({
      id: "draft-for-test",
      admin_id: PROFILE_IDS.admin,
      subject: "עדכון לבדיקה",
      body: "נוסח הבדיקה",
      status: "draft",
      campaign_id: null,
    });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_test",
        subject: "עדכון לבדיקה",
        content: "נוסח הבדיקה",
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true });
    expect(mocks.providerRequests).toHaveLength(1);
    expect(mocks.providerRequests[0]).toMatchObject({
      to: ["admin@clinic.org"],
      subject: "[בדיקה] עדכון לבדיקה",
      text: expect.stringContaining("נוסח הבדיקה"),
      html: expect.stringContaining("הודעת בדיקה"),
    });
    const testEmailPayload = mocks.providerRequests[0];
    const testHtml = String(testEmailPayload.html);
    const unsubscribeMatch = /\/email-unsubscribe#token=([A-Za-z0-9_-]+)/.exec(testHtml);
    expect(unsubscribeMatch?.[1]).toBeTruthy();
    expect(testHtml).toContain("אפשר להסיר את ההרשמה בכל עת, ללא צורך בהתחברות");
    expect(testHtml).toContain("להסרה מרשימת העדכונים");
    expect(testHtml).toContain('min-height:48px');
    expect(mocks.unsubscribeTokenRows).toHaveLength(1);
    expect(mocks.unsubscribeTokenRows[0]).toMatchObject({
      user_id: PROFILE_IDS.admin,
      token_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(testEmailPayload.headers).toEqual({
      "List-Unsubscribe": `<https://stepupapp.co/api/email-marketing-unsubscribe?token=${unsubscribeMatch?.[1]}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expectOneStepUpLogo(String(mocks.providerRequests[0].html));
    expect(mocks.auditRows[0].details).toEqual({
      recipient_count: 1,
      sent_count: 1,
      failed_count: 0,
    });
    expect(JSON.stringify(mocks.auditRows)).not.toContain("admin@clinic.org");
    expect(emailDraftRows).toMatchObject([
      { id: "draft-for-test", status: "draft", campaign_id: null },
    ]);
  });

  it("requires explicit administrator confirmation before sending a marketing campaign", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send",
        campaign_type: "marketing",
        campaign_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        recipient_ids: [PROFILE_IDS.therapistA],
        subject: "עדכון חשוב",
        content: "תוכן",
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.code).toBe("marketing_confirmation_required");
    expect(mocks.providerRequests).toHaveLength(0);
  });

  it("does not send campaign duplicates when the same campaign id is retried", async () => {
    const route = await startRoute();
    server = route.server;
    const body = {
      action: "send",
      campaign_type: "marketing",
      campaign_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      marketing_confirmed: true,
      recipient_ids: [PROFILE_IDS.therapistA, PROFILE_IDS.therapistB],
      subject: "עדכון חשוב",
      content: "תוכן הודעת בדיקה",
    };

    const firstResponse = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const first = await firstResponse.json();
    expect(firstResponse.status).toBe(200);
    expect(first).toMatchObject({
      success: true,
      sent: 2,
      failed: 0,
      skipped: 0,
      campaign_id: body.campaign_id,
    });
    expect(mocks.providerRequests).toHaveLength(2);
    expect(campaignHistoryRows).toEqual([
      expect.objectContaining({
        subject: "עדכון חשוב",
        status: "completed",
        recipient_count: 2,
        sent_count: 2,
        skipped_count: 0,
        failed_count: 0,
      }),
    ]);

    const duplicateResponse = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const duplicate = await duplicateResponse.json();
    expect(duplicateResponse.status).toBe(200);
    expect(duplicate.already_processed).toBe(true);
    expect(mocks.providerRequests).toHaveLength(2);
    expect(JSON.stringify(mocks.auditRows)).not.toContain("a@clinic.org");
    expect(JSON.stringify(mocks.auditRows)).not.toContain("b@clinic.org");
    expect(JSON.stringify(mocks.logPayloads)).not.toContain("a@clinic.org");
    expect(JSON.stringify(mocks.logPayloads)).not.toContain("b@clinic.org");
  });

  it("conflicts when a different admin reuses a campaign id with the same payload", async () => {
    const route = await startRoute();
    server = route.server;
    const body = {
      action: "send",
      campaign_type: "marketing",
      campaign_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      marketing_confirmed: true,
      recipient_ids: [PROFILE_IDS.therapistA],
      subject: "עדכון חשוב",
      content: "תוכן הודעת בדיקה",
    };
    const send = () =>
      fetch(route.url, {
        method: "POST",
        headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    const firstResponse = await send();
    expect(firstResponse.status).toBe(200);
    expect(mocks.providerRequests).toHaveLength(1);
    expect(campaignStates.get(body.campaign_id)?.adminId).toBe(PROFILE_IDS.admin);

    mocks.callerId = PROFILE_IDS.secondAdmin;
    const secondResponse = await send();
    const second = await secondResponse.json();

    expect(secondResponse.status).toBe(409);
    expect(second.code).toBe("campaign_conflict");
    expect(mocks.providerRequests).toHaveLength(1);
    expect(campaignStates.get(body.campaign_id)?.adminId).toBe(PROFILE_IDS.admin);

    const historyResponse = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "campaign_history" }),
    });
    const history = await historyResponse.json();

    expect(historyResponse.status).toBe(200);
    expect(history.campaigns).toEqual([]);
    expect(mocks.providerRequests).toHaveLength(1);
  });

  it("rejects changed campaign content or recipients before provider delivery", async () => {
    const route = await startRoute();
    server = route.server;
    const body = {
      action: "send",
      campaign_type: "marketing",
      campaign_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      marketing_confirmed: true,
      recipient_ids: [PROFILE_IDS.therapistA, PROFILE_IDS.therapistB],
      subject: "עדכון חשוב",
      content: "תוכן הודעת בדיקה",
    };
    const send = (requestBody: typeof body) =>
      fetch(route.url, {
        method: "POST",
        headers: {
          Authorization: "Bearer admin-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      });

    const firstResponse = await send(body);
    expect(firstResponse.status).toBe(200);
    expect(mocks.providerAcceptedMessages).toHaveLength(2);

    const changedRequests = [
      { ...body, subject: "נושא שונה" },
      { ...body, content: "תוכן שונה" },
      { ...body, recipient_ids: [PROFILE_IDS.therapistA] },
    ];
    for (const changedBody of changedRequests) {
      const response = await send(changedBody);
      const json = await response.json();

      expect(response.status).toBe(409);
      expect(json.code).toBe("campaign_conflict");
      expect(mocks.providerAcceptedMessages).toHaveLength(2);
      expect(mocks.providerRequests).toHaveLength(2);
    }
  });

  it("keeps one provider idempotency key when retrying a failed recipient", async () => {
    mocks.providerResponses.push(
      { ok: false, status: 429, json: async () => ({ name: "rate_limit_exceeded" }) },
      { ok: true, status: 200 },
    );
    const route = await startRoute();
    server = route.server;
    const body = {
      action: "send",
      campaign_type: "marketing",
      campaign_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      marketing_confirmed: true,
      recipient_ids: [PROFILE_IDS.therapistA],
      subject: "עדכון חשוב",
      content: "תוכן",
    };
    const request = () =>
      fetch(route.url, {
        method: "POST",
        headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    const firstResponse = await request();
    const first = await firstResponse.json();
    expect(firstResponse.status).toBe(200);
    expect(first).toMatchObject({ sent: 0, failed: 1 });
    const retryResponse = await request();
    const retry = await retryResponse.json();
    expect(retryResponse.status).toBe(200);
    expect(retry).toMatchObject({ sent: 1, failed: 0 });
    expect(mocks.providerRequests).toHaveLength(2);
    expect(mocks.providerHeaders[0]["Idempotency-Key"]).toBe(
      mocks.providerHeaders[1]["Idempotency-Key"],
    );
    expect(JSON.stringify(mocks.logPayloads)).not.toContain("a@clinic.org");
    expect(JSON.stringify(mocks.auditRows)).not.toContain("a@clinic.org");
    expect(mocks.auditRows.map((row) => row.details)).toEqual([
      expect.objectContaining({ recipient_count: 1, sent_count: 0, failed_count: 1 }),
      expect.objectContaining({ recipient_count: 1, sent_count: 1, failed_count: 0 }),
    ]);
  });

  it("does not duplicate a provider-accepted message when recovery follows a server crash", async () => {
    mocks.recipientResultPersistenceFailures = 2;
    const route = await startRoute();
    server = route.server;
    const body = {
      action: "send",
      campaign_type: "marketing",
      campaign_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      marketing_confirmed: true,
      recipient_ids: [PROFILE_IDS.therapistA],
      subject: "עדכון חשוב",
      content: "תוכן",
    };
    const request = () =>
      fetch(route.url, {
        method: "POST",
        headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    const firstResponse = await request();
    const first = await firstResponse.json();
    expect(firstResponse.status).toBe(200);
    expect(first).toMatchObject({ sent: 0, failed: 1, skipped: 0, processing: true });
    expect(mocks.providerAcceptedMessages).toHaveLength(1);

    const [recipientStateKey, recipientState] = [...campaignRecipientStates.entries()][0];
    expect(recipientStateKey).toContain(body.campaign_id);
    expect(recipientState).toMatchObject({ status: "sending" });
    recipientState.updatedAt -= 5 * 60 * 1_000 + 1;

    const retryResponse = await request();
    const retry = await retryResponse.json();
    expect(retryResponse.status).toBe(200);
    expect(retry).toMatchObject({ sent: 1, failed: 0, skipped: 0, processing: false });
    expect(mocks.providerRequests).toHaveLength(2);
    expect(mocks.providerHeaders[0]["Idempotency-Key"]).toBe(
      mocks.providerHeaders[1]["Idempotency-Key"],
    );
    expect(mocks.providerAcceptedMessages).toHaveLength(1);
    expect(campaignRecipientStates.get(recipientStateKey)).toMatchObject({
      status: "sent",
    });
    expect(campaignStates.get(body.campaign_id)?.status).toBe("completed");
    expect(mocks.auditRows.map((row) => row.details)).toEqual([
      expect.objectContaining({
        recipient_count: 1,
        sent_count: 0,
        skipped_count: 0,
        failed_count: 1,
        campaign_status: "processing",
      }),
      expect.objectContaining({
        recipient_count: 1,
        sent_count: 1,
        skipped_count: 0,
        failed_count: 0,
        campaign_status: "completed",
      }),
    ]);
  });

  it("serializes concurrent requests for a campaign so a recipient is sent once", async () => {
    const route = await startRoute();
    server = route.server;
    const body = {
      action: "send",
      campaign_type: "marketing",
      campaign_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      marketing_confirmed: true,
      recipient_ids: [PROFILE_IDS.therapistA],
      subject: "עדכון חשוב",
      content: "תוכן",
    };
    const request = () =>
      fetch(route.url, {
        method: "POST",
        headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    const responses = await Promise.all([request(), request()]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(mocks.providerRequests).toHaveLength(1);
    expect(mocks.providerRequests[0].to).toEqual(["a@clinic.org"]);
  });

  it("applies server-side campaign rate limiting before any second send", async () => {
    const route = await startRoute();
    server = route.server;
    const send = (campaignId: string) =>
      fetch(route.url, {
        method: "POST",
        headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          campaign_type: "marketing",
          campaign_id: campaignId,
          marketing_confirmed: true,
          recipient_ids: [PROFILE_IDS.therapistA],
          subject: "עדכון חשוב",
          content: "תוכן",
        }),
      });

    const first = await send("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(first.status).toBe(200);
    const limited = await send("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    expect(limited.status).toBe(429);
    expect(mocks.providerRequests).toHaveLength(1);
  });

  it("rejects unverified or test addresses before campaign preview", async () => {
    const route = await startRoute();
    server = route.server;
    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "preview",
        recipient_ids: [PROFILE_IDS.unverified],
        subject: "עדכון",
        content: "תוכן",
      }),
    });
    expect(response.status).toBe(409);
    expect(mocks.providerRequests).toHaveLength(0);
  });

  it("rechecks consent immediately before provider delivery", async () => {
    unsubscribeAfterCampaignClaim.add(PROFILE_IDS.therapistA);
    const route = await startRoute();
    server = route.server;
    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send",
        campaign_type: "marketing",
        campaign_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        marketing_confirmed: true,
        recipient_ids: [PROFILE_IDS.therapistA],
        subject: "עדכון",
        content: "תוכן",
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({ sent: 0, skipped: 1, failed: 0 });
    expect(mocks.providerRequests).toHaveLength(0);
  });

  it("resolves selected emails server-side and reports partial delivery", async () => {
    mocks.providerResponses.push(
      { ok: true, status: 200 },
      {
        ok: false,
        status: 429,
        json: async () => ({ name: "rate_limit_exceeded" }),
      },
    );
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send",
        recipient_ids: [PROFILE_IDS.therapistA, PROFILE_IDS.therapistB],
        subject: "עדכון חשוב",
        content: "תוכן הודעת בדיקה",
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({ success: false, sent: 1, failed: 1 });
    expect(json.results).toEqual([]);
    expect(json.failure_codes).toEqual({ rate_limited: 1 });
    expect(JSON.stringify(json)).not.toContain("@clinic.org");
    expect(JSON.stringify(json)).not.toContain(PROFILE_IDS.therapistA);
    expect(mocks.providerRequests).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          to: ["a@clinic.org"],
          subject: "עדכון חשוב",
          text: expect.stringContaining("תוכן הודעת בדיקה"),
          html: expect.stringContaining('dir="rtl"'),
        }),
        expect.objectContaining({
          to: ["b@clinic.org"],
          subject: "עדכון חשוב",
          text: expect.stringContaining("תוכן הודעת בדיקה"),
          html: expect.stringContaining("https://stepupapp.co"),
        }),
      ]),
    );
    for (const request of mocks.providerRequests) {
      expectOneStepUpLogo(String(request.html));
      expect(String(request.html)).toContain('<a href="https://stepupapp.co"');
      expect(String(request.text)).toContain("תוכן הודעת בדיקה");
      expect(String(request.text)).toContain(
        "כדי להקל על העבודה שלכם — בלי לחפש את StepUp בכל פעם מחדש",
      );
      expect(String(request.text)).toContain("https://stepupapp.co/install");
    }
  });

  it("points the admin email button at the configured public app origin", async () => {
    const route = await startRoute();
    server = route.server;
    const appOrigin = "https://preview.example.test/stepup";
    process.env.APP_PUBLIC_URL = appOrigin;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send",
        recipient_ids: [PROFILE_IDS.therapistA],
        subject: "עדכון בדיקה",
        content: "תוכן הודעת בדיקה",
      }),
    });

    expect(response.status).toBe(200);
    const html = String(mocks.providerRequests[0].html);
    expect(html).toContain(`<a href="${appOrigin}"`);
    expectOneStepUpLogo(html, appOrigin);
  });

  it("escapes editable subject and content inside the fixed RTL template", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send",
        recipient_ids: [PROFILE_IDS.therapistA],
        subject: '<script>alert("x")</script>',
        content: "שלום & תודה\n\n• <קישור> בטוח",
      }),
    });

    expect(response.status).toBe(200);
    const request = mocks.providerRequests[0];
    expect(request.html).toEqual(
      expect.stringContaining("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"),
    );
    expect(request.html).toEqual(expect.stringContaining("שלום &amp; תודה"));
    expect(request.html).not.toContain("<script>alert");
    expect(request.text).toContain("שלום & תודה\n\n• <קישור> בטוח");
    expect(request.text).toContain(
      "כדי להקל על העבודה שלכם — בלי לחפש את StepUp בכל פעם מחדש",
    );
    expect(request.text).toContain("https://stepupapp.co/install");
    expectOneStepUpLogo(String(request.html));
  });

  it("rejects a selected administrator or profile without email before sending", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send",
        recipient_ids: [PROFILE_IDS.admin, PROFILE_IDS.withoutEmail],
        subject: "בדיקה",
        content: "תוכן",
      }),
    });
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toContain("אינם זמינים");
    expect(mocks.providerRequests).toHaveLength(0);
  });
});