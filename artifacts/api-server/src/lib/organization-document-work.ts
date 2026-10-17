import type { SupabaseClient } from "@supabase/supabase-js";

const CLAIM_RPC = "claim_school_clinic_organization_document_work";
const RELEASE_RPC = "release_school_clinic_organization_document_work";

/**
 * Claims a short-lived organization document-work slot. Deletion can start
 * only after all active slots are released, and no new slot can be acquired
 * after deletion has closed the gate.
 */
export async function claimOrganizationDocumentWork(
  admin: SupabaseClient,
  organizationId: string,
): Promise<(() => Promise<void>) | null> {
  const { data, error } = await admin.rpc(CLAIM_RPC, {
    p_organization_id: organizationId,
  });
  if (error) throw new Error(`Organization document work could not be started: ${error.message}`);
  if (data !== true) return null;

  let released = false;
  return async () => {
    if (released) return;
    released = true;
    const { error: releaseError } = await admin.rpc(RELEASE_RPC, {
      p_organization_id: organizationId,
    });
    if (releaseError) {
      released = false;
      throw new Error(`Organization document work could not be released: ${releaseError.message}`);
    }
  };
}
