import { useCallback, useEffect, useState } from "react";
import { invokeApi } from "@/lib/apiClient";
import { JoinRequest } from "@/lib/models";

export function useJoinRequests() {
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: apiError } = await invokeApi("admin/join-requests", {
        action: "list",
      });
      if (apiError) throw apiError;
      setRequests(data?.requests || []);
    } catch (e: any) {
      setError(e.message || "שגיאה בטעינת בקשות הצטרפות");
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const pending = requests.filter((r) => r.status === "pending");

  return { requests, pending, loading, error, refetch };
}
