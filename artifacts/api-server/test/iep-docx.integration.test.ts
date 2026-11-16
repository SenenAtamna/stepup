import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Live integration coverage for the saved תל"א Word flow.
 *
 * This deliberately exercises the real route rather than buildIepDocxBuffer:
 * a first view must create a usable DOCX in storage, link it to the report,
 * and later views must reuse that plan-version file. The same access boundary
 * used in production must also protect current and archived plans.
 *
 * Required env:
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const hasEnv = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);

const BUCKET = "child-documents";
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};
const anonHeaders = {
  apikey: ANON_KEY,
  "Content-Type": "application/json",
};
const RUN_TAG = `docxtest_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

interface SeededUser {
  id: string;
  email: string;
  token: string;
}

interface SeededReport {
  id: string;
  type: "iep" | "iep_archive";
}

async function createConfirmedUser(label: string): Promise<SeededUser> {
  const email = `${RUN_TAG}_${label}@stepupapp.co`;
  const password = `Pw_${RUN_TAG}_${label}!`;
  const createRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!createRes.ok) {
    throw new Error(
      `Failed to create user ${label}: ${createRes.status} ${await createRes.text()}`,
    );
  }
  const { id } = await createRes.json();

  const tokenRes = await fetch(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: anonHeaders,
      body: JSON.stringify({ email, password }),
    },
  );
  if (!tokenRes.ok) {
    throw new Error(
      `Failed to sign in user ${label}: ${tokenRes.status} ${await tokenRes.text()}`,
    );
  }
  const { access_token: token } = await tokenRes.json();
  if (!token) throw new Error(`No access token returned for user ${label}`);
  return { id, email, token };
}

async function setPaymentExempt(userId: string): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({
      subscription_status: "active",
      payment_exempt: true,
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to activate test user: ${res.status} ${await res.text()}`);
  }
}

async function seedChild(therapistId: string): Promise<string> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/children`, {
    method: "POST",
    headers: { ...serviceHeaders, Prefer: "return=representation" },
    body: JSON.stringify({
      therapist_id: therapistId,
      name: `ילד Word ${RUN_TAG}`,
      gender: "זכר",
      age: 4,
      diagnosis: "בדיקת מסמך",
      background: "נוצר על ידי בדיקת אינטגרציה ויימחק בסיומה",
      sensory_status: "תקין",
      motor_gross_status: "תקין",
      motor_fine_status: "דורש חיזוק",
      social_status: "תקין",
      cognitive_status: "תקין",
      adl_status: "תקין",
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to seed child: ${res.status} ${await res.text()}`);
  }
  const rows = await res.json();
  if (!rows[0]?.id) throw new Error("Seeded child did not return an id");
  return rows[0].id;
}

async function seedReport(
  therapistId: string,
  childId: string,
  type: SeededReport["type"],
): Promise<SeededReport> {
  const schoolYear = type === "iep_archive" ? "2025-2026" : "2026-2027";
  const res = await fetch(`${SUPABASE_URL}/rest/v1/ai_reports`, {
    method: "POST",
    headers: { ...serviceHeaders, Prefer: "return=representation" },
    body: JSON.stringify({
      child_id: childId,
      therapist_id: therapistId,
      type,
      title: type === "iep_archive" ? `תל"א ארכיון ${schoolYear}` : `תל"א ${schoolYear}`,
      content: {
        school_year: schoolYear,
        summary: "תוכנית בדיקה שנשמרה עבור בדיקת Word.",
        strengths_and_successes: ["שיתוף פעולה"],
        present_level: "מתפקד היטב בסביבה מוכרת.",
        goals: [
          {
            description: "חיזוק מוטוריקה עדינה",
            category: "מוטוריקה",
            objectives: ["יגזור לאורך קו מסומן."],
            indicators: ["בשלוש מתוך ארבע הזדמנויות"],
            strategies: ["תרגול מודרך"],
            timeline: "במהלך שנת הלימודים",
          },
        ],
        recommendations: ["להמשיך תרגול קצר ועקבי"],
        parent_recommendations: ["לתרגל בבית במשחק"],
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to seed ${type} report: ${res.status} ${await res.text()}`);
  }
  const rows = await res.json();
  if (!rows[0]?.id) throw new Error(`Seeded ${type} report did not return an id`);
  return { id: rows[0].id, type };
}

async function deleteRows(table: string, filter: string): Promise<void> {
  await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
  }).catch(() => undefined);
}

async function listStoragePaths(childId: string): Promise<string[]> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/child_files?child_id=eq.${childId}&select=storage_path`,
    { headers: serviceHeaders },
  );
  if (!res.ok) return [];
  const rows = await res.json();
  return Array.isArray(rows)
    ? rows.map((row) => row.storage_path).filter((path): path is string => Boolean(path))
    : [];
}

async function deleteStorageObject(storagePath: string): Promise<void> {
  await fetch(
    `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${storagePath}`,
    { method: "DELETE", headers: serviceHeaders },
  ).catch(() => undefined);
}

async function deleteUser(id: string): Promise<void> {
  await deleteRows("profiles", `id=eq.${id}`);
  await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: "DELETE",
    headers: serviceHeaders,
  }).catch(() => undefined);
}

async function callDocx(
  endpoint: string,
  reportId: string,
  token?: string,
): Promise<{ status: number; json: any }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({ reportId }),
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON body */
  }
  return { status: res.status, json };
}

const describeIf = hasEnv ? describe : describe.skip;

function extractDocxText(bytes: Uint8Array): string {
  const directory = mkdtempSync(join(tmpdir(), "private-iep-route-"));
  try {
    const file = join(directory, "plan.docx");
    writeFileSync(file, bytes);
    const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
    return [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)]
      .map((match) => match[1])
      .join(" ");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describeIf("saved תל\"א Word document (live integration)", () => {
  let server: Server;
  let endpoint: string;
  let owner: SeededUser;
  let otherTherapist: SeededUser;
  let childId: string;
  let activeReport: SeededReport;
  let archivedReport: SeededReport;

  beforeAll(async () => {
    const { default: app } = await import("../src/app");
    server = await new Promise<Server>((resolve) => {
      const started = app.listen(0, () => resolve(started));
    });
    const { port } = server.address() as AddressInfo;
    endpoint = `http://127.0.0.1:${port}/api/iep-docx`;

    owner = await createConfirmedUser("owner");
    otherTherapist = await createConfirmedUser("other");
    await setPaymentExempt(owner.id);
    await setPaymentExempt(otherTherapist.id);
    childId = await seedChild(owner.id);
    activeReport = await seedReport(owner.id, childId, "iep");
    archivedReport = await seedReport(owner.id, childId, "iep_archive");
  }, 60_000);

  afterAll(async () => {
    if (childId) {
      for (const storagePath of await listStoragePaths(childId)) {
        await deleteStorageObject(storagePath);
      }
      await deleteRows("child_files", `child_id=eq.${childId}`);
      await deleteRows("ai_reports", `child_id=eq.${childId}`);
      await deleteRows("children", `id=eq.${childId}`);
    }
    if (owner) {
      await deleteRows("ai_reports", `therapist_id=eq.${owner.id}`);
      await deleteUser(owner.id);
    }
    if (otherTherapist) await deleteUser(otherTherapist.id);
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("rejects a DOCX request without authentication", async () => {
    const { status, json } = await callDocx(endpoint, activeReport.id);
    expect(status).toBe(401);
    expect(json?.error).toBe("Unauthorized");
  });

  it("creates a valid DOCX and persists the link on first view", async () => {
    const { status, json } = await callDocx(endpoint, activeReport.id, owner.token);

    expect(status).toBe(200);
    expect(json?.signedUrl).toMatch(/^https?:\/\//);
    expect(json?.fileName).toContain("תל״א");
    expect(json?.storagePath).toBe(`${childId}/iep_${activeReport.id}.docx`);

    const documentResponse = await fetch(json.signedUrl);
    expect(documentResponse.ok).toBe(true);
    expect(documentResponse.headers.get("content-type") || "").toContain(
      "application/vnd.openxmlformats",
    );
    const documentBytes = new Uint8Array(await documentResponse.arrayBuffer());
    // DOCX is an OOXML ZIP archive and must not be an empty/HTML proxy response.
    expect(documentBytes.length).toBeGreaterThan(1_000);
    expect(documentBytes[0]).toBe(0x50);
    expect(documentBytes[1]).toBe(0x4b);
    const documentText = extractDocxText(documentBytes);
    expect(documentText).toContain("גיל: 4");
    expect(documentText).toContain("בשלוש מתוך ארבע הזדמנויות");
    expect(documentText).toContain("מטפל/ת אחראי/ת");
    expect(documentText).toContain("הורה / אפוטרופוס");
    expect(documentText).toContain("הורה / אפוטרופוס נוסף");

    const reportRes = await fetch(
      `${SUPABASE_URL}/rest/v1/ai_reports?id=eq.${activeReport.id}&select=content`,
      { headers: serviceHeaders },
    );
    const [reportRow] = await reportRes.json();
    expect(reportRow?.content?.docx?.storage_path).toBe(json.storagePath);
    expect(reportRow?.content?.docx?.file_name).toBe(json.fileName);
    expect(reportRow?.content?.docx?.format_version).toBe(8);

    const filesRes = await fetch(
      `${SUPABASE_URL}/rest/v1/child_files?child_id=eq.${childId}&storage_path=eq.${encodeURIComponent(json.storagePath)}&select=id,file_name,file_type,storage_path`,
      { headers: serviceHeaders },
    );
    const files = await filesRes.json();
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({
      file_name: json.fileName,
      file_type: DOCX_MIME,
      storage_path: json.storagePath,
    });
  }, 60_000);

  it("reuses the same plan-version file on later views", async () => {
    const first = await callDocx(endpoint, activeReport.id, owner.token);
    const second = await callDocx(endpoint, activeReport.id, owner.token);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.json.storagePath).toBe(first.json.storagePath);
    expect(second.json.fileName).toBe(first.json.fileName);

    const filesRes = await fetch(
      `${SUPABASE_URL}/rest/v1/child_files?child_id=eq.${childId}&storage_path=eq.${encodeURIComponent(first.json.storagePath)}&select=id`,
      { headers: serviceHeaders },
    );
    expect(await filesRes.json()).toHaveLength(1);
  });

  it("allows the owner to open an archived תל\"א with its own versioned file", async () => {
    const { status, json } = await callDocx(
      endpoint,
      archivedReport.id,
      owner.token,
    );

    expect(status).toBe(200);
    expect(json?.signedUrl).toMatch(/^https?:\/\//);
    expect(json?.fileName).toContain("2025-2026");
    expect(json?.storagePath).toBe(`${childId}/iep_${archivedReport.id}.docx`);

    const documentResponse = await fetch(json.signedUrl);
    expect(documentResponse.ok).toBe(true);
    expect(new Uint8Array(await documentResponse.arrayBuffer()).length).toBeGreaterThan(
      1_000,
    );
  }, 60_000);

  it("denies a different therapist access to the saved plan", async () => {
    const { status, json } = await callDocx(
      endpoint,
      activeReport.id,
      otherTherapist.token,
    );

    expect(status).toBe(404);
    expect(json?.error).toBe("Report not found");
  });
});