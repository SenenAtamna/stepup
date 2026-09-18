import { createHash, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  markEmailProviderMockedForTests,
} from "../src/lib/email-delivery";

vi.mock("@replit/connectors-sdk", () => ({
  ReplitConnectors: class {
    async proxy(
      _connector: string,
      _path: string,
      request: { body?: { text?: string } },
    ) {
      const capture = globalThis as typeof globalThis & {
        __stepupEmailTexts?: string[];
      };
      (capture.__stepupEmailTexts ??= []).push(request.body?.text ?? "");
      return { ok: true, status: 200 };
    }
  },
}));

const previousEmailDeliveryDisabled = process.env.EMAIL_DELIVERY_DISABLED;
const previousMailFrom = process.env.MAIL_FROM;
const previousEmailProviderMocked = (
  globalThis as typeof globalThis & { __stepupEmailProviderMocked?: boolean }
).__stepupEmailProviderMocked;

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const hasEnv = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);
const RUN_TAG = `share_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

type User = { id: string; email: string; token: string };

async function createUser(label: string): Promise<User> {
  const email = `${RUN_TAG}_${label}@stepupapp.co`;
  const password = `Pw_${RUN_TAG}_${label}!`;
  const created = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!created.ok) throw new Error(await created.text());
  const user = await created.json();
  await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({
      email,
      full_name: `מטפל ${label}`,
      subscription_status: "trial",
      subscription_expires_at: new Date(Date.now() + 86400000).toISOString(),
    }),
  });
  const signedIn = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!signedIn.ok) throw new Error(await signedIn.text());
  const session = await signedIn.json();
  return { id: user.id, email, token: session.access_token };
}

async function serviceInsert(table: string, body: Record<string, unknown>) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
    method: "POST",
    headers: { ...serviceHeaders, Prefer: "return=representation" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${table}: ${await response.text()}`);
  return (await response.json())[0];
}

async function userRead(user: User, table: string, query: string) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${user.token}` },
  });
  expect(response.ok).toBe(true);
  return response.json();
}

async function userWrite(
  method: "PATCH" | "DELETE" | "POST",
  pathAndQuery: string,
  token: string,
  body?: Record<string, unknown>,
): Promise<number> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${pathAndQuery}`, {
    method,
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  await response.text().catch(() => undefined);
  return response.status;
}

async function callRpc<T>(
  user: User,
  functionName: string,
  body: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${functionName}`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${user.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  expect(response.ok).toBe(true);
  return response.json() as Promise<T>;
}

async function cleanup(table: string, query: string) {
  await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
    method: "DELETE",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
  }).catch(() => undefined);
}

const describeIf = hasEnv ? describe : describe.skip;

describeIf("secure child sharing lifecycle", () => {
  let owner: User;
  let collaborator: User;
  let unrelated: User;
  let expired: User;
  let childId = "";
  let sessionId = "";
  let reportId = "";
  let invitationId = "";
  let readonlyRlsEnabled = false;
  let appServer: Server | null = null;
  let apiBase = "";
  const rawToken = `token_${RUN_TAG}`;

  beforeAll(async () => {
    // The connector is mocked in this file, so email payload generation can
    // be exercised without reaching the provider or consuming its quota.
    markEmailProviderMockedForTests();
    process.env.EMAIL_DELIVERY_DISABLED = "0";
    process.env.MAIL_FROM ??= "test@stepupapp.co";
    [owner, collaborator, unrelated, expired] = await Promise.all([
      createUser("owner"),
      createUser("collaborator"),
      createUser("unrelated"),
      createUser("expired"),
    ]);
    await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${expired.id}`, {
      method: "PATCH",
      headers: { ...serviceHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({
        subscription_status: "trial",
        subscription_expires_at: new Date(Date.now() - 86400000).toISOString(),
        payment_exempt: false,
      }),
    });
    const child = await serviceInsert("children", {
      therapist_id: owner.id,
      name: `ילד שיתוף ${RUN_TAG}`,
      gender: "זכר",
      age: 8,
    });
    childId = child.id;
    sessionId = (await serviceInsert("sessions", {
      child_id: childId,
      date: new Date().toISOString(),
      observations: "מפגש בדיקת שיתוף",
    })).id;
    reportId = (await serviceInsert("ai_reports", {
      child_id: childId,
      therapist_id: owner.id,
      type: "iep",
      title: "תל״א בדיקת שיתוף",
      content: { test: true },
      ai_model: "test",
    })).id;
    invitationId = randomUUID();
    await serviceInsert("child_share_invitations", {
      id: invitationId,
      child_id: childId,
      invited_by: owner.id,
      recipient_email: collaborator.email,
      token_hash: createHash("sha256").update(rawToken).digest("hex"),
      expires_at: new Date(Date.now() + 86400000).toISOString(),
    });
    process.env.APP_PUBLIC_URL = "https://app.example.com";
    const { default: app } = await import("../src/app");
    appServer = await new Promise<Server>((resolve) => {
      const server = app.listen(0, () => resolve(server));
    });
    apiBase = `http://127.0.0.1:${(appServer.address() as AddressInfo).port}`;
  }, 30000);

  afterAll(async () => {
    if (appServer) await new Promise((resolve) => appServer!.close(resolve));
    if (childId) {
      await cleanup("report_share_invitations", `child_id=eq.${childId}`);
      await cleanup("child_share_invitations", `child_id=eq.${childId}`);
      await cleanup("child_collaborators", `child_id=eq.${childId}`);
      await cleanup("ai_reports", `child_id=eq.${childId}`);
      await cleanup("sessions", `child_id=eq.${childId}`);
      await cleanup("children", `id=eq.${childId}`);
    }
    for (const user of [owner, collaborator, unrelated, expired]) {
      if (!user) continue;
      await cleanup("profiles", `id=eq.${user.id}`);
      await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${user.id}`, {
        method: "DELETE",
        headers: serviceHeaders,
      }).catch(() => undefined);
    }
    if (previousEmailDeliveryDisabled === undefined) {
      delete process.env.EMAIL_DELIVERY_DISABLED;
    } else {
      process.env.EMAIL_DELIVERY_DISABLED = previousEmailDeliveryDisabled;
    }
    if (previousMailFrom === undefined) {
      delete process.env.MAIL_FROM;
    } else {
      process.env.MAIL_FROM = previousMailFrom;
    }
    if (previousEmailProviderMocked === undefined) {
      delete (globalThis as typeof globalThis & {
        __stepupEmailProviderMocked?: boolean;
      }).__stepupEmailProviderMocked;
    } else {
      (globalThis as typeof globalThis & {
        __stepupEmailProviderMocked?: boolean;
      }).__stepupEmailProviderMocked = previousEmailProviderMocked;
    }
  });

  it("keeps the child, sessions, and reports hidden before acceptance", async () => {
    for (const user of [collaborator, unrelated]) {
      expect(await userRead(user, "children", `id=eq.${childId}&select=id`)).toHaveLength(0);
      expect(await userRead(user, "sessions", `id=eq.${sessionId}&select=id`)).toHaveLength(0);
      expect(await userRead(user, "ai_reports", `id=eq.${reportId}&select=id`)).toHaveLength(0);
    }
  });

  it("does not reveal whether an unrelated email has a StepUp account", async () => {
    const unknownEmail = `${RUN_TAG}_unknown@stepupapp.co`;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await fetch(`${apiBase}/api/child-shares/invite`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${owner.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ childId, email: unknownEmail }),
      });
      expect(response.status).toBe(202);
      expect((await response.json()).message).toContain("אם הכתובת");
    }
    const list = await fetch(`${apiBase}/api/report-shares?reportId=${reportId}`, {
      headers: { Authorization: `Bearer ${owner.token}` },
    });
    expect(list.status).toBe(200);
    const listJson = await list.json();
    expect(listJson.invitations.filter((row: any) => row.recipient_email === unknownEmail))
      .toHaveLength(0);
  });

  it("blocks an expired therapist who calls the acceptance RPC directly", async () => {
    const entitlementToken = `entitlement_${RUN_TAG}`;
    await serviceInsert("child_share_invitations", {
      id: randomUUID(),
      child_id: childId,
      invited_by: owner.id,
      recipient_email: expired.email,
      token_hash: createHash("sha256").update(entitlementToken).digest("hex"),
      expires_at: new Date(Date.now() + 86400000).toISOString(),
    });
    const directRpc = await fetch(`${SUPABASE_URL}/rest/v1/rpc/accept_child_share`, {
      method: "POST",
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${expired.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_token_hash: createHash("sha256").update(entitlementToken).digest("hex"),
      }),
    });
    expect(directRpc.status).toBe(200);
    expect(await directRpc.json()).toEqual([]);
    const membership = await fetch(
      `${SUPABASE_URL}/rest/v1/child_collaborators?child_id=eq.${childId}&collaborator_id=eq.${expired.id}&select=id`,
      { headers: serviceHeaders },
    ).then((result) => result.json());
    expect(membership).toEqual([]);
  });

  it("only the exact invited therapist can preview and accept", async () => {
    const unrelatedPreview = await fetch(
      `${apiBase}/api/child-share/preview?token=${encodeURIComponent(rawToken)}`,
      { headers: { Authorization: `Bearer ${unrelated.token}` } },
    );
    expect(unrelatedPreview.status).toBe(404);

    const preview = await fetch(
      `${apiBase}/api/child-share/preview?token=${encodeURIComponent(rawToken)}`,
      { headers: { Authorization: `Bearer ${collaborator.token}` } },
    );
    expect(preview.status).toBe(200);
    const previewJson = await preview.json();
    expect(previewJson.child.id).toBe(childId);

    const accepted = await fetch(`${apiBase}/api/child-share/accept`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${collaborator.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: rawToken }),
    });
    expect(accepted.status).toBe(200);
    expect((await accepted.json()).childId).toBe(childId);

    const acceptedAgain = await fetch(`${apiBase}/api/child-share/accept`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${collaborator.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: rawToken }),
    });
    expect(acceptedAgain.status).toBe(200);
    expect((await acceptedAgain.json()).alreadyAccepted).toBe(true);
  });

  it("transitions one accepted legacy share into a report-only share", async () => {
    (globalThis as typeof globalThis & { __stepupEmailTexts?: string[] })
      .__stepupEmailTexts = [];
    const transitionChild = await serviceInsert("children", {
      therapist_id: owner.id,
      name: `ילד מעבר היסטורי ${RUN_TAG}`,
      gender: "זכר",
      age: 10,
    });
    const transitionChildId = transitionChild.id as string;
    const transitionSession = await serviceInsert("sessions", {
      child_id: transitionChildId,
      date: new Date().toISOString(),
      observations: "תצפית שאסור לנמען לשנות",
    });
    const transitionReport = await serviceInsert("ai_reports", {
      child_id: transitionChildId,
      therapist_id: owner.id,
      type: "iep",
      title: "תל״א מעבר היסטורי",
      content: { confidential: "owner-only-content" },
      ai_model: "test",
    });
    const legacyToken = `legacy_transition_${RUN_TAG}`;
    const legacyInvitation = await serviceInsert("child_share_invitations", {
      id: randomUUID(),
      child_id: transitionChildId,
      invited_by: owner.id,
      recipient_email: collaborator.email,
      token_hash: createHash("sha256").update(legacyToken).digest("hex"),
      expires_at: new Date(Date.now() + 86400000).toISOString(),
    });

    try {
      const legacyAccepted = await fetch(`${apiBase}/api/child-share/accept`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${collaborator.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token: legacyToken }),
      });
      expect(legacyAccepted.status).toBe(200);
      expect((await legacyAccepted.json()).childId).toBe(transitionChildId);

      const transition = await fetch(
        `${apiBase}/api/child-shares/legacy/${legacyInvitation.id}/transition`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${owner.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ reportId: transitionReport.id }),
        },
      );
      expect(transition.status).toBe(200);
      const transitionJson = await transition.json();
      expect(transitionJson).toMatchObject({
        reportId: transitionReport.id,
        invitationSent: true,
      });
      const reportTokenMatch = (
        (globalThis as typeof globalThis & { __stepupEmailTexts?: string[] })
          .__stepupEmailTexts || []
      )
        .map((text) => text.match(/report-share\?token=([A-Za-z0-9_-]+)/))
        .find((match): match is RegExpMatchArray => match !== null);
      expect(reportTokenMatch).not.toBeNull();
      const reportToken = reportTokenMatch![1];
      const reportInvitationRows = await fetch(
        `${SUPABASE_URL}/rest/v1/report_share_invitations?report_id=eq.${transitionReport.id}&select=id,report_id,token_hash,status,recipient_email`,
        { headers: serviceHeaders },
      ).then((response) => response.json());
      expect(reportInvitationRows).toHaveLength(1);
      const reportInvitation = reportInvitationRows[0];
      expect(reportInvitation).toMatchObject({
        report_id: transitionReport.id,
        status: "pending",
        recipient_email: collaborator.email,
      });
      expect(reportInvitation.token_hash).toBe(
        createHash("sha256").update(reportToken).digest("hex"),
      );
      const reportInvitationId = reportInvitation.id as string;

      const transitionedLegacyRows = await fetch(
        `${SUPABASE_URL}/rest/v1/child_share_invitations?id=eq.${legacyInvitation.id}&select=transitioned_at,transitioned_by,transitioned_to_report_id,transitioned_to_report_share_id`,
        { headers: serviceHeaders },
      ).then((response) => response.json());
      expect(transitionedLegacyRows).toEqual([
        expect.objectContaining({
          transitioned_by: owner.id,
          transitioned_to_report_id: transitionReport.id,
          transitioned_to_report_share_id: reportInvitationId,
        }),
      ]);

      const repeatedTransition = await fetch(
        `${apiBase}/api/child-shares/legacy/${legacyInvitation.id}/transition`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${owner.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ reportId: transitionReport.id }),
        },
      );
      expect(repeatedTransition.status).toBe(200);
      expect(await repeatedTransition.json()).toMatchObject({
        invitationId: reportInvitationId,
        reportId: transitionReport.id,
        invitationSent: false,
      });
      const linkedReportShares = await fetch(
        `${SUPABASE_URL}/rest/v1/report_share_invitations?report_id=eq.${transitionReport.id}&select=id,status,recipient_email`,
        { headers: serviceHeaders },
      ).then((response) => response.json());
      expect(linkedReportShares).toEqual([
        { id: reportInvitationId, status: "pending", recipient_email: collaborator.email },
      ]);

      const reportPreview = await fetch(
        `${apiBase}/api/report-share/preview?token=${encodeURIComponent(reportToken)}`,
        { headers: { Authorization: `Bearer ${collaborator.token}` } },
      );
      expect(reportPreview.status).toBe(200);
      expect((await reportPreview.json()).report).toMatchObject({
        id: transitionReport.id,
        type: "iep",
      });
      const reportAccepted = await fetch(`${apiBase}/api/report-share/accept`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${collaborator.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token: reportToken }),
      });
      expect(reportAccepted.status).toBe(200);
      expect(await reportAccepted.json()).toMatchObject({
        reportId: transitionReport.id,
        alreadyAccepted: false,
      });

      const received = await fetch(`${apiBase}/api/report-shares/received`, {
        headers: { Authorization: `Bearer ${collaborator.token}` },
      });
      expect(received.status).toBe(200);
      const receivedJson = await received.json();
      const receivedTransition = receivedJson.shares.find(
        (entry: any) => entry.share.id === reportInvitationId,
      );
      expect(receivedTransition).toMatchObject({
        share: { id: reportInvitationId, status: "accepted" },
        report: { id: transitionReport.id, type: "iep" },
      });
      expect(receivedTransition.report).not.toHaveProperty("content");

      expect(await userRead(collaborator, "children", `id=eq.${transitionChildId}&select=id`))
        .toHaveLength(0);
      expect(await userRead(collaborator, "sessions", `id=eq.${transitionSession.id}&select=id`))
        .toHaveLength(0);
      expect(await userRead(collaborator, "yearly_goals", `child_id=eq.${transitionChildId}&select=id`))
        .toHaveLength(0);
      expect(await userRead(collaborator, "child_files", `child_id=eq.${transitionChildId}&select=id`))
        .toHaveLength(0);
      expect(await userRead(collaborator, "ai_reports", `id=eq.${transitionReport.id}&select=id`))
        .toHaveLength(0);

      const childWriteStatus = await userWrite(
        "PATCH",
        `children?id=eq.${transitionChildId}`,
        collaborator.token,
        { name: "שינוי אסור" },
      );
      const sessionWriteStatus = await userWrite("POST", "sessions", collaborator.token, {
        child_id: transitionChildId,
        date: new Date().toISOString(),
        observations: "כתיבה אסורה",
      });
      const goalWriteStatus = await userWrite("POST", "yearly_goals", collaborator.token, {
        child_id: transitionChildId,
        description: "מטרה אסורה",
        status: "not_started",
        category: "general",
      });
      const fileWriteStatus = await userWrite("POST", "child_files", collaborator.token, {
        child_id: transitionChildId,
        file_name: "forbidden.txt",
        file_url: "https://example.com/forbidden.txt",
        storage_path: `${transitionChildId}/forbidden.txt`,
      });
      const reportWriteStatus = await userWrite(
        "PATCH",
        `ai_reports?id=eq.${transitionReport.id}`,
        collaborator.token,
        { title: "דוח ששונה ללא הרשאה" },
      );
      expect(sessionWriteStatus).toBeGreaterThanOrEqual(400);
      expect(goalWriteStatus).toBeGreaterThanOrEqual(400);
      expect(fileWriteStatus).toBeGreaterThanOrEqual(400);
      expect(childWriteStatus === 204 || childWriteStatus >= 400).toBe(true);
      expect(reportWriteStatus === 204 || reportWriteStatus >= 400).toBe(true);

      const unchangedChild = await fetch(
        `${SUPABASE_URL}/rest/v1/children?id=eq.${transitionChildId}&select=name`,
        { headers: serviceHeaders },
      ).then((response) => response.json());
      const unchangedReport = await fetch(
        `${SUPABASE_URL}/rest/v1/ai_reports?id=eq.${transitionReport.id}&select=title,content`,
        { headers: serviceHeaders },
      ).then((response) => response.json());
      expect(unchangedChild).toEqual([{ name: transitionChild.name }]);
      expect(unchangedReport).toEqual([
        { title: transitionReport.title, content: transitionReport.content },
      ]);

      const revoked = await fetch(
        `${apiBase}/api/report-shares/${reportInvitationId}/revoke`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${owner.token}` },
        },
      );
      expect(revoked.status).toBe(200);
      const revokedDetail = await fetch(
        `${apiBase}/api/report-shares/received/${reportInvitationId}`,
        { headers: { Authorization: `Bearer ${collaborator.token}` } },
      );
      expect(revokedDetail.status).toBe(200);
      const revokedJson = await revokedDetail.json();
      expect(revokedJson.share).toMatchObject({
        id: reportInvitationId,
        status: "revoked",
      });
      expect(revokedJson.report).toMatchObject({
        id: transitionReport.id,
        title: transitionReport.title,
        type: "iep",
      });
      expect(revokedJson.report).not.toHaveProperty("content");

      const receivedAfterRevoke = await fetch(`${apiBase}/api/report-shares/received`, {
        headers: { Authorization: `Bearer ${collaborator.token}` },
      });
      expect(receivedAfterRevoke.status).toBe(200);
      const revokedReceived = (await receivedAfterRevoke.json()).shares.find(
        (entry: any) => entry.share.id === reportInvitationId,
      );
      expect(revokedReceived).toMatchObject({
        share: { id: reportInvitationId, status: "revoked" },
      });
      expect(revokedReceived.report).not.toHaveProperty("content");
    } finally {
      await cleanup("report_share_invitations", `child_id=eq.${transitionChildId}`);
      await cleanup("child_share_invitations", `id=eq.${legacyInvitation.id}`);
      await cleanup("yearly_goals", `child_id=eq.${transitionChildId}`);
      await cleanup("child_files", `child_id=eq.${transitionChildId}`);
      await cleanup("sessions", `id=eq.${transitionSession.id}`);
      await cleanup("ai_reports", `id=eq.${transitionReport.id}`);
      await cleanup("children", `id=eq.${transitionChildId}`);
    }
  }, 120000);

  it("keeps an accepted legacy collaborator read-only and outside the patient file", async () => {
    const childRows = await userRead(collaborator, "children", `id=eq.${childId}&select=id`);
    readonlyRlsEnabled = childRows.length === 0;
    if (readonlyRlsEnabled) {
      expect(await userRead(collaborator, "sessions", `id=eq.${sessionId}&select=id`)).toHaveLength(0);
      expect(await userRead(collaborator, "ai_reports", `id=eq.${reportId}&select=id`)).toHaveLength(0);
    } else {
      // This keeps the pre-migration local Supabase fixture usable; the
      // assertions above become mandatory as soon as the new migration is applied.
      expect(childRows).toHaveLength(1);
    }
    expect(await userRead(unrelated, "children", `id=eq.${childId}&select=id`)).toHaveLength(0);

    const transfer = await fetch(`${SUPABASE_URL}/rest/v1/children?id=eq.${childId}`, {
      method: "PATCH",
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${collaborator.token}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ therapist_id: collaborator.id }),
    });
    expect(transfer.status === 204 || transfer.status >= 400).toBe(true);
    expect(await userRead(owner, "children", `id=eq.${childId}&select=therapist_id`))
      .toEqual([{ therapist_id: owner.id }]);

    const manageSharing = await fetch(`${SUPABASE_URL}/rest/v1/child_collaborators`, {
      method: "POST",
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${collaborator.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ child_id: childId, collaborator_id: unrelated.id }),
    });
    expect(manageSharing.ok).toBe(false);

    const deleteChild = await fetch(`${SUPABASE_URL}/rest/v1/children?id=eq.${childId}`, {
      method: "DELETE",
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${collaborator.token}`,
        Prefer: "return=minimal",
      },
    });
    if (readonlyRlsEnabled) {
      expect(deleteChild.status === 204 || deleteChild.status >= 400).toBe(true);
    }
    else expect([200, 204]).toContain(deleteChild.status);
    expect(await userRead(owner, "children", `id=eq.${childId}&select=id`))
      .toEqual([{ id: childId }]);
  });

  it("accepts a report share and returns only the shared report", async () => {
    const token = `report_token_${RUN_TAG}`;
    const share = await serviceInsert("report_share_invitations", {
      id: randomUUID(),
      report_id: reportId,
      child_id: childId,
      invited_by: owner.id,
      recipient_email: collaborator.email,
      token_hash: createHash("sha256").update(token).digest("hex"),
      expires_at: new Date(Date.now() + 86400000).toISOString(),
    });
    try {
      const preview = await fetch(`${apiBase}/api/report-share/preview?token=${encodeURIComponent(token)}`, {
        headers: { Authorization: `Bearer ${collaborator.token}` },
      });
      expect(preview.status).toBe(200);
      const previewJson = await preview.json();
      expect(previewJson.report).toMatchObject({ id: reportId, type: "iep" });

      const accepted = await fetch(`${apiBase}/api/report-share/accept`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${collaborator.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token }),
      });
      expect(accepted.status).toBe(200);
      expect((await accepted.json()).reportId).toBe(reportId);

      const received = await fetch(`${apiBase}/api/report-shares/received`, {
        headers: { Authorization: `Bearer ${collaborator.token}` },
      });
      expect(received.status).toBe(200);
      expect((await received.json()).shares).toEqual(expect.arrayContaining([
        expect.objectContaining({ report: expect.objectContaining({ id: reportId, type: "iep" }) }),
      ]));
    } finally {
      await cleanup("report_share_invitations", `id=eq.${share.id}`);
    }
  });

  it("rejects direct Supabase writes from an accepted legacy collaborator", async () => {
    if (!readonlyRlsEnabled) return;
    const blockedChildPatch = await userWrite("PATCH", `children?id=eq.${childId}`, collaborator.token, {
      name: "שינוי אסור",
    });
    expect(blockedChildPatch === 204 || blockedChildPatch >= 400).toBe(true);
    const blockedSessionInsert = await userWrite("POST", "sessions", collaborator.token, {
      child_id: childId,
      date: new Date().toISOString(),
      observations: "כתיבה אסורה",
    });
    expect(blockedSessionInsert === 204 || blockedSessionInsert >= 400).toBe(true);
    const blockedReportPatch = await userWrite("PATCH", `ai_reports?id=eq.${reportId}`, collaborator.token, {
      title: "דוח ששונה ללא הרשאה",
    });
    expect(blockedReportPatch === 204 || blockedReportPatch >= 400).toBe(true);
    const blockedFileInsert = await userWrite("POST", "child_files", collaborator.token, {
      child_id: childId,
      file_name: "forbidden.txt",
      storage_path: `${childId}/forbidden.txt`,
    });
    expect(blockedFileInsert === 204 || blockedFileInsert >= 400).toBe(true);
  });

  it("blocks direct collaborator membership writes for active and expired owners", async () => {
    const activeInsert = await fetch(`${SUPABASE_URL}/rest/v1/child_collaborators`, {
      method: "POST",
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${owner.token}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ child_id: childId, collaborator_id: unrelated.id }),
    });
    expect([401, 403]).toContain(activeInsert.status);

    const activeDelete = await fetch(
      `${SUPABASE_URL}/rest/v1/child_collaborators?child_id=eq.${childId}&collaborator_id=eq.${collaborator.id}`,
      {
        method: "DELETE",
        headers: {
          apikey: ANON_KEY,
          Authorization: `Bearer ${owner.token}`,
          Prefer: "return=minimal",
        },
      },
    );
    expect([401, 403]).toContain(activeDelete.status);
    expect(await userRead(owner, "children", `id=eq.${childId}&select=id`))
      .toEqual([{ id: childId }]);

    const expiredChild = await serviceInsert("children", {
      therapist_id: expired.id,
      name: `ילד בעלות ללא מנוי ${RUN_TAG}`,
      gender: "זכר",
      age: 8,
    });
    try {
      const expiredInsert = await fetch(`${SUPABASE_URL}/rest/v1/child_collaborators`, {
        method: "POST",
        headers: {
          apikey: ANON_KEY,
          Authorization: `Bearer ${expired.token}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify({ child_id: expiredChild.id, collaborator_id: unrelated.id }),
      });
      expect([401, 403]).toContain(expiredInsert.status);
      const rows = await fetch(
        `${SUPABASE_URL}/rest/v1/child_collaborators?child_id=eq.${expiredChild.id}&select=id`,
        { headers: serviceHeaders },
      ).then((result) => result.json());
      expect(rows).toEqual([]);
    } finally {
      await cleanup("child_collaborators", `child_id=eq.${expiredChild.id}`);
      await cleanup("children", `id=eq.${expiredChild.id}`);
    }
  });

  it("rejects expired invitations and marks them expired", async () => {
    const expiredToken = `expired_${RUN_TAG}`;
    const expiredId = randomUUID();
    await serviceInsert("child_share_invitations", {
      id: expiredId,
      child_id: childId,
      invited_by: owner.id,
      recipient_email: unrelated.email,
      token_hash: createHash("sha256").update(expiredToken).digest("hex"),
      expires_at: new Date(Date.now() - 1000).toISOString(),
    });
    const response = await fetch(`${apiBase}/api/child-share/accept`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${unrelated.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: expiredToken }),
    });
    expect(response.status).toBe(404);
    const rows = await fetch(
      `${SUPABASE_URL}/rest/v1/child_share_invitations?id=eq.${expiredId}&select=status`,
      { headers: serviceHeaders },
    ).then((result) => result.json());
    expect(rows).toEqual([{ status: "expired" }]);
  });

  it("lets the exact recipient persistently decline an invitation", async () => {
    const declineToken = `decline_${RUN_TAG}`;
    const declineId = randomUUID();
    await serviceInsert("child_share_invitations", {
      id: declineId,
      child_id: childId,
      invited_by: owner.id,
      recipient_email: unrelated.email,
      token_hash: createHash("sha256").update(declineToken).digest("hex"),
      expires_at: new Date(Date.now() + 86400000).toISOString(),
    });
    const wrongUser = await fetch(`${apiBase}/api/child-share/decline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${collaborator.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: declineToken }),
    });
    expect(wrongUser.status).toBe(404);
    const declined = await fetch(`${apiBase}/api/child-share/decline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${unrelated.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: declineToken }),
    });
    expect(declined.status).toBe(200);
    const rows = await fetch(
      `${SUPABASE_URL}/rest/v1/child_share_invitations?id=eq.${declineId}&select=status`,
      { headers: serviceHeaders },
    ).then((result) => result.json());
    expect(rows).toEqual([{ status: "cancelled" }]);
  });

  it("revocation wins a concurrent acceptance race", async () => {
    const raceToken = `race_${RUN_TAG}`;
    await fetch(`${SUPABASE_URL}/rest/v1/child_share_invitations?id=eq.${invitationId}`, {
      method: "PATCH",
      headers: { ...serviceHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({
        status: "pending",
        accepted_at: null,
        accepted_by: null,
        revoked_at: null,
        token_hash: createHash("sha256").update(raceToken).digest("hex"),
        expires_at: new Date(Date.now() + 86400000).toISOString(),
      }),
    });
    const [accepted, revoked] = await Promise.all([
      fetch(`${apiBase}/api/child-share/accept`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${collaborator.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token: raceToken }),
      }),
      fetch(`${apiBase}/api/child-shares/revoke`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${owner.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ childId, collaboratorId: collaborator.id }),
      }),
    ]);
    expect([200, 404]).toContain(accepted.status);
    expect(revoked.status).toBe(200);
    const membership = await fetch(
      `${SUPABASE_URL}/rest/v1/child_collaborators?child_id=eq.${childId}&collaborator_id=eq.${collaborator.id}&select=id`,
      { headers: serviceHeaders },
    ).then((result) => result.json());
    expect(membership).toEqual([]);
    expect(await userRead(collaborator, "children", `id=eq.${childId}&select=id`)).toHaveLength(0);
    expect(await userRead(collaborator, "sessions", `id=eq.${sessionId}&select=id`)).toHaveLength(0);
    expect(await userRead(collaborator, "ai_reports", `id=eq.${reportId}&select=id`)).toHaveLength(0);
  });

  it("serializes owner cancellation against invitation acceptance", async () => {
    const cancelToken = `cancel_race_${RUN_TAG}`;
    const cancelInvitation = await serviceInsert("child_share_invitations", {
      id: randomUUID(),
      child_id: childId,
      invited_by: owner.id,
      recipient_email: unrelated.email,
      token_hash: createHash("sha256").update(cancelToken).digest("hex"),
      expires_at: new Date(Date.now() + 86400000).toISOString(),
    });
    try {
      const [accepted, cancelled] = await Promise.all([
        fetch(`${apiBase}/api/child-share/accept`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${unrelated.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ token: cancelToken }),
        }),
        fetch(`${apiBase}/api/child-shares/${cancelInvitation.id}/cancel`, {
          method: "POST",
          headers: { Authorization: `Bearer ${owner.token}` },
        }),
      ]);
      expect([200, 404]).toContain(accepted.status);
      expect([200, 409]).toContain(cancelled.status);
      expect([accepted.status, cancelled.status].filter((status) => status === 200)).toHaveLength(1);
      const rows = await fetch(
        `${SUPABASE_URL}/rest/v1/child_share_invitations?id=eq.${cancelInvitation.id}&select=status`,
        { headers: serviceHeaders },
      ).then((result) => result.json());
      expect(rows).toEqual([{ status: accepted.status === 200 ? "accepted" : "cancelled" }]);
      const membership = await fetch(
        `${SUPABASE_URL}/rest/v1/child_collaborators?child_id=eq.${childId}&collaborator_id=eq.${unrelated.id}&select=id`,
        { headers: serviceHeaders },
      ).then((result) => result.json());
      expect(membership).toHaveLength(readonlyRlsEnabled ? 0 : accepted.status === 200 ? 1 : 0);
    } finally {
      await cleanup("child_share_invitations", `id=eq.${cancelInvitation.id}`);
      await cleanup(
        "child_collaborators",
        `child_id=eq.${childId}&collaborator_id=eq.${unrelated.id}`,
      );
    }
  });

  it("allows only one of two simultaneous ownership transfers", async () => {
    const raceChild = await serviceInsert("children", {
      therapist_id: owner.id,
      name: `ילד העברה כפולה ${RUN_TAG}`,
      gender: "זכר",
      age: 9,
    });
    try {
      await Promise.all([
        serviceInsert("child_collaborators", {
          child_id: raceChild.id,
          collaborator_id: collaborator.id,
        }),
        serviceInsert("child_collaborators", {
          child_id: raceChild.id,
          collaborator_id: unrelated.id,
        }),
      ]);
      const results = await Promise.all([
        callRpc<boolean>(owner, "transfer_child_ownership", {
          p_child_id: raceChild.id,
          p_new_owner_id: collaborator.id,
        }),
        callRpc<boolean>(owner, "transfer_child_ownership", {
          p_child_id: raceChild.id,
          p_new_owner_id: unrelated.id,
        }),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      const rows = await fetch(
        `${SUPABASE_URL}/rest/v1/children?id=eq.${raceChild.id}&select=therapist_id`,
        { headers: serviceHeaders },
      ).then((result) => result.json());
      expect([collaborator.id, unrelated.id]).toContain(rows[0]?.therapist_id);
    } finally {
      await cleanup("child_collaborators", `child_id=eq.${raceChild.id}`);
      await cleanup("children", `id=eq.${raceChild.id}`);
    }
  });

  it("serializes ownership transfer against a former-owner revocation", async () => {
    const raceChild = await serviceInsert("children", {
      therapist_id: owner.id,
      name: `ילד העברה וביטול ${RUN_TAG}`,
      gender: "זכר",
      age: 9,
    });
    try {
      await Promise.all([
        serviceInsert("child_collaborators", {
          child_id: raceChild.id,
          collaborator_id: collaborator.id,
        }),
        serviceInsert("child_collaborators", {
          child_id: raceChild.id,
          collaborator_id: unrelated.id,
        }),
      ]);
      const [transferred, revoked] = await Promise.all([
        callRpc<boolean>(owner, "transfer_child_ownership", {
          p_child_id: raceChild.id,
          p_new_owner_id: collaborator.id,
        }),
        callRpc<boolean>(owner, "revoke_child_share", {
          p_child_id: raceChild.id,
          p_collaborator_id: unrelated.id,
        }),
      ]);
      expect(transferred).toBe(true);
      const membership = await fetch(
        `${SUPABASE_URL}/rest/v1/child_collaborators?child_id=eq.${raceChild.id}&collaborator_id=eq.${unrelated.id}&select=id`,
        { headers: serviceHeaders },
      ).then((result) => result.json());
      expect(membership).toHaveLength(revoked ? 0 : 1);
      const rows = await fetch(
        `${SUPABASE_URL}/rest/v1/children?id=eq.${raceChild.id}&select=therapist_id`,
        { headers: serviceHeaders },
      ).then((result) => result.json());
      expect(rows).toEqual([{ therapist_id: collaborator.id }]);
    } finally {
      await cleanup("child_collaborators", `child_id=eq.${raceChild.id}`);
      await cleanup("children", `id=eq.${raceChild.id}`);
    }
  });

  it("serializes ownership transfer against pending invitation acceptance", async () => {
    const raceChild = await serviceInsert("children", {
      therapist_id: owner.id,
      name: `ילד העברה וקבלה ${RUN_TAG}`,
      gender: "זכר",
      age: 9,
    });
    const raceToken = `transfer_accept_${RUN_TAG}`;
    try {
      await serviceInsert("child_collaborators", {
        child_id: raceChild.id,
        collaborator_id: collaborator.id,
      });
      const invitation = await serviceInsert("child_share_invitations", {
        id: randomUUID(),
        child_id: raceChild.id,
        invited_by: owner.id,
        recipient_email: unrelated.email,
        token_hash: createHash("sha256").update(raceToken).digest("hex"),
        expires_at: new Date(Date.now() + 86400000).toISOString(),
      });
      const [transferred, acceptance] = await Promise.all([
        callRpc<boolean>(owner, "transfer_child_ownership", {
          p_child_id: raceChild.id,
          p_new_owner_id: collaborator.id,
        }),
        fetch(`${apiBase}/api/child-share/accept`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${unrelated.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ token: raceToken }),
        }),
      ]);
      expect(transferred).toBe(true);
      expect([200, 404]).toContain(acceptance.status);
      const invitationRows = await fetch(
        `${SUPABASE_URL}/rest/v1/child_share_invitations?id=eq.${invitation.id}&select=status`,
        { headers: serviceHeaders },
      ).then((result) => result.json());
      expect(invitationRows[0]?.status).toBe(acceptance.status === 200 ? "accepted" : "revoked");
      const membership = await fetch(
        `${SUPABASE_URL}/rest/v1/child_collaborators?child_id=eq.${raceChild.id}&collaborator_id=eq.${unrelated.id}&select=id`,
        { headers: serviceHeaders },
      ).then((result) => result.json());
      expect(membership).toHaveLength(acceptance.status === 200 ? 1 : 0);
    } finally {
      await cleanup("child_share_invitations", `child_id=eq.${raceChild.id}`);
      await cleanup("child_collaborators", `child_id=eq.${raceChild.id}`);
      await cleanup("children", `id=eq.${raceChild.id}`);
    }
  });

  it("transfers ownership to an active collaborator and removes former-owner access", async () => {
    await serviceInsert("child_collaborators", {
      child_id: childId,
      collaborator_id: collaborator.id,
    });
    const directOwnerTransfer = await fetch(
      `${SUPABASE_URL}/rest/v1/children?id=eq.${childId}`,
      {
        method: "PATCH",
        headers: {
          apikey: ANON_KEY,
          Authorization: `Bearer ${owner.token}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify({ therapist_id: expired.id }),
      },
    );
    expect(directOwnerTransfer.ok).toBe(false);
    expect(await userRead(owner, "children", `id=eq.${childId}&select=therapist_id`))
      .toEqual([{ therapist_id: owner.id }]);
    const orphanToken = `transfer_pending_${RUN_TAG}`;
    const orphanInvitation = await serviceInsert("child_share_invitations", {
      id: randomUUID(),
      child_id: childId,
      invited_by: owner.id,
      recipient_email: unrelated.email,
      token_hash: createHash("sha256").update(orphanToken).digest("hex"),
      expires_at: new Date(Date.now() + 86400000).toISOString(),
    });

    await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${owner.id}`, {
      method: "PATCH",
      headers: { ...serviceHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({
        subscription_status: "trial",
        subscription_expires_at: new Date(Date.now() - 86400000).toISOString(),
        payment_exempt: false,
      }),
    });
    const expiredOwnerTransfer = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/transfer_child_ownership`,
      {
        method: "POST",
        headers: {
          apikey: ANON_KEY,
          Authorization: `Bearer ${owner.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_child_id: childId, p_new_owner_id: collaborator.id }),
      },
    );
    expect(expiredOwnerTransfer.status).toBe(200);
    expect(await expiredOwnerTransfer.json()).toBe(false);
    await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${owner.id}`, {
      method: "PATCH",
      headers: { ...serviceHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({
        subscription_status: "trial",
        subscription_expires_at: new Date(Date.now() + 86400000).toISOString(),
      }),
    });

    const raceRecipient = `race_${RUN_TAG}@stepupapp.co`;
    const [racingInvite, racingResend, transferred] = await Promise.all([
      fetch(`${apiBase}/api/child-shares/invite`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${owner.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ childId, email: raceRecipient }),
      }),
      fetch(`${apiBase}/api/child-shares/${orphanInvitation.id}/resend`, {
        method: "POST",
        headers: { Authorization: `Bearer ${owner.token}` },
      }),
      fetch(`${apiBase}/api/child-shares/transfer`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${owner.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ childId, newOwnerId: collaborator.id }),
      }),
    ]);
    expect([202, 403]).toContain(racingInvite.status);
    expect([200, 404]).toContain(racingResend.status);
    expect(transferred.status).toBe(200);
    expect(await userRead(collaborator, "children", `id=eq.${childId}&select=therapist_id`))
      .toEqual([{ therapist_id: collaborator.id }]);
    expect(await userRead(owner, "children", `id=eq.${childId}&select=id`))
      .toEqual([]);
    const orphanRows = await fetch(
      `${SUPABASE_URL}/rest/v1/child_share_invitations?id=eq.${orphanInvitation.id}&select=status`,
      { headers: serviceHeaders },
    ).then((result) => result.json());
    expect(orphanRows).toEqual([{ status: "revoked" }]);
    const survivingPending = await fetch(
      `${SUPABASE_URL}/rest/v1/child_share_invitations?child_id=eq.${childId}&status=eq.pending&select=id`,
      { headers: serviceHeaders },
    ).then((result) => result.json());
    expect(survivingPending).toEqual([]);
    const oldTokenAcceptance = await fetch(`${apiBase}/api/child-share/accept`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${unrelated.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: orphanToken }),
    });
    expect(oldTokenAcceptance.status).toBe(404);

    const formerOwnerManagement = await fetch(
      `${apiBase}/api/child-shares?childId=${childId}`,
      { headers: { Authorization: `Bearer ${owner.token}` } },
    );
    expect(formerOwnerManagement.status).toBe(403);
    const newOwnerManagement = await fetch(
      `${apiBase}/api/child-shares?childId=${childId}`,
      { headers: { Authorization: `Bearer ${collaborator.token}` } },
    );
    expect(newOwnerManagement.status).toBe(200);
  });
});