import { DB_WAKING_UP_MSG, isConnectionError } from "@/utils/db-error";

export type OrganizationLeaveOutcome =
  | { kind: "success" }
  | { kind: "already-left"; message: string }
  | { kind: "temporary"; message: string }
  | { kind: "denied"; message: string };

type OrganizationLeaveResult = {
  data?: { error?: string; code?: string } | null;
  error?: {
    message?: string;
    status?: number;
    code?: string;
  } | null;
};

const ALREADY_LEFT_MESSAGE = "המשתמש אינו משויך לארגון הזה";

export function classifyOrganizationLeaveResult(
  result: OrganizationLeaveResult,
): OrganizationLeaveOutcome {
  if (!result.error && !result.data?.error) {
    return { kind: "success" };
  }

  const message =
    result.data?.error ||
    result.error?.message ||
    "לא ניתן להתנתק מהארגון";
  const code = result.data?.code || result.error?.code;
  const status = result.error?.status;

  if (code === "organization_membership_not_found" || message === ALREADY_LEFT_MESSAGE) {
    return { kind: "already-left", message };
  }

  if (status === 403 || code === "organization_leave_denied") {
    return { kind: "denied", message };
  }

  if (
    status === 503 ||
    (typeof status === "number" && status >= 500) ||
    code === "db_unavailable" ||
    code === "organization_leave_failed" ||
    message === DB_WAKING_UP_MSG ||
    isConnectionError(result.error)
  ) {
    return { kind: "temporary", message };
  }

  // An unclassified leave failure is safer to treat as retryable. The server
  // has not confirmed that the therapist was denied, and the dialog preserves
  // the selected organization while the therapist decides what to do.
  return { kind: "temporary", message };
}