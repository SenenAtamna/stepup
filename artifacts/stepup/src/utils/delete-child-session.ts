import { supabase } from "@/lib/supabase";

export async function deleteUnlockedChildSession(childId: string, sessionId: string) {
  const { data, error } = await supabase
    .from("sessions")
    .delete()
    .eq("id", sessionId)
    .eq("child_id", childId)
    .eq("is_locked", false)
    .select("id")
    .maybeSingle();

  return {
    deleted: Boolean(data?.id) && !error,
    error,
  };
}
