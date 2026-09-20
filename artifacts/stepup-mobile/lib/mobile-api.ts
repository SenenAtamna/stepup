import { customFetch } from "@workspace/api-client-react";

export interface OrganizationSummary {
  id: string;
  name: string;
  type?: string | null;
  join_code?: string | null;
  organization_role?: "therapist" | "manager" | string | null;
}

export interface OrganizationPatient {
  id: string;
  name: string;
  age?: number | null;
  class_name?: string | null;
  status?: string | null;
  updated_at?: string | null;
}

export interface PendingOrganizationRequest {
  id: string;
  institution?: string | null;
  created_at?: string;
  organization_id?: string | null;
}

export interface OrganizationContext {
  organization: OrganizationSummary | null;
  organizations: OrganizationSummary[];
  active_organization_id: string | null;
  organization_role: string | null;
  pending_request: PendingOrganizationRequest | null;
  pending_requests: PendingOrganizationRequest[];
  organization_patients: OrganizationPatient[];
}

export interface OrganizationJoinRequest {
  id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  profession?: string | null;
  status: string;
  created_at: string;
  user_id?: string | null;
  organization_id?: string | null;
}

export interface ChildInput {
  name: string;
  age: number;
  gender: string;
  organization_id: string | null;
}

export interface ChildMutationResponse {
  success: boolean;
  child?: { id: string };
}

export async function fetchOrganizationContext(organizationId?: string): Promise<OrganizationContext> {
  return customFetch<OrganizationContext>("/api/organization-context", {
    method: "POST",
    body: JSON.stringify(organizationId ? { organization_id: organizationId } : {}),
    responseType: "json",
  });
}

export async function leaveOrganization(organizationId: string) {
  return customFetch<{ success: boolean; active_organization_id: string | null }>(
    "/api/organization-leave",
    {
      method: "POST",
      body: JSON.stringify({ organization_id: organizationId }),
      responseType: "json",
    },
  );
}

export async function submitOrganizationJoinRequest(joinCode: string) {
  return customFetch<{ success: boolean; request: { id: string; status: string } }>(
    "/api/organization-join-requests",
    {
      method: "POST",
      body: JSON.stringify({ join_code: joinCode }),
      responseType: "json",
    },
  );
}

export async function fetchManagerJoinRequests() {
  return customFetch<{ requests: OrganizationJoinRequest[] }>(
    "/api/organization-manager/join-requests",
    {
      method: "POST",
      body: JSON.stringify({ action: "list" }),
      responseType: "json",
    },
  );
}

export async function decideManagerJoinRequest(
  id: string,
  action: "approve" | "reject",
  organizationId?: string,
) {
  return customFetch<{ success: boolean; status: string }>(
    "/api/organization-manager/join-requests",
    {
      method: "POST",
      body: JSON.stringify({ action, id, ...(organizationId ? { organization_id: organizationId } : {}) }),
      responseType: "json",
    },
  );
}

export async function createChild(input: ChildInput) {
  return customFetch<ChildMutationResponse>("/api/children", {
    method: "POST",
    body: JSON.stringify(input),
    responseType: "json",
  });
}

export async function updateChild(childId: string, input: ChildInput) {
  return customFetch<ChildMutationResponse>(`/api/children/${encodeURIComponent(childId)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
    responseType: "json",
  });
}

export function getMobileApiError(error: unknown): string {
  const apiData =
    error && typeof error === "object"
      ? (error as { data?: unknown }).data
      : null;
  if (apiData && typeof apiData === "object") {
    const message = (apiData as { error?: unknown }).error;
    if (typeof message === "string" && message.trim()) return message;
  }
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  return "לא ניתן להשלים את הפעולה. בדוק את החיבור ונסה שוב.";
}