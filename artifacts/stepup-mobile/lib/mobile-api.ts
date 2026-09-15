import { customFetch } from "@workspace/api-client-react";

export interface OrganizationSummary {
  id: string;
  name: string;
  type?: string | null;
  join_code?: string | null;
}

export interface PendingOrganizationRequest {
  id: string;
  institution?: string | null;
  created_at?: string;
  organization_id?: string | null;
}

export interface OrganizationContext {
  organization: OrganizationSummary | null;
  organization_role: string | null;
  pending_request: PendingOrganizationRequest | null;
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

export async function fetchOrganizationContext(): Promise<OrganizationContext> {
  return customFetch<OrganizationContext>("/api/organization-context", {
    method: "POST",
    body: JSON.stringify({}),
    responseType: "json",
  });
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
) {
  return customFetch<{ success: boolean; status: string }>(
    "/api/organization-manager/join-requests",
    {
      method: "POST",
      body: JSON.stringify({ action, id }),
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