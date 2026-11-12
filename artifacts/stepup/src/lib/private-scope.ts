/** Keep only records whose child_id belongs to the loaded private children. */
export function scopeToPrivateChildren<T extends { child_id?: string | null }>(
  records: readonly T[],
  privateChildIds: ReadonlySet<string>,
): T[] {
  return records.filter((r) => Boolean(r.child_id) && privateChildIds.has(r.child_id as string));
}
