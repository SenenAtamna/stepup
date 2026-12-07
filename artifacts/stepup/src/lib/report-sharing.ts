import { supabase } from "@/lib/supabase";

export type ReportShareStatus = "pending" | "accepted" | "declined" | "cancelled" | "revoked" | "expired";

export interface ReportShare {
  id: string;
  report_id?: string;
  recipient_email: string | null;
  share_source?: "email" | "instant_code";
  accepted_by?: string | null;
  recipient?: { full_name?: string | null; profession?: string | null } | null;
  status: ReportShareStatus;
  expires_at?: string;
  sent_at?: string | null;
  created_at: string;
  accepted_at?: string | null;
  revoked_at?: string | null;
}

export interface LegacyChildShare {
  id: string;
  recipient_email: string;
  accepted_at: string | null;
  transitioned_at: string | null;
  transitioned_to_report_id: string | null;
  transitioned_to_report_share_id: string | null;
  transitionedShare: {
    id: string;
    report_id: string;
    status: ReportShareStatus;
    created_at: string;
    accepted_at?: string | null;
    revoked_at?: string | null;
  } | null;
}

export interface LegacySharesResponse {
  legacyShares: LegacyChildShare[];
  activeReports: Array<{ id: string; title: string; created_at: string }>;
}

export interface ReceivedReportShare {
  share: ReportShare;
  child: { id: string; name: string };
  inviter: { full_name?: string | null; profession?: string | null };
  report: {
    id: string; title: string; type: "iep" | "iep_archive" | "progress" | "alert" | "summary";
    content: unknown; ai_model: string; created_at: string; is_read?: boolean;
  };
}

export interface ReportSharePreview {
  status: "pending" | "accepted";
  expiresAt: string;
  report: { id: string; title: string; type: "iep" | "iep_archive" | "progress" | "summary" };
  child: { id: string; name: string };
  inviter: { full_name?: string | null; profession?: string | null } | null;
}

async function request(path: string, init: RequestInit = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("חיבור פג תוקף, אנא התחבר מחדש");
  const response = await fetch(`${import.meta.env.BASE_URL}api${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(json?.error || "לא ניתן להשלים את הפעולה כרגע");
  return json;
}

export async function listReportShares(reportId: string): Promise<ReportShare[]> {
  const result = await request(`/report-shares?reportId=${encodeURIComponent(reportId)}`);
  return Array.isArray(result) ? result : result.shares ?? result.invitations ?? [];
}
export const inviteReportShare = (reportId: string, email: string) => request("/report-shares/invite", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reportId, email }),
});
export const resendReportShare = (id: string) => request(`/report-shares/${encodeURIComponent(id)}/resend`, { method: "POST" });
export const cancelReportShare = (id: string) => request(`/report-shares/${encodeURIComponent(id)}/cancel`, { method: "POST" });
export const revokeReportShare = (id: string) => request(`/report-shares/${encodeURIComponent(id)}/revoke`, { method: "POST" });
export const listLegacyChildShares = (childId: string): Promise<LegacySharesResponse> =>
  request(`/child-shares/legacy?childId=${encodeURIComponent(childId)}`);
export const transitionLegacyChildShare = (invitationId: string, reportId: string) =>
  request(`/child-shares/legacy/${encodeURIComponent(invitationId)}/transition`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reportId }),
  });
export const previewReportShare = (token: string): Promise<ReportSharePreview> =>
  request(`/report-share/preview?token=${encodeURIComponent(token)}`);
export const acceptReportShare = (token: string): Promise<{ shareId: string; reportId: string; alreadyAccepted: boolean }> =>
  request("/report-share/accept", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
export const declineReportShare = (token: string) =>
  request("/report-share/decline", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
export async function listReceivedReportShares(): Promise<ReceivedReportShare[]> {
  const result = await request("/report-shares/received");
  return Array.isArray(result) ? result : result.shares ?? result.received ?? [];
}
export const getReceivedReportShare = (id: string): Promise<ReceivedReportShare> =>
  request(`/report-shares/received/${encodeURIComponent(id)}`);