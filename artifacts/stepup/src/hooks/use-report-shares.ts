import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  acceptReportShare, cancelReportShare, declineReportShare, getReceivedReportShare, inviteReportShare,
  listLegacyChildShares, listReceivedReportShares, listReportShares, previewReportShare, resendReportShare,
  revokeReportShare, transitionLegacyChildShare,
} from "@/lib/report-sharing";

export const reportShareKeys = {
  owner: (id: string) => ["report-shares", id] as const,
  received: ["received-report-shares"] as const,
  detail: (id: string) => ["received-report-share", id] as const,
  preview: (token: string) => ["report-share-preview", token] as const,
  legacy: (id: string) => ["legacy-child-shares", id] as const,
};
export function useReportShares(reportId: string, enabled = true) {
  return useQuery({ queryKey: reportShareKeys.owner(reportId), queryFn: () => listReportShares(reportId), enabled: Boolean(reportId) && enabled });
}
export function useReportShareMutations(reportId: string) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: reportShareKeys.owner(reportId) });
  return {
    invite: useMutation({ mutationFn: (email: string) => inviteReportShare(reportId, email), onSuccess: refresh }),
    resend: useMutation({ mutationFn: resendReportShare, onSuccess: refresh }),
    cancel: useMutation({ mutationFn: cancelReportShare, onSuccess: refresh }),
    revoke: useMutation({ mutationFn: revokeReportShare, onSuccess: refresh }),
  };
}
export function useLegacyChildShares(childId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: reportShareKeys.legacy(childId || ""),
    queryFn: () => listLegacyChildShares(childId!),
    enabled: Boolean(childId) && enabled,
  });
}
export function useTransitionLegacyChildShare(childId: string | undefined, reportId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ invitationId, selectedReportId }: { invitationId: string; selectedReportId: string }) =>
      transitionLegacyChildShare(invitationId, selectedReportId),
    onSuccess: () => {
      if (childId) client.invalidateQueries({ queryKey: reportShareKeys.legacy(childId) });
      client.invalidateQueries({ queryKey: ["report-shares"] });
    },
  });
}
export const useReceivedReportShares = () => useQuery({ queryKey: reportShareKeys.received, queryFn: listReceivedReportShares });
export const useReceivedReportShare = (id: string | undefined) => useQuery({
  queryKey: reportShareKeys.detail(id || ""), queryFn: () => getReceivedReportShare(id!), enabled: Boolean(id),
});
export const usePreviewReportShare = (token: string | null) => useQuery({
  queryKey: reportShareKeys.preview(token || ""), queryFn: () => previewReportShare(token!), enabled: Boolean(token), retry: false,
});
export function useAcceptReportShare() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: acceptReportShare,
    onSuccess: () => client.invalidateQueries({ queryKey: reportShareKeys.received }),
  });
}
export function useDeclineReportShare() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: declineReportShare,
    onSuccess: () => client.invalidateQueries({ queryKey: reportShareKeys.received }),
  });
}