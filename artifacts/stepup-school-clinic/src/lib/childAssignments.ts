export type AssignmentRole = "מובילה" | "מטפלת נוספת" | "יועצת" | "צפייה בלבד";
export type ChildAssignment = {
  id: string;
  therapistId: string;
  role: AssignmentRole;
  status: "פעילה" | "לא פעילה";
  startDate: string;
  endDate?: string;
};

export type LegacyChildRecord = {
  id: string;
  assignments?: ChildAssignment[];
  therapistId?: string;
  [key: string]: unknown;
};

/**
 * Converts the single-therapist shape used by the old browser store into the
 * team assignment shape. This is compatibility-only: server workspace data
 * remains the source of truth after the school/clinic persistence migration.
 */
export function migrateLegacyChildAssignments<T extends LegacyChildRecord>(
  child: T,
): T & { assignments: ChildAssignment[] } {
  if (Array.isArray(child.assignments) && child.assignments.length > 0) {
    return { ...child, assignments: child.assignments };
  }

  return {
    ...child,
    assignments:
      typeof child.therapistId === "string" && child.therapistId.length > 0
        ? [
            {
              id: `legacy-${child.id}`,
              therapistId: child.therapistId,
              role: "מובילה",
              status: "פעילה",
              startDate: "לא ידוע",
            },
          ]
        : [],
  };
}

/**
 * Parses a pre-server-persistence localStorage snapshot for migration tests
 * and compatibility tooling without making localStorage authoritative again.
 */
export function migrateLegacyLocalStorageSnapshot(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const children = Array.isArray(parsed.children)
      ? parsed.children.map((child) => {
          if (!child || typeof child !== "object" || typeof (child as { id?: unknown }).id !== "string") {
            return child;
          }
          return migrateLegacyChildAssignments(child as LegacyChildRecord);
        })
      : parsed.children;
    return { ...parsed, children };
  } catch {
    return null;
  }
}