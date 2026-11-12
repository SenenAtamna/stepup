import React, { type ReactNode } from "react";
import { capabilityAvailable, type CapabilityPolicy } from "./organization-capabilities";

/** Omit capability for baseline screens; optional screens must pass their registered key. */
export function OrganizationCapabilityBoundary({ organizationId, policy, capability, children }: {
  organizationId: string;
  policy?: CapabilityPolicy | null;
  capability?: string;
  children: ReactNode;
}) {
  if (capability && !capabilityAvailable(policy, organizationId, capability)) {
    return <div role="status" dir="rtl">התוספת אינה זמינה בארגון שנבחר. הנתונים השמורים לא נמחקו.</div>;
  }
  // Unmount all child state when tenant context changes.
  return <React.Fragment key={organizationId}>{children}</React.Fragment>;
}
