import { describe, expect, it } from "vitest";
import {
  buildDedupeKey,
  canonicalClientType,
  classifyGenerationError,
  decideDuplicate,
  hashRequest,
  notificationCopy,
  resultHref,
  shouldUseFastFallback,
  snapshotFromBody,
  userFacingGenerationError,
} from "../src/lib/generation-jobs";
import { requestToBody } from "../src/routes/smart-content/durable-jobs";

describe("generation job helpers", () => {
  it("keeps IEP, summary and parent updates on separate tracks", () => {
    expect(canonicalClientType("iep")).toBe("iep");
    expect(canonicalClientType("initial_iep")).toBe("iep");
    expect(canonicalClientType("summary")).toBe("summary");
    expect(canonicalClientType("parent_snapshot")).toBe("parent_snapshot");
    expect(canonicalClientType("progress_check")).toBe("summary");
  });

  it("hashes the therapist answers so a changed goal is a new request", () => {
    const a = hashRequest({
      type: "iep",
      childId: "c1",
      approvedGoals: ["לשפר קשב"],
    });
    const b = hashRequest({
      type: "iep",
      childId: "c1",
      approvedGoals: ["לשפר קשב", "חיזוק מוטוריקה"],
    });
    expect(a).not.toBe(b);
  });

  it("joins an in-flight duplicate and returns a recent completed result", () => {
    expect(decideDuplicate({ active: { id: "j1" }, completed: null })).toBe("reuse_active");
    expect(
      decideDuplicate({
        active: null,
        completed: { id: "j2", finishedAt: Date.now() - 1000 },
      }),
    ).toBe("return_completed");
    expect(
      decideDuplicate({
        active: null,
        completed: { id: "j3", finishedAt: Date.now() - 48 * 60 * 60 * 1000 },
      }),
    ).toBe("start_new");
  });

  it("classifies timeouts as transient and period conflicts as final", () => {
    expect(classifyGenerationError("ai_timeout")).toBe("transient");
    expect(classifyGenerationError("429 rate limit")).toBe("transient");
    expect(classifyGenerationError("period_exists")).toBe("final");
    expect(classifyGenerationError("save_failed")).toBe("final");
    expect(classifyGenerationError("duplicate key value violates unique constraint \"unique_iep_per_child\"")).toBe("final");
    expect(classifyGenerationError("23505")).toBe("final");
  });

  it("switches to the fast fallback after a long or empty AI attempt", () => {
    expect(shouldUseFastFallback({ attempt: 1, elapsedMs: 10_000, emptyAi: true })).toBe(true);
    expect(shouldUseFastFallback({ attempt: 1, elapsedMs: 95_000 })).toBe(true);
    expect(shouldUseFastFallback({ attempt: 2, elapsedMs: 5_000, lastError: "timeout" })).toBe(true);
    expect(shouldUseFastFallback({ attempt: 1, elapsedMs: 5_000 })).toBe(false);
  });

  it("builds a durable snapshot and a child-report link", () => {
    const snap = snapshotFromBody({
      type: "parent_snapshot",
      childId: "child-1",
      therapistNotes: "עדכון שבועי",
      approvedGoals: ["  מטרה  "],
    });
    expect(snap.approvedGoals).toEqual(["מטרה"]);
    expect(buildDedupeKey("u1", snap)).toContain("parent_snapshot");
    expect(resultHref("child-1", "rep-9")).toBe("/child/child-1?report=rep-9");
    expect(notificationCopy({ type: "iep", success: true, childName: "דני" }).title).toContain("תל");
    expect(notificationCopy({ type: "iep", success: false, error: "save_failed" }).message).not.toMatch(
      /save_failed|Failed to save/i,
    );
    expect(notificationCopy({ type: "iep", success: false, error: "save_failed" }).message).toMatch(
      /[\u0590-\u05FF]/,
    );
    expect(userFacingGenerationError("Failed to save the generated report.")).toMatch(/[\u0590-\u05FF]/);
    expect(userFacingGenerationError("Success. No rows returned")).toMatch(/[\u0590-\u05FF]/);
    expect(userFacingGenerationError("Success. No rows returned")).not.toMatch(/Success|No rows/i);
    expect(classifyGenerationError("Success. No rows returned")).toBe("final");
    expect(
      userFacingGenerationError("PGRST116"),
    ).not.toMatch(/PGRST/i);
    const preparationError = notificationCopy({
      type: "session_preparation",
      success: false,
      childName: "שם ילד לדוגמה",
      error: "לא נמצאה פעילות מאושרת בטווח הגיל.",
    });
    expect(preparationError.title).toBe("שגיאה ביצירת הכנה למפגש");
    expect(preparationError.message).toContain("לא נמצאה פעילות מאושרת");
    expect(JSON.stringify(preparationError)).not.toContain("שם ילד לדוגמה");
    const sensitivePreparationError = notificationCopy({
      type: "session_preparation",
      success: false,
      error: "לא נמצאה פעילות מאושרת בטווח הגיל. דניאל והערות טיפול פרטיות.",
    });
    expect(sensitivePreparationError.message).toBe(
      "היצירה לא הושלמה. אפשר לנסות שוב מתוך התיק.",
    );
    expect(notificationCopy({ type: "progress_check", success: false }).title).toBe(
      "שגיאה ביצירת סיכום טיפול",
    );
  });

  it("preserves optional initial observations across durable retries and dedupes changes", () => {
    const snap = snapshotFromBody({
      type: "initial_iep",
      childId: "child-1",
      initialObservation: "  תצפית פתיחה  ",
    });
    expect(snap.initialObservation).toBe("  תצפית פתיחה  ");
    expect(requestToBody(snap).initialObservation).toBe("  תצפית פתיחה  ");

    const changed = snapshotFromBody({
      type: "initial_iep",
      childId: "child-1",
      initialObservation: "תצפית אחרת",
    });
    expect(hashRequest(snap)).not.toBe(hashRequest(changed));

    const blank = snapshotFromBody({
      type: "initial_iep",
      childId: "child-1",
      initialObservation: null,
    });
    expect(blank.initialObservation).toBeNull();
    expect(requestToBody(blank).initialObservation).toBeNull();
  });

  it("lets force=true start a new parent update instead of returning the last one", () => {
    const forced = snapshotFromBody({
      type: "parent_snapshot",
      childId: "child-1",
      force: true,
    });
    expect(forced.force).toBe(true);
    expect(forced.type).toBe("parent_snapshot");
  });

  it("keeps the background request snapshot independent of the browser session", () => {
    const snapshot = snapshotFromBody({
      type: "progress_check",
      childId: "child-1",
      therapistNotes: "סיכום קצר",
      force: true,
    });

    expect(snapshot.childId).toBe("child-1");
    expect(requestToBody(snapshot)).toMatchObject({
      type: "progress_check",
      childId: "child-1",
      therapistNotes: "סיכום קצר",
      force: true,
    });
  });

  it("dedupes automatic preparation jobs by the session date and instruction", () => {
    const automatic = snapshotFromBody({
      type: "session_preparation",
      childId: "child-1",
      sessionDate: "2026-09-03",
      automatic: true,
      therapistInstruction: "",
    });
    const same = snapshotFromBody({
      type: "session_preparation",
      childId: "child-1",
      sessionDate: "2026-09-03",
      automatic: true,
      therapistInstruction: "",
    });
    const changedDate = snapshotFromBody({
      type: "session_preparation",
      childId: "child-1",
      sessionDate: "2026-09-04",
      automatic: true,
      therapistInstruction: "",
    });
    const changedInstruction = snapshotFromBody({
      type: "session_preparation",
      childId: "child-1",
      sessionDate: "2026-09-03",
      automatic: false,
      therapistInstruction: "להתמקד במעבר בין פעילויות",
    });
    expect(buildDedupeKey("u1", automatic)).toBe(buildDedupeKey("u1", same));
    expect(buildDedupeKey("u1", automatic)).not.toBe(buildDedupeKey("u1", changedDate));
    expect(hashRequest(automatic)).not.toBe(hashRequest(changedInstruction));
  });
});
