import { describe, expect, it } from "vitest";
import {
  EMPTY_RETURNING_HEBREW,
  isEmptyReturningError,
  sanitizeTherapistError,
} from "@/utils/db-error";

describe("empty RETURNING / PostgREST copy", () => {
  it("maps Success. No rows returned to Hebrew and never keeps the English", () => {
    expect(isEmptyReturningError("Success. No rows returned")).toBe(true);
    expect(sanitizeTherapistError("Success. No rows returned")).toBe(EMPTY_RETURNING_HEBREW);
    expect(sanitizeTherapistError("שגיאה בשמירה: Success. No rows returned")).toBe(
      EMPTY_RETURNING_HEBREW,
    );
    expect(sanitizeTherapistError("PGRST116")).toBe(EMPTY_RETURNING_HEBREW);
    expect(sanitizeTherapistError("Success. No rows returned")).not.toMatch(/Success|No rows/i);
  });

  it("leaves Hebrew and unrelated errors unchanged", () => {
    expect(sanitizeTherapistError("המטופל נוסף בהצלחה")).toBe("המטופל נוסף בהצלחה");
    expect(sanitizeTherapistError("Invalid login credentials")).toBe("Invalid login credentials");
  });
});
