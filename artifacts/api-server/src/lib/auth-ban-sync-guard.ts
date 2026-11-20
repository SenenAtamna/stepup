const APPROVED_PRODUCTION_PROJECT_REF = "mdyoupycutjoxxcvyvnd";

type AuthBanSyncGuardInput = {
  nodeEnv?: string;
  supabaseUrl?: string;
  productionApproval?: string;
  disabled?: string;
};

function getSupabaseProjectRef(supabaseUrl: string | undefined): string | null {
  if (!supabaseUrl) return null;

  try {
    const url = new URL(supabaseUrl);
    if (url.protocol !== "https:") return null;
    const match = /^([a-z0-9]+)\.supabase\.co$/i.exec(url.hostname);
    return match?.[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

export function isAuthBanSyncExplicitlyApproved(
  input: AuthBanSyncGuardInput,
): boolean {
  if (input.disabled === "1") return false;
  if (input.nodeEnv !== "production") return false;
  if (input.productionApproval !== "1") return false;

  return getSupabaseProjectRef(input.supabaseUrl) === APPROVED_PRODUCTION_PROJECT_REF;
}

export function shouldSkipDevelopmentStartupSideEffects(
  nodeEnv: string | undefined,
  disabled: string | undefined,
): boolean {
  return nodeEnv !== "production" && disabled === "1";
}
