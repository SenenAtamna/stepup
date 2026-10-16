import React from "react";
import { DEFAULT_FREE_CHILD_LIMIT } from "@workspace/stepup-catalog";

export const signupPlanDescription =
  `פותחים חשבון StepUp חינמי וקבוע לצוות פרא-רפואי, מתחילים לנהל עד ${DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים ללא תשלום וללא צורך בכרטיס אשראי.`;

export function SignupPlanCopy() {
  return <p className="join-intro-copy">{signupPlanDescription}</p>;
}
