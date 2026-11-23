import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  isNestedSection,
  isRepeatSection,
  organizationPlanSchemas,
  type PlanDocumentContent,
  type PlanFieldSchema,
} from "@workspace/stepup-catalog/plan-documents";

const TEST_URL = process.env.SUPABASE_TEST_URL ?? "";
const ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const TEST_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const APP_URL = process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const PROJECT_REF_FROM_URL = (value: string) => {
  try { return new URL(value).hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i)?.[1] ?? ""; }
  catch { return ""; }
};
const isolatedTarget =
  PROJECT_REF_FROM_URL(TEST_URL) === TEST_REF
  && TEST_REF === "ysvotyqqtyxjlmsoxutd"
  && PROJECT_REF_FROM_URL(APP_URL) !== TEST_REF
  && Boolean(ANON_KEY && SERVICE_KEY);
if (!isolatedTarget) {
  throw new Error("Refusing case-study test: the configured Supabase target is not the verified isolated test project.");
}

const runTag = `private-case-${Date.now()}-${randomUUID().slice(0, 8)}`;
const schoolYear = "תשפ״ז";
const password = `Case_${randomUUID()}!`;
const artifactDir = path.resolve(process.cwd(), "../../generated-artifacts");
const talaFile = path.join(artifactDir, "shared-tala-case-study-without-org.docx");
const tahiFile = path.join(artifactDir, "tahi-case-study-without-org.docx");
const jsonHeaders = { "Content-Type": "application/json" };

type User = { id: string; email: string; token: string; name: string; profession: string };
type Child = { id: string; name: string; organization_id?: string | null };
let server: Server | undefined;
let api = "";
let child: Child | undefined;
const users: User[] = [];
const accessIds: string[] = [];

function serviceHeaders() {
  return { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, ...jsonHeaders };
}
function authHeaders(user: User) {
  return { apikey: ANON_KEY, Authorization: `Bearer ${user.token}`, ...jsonHeaders };
}
async function createUser(
  label: string,
  name: string,
  profession: string,
  testRole: string,
): Promise<User> {
  const email = `${runTag}-${label}@example.test`;
  const createdResponse = await fetch(`${TEST_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders(),
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: name, case_study_test_role: testRole },
    }),
  });
  if (!createdResponse.ok) throw new Error(`Synthetic Auth user creation failed (${createdResponse.status})`);
  const created = await createdResponse.json() as { id?: string };
  if (!created.id) throw new Error("Synthetic Auth user was returned without an ID");
  const profileResponse = await fetch(`${TEST_URL}/rest/v1/profiles?id=eq.${created.id}`, {
    method: "PATCH",
    headers: { ...serviceHeaders(), Prefer: "return=minimal" },
    body: JSON.stringify({
      full_name: name,
      email,
      profession,
      license_number: null,
      institution: "גן חובה משלב — תיק Case Study פרטי",
      subscription_status: "free",
      subscription_expires_at: null,
      payment_exempt: false,
      is_admin: false,
      organization_id: null,
      organization_role: null,
    }),
  });
  if (!profileResponse.ok) throw new Error(`Synthetic profile population failed (${profileResponse.status})`);
  const loginResponse = await fetch(`${TEST_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, ...jsonHeaders },
    body: JSON.stringify({ email, password }),
  });
  if (!loginResponse.ok) throw new Error(`Synthetic sign-in failed (${loginResponse.status})`);
  const session = await loginResponse.json() as { access_token?: string };
  if (!session.access_token) throw new Error("Synthetic sign-in returned no access token");
  const user = { id: created.id, email, token: session.access_token, name, profession };
  users.push(user);
  return user;
}
async function request(user: User, endpoint: string, init: RequestInit = {}) {
  return fetch(`${api}${endpoint}`, {
    ...init,
    headers: { ...authHeaders(user), ...(init.headers ?? {}) },
  });
}
async function json<T>(user: User, endpoint: string, body?: unknown, method = "POST") {
  const response = await request(user, endpoint, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  return { response, payload: payload as T };
}
async function createShare(owner: User, recipient: User, permission: "viewer" | "contributor", canReview = false) {
  const result = await json<{ access?: { id: string }; notice?: string }>(owner, "/private-plans/access", {
    childId: child!.id,
    email: recipient.email,
    permission,
    canReview,
  });
  expect(result.response.status).toBe(201);
  expect(result.payload.notice).toContain("לא נשלח דוא״ל");
  const id = result.payload.access?.id;
  if (!id) throw new Error("Share response did not contain an access ID");
  accessIds.push(id);
  return id;
}
async function acceptShare(user: User, id: string) {
  const result = await json(user, `/private-plans/invitations/${id}/accept`, {});
  expect(result.response.status).toBe(200);
}
async function savePlan(
  user: User,
  input: {
    planType: "shared_tahi" | "shared_tala";
    settingType: string;
    planId?: string | null;
    expectedVersion: number;
    status: "draft" | "submitted";
    content: PlanDocumentContent;
  },
) {
  return json<{ plan?: Record<string, any>; code?: string; error?: string }>(user, "/private-plans", {
    childId: child!.id,
    schoolYear,
    period: "beginning",
    ...input,
    planId: input.planId ?? null,
  });
}

const domains = [
  ["לימודי", "מזהה את אותיות שמו ומספרים עד 10.", "התמדה במשימה מובנית מעבר לשבע דקות."],
  ["שפתי / תקשורתי", "מביע צרכים במשפטים קצרים.", "הבנת הוראות דו-שלביות ויוזמה בשיח עם בני גיל."],
  ["רגשי / התנהגותי", "מגיב היטב להכנה מראש ולשגרה מוכרת.", "מעברים בין פעילויות ללא תסכול או הימנעות."],
  ["חברתי", "מביע עניין בקשר עם ילדים.", "כניסה למשחק משותף והמתנה לתור."],
  ["מוטורי / חושי", "משתתף בפעילות יצירה ומשחק בחצר.", "אחיזת עיפרון, גזירה ורגישות לרעש במליאה."],
  ["כישורי חיים והתארגנות", "משתף פעולה עם רצף חזותי מוכר.", "התארגנות בוקר, שמירה על חפצים ומעבר לרחיצת ידיים וארוחה."],
] as const;

const goals = [
  {
    short: "עידו ייכנס למשחק זוגי עם בן גיל באמצעות בחירה בין שתי אפשרויות או יוזמה מילולית קצרה.",
    measure: "יוזמה או כניסה למשחק ב-4 מתוך 5 הזדמנויות, במשך שני שבועות רצופים.",
  },
  {
    short: "עידו ישתתף בפעילות קבוצתית קצרה תוך שימוש ברמז חזותי ובהמתנה לתור.",
    measure: "השתתפות רציפה במשך 8 דקות והמתנה לתור ב-4 מתוך 5 הזדמנויות.",
  },
  {
    short: "עידו יבצע רצף של שתי הוראות עם תמיכה חזותית, ובהמשך עם רמז מופחת.",
    measure: "ביצוע נכון ב-4 מתוך 5 הזדמנויות, עם מעבר מתיווך חזותי לרמז יחיד.",
  },
] as const;

function fieldValue(field: PlanFieldSchema, context: {
  leadId: string;
  contributorId: string;
  domain?: string;
  strength?: string;
  support?: string;
  objectiveIndex?: number;
  planType: "shared_tahi" | "shared_tala";
}): string | number | string[] {
  const label = field.label ?? "";
  if (field.id === "functional_domain") return context.domain ?? domains[0][0];
  if (field.type === "team_member_select") {
    return context.objectiveIndex === 0 ? context.leadId : context.contributorId;
  }
  if (field.type === "date") return "2026-09-01";
  if (field.type === "number") return 1;
  if (field.type === "multi_select") {
    if (field.id === "support_services_allocated") return (field.options ?? []).slice(0, 2);
    if (field.id === "accommodation_types") return ["התאמה"];
    return (field.options ?? []).slice(0, 1);
  }
  if (field.type === "single_select") {
    if (field.id === "evaluation_stage") return "גיבוש תחילת שנה";
    return field.options?.[0] ?? "תיעוד סינתטי";
  }
  if (label.includes("שם הילד") || label.includes("תלמיד")) return "עידו ברק (Case Study לבדיקה)";
  if (label.includes("גיל")) return "5.5";
  if (label.includes("מסגרת") || label.includes("כיתה")) return "גן חובה משלב";
  if (label.includes("שנת לימודים")) return schoolYear;
  if (label.includes("חוזק")) return context.strength ?? "מזהה אותיות שמו; מעוניין בקשר עם ילדים.";
  if (label.includes("חיזוק") || label.includes("קושי")) return context.support ?? "זקוק לתיווך חזותי ולהכנה לפני מעברים.";
  if (label.includes("תחום תפקוד")) return context.domain ?? "חברתי";
  if (label.includes("מדד") || label.includes("הצלחה") || label.includes("אמת מידה")) {
    return goals[context.objectiveIndex ?? 0].measure;
  }
  if (label.includes("יעד") || label.includes("מטרה")) {
    return goals[context.objectiveIndex ?? 0].short;
  }
  if (label.includes("זמן") || label.includes("לוח")) return "עד סוף תשפ״ז; בדיקה שבועית וסיכום חודשי.";
  if (label.includes("אחראי") || label.includes("בעל")) {
    return context.objectiveIndex === 0 ? "רונית לוי — גננת מובילה" : "דנה כהן — ריפוי בעיסוק";
  }
  if (label.includes("התערבות") || label.includes("מודל")) return "תרגול במצב טבעי, תיווך מדורג, הדגמה ומשוב.";
  if (label.includes("התאמה") || label.includes("שינוי") || label.includes("חלופה")) {
    return "התאמה: לוח חזותי ובחירה; שינוי: הפחתת רעש; חלופה: תגובה בתנועה או בהצבעה.";
  }
  if (label.includes("סייע")) return "הסייעת תציג רמז חזותי ותמתין לתגובה עצמאית לפני מתן עזרה נוספת.";
  if (label.includes("תוכנית הכיתתית") || label.includes("זיקה")) return "השתתפות במפגש הבוקר, במשחק ובשגרת הגן.";
  return `תיעוד סינתטי להמחשה בלבד — ${label || context.planType}.`;
}

function caseContent(planType: "shared_tahi" | "shared_tala", leadId: string, contributorId: string): PlanDocumentContent {
  const schema = organizationPlanSchemas[planType === "shared_tahi" ? "tachi_inclusion_plan" : "shared_ecological_tala"];
  const values: PlanDocumentContent["values"] = {};
  const repeatSections: NonNullable<PlanDocumentContent["repeatSections"]> = {};
  for (const section of schema.sections) {
    if (isNestedSection(section)) continue;
    if (!isRepeatSection(section)) {
      for (const field of section.fields) values[field.id] = fieldValue(field, { leadId, contributorId, planType });
      continue;
    }
    if (planType === "shared_tahi" && section.section_id === "functional_profile") {
      repeatSections[section.section_id] = domains.map(([domain, strength, support]) => ({
        id: randomUUID(),
        values: Object.fromEntries(section.fields.map((field) => [
          field.id,
          field.id === "functional_domain" ? domain : fieldValue(field, {
            leadId, contributorId, planType, domain, strength, support,
          }),
        ])),
      }));
      continue;
    }
    if (planType === "shared_tahi" && section.section_id === "tachi_goals") {
      const nested = schema.sections.find((item) => item.nested_under === section.section_id);
      if (!nested) throw new Error("TAHI schema is missing its objective subsection");
      repeatSections[section.section_id] = [{
        id: randomUUID(),
        linkedGoalIds: [],
        values: Object.fromEntries(section.fields.map((field) => [
          field.id,
          fieldValue(field, { leadId, contributorId, planType, domain: "חברתי" }),
        ])),
        objectives: goals.map((goal, objectiveIndex) => ({
          id: randomUUID(),
          values: Object.fromEntries(nested.fields.map((field) => [
            field.id,
            field.id === "objective_success_criteria" || field.label.includes("מדד") || field.label.includes("הצלחה")
              ? goal.measure
              : field.id === "objective_description" || field.label.includes("יעד")
                ? goal.short
                : fieldValue(field, { leadId, contributorId, planType, objectiveIndex }),
          ])),
        })),
      }];
      continue;
    }
    if (planType === "shared_tala" && section.section_id === "shared_ecological_goals") {
      repeatSections[section.section_id] = [{
        id: randomUUID(),
        linkedGoalIds: [],
        values: Object.fromEntries(section.fields.map((field) => [
          field.id,
          field.id === "target_environments" ? ["מפגש בוקר", "משחק זוגי", "מעברים"]
            : field.id === "measurable_objectives" ? goals[0].short
              : field.id === "measurable_success_indicators" ? goals[0].measure
                : field.id === "timeframe" ? "עד סוף תשפ״ז; מעקב שבועי."
                  : fieldValue(field, { leadId, contributorId, planType }),
        ])),
      }];
      continue;
    }
    const nested = schema.sections.find((item) => item.nested_under === section.section_id);
    repeatSections[section.section_id] = [{
      id: randomUUID(),
      linkedGoalIds: [],
      values: Object.fromEntries(section.fields.map((field) => [
        field.id,
        fieldValue(field, { leadId, contributorId, planType }),
      ])),
      ...(nested ? {
        objectives: goals.map((_, objectiveIndex) => ({
          id: randomUUID(),
          values: Object.fromEntries(nested.fields.map((field) => [
            field.id,
            fieldValue(field, { leadId, contributorId, planType, objectiveIndex }),
          ])),
        })),
      } : {}),
    }];
  }

  const caseValues = {
    student_strengths: "מזהה אותיות שמו ומספרים עד 10; מעוניין בקשר עם ילדים.",
    child_strengths_and_interests: "מזהה אותיות שמו ומספרים עד 10; מעוניין במשחק בנייה ובקשר עם ילדים.",
    child_voice: "עידו בוחר בפעילות משחקית ומבקש לשחק לצד חבר.",
    student_voice: "עידו מביע העדפה למשחק זוגי ולפעילות בנייה.",
    parent_requests: "המשפחה מבקשת לתמוך בעצמאות, בתקשורת ובכניסה למשחק.",
    parent_voice: "המשפחה מבקשת רצף צפוי ועדכון על התקדמות בתחומי התקשורת והעצמאות.",
    student_age: "5.5",
    age: "5.5",
    classroom_curriculum_link: "זיקה למפגש הבוקר, למשחק ולשגרה בגן חובה.",
    class_curriculum_link: "זיקה למפגש הבוקר, למשחק ולשגרה בגן חובה.",
    support_services_allocated: ["ריפוי בעיסוק", "קלינאות תקשורת"],
  };
  for (const [key, value] of Object.entries(caseValues)) {
    const matching = schema.sections.flatMap((section) => section.fields)
      .find((field) => field.id === key);
    if (matching) values[matching.id] = value as never;
  }
  const sectionNotes = Object.fromEntries(schema.sections
    .filter((section) => !section.nested_under)
    .slice(0, 3)
    .map((section, index) => [section.section_id, [
      "תיק Case Study סינתטי להמחשה בלבד; אין מדובר בנתוני ילד/ה אמיתיים.",
      "תרומת הגננת: מטרות השתתפות במפגש בוקר, לוח סדר יום חזותי, משחק זוגי מובנה והתאמות סביבה בגן.",
      "תרומות מיוחסות — ריפוי בעיסוק: אחיזה פונקציונלית, ישיבה וויסות חושי; קלינאות תקשורת: הרחבת אוצר מילים, הוראות דו-שלביות ויוזמה במשחק.",
    ][index] ?? "תיעוד סינתטי להמחשה בלבד."]));
  return { values, repeatSections, sectionNotes };
}

function extractDocumentXml(docx: Buffer): string {
  let offset = 0;
  while (offset + 30 <= docx.length && docx.readUInt32LE(offset) === 0x04034b50) {
    const method = docx.readUInt16LE(offset + 8);
    const compressedSize = docx.readUInt32LE(offset + 18);
    const nameLength = docx.readUInt16LE(offset + 26);
    const extraLength = docx.readUInt16LE(offset + 28);
    const start = offset + 30;
    const fileName = docx.toString("utf8", start, start + nameLength);
    const compressed = docx.subarray(start + nameLength + extraLength, start + nameLength + extraLength + compressedSize);
    if (fileName === "word/document.xml") {
      return (method === 0 ? compressed : inflateRawSync(compressed)).toString("utf8");
    }
    offset = start + nameLength + extraLength + compressedSize;
  }
  throw new Error("DOCX does not contain word/document.xml");
}
function docText(xml: string) {
  return [...xml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)]
    .map((match) => match[1]
      .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'"))
    .join(" ");
}
async function exportDocx(user: User, planId: string) {
  const response = await request(user, `/private-plans/${planId}/docx`);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("wordprocessingml.document");
  const bytes = Buffer.from(await response.arrayBuffer());
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  expect(bytes.byteLength).toBeGreaterThan(1_000);
  const xml = extractDocumentXml(bytes);
  expect(xml).toContain("<w:rtl");
  return { bytes, xml, text: docText(xml) };
}

describe("one-run private shared plan Case Study on the isolated Supabase project", () => {
  it("creates the team, runs TAHI and shared-TALA review/export flows, and cleans only its own fixtures", async () => {
    const existingArtifacts = await Promise.all([talaFile, tahiFile].map(async (file) => {
      try { await import("node:fs/promises").then(({ access }) => access(file)); return true; }
      catch { return false; }
    }));
    expect(existingArtifacts).toEqual([false, false]);
    expect(process.env.VITE_SUPABASE_URL).toBe(TEST_URL);
    expect(PROJECT_REF_FROM_URL(process.env.VITE_SUPABASE_URL ?? "")).toBe(TEST_REF);
    expect(PROJECT_REF_FROM_URL(process.env.SUPABASE_PRODUCTION_URL ?? "")).not.toBe(TEST_REF);

    let cleanupError: unknown;
    try {
      const { default: app } = await import("../src/app");
      server = await new Promise<Server>((resolve) => {
        const listening = app.listen(0, () => resolve(listening));
      });
      api = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

      const lead = await createUser("lead", "רונית לוי (בדיקה)", "גננת", "lead_educator_creator_and_submitter; secondary_role_test=מחנכת / חינוך מיוחד");
      const ot = await createUser("ot", "דנה כהן (בדיקה)", "ריפוי בעיסוק", "contributor_occupational_therapist");
      const slp = await createUser("slp", "מאיה אברהם (בדיקה)", "קלינאות תקשורת", "contributor_speech_therapist");
      const reviewer = await createUser("reviewer", "יעל מזרחי (בדיקה)", "חינוך מיוחד / הוראה מותאמת", "professional_reviewer_approver");
      const viewer = await createUser("viewer", "אורן שמש (בדיקה)", "פסיכולוגיה", "viewer_and_decliner_checks");

      const childName = "עידו ברק (Case Study לבדיקה)";
      const childResult = await json<{ child?: Child }>(lead, "/children", {
        name: childName,
        age: 5,
        gender: "זכר",
        educationalSettingType: "mainstream_personal_eligibility",
        educationalSettingSchoolYear: schoolYear,
      });
      expect(childResult.response.status).toBe(201);
      child = childResult.payload.child;
      expect(child?.id).toMatch(/^[0-9a-f-]{36}$/i);
      expect(child?.organization_id ?? null).toBeNull();
      const baseline = [
        "גיל מדויק 5.5; גן חובה משלב; תשפ״ז; זכאות אישית.",
        "לימודי: מזהה אותיות שמו ומספרים עד 10; מתקשה בהתמדה במשימות מובנות מעבר ל-7 דקות.",
        "שפתי/תקשורתי: מביע צרכים במשפטים קצרים; זקוק לתיווך חזותי להבנת הוראות רב-שלביות וליוזמה בשיח עם בני גיל.",
        "רגשי/התנהגותי: מתקשה במעברים ועלול להגיב בתסכול או הימנעות ללא הכנה מוקדמת.",
        "חברתי: מעוניין בקשר אך זקוק לתיווך בכניסה למשחק משותף ובהמתנה לתור.",
        "מוטורי/חושי: אחיזת עיפרון מעט מתוחה, קושי בגזירה רציפה ורגישות לרעש רקע גבוה.",
        "כישורי חיים: זקוק לרצף חזותי בהתארגנות בוקר, בשמירה על חפצים ובמעבר לשטיפת ידיים וארוחה.",
      ].join("\n");
      const childPatch = await fetch(`${TEST_URL}/rest/v1/children?id=eq.${child!.id}`, {
        method: "PATCH",
        headers: { ...serviceHeaders(), Prefer: "return=minimal" },
        body: JSON.stringify({
          background: baseline,
          initial_observation: baseline,
          strengths: "מזהה אותיות שמו ומספרים עד 10; מעוניין בקשר עם ילדים.",
          adaptations: "לוח חזותי, הכנה למעברים, פינת שקט, בחירה בין שתי אפשרויות ותיווך מדורג.",
        }),
      });
      expect(childPatch.ok).toBe(true);

      const setting = await json(lead, "/private-plans/settings", {
        childId: child!.id,
        schoolYear,
        settingType: "mainstream_personal_eligibility",
      }, "PUT");
      expect(setting.response.status).toBe(200);

      // The invited viewer first declines, then receives a fresh invitation and accepts.
      const viewerGrant = await createShare(lead, viewer, "viewer");
      const declined = await json(viewer, `/private-plans/invitations/${viewerGrant}/decline`, {});
      expect(declined.response.status).toBe(200);
      const reinvited = await json<{ access?: { id: string; status: string; declined_at: string | null } }>(
        lead,
        "/private-plans/access",
        { childId: child!.id, email: viewer.email, permission: "viewer", canReview: false },
      );
      expect(reinvited.response.status).toBe(201);
      expect(reinvited.payload.access?.id).toBe(viewerGrant);
      expect(reinvited.payload.access?.status).toBe("pending");
      expect(reinvited.payload.access?.declined_at).toBeNull();
      await acceptShare(viewer, viewerGrant);

      const otGrant = await createShare(lead, ot, "contributor");
      const slpGrant = await createShare(lead, slp, "contributor");
      const reviewerGrant = await createShare(lead, reviewer, "contributor", true);
      await acceptShare(ot, otGrant);
      await acceptShare(slp, slpGrant);
      await acceptShare(reviewer, reviewerGrant);

      // Contributors and viewers cannot create a plan; only the lead educator can.
      const otCannotCreate = await savePlan(ot, {
        planType: "shared_tahi",
        settingType: "mainstream_personal_eligibility",
        expectedVersion: 0,
        status: "draft",
        content: { values: {}, repeatSections: {} },
      });
      expect(otCannotCreate.response.status).toBe(403);
      const tahiContent = caseContent("shared_tahi", lead.id, ot.id);
      const tahiDraft = await savePlan(lead, {
        planType: "shared_tahi",
        settingType: "mainstream_personal_eligibility",
        expectedVersion: 0,
        status: "draft",
        content: tahiContent,
      });
      expect(tahiDraft.response.status, JSON.stringify(tahiDraft.payload)).toBe(200);
      const tahiId = String(tahiDraft.payload.plan?.id);
      expect(tahiId).toMatch(/^[0-9a-f-]{36}$/i);

      const viewerCannotEdit = await savePlan(viewer, {
        planType: "shared_tahi",
        settingType: "mainstream_personal_eligibility",
        planId: tahiId,
        expectedVersion: 1,
        status: "draft",
        content: tahiContent,
      });
      expect(viewerCannotEdit.response.status).toBe(403);

      const incompleteTahi = structuredClone(tahiContent);
      incompleteTahi.repeatSections!.functional_profile!.pop();
      const missingDomainSubmit = await savePlan(lead, {
        planType: "shared_tahi",
        settingType: "mainstream_personal_eligibility",
        planId: tahiId,
        expectedVersion: 1,
        status: "submitted",
        content: incompleteTahi,
      });
      expect(missingDomainSubmit.response.status).toBe(400);

      const onlyOwnerSubmit = await savePlan(lead, {
        planType: "shared_tahi",
        settingType: "mainstream_personal_eligibility",
        planId: tahiId,
        expectedVersion: 1,
        status: "submitted",
        content: tahiContent,
      });
      expect(onlyOwnerSubmit.response.status).toBe(400);
      expect(onlyOwnerSubmit.payload.code).toBe("private_plan_two_contributors_required");

      const otContribution = await savePlan(ot, {
        planType: "shared_tahi",
        settingType: "mainstream_personal_eligibility",
        planId: tahiId,
        expectedVersion: 1,
        status: "draft",
        content: tahiContent,
      });
      expect(otContribution.response.status).toBe(200);
      const staleSlpWrite = await savePlan(slp, {
        planType: "shared_tahi",
        settingType: "mainstream_personal_eligibility",
        planId: tahiId,
        expectedVersion: 1,
        status: "draft",
        content: tahiContent,
      });
      expect(staleSlpWrite.response.status).toBe(409);
      expect(staleSlpWrite.payload.code).toBe("private_plan_version_conflict");
      const currentTahiVersion = Number(otContribution.payload.plan?.version);
      const slpContribution = await savePlan(slp, {
        planType: "shared_tahi",
        settingType: "mainstream_personal_eligibility",
        planId: tahiId,
        expectedVersion: currentTahiVersion,
        status: "draft",
        content: tahiContent,
      });
      expect(slpContribution.response.status).toBe(200);
      const tahiSubmitted = await savePlan(lead, {
        planType: "shared_tahi",
        settingType: "mainstream_personal_eligibility",
        planId: tahiId,
        expectedVersion: Number(slpContribution.payload.plan?.version),
        status: "submitted",
        content: tahiContent,
      });
      expect(tahiSubmitted.response.status).toBe(200);
      const tahiApproval = await json<{ plan?: Record<string, any> }>(reviewer, `/private-plans/${tahiId}/review`, {
        decision: "approve",
        note: "",
      });
      expect(tahiApproval.response.status).toBe(200);
      expect(tahiApproval.payload.plan?.status).toBe("approved");
      const tahiExport = await exportDocx(viewer, tahiId);
      expect(tahiExport.text).toContain(childName);
      expect(tahiExport.text).toContain("תשפ״ז");
      expect(tahiExport.text).toContain("עידו ברק");
      expect(tahiExport.text).toContain("5.5");
      expect(tahiExport.text).toContain("רונית לוי (בדיקה)");
      expect(tahiExport.text).toContain("דנה כהן (בדיקה)");
      expect(tahiExport.text).toContain("מאיה אברהם (בדיקה)");
      expect(tahiExport.text).toContain("יעל מזרחי (בדיקה)");
      expect(tahiExport.text).toContain("אושרה");
      expect(tahiExport.text).toContain("יוזמה או כניסה למשחק");
      expect((tahiExport.text.match(/יעד קצר/g) ?? []).length).toBe(3);
      for (const [domain] of domains) expect(tahiExport.text).toContain(domain);
      expect(tahiExport.text).not.toContain("ארגון:");

      // Switch the case-study setting for the separate shared ecological TALA path.
      const talaSetting = await json(lead, "/private-plans/settings", {
        childId: child!.id,
        schoolYear,
        settingType: "special_ed_kindergarten",
      }, "PUT");
      expect(talaSetting.response.status).toBe(200);
      const oldTahi = await json<{ plans?: Array<Record<string, any>> }>(
        lead,
        `/private-plans?childId=${child!.id}&schoolYear=${encodeURIComponent(schoolYear)}`,
        undefined,
        "GET",
      );
      expect(oldTahi.response.status).toBe(200);
      expect(oldTahi.payload.plans?.find((plan) => plan.id === tahiId)?.canEdit).toBe(false);
      const talaContent = caseContent("shared_tala", lead.id, ot.id);
      const talaDraft = await savePlan(lead, {
        planType: "shared_tala",
        settingType: "special_ed_kindergarten",
        expectedVersion: 0,
        status: "draft",
        content: talaContent,
      });
      expect(talaDraft.response.status).toBe(200);
      const talaId = String(talaDraft.payload.plan?.id);
      expect(talaId).toMatch(/^[0-9a-f-]{36}$/i);
      const talaOtContribution = await savePlan(ot, {
        planType: "shared_tala",
        settingType: "special_ed_kindergarten",
        planId: talaId,
        expectedVersion: 1,
        status: "draft",
        content: talaContent,
      });
      expect(talaOtContribution.response.status).toBe(200);
      const talaSlpContribution = await savePlan(slp, {
        planType: "shared_tala",
        settingType: "special_ed_kindergarten",
        planId: talaId,
        expectedVersion: Number(talaOtContribution.payload.plan?.version),
        status: "draft",
        content: talaContent,
      });
      expect(talaSlpContribution.response.status).toBe(200);
      const talaSubmitted = await savePlan(lead, {
        planType: "shared_tala",
        settingType: "special_ed_kindergarten",
        planId: talaId,
        expectedVersion: Number(talaSlpContribution.payload.plan?.version),
        status: "submitted",
        content: talaContent,
      });
      expect(talaSubmitted.response.status).toBe(200);
      const talaReturn = await json<{ plan?: Record<string, any> }>(reviewer, `/private-plans/${talaId}/review`, {
        decision: "return",
        note: "יש להוסיף מקור תיעוד להתקדמות, לציין את מידת התיווך ולחדד את אמת המידה.",
      });
      expect(talaReturn.response.status).toBe(200);
      expect(talaReturn.payload.plan?.status).toBe("returned");
      const returnedDoc = await exportDocx(viewer, talaId);
      expect(returnedDoc.text).toContain("הערה לתיקון");
      expect(returnedDoc.text).toContain("מקור תיעוד");
      expect(returnedDoc.text).toContain("יעל מזרחי (בדיקה)");

      const correctedContent = structuredClone(talaContent);
      correctedContent.sectionNotes ??= {};
      const firstSection = Object.keys(correctedContent.repeatSections ?? {})[0] ?? "shared_ecological_goals";
      correctedContent.sectionNotes[firstSection] =
        "היסטוריית בדיקה סינתטית: לאחר בקשת הבודקת נוסף מקור תיעוד, תוארה מידת התיווך ונוסחה אמת מידה מדידה; התוכנית אושרה.";
      const talaResubmitted = await savePlan(lead, {
        planType: "shared_tala",
        settingType: "special_ed_kindergarten",
        planId: talaId,
        expectedVersion: Number(talaReturn.payload.plan?.version),
        status: "submitted",
        content: correctedContent,
      });
      expect(talaResubmitted.response.status).toBe(200);
      const talaApproval = await json<{ plan?: Record<string, any> }>(reviewer, `/private-plans/${talaId}/review`, {
        decision: "approve",
        note: "",
      });
      expect(talaApproval.response.status).toBe(200);
      expect(talaApproval.payload.plan?.status).toBe("approved");
      const talaExport = await exportDocx(viewer, talaId);
      expect(talaExport.text).toContain(childName);
      expect(talaExport.text).toContain("תשפ״ז");
      expect(talaExport.text).toContain("רונית לוי (בדיקה)");
      expect(talaExport.text).toContain("דנה כהן (בדיקה)");
      expect(talaExport.text).toContain("מאיה אברהם (בדיקה)");
      expect(talaExport.text).toContain("יעל מזרחי (בדיקה)");
      expect(talaExport.text).toContain("אושרה");
      expect(talaExport.text).toContain("היסטוריית בדיקה סינתטית");
      expect(talaExport.text).toContain("מקור תיעוד");
      expect(talaExport.text).toContain("הגן");
      expect(talaExport.text).not.toContain("undefined");
      expect(talaExport.text).not.toContain("null");
      expect(talaExport.text).not.toContain("ארגון:");

      // Save only the two requested deliverables; never overwrite prior files.
      await mkdir(artifactDir, { recursive: true });
      await writeFile(talaFile, talaExport.bytes, { flag: "wx" });
      await writeFile(tahiFile, tahiExport.bytes, { flag: "wx" });
      const { stat, readFile } = await import("node:fs/promises");
      for (const file of [talaFile, tahiFile]) {
        const info = await stat(file);
        expect(info.size).toBeGreaterThan(1_000);
        expect((await readFile(file)).subarray(0, 2).toString()).toBe("PK");
      }
    } catch (error) {
      cleanupError = error;
    } finally {
      if (child?.id) {
        const childDelete = await fetch(`${TEST_URL}/rest/v1/children?id=eq.${child.id}`, {
          method: "DELETE",
          headers: { ...serviceHeaders(), Prefer: "return=minimal" },
        });
        if (!childDelete.ok) cleanupError ??= new Error(`Synthetic child cleanup failed (${childDelete.status})`);
        for (const table of ["private_shared_plan_access", "private_shared_plans", "private_shared_plan_versions"]) {
          const verify = await fetch(`${TEST_URL}/rest/v1/${table}?child_id=eq.${child.id}&select=id`, {
            headers: serviceHeaders(),
          });
          if (!verify.ok) cleanupError ??= new Error(`Could not verify isolated fixture cleanup for ${table} (${verify.status})`);
          else if ((await verify.json() as unknown[]).length) cleanupError ??= new Error(`Test fixtures remain in ${table}`);
        }
      }
      for (const user of [...users].reverse()) {
        const profileDelete = await fetch(`${TEST_URL}/rest/v1/profiles?id=eq.${user.id}`, {
          method: "DELETE",
          headers: { ...serviceHeaders(), Prefer: "return=minimal" },
        });
        if (!profileDelete.ok) cleanupError ??= new Error(`Synthetic profile cleanup failed (${profileDelete.status})`);
        const authDelete = await fetch(`${TEST_URL}/auth/v1/admin/users/${user.id}`, {
          method: "DELETE",
          headers: serviceHeaders(),
        });
        if (!authDelete.ok && authDelete.status !== 404) cleanupError ??= new Error(`Synthetic Auth cleanup failed (${authDelete.status})`);
      }
      if (server) {
        await new Promise<void>((resolve, reject) => server!.close((error) => error ? reject(error) : resolve()));
      }
    }
    if (cleanupError) throw cleanupError;
  }, 300_000);
});
