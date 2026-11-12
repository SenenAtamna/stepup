/** Organization professions never mutate the member's private profile. */
export function organizationProfession(base: string | null | undefined, teacher: boolean) {
  return teacher ? "גננת" : base;
}
