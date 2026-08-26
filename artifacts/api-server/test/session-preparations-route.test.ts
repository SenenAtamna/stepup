import { describe, expect, it } from "vitest";
import { SQL_SETUP_SCRIPT } from "../../stepup/src/utils/sql-templates";
import { publicPreparation } from "../src/routes/session-preparations";

describe("session preparation route safeguards", () => {
  it("requires authentication and subscription checks before reading or editing", async () => {
    const { default: app } = await import("../src/app");
    const server = app.listen(0);
    try {
      const address = server.address() as { port: number };
      const base = `http://127.0.0.1:${address.port}`;
      for (const request of [
        fetch(`${base}/api/session-preparations?childId=child-1`),
        fetch(`${base}/api/session-preparations/not-a-real-id/worksheet`),
        fetch(`${base}/api/session-preparations/not-a-real-id`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ therapist_plan: {} }),
        }),
      ]) {
        expect((await request).status).toBe(401);
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("installs collaborator-aware RLS and a worksheet-only data path", () => {
    expect(SQL_SETUP_SCRIPT).toContain("CREATE TABLE IF NOT EXISTS public.session_preparations");
    expect(SQL_SETUP_SCRIPT).toContain('"session_preparations_select_policy"');
    expect(SQL_SETUP_SCRIPT).toContain("collaborator_id = auth.uid()");
    expect(SQL_SETUP_SCRIPT).toContain("GRANT SELECT, INSERT, UPDATE ON TABLE public.session_preparations TO authenticated");
    const worksheet = publicPreparation({
      id: "p1",
      child_id: "c1",
      session_date: "2026-09-03",
      status: "ready",
      worksheet: { title: "פעילות" },
      therapist_plan: { therapist_notes: "פרטי" },
      created_at: "2026-09-01",
      updated_at: "2026-09-01",
    }, true);
    expect(worksheet).toEqual(expect.objectContaining({ worksheet: { title: "פעילות" } }));
    expect(worksheet).not.toHaveProperty("therapist_plan");
  });
});