import { supabase } from "@/lib/supabase";

export async function logAuditAction(
  action: string,
  targetType?: string,
  targetId?: string,
  details?: any
) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase.from("audit_log").insert({
    admin_id: user.id,
    action,
    target_type: targetType || null,
    target_id: targetId || null,
    details: details || null,
  });
}
