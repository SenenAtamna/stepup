import { supabase } from "@/lib/supabase";

export type ChildShareStatus =
  | "pending"
  | "accepted"
  | "expired"
  | "cancelled"
  | "revoked";

export interface ChildShareInvitation {
  id: string;
  recipient_email: string;
  status: ChildShareStatus;
  expires_at: string;
  sent_at: string | null;
  created_at: string;
}

export interface ChildCollaborator {
  id: string;
  collaborator_id: string;
  profiles: {
    full_name: string | null;
    profession: string | null;
  } | null;
}

export interface ChildShareList {
  invitations: ChildShareInvitation[];
  collaborators: ChildCollaborator[];
}

async function request(path: string, init: RequestInit = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("חיבור פג תוקף, אנא התחבר מחדש");
  const response = await fetch(`${import.meta.env.BASE_URL}api${path}`, {
    ...init,
    headers: {
      ...init.headers,
      Authorization: `Bearer ${token}`,
    },
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(json?.error || "לא ניתן להשלים את הפעולה כרגע");
  }
  return json;
}

export async function listChildShares(childId: string): Promise<ChildShareList> {
  return request(`/child-shares?childId=${encodeURIComponent(childId)}`);
}

export async function inviteChildCollaborator(childId: string, email: string) {
  return request("/child-shares/invite", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ childId, email }),
  });
}

export async function resendChildShare(invitationId: string) {
  return request(`/child-shares/${encodeURIComponent(invitationId)}/resend`, {
    method: "POST",
  });
}

export async function cancelChildShare(invitationId: string) {
  return request(`/child-shares/${encodeURIComponent(invitationId)}/cancel`, {
    method: "POST",
  });
}

export async function revokeChildShare(childId: string, collaboratorId: string) {
  return request("/child-shares/revoke", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ childId, collaboratorId }),
  });
}

export async function transferChildOwnership(childId: string, newOwnerId: string) {
  return request("/child-shares/transfer", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ childId, newOwnerId }),
  });
}

export async function previewChildShare(token: string) {
  return request(`/child-share/preview?token=${encodeURIComponent(token)}`);
}

export async function acceptChildShare(token: string): Promise<{
  childId: string;
  alreadyAccepted: boolean;
  reportId?: string;
  shareId?: string;
}> {
  return request("/child-share/accept", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
}

export async function declineChildShare(token: string): Promise<void> {
  await request("/child-share/decline", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
}