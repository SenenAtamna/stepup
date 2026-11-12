/** Availability is additive to tenant, role, assignment and subscription checks. */
export type OptionalCapability = { key: string; label: string; defaultEnabled?: boolean };
export const baselineCapabilities = [
  { key: "workspace", label: "מרחב ארגוני, צוות והרשאות" },
  { key: "children", label: "תיקי ילדים ושיבוצים" },
  { key: "clinical", label: "פרופילים, מטרות, מפגשים ותצפיות" },
  { key: "documents", label: "תל״א, דוחות, שיחות הורים ושליחת מסמכים" },
] as const;
// Deliberately empty: existing functionality is baseline, not an invented extra.
export const optionalCapabilities: readonly OptionalCapability[] = [];
export type CapabilityPolicy = {
  organizationId: string;
  verified: boolean;
  optional: Record<string, boolean>;
};
export function resolveCapabilities(
  organizationId: string,
  overrides: Record<string, boolean>,
  registry: readonly OptionalCapability[] = optionalCapabilities,
): CapabilityPolicy {
  return {
    organizationId, verified: true,
    optional: Object.fromEntries(registry.map((item) => [
      item.key, Object.hasOwn(overrides, item.key) ? overrides[item.key] === true : item.defaultEnabled === true,
    ])),
  };
}
export function capabilityAvailable(policy: CapabilityPolicy | null | undefined, organizationId: string, key: string) {
  return Boolean(organizationId && policy?.organizationId === organizationId && policy.verified
    && Object.hasOwn(policy.optional, key) && policy.optional[key] === true);
}
