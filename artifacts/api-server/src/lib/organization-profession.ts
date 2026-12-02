/** Normalize supported profile aliases to the canonical Hebrew display label. */
export function organizationProfession(base: string | null | undefined) {
  if (base == null) return base;
  const value = base.trim();
  if (!value) return value;
  if (["גננת", "גנן", "kindergarten_teacher"].includes(value.toLowerCase())) return "גננת";
  return value;
}
