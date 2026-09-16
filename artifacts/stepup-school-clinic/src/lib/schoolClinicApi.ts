import { supabase } from "@/integrations/supabase/client";

type ApiResult = { response: Response; body: any };
let activeOrganizationId: string | undefined;

export function setSchoolClinicOrganizationId(organizationId?: string) {
  activeOrganizationId = organizationId || undefined;
}

async function request(path: string, init: RequestInit = {}): Promise<ApiResult> {
  if (!supabase) {
    throw new Error("חיבור Supabase לא מוגדר עבור מרחב בית הספר/קליניקה");
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("יש להתחבר כדי לפתוח את מרחב הארגון");
  // The API server is a separate artifact mounted at /api. Do not append the
  // web artifact's /stepup-school-clinic/ base path to API requests.
  const response = await fetch(`/api/${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(activeOrganizationId ? { "X-Organization-Id": activeOrganizationId } : {}),
      ...(init.headers ?? {}),
    },
  });
  let body: any = null;
  try {
    body = await response.json();
  } catch {
    // The API can return a proxy error page while it is waking up.
  }
  if (!response.ok) throw new Error(body?.error || `HTTP ${response.status}`);
  return { response, body };
}

export async function getSchoolClinicWorkspace(organizationId?: string) {
  if (organizationId) activeOrganizationId = organizationId;
  const query = activeOrganizationId
    ? `?organization_id=${encodeURIComponent(activeOrganizationId)}`
    : "";
  const { body } = await request(`school-clinic/workspace${query}`);
  return body;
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

export async function createSchoolClinicGoal(childId: string, value: Record<string, unknown>) {
  const { body } = await request(`school-clinic/children/${encodeURIComponent(childId)}/goals`, {
    method: "POST",
    body: JSON.stringify(value),
  });
  return body;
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