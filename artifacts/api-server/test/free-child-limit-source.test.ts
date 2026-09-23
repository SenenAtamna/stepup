import { describe, expect, it } from "vitest";
import { DEFAULT_FREE_CHILD_LIMIT as API_CATALOG_LIMIT } from "../src/lib/admin-catalog";
import { childLimitForProfile, FREE_CHILD_LIMIT } from "../src/lib/child-access";
import {
  DEFAULT_FREE_CHILD_LIMIT as SHARED_LIMIT,
  getFreeChildLimitMessage,
} from "@workspace/stepup-catalog";
import { DEFAULT_FREE_CHILD_LIMIT as DASHBOARD_LIMIT } from "../../stepup/src/lib/admin-catalog";
import { SQL_SETUP_SCRIPT } from "../../stepup/src/utils/sql-templates";

describe("free patient limit source", () => {
  it("keeps API, dashboard, and SQL on the same authoritative limit", () => {
    expect(API_CATALOG_LIMIT).toBe(SHARED_LIMIT);
    expect(FREE_CHILD_LIMIT).toBe(SHARED_LIMIT);
    expect(DASHBOARD_LIMIT).toBe(SHARED_LIMIT);
    expect(childLimitForProfile({ subscription_status: "free" })).toBe(SHARED_LIMIT);

    const childCreationRpc = SQL_SETUP_SCRIPT.slice(
      SQL_SETUP_SCRIPT.indexOf(
        "CREATE OR REPLACE FUNCTION public.create_child_for_current_user",
      ),
    );
    expect(childCreationRpc).toContain(`ELSE ${SHARED_LIMIT}`);
    expect(SQL_SETUP_SCRIPT).toContain(
      `('free_child_limit', '${SHARED_LIMIT}', NOW())`,
    );
  });

  it("keeps the exact API and dashboard limit copy canonical", () => {
    expect(getFreeChildLimitMessage()).toBe(
      "החשבון החינמי מוגבל לעד 3 מטופלים פעילים. לשימוש ביותר מטופלים, פנו למנהל המערכת.",
    );
  });
});
