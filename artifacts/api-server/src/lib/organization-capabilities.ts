import type { SupabaseClient } from "@supabase/supabase-js";
import { optionalCapabilities, resolveCapabilities, capabilityAvailable, type OptionalCapability } from "@workspace/stepup-catalog/organization-capabilities";

export class CapabilityError extends Error {
  constructor(public status: number, public code: string) {
    super(status === 403 ? "התוספת אינה זמינה בארגון שנבחר." : "לא ניתן לאמת את זמינות התוספת כרגע. נסו שוב.");
  }
}

/** Call only after organization access is authenticated. No process-wide cache. */
export async function loadOrganizationCapabilities(admin: SupabaseClient, organizationId: string,
  registry: readonly OptionalCapability[] = optionalCapabilities) {
  // An empty registry requires no schema and cannot enable any extra.
  if (!registry.length) return resolveCapabilities(organizationId, {}, registry);
  const [definitions, overrides] = await Promise.all([
    admin.from("organization_capability_registry").select("key, default_enabled"),
    admin.from("organization_capability_overrides").select("capability_key, enabled").eq("organization_id", organizationId),
  ]);
  if (definitions.error || overrides.error || registry.some((item) =>
    !definitions.data?.some((row) => row.key === item.key && row.default_enabled === (item.defaultEnabled === true)))) {
    throw new CapabilityError(503, "capability_configuration_unavailable");
  }
  return resolveCapabilities(organizationId, Object.fromEntries(
    (overrides.data || []).map((row) => [row.capability_key, row.enabled]),
  ), registry);
}

/** Additive guard: caller MUST also enforce tenant, role, assignment and billing authorization. */
export async function requireOrganizationCapability(admin: SupabaseClient, organizationId: string, key: string,
  registry: readonly OptionalCapability[] = optionalCapabilities) {
  if (!registry.some((item) => item.key === key)) throw new CapabilityError(403, "capability_unavailable");
  const policy = await loadOrganizationCapabilities(admin, organizationId, registry);
  if (!capabilityAvailable(policy, organizationId, key)) throw new CapabilityError(403, "capability_unavailable");
}
