import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { 
  listChildShares, 
  inviteChildCollaborator, 
  resendChildShare, 
  cancelChildShare, 
  revokeChildShare,
  transferChildOwnership,
  previewChildShare,
  acceptChildShare,
  declineChildShare
} from "@/lib/child-sharing";

export const childSharesKeys = {
  all: (childId: string) => ["child-shares", childId] as const,
  preview: (token: string) => ["child-share-preview", token] as const,
};

export function useChildShares(childId: string) {
  return useQuery({
    queryKey: childSharesKeys.all(childId),
    queryFn: () => listChildShares(childId),
    enabled: Boolean(childId),
  });
}

export function useChildShareMutations(childId: string) {
  const queryClient = useQueryClient();

  const invite = useMutation({
    mutationFn: (email: string) => inviteChildCollaborator(childId, email),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: childSharesKeys.all(childId) }),
  });

  const resend = useMutation({
    mutationFn: (invitationId: string) => resendChildShare(invitationId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: childSharesKeys.all(childId) }),
  });

  const cancel = useMutation({
    mutationFn: (invitationId: string) => cancelChildShare(invitationId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: childSharesKeys.all(childId) }),
  });

  const revoke = useMutation({
    mutationFn: (collaboratorId: string) => revokeChildShare(childId, collaboratorId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: childSharesKeys.all(childId) }),
  });

  const transfer = useMutation({
    mutationFn: (newOwnerId: string) => transferChildOwnership(childId, newOwnerId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: childSharesKeys.all(childId) }),
        queryClient.invalidateQueries({ queryKey: ["children"] }),
        queryClient.invalidateQueries({ queryKey: ["child", childId] }),
      ]);
    },
  });

  return { invite, resend, cancel, revoke, transfer };
}

export function usePreviewChildShare(token: string | null) {
  return useQuery({
    queryKey: childSharesKeys.preview(token!),
    queryFn: () => previewChildShare(token!),
    enabled: Boolean(token),
    retry: false,
  });
}

export function useAcceptChildShare() {
  return useMutation({
    mutationFn: (token: string) => acceptChildShare(token),
  });
}

export function useDeclineChildShare() {
  return useMutation({
    mutationFn: (token: string) => declineChildShare(token),
  });
}
