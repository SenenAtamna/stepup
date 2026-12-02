import { supabase } from "@/integrations/supabase/client";
import type { OrganizationPlanDocumentType, PlanDocumentContent } from "@workspace/stepup-catalog/plan-documents";
import type { ChildActiveTrack, EducationalSettingType } from "@workspace/stepup-catalog/educational-settings";

type ApiResult = { response: Response; body: any };
let activeOrganizationId: string | undefined;

export type OrganizationClassRecord = {
  id: string;
  name: string;
  normalizedName: string;
  kind: "class" | "group";
  schoolYear: string | null;
  isActive: boolean;
  childCount: number;
  createdAt: string;
  updatedAt: string;
};

export type OrganizationClassInput = {
  name: string;
  kind?: "class" | "group";
  schoolYear?: string | null;
};

export type OrganizationClassUpdate = Partial<OrganizationClassInput> & {
  isActive?: boolean;
};

export class SchoolClinicApiError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly details?: any;

  constructor(message: string, status?: number, code?: string, details?: any) {
    super(message);
    this.name = "SchoolClinicApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function setSchoolClinicOrganizationId(organizationId?: string) {
  activeOrganizationId = organizationId || undefined;
}

export async function requestOrganizationJoin(joinCode: string) {
  const { body } = await request("organization-join-requests", {
    method: "POST",
    body: JSON.stringify({ join_code: joinCode.trim().toUpperCase() }),
  });
  return body;
}

async function request(path: string, init: RequestInit = {}): Promise<ApiResult> {
  // Capture context before awaiting auth so switching cannot retarget a pending write.
  const requestedOrganizationId = activeOrganizationId;
  if (!supabase) {
    throw new SchoolClinicApiError("חיבור Supabase לא מוגדר עבור מרחב בית הספר/הארגון", undefined, "supabase_unconfigured");
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new SchoolClinicApiError("יש להתחבר כדי לפתוח את מרחב הארגון", 401, "not_authenticated");
  // The API server is a separate artifact mounted at /api. Do not append the
  // web artifact's /stepup-school-clinic/ base path to API requests.
  const response = await fetch(`/api/${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(requestedOrganizationId ? { "X-Organization-Id": requestedOrganizationId } : {}),
      ...(init.headers ?? {}),
    },
  });
  let body: any = null;
  try {
    body = await response.json();
  } catch {
    // The API can return a proxy error page while it is waking up.
  }
  if (!response.ok) {
    throw new SchoolClinicApiError(
      body?.error || `HTTP ${response.status}`,
      response.status,
      body?.code,
      body,
    );
  }
  if (requestedOrganizationId !== activeOrganizationId) {
    throw new SchoolClinicApiError("הארגון הפעיל השתנה. יש לנסות שוב.", 409, "organization_context_changed");
  }
  return { response, body };
}

export async function getSchoolClinicWorkspace(organizationId?: string, childId?: string) {
  activeOrganizationId = organizationId || undefined;
  const query = new URLSearchParams();
  if (activeOrganizationId) query.set("organization_id", activeOrganizationId);
  if (childId) query.set("child_id", childId);
  const { body } = await request(`school-clinic/workspace${query.size ? `?${query}` : ""}`);
  return body;
}

export async function saveOrganizationEducationalSettings(enabledSettingTypes: EducationalSettingType[]) {
  const { body } = await request("school-clinic/educational-settings", {
    method: "PUT",
    body: JSON.stringify({ enabledSettingTypes }),
  });
  return body as { organizationId: string; enabledSettingTypes: EducationalSettingType[]; updatedAt: string | null };
}

export async function saveChildEducationalSetting(
  childId: string,
  schoolYear: string,
  settingType: EducationalSettingType,
) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/educational-setting`, {
    method: "PUT",
    body: JSON.stringify({ schoolYear, settingType }),
  });
  return body as { childId: string; schoolYear: string; settingType: EducationalSettingType; updatedAt: string };
}

export async function getSchoolClinicChildTrackArchive(childId: string) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/track-archive`);
  return body as {
    activeTrack: ChildActiveTrack;
    documents: Array<OrganizationPlanDocumentRecord & { archivedAt: string; archivedFromTrack: ChildActiveTrack }>;
    ecologicalPlans: Array<{
      id: string;
      schoolYear: string;
      period: string;
      authorId: string;
      authorName: string;
      status: "draft" | "final";
      version: number;
      content: Record<string, unknown>;
      archivedAt: string;
      archivedFromTrack: ChildActiveTrack;
    }>;
  };
}

export async function createSchoolClinicChild(value: Record<string, unknown>) {
  const { body } = await request("school-clinic/children", {
    method: "POST",
    body: JSON.stringify(value),
  });
  return body;
}

export async function updateSchoolClinicChild(childId: string, value: Record<string, unknown>) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}`, {
    method: "PATCH",
    body: JSON.stringify(value),
  });
  return body;
}

export async function createSchoolClinicClass(value: OrganizationClassInput) {
  const { body } = await request("school-clinic/classes", {
    method: "POST",
    body: JSON.stringify(value),
  });
  return body as { class: OrganizationClassRecord };
}

export async function updateSchoolClinicClass(classId: string, value: OrganizationClassUpdate) {
  const { body } = await request(`school-clinic/classes/${encodeURIComponent(classId)}`, {
    method: "PATCH",
    body: JSON.stringify(value),
  });
  return body as { class: OrganizationClassRecord };
}

export async function deleteSchoolClinicChild(childId: string) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}`, {
    method: "DELETE",
  });
  return body;
}

export async function removeSchoolClinicMember(memberId: string) {
  const { body } = await request(`school-clinic/team/${encodeURIComponent(memberId)}`, {
    method: "DELETE",
  });
  return body;
}

export async function getOrganizationJoinRequests() {
  const { body } = await request("organization-manager/join-requests", {
    method: "POST",
    body: JSON.stringify({ action: "list" }),
  });
  return body;
}

export async function reviewOrganizationJoinRequest(id: string, action: "approve" | "reject") {
  const { body } = await request("organization-manager/join-requests", {
    method: "POST",
    body: JSON.stringify({ action, id }),
  });
  return body;
}

export async function createSchoolClinicGoal(childId: string, value: Record<string, unknown>) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/goals`, {
    method: "POST",
    body: JSON.stringify(value),
  });
  return body;
}

export async function syncSchoolClinicActiveGoals(childId: string) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/active-goals/sync`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  return body as { syncedCount: number };
}

export async function createSchoolClinicSession(childId: string, value: Record<string, unknown>) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/sessions`, {
    method: "POST",
    body: JSON.stringify(value),
  });
  return body;
}

export async function createSchoolClinicNote(childId: string, value: Record<string, unknown>) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/notes`, {
    method: "POST",
    body: JSON.stringify(value),
  });
  return body;
}

export async function listSchoolClinicReports(childId: string) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/reports`);
  return body;
}

export async function generateSchoolClinicReport(childId: string, type: "summary" | "parent_snapshot") {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/reports`, {
    method: "POST",
    body: JSON.stringify({ type }),
  });
  return body;
}

export async function getSchoolClinicReportDocx(childId: string, reportId: string) {
  const { body } = await request(
    `school-clinic/children/${encodeURIComponent(childId)}/reports/${encodeURIComponent(reportId)}/docx`,
  );
  return body;
}

export async function listSchoolClinicParentConversations(childId: string) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/parent-conversation`);
  return body;
}

export async function createSchoolClinicParentConversation(
  childId: string,
  value: { conversationDate: string | null; method: "in_person" | "phone" | null; notes: string | null },
) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/parent-conversation`, {
    method: "POST",
    body: JSON.stringify(value),
  });
  return body;
}

export async function saveSchoolClinicObservations(
  childId: string,
  observations: Array<{ location?: string; date?: string; time?: string; description: string }>,
) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/observations`, {
    method: "POST",
    body: JSON.stringify({ observations }),
  });
  return body;
}

export type OrganizationPlanDocumentRecord = {
  id: string;
  childId: string;
  documentType: "individual_discipline_tala" | "tachi_inclusion_plan" | "child_overarching_goals";
  schoolYear: string;
  period: "beginning" | "mid" | "end";
  disciplineKey: string | null;
  authorId: string;
  authorName: string | null;
  updatedBy: string;
  updatedByName: string | null;
  content: PlanDocumentContent;
  status: "draft" | "submitted" | "approved";
  archivedAt: string | null;
  archivedFromTrack: ChildActiveTrack | null;
  institutionalApprovedBy: string | null;
  institutionalApprovedAt: string | null;
  version: number;
  updatedAt: string;
  canEdit: boolean;
};

export type OrganizationTeamContribution = {
  id: string;
  schoolYear: string;
  period: "beginning" | "mid" | "end";
  authorName: string;
  profession: string;
  version: number;
  createdAt: string;
  goalLabels: Record<string, string>;
  environmentLabels: Record<string, string>;
  content: Record<string, unknown>;
};

export async function listOrganizationPlanDocuments(childId: string) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/plan-documents`);
  return body as {
    documents: OrganizationPlanDocumentRecord[];
    teamContributions?: OrganizationTeamContribution[];
    professionKey: string | null;
    organizationType: string;
    tachiAvailable: boolean;
    childSettings: Array<{ childId: string; schoolYear: string; settingType: EducationalSettingType; updatedAt: string }>;
  };
}

export async function approveOrganizationTachiPlan(childId: string, documentId: string) {
  const { body } = await request(
    `school-clinic/children/${encodeURIComponent(childId)}/plan-documents/${encodeURIComponent(documentId)}/approve`,
    { method: "POST", body: JSON.stringify({}) },
  );
  return body as OrganizationPlanDocumentRecord;
}

export async function saveOrganizationPlanDocument(
  childId: string,
  value: {
    documentType: Exclude<OrganizationPlanDocumentType, "shared_ecological_tala">;
    schoolYear: string;
    period: "beginning" | "mid" | "end";
    expectedVersion: number;
    status: "draft" | "submitted";
    content: PlanDocumentContent;
  },
) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/plan-documents`, {
    method: "POST",
    body: JSON.stringify(value),
  });
  return body as { document: OrganizationPlanDocumentRecord };
}

export async function downloadOrganizationPlanDocx(childId: string, documentId: string) {
  const requestedOrganizationId = activeOrganizationId;
  if (!supabase) {
    throw new SchoolClinicApiError("חיבור Supabase לא מוגדר עבור מרחב הארגון", undefined, "supabase_unconfigured");
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new SchoolClinicApiError("יש להתחבר כדי להוריד את המסמך", 401, "not_authenticated");

  const response = await fetch(
    `/api/school-clinic/children/${encodeURIComponent(childId)}/plan-documents/${encodeURIComponent(documentId)}/docx`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        ...(requestedOrganizationId ? { "X-Organization-Id": requestedOrganizationId } : {}),
      },
    },
  );
  if (!response.ok) {
    let body: any = null;
    try { body = await response.json(); } catch { /* preserve the HTTP status */ }
    throw new SchoolClinicApiError(body?.error || `HTTP ${response.status}`, response.status, body?.code, body);
  }
  if (requestedOrganizationId !== activeOrganizationId) {
    throw new SchoolClinicApiError("הארגון הפעיל השתנה. יש לנסות שוב.", 409, "organization_context_changed");
  }

  const blob = await response.blob();
  if (!blob.size) throw new SchoolClinicApiError("קובץ ה־Word שהתקבל ריק", response.status, "empty_document");
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] || `StepUp-plan-${documentId}.docx`;
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export const downloadOrganizationTachiDocx = downloadOrganizationPlanDocx;

