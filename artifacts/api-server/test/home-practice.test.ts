import { readFile } from "node:fs/promises";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  currentTokenVersion,
  isUsableAssignment,
  parseExercises,
  parentFirstName,
  sanitizeParentExercise,
} from "../src/routes/home-practice";
import router from "../src/routes/home-practice";
import apiRouter from "../src/routes";

describe("home-practice link safety", () => {
  it("accepts only versioned strong-token shapes", () => {
    expect(currentTokenVersion(`v1.${"a".repeat(43)}`)).toBe(1);
    expect(currentTokenVersion(`v2.${"b".repeat(43)}`)).toBe(2);
    expect(currentTokenVersion("plain-token")).toBeNull();
    expect(currentTokenVersion(`v0.${"a".repeat(43)}`)).toBeNull();
    expect(currentTokenVersion(`v1.${"a".repeat(42)}`)).toBeNull();
  });

  it("invalidates expired, revoked, and superseded token versions", () => {
    const valid = {
      token_version: 1,
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      revoked_at: null,
    };
    expect(isUsableAssignment(valid, 1)).toBe(true);
    expect(isUsableAssignment({ ...valid, expires_at: new Date(Date.now() - 1).toISOString() }, 1)).toBe(false);
    expect(isUsableAssignment({ ...valid, revoked_at: new Date().toISOString() }, 1)).toBe(false);
    expect(isUsableAssignment({ ...valid, token_version: 2 }, 1)).toBe(false);
  });

  it("validates a short editable exercise list and rejects clinical labels or child names", () => {
    expect(parseExercises([
      { title: "משחק תורות", instructions: "שחקו משחק קצר והמתינו בכל פעם לתור הבא." },
    ])).toHaveLength(1);
    expect(parseExercises([])).toBeNull();
    expect(parseExercises(Array.from({ length: 4 }, () => ({
      title: "משימה",
      instructions: "הנחיה פשוטה להורה",
    })))).toBeNull();
    expect(parseExercises([
      { title: "תרגול", instructions: "המשיכו לפי אבחנת ASD." },
    ])).toBeNull();
    expect(parseExercises([
      { title: "תרגול עם מיה כהן", instructions: "שחקו יחד במשך חמש דקות." },
    ], ["מיה", "כהן"])).toBeNull();
  });

  it("returns only the first name and a strict parent-safe exercise projection", () => {
    expect(parentFirstName("מיה כהן")).toBe("מיה");
    const safe = sanitizeParentExercise({
      id: "internal-id",
      position: 2,
      title: "משחק תורות",
      instructions: "שחקו במשחק פשוט.",
      parent_note: "הצלחנו יחד",
      parent_emoji: "👏",
      is_completed: true,
      completed_at: "2026-12-03T10:00:00.000Z",
    }, 0);
    expect(safe).toEqual({
      position: 0,
      title: "משחק תורות",
      instructions: "שחקו במשחק פשוט.",
      isCompleted: true,
      completedAt: "2026-12-03T10:00:00.000Z",
      parentEmoji: "👏",
      parentNote: "הצלחנו יחד",
    });
    expect(safe).not.toHaveProperty("id");
  });

  it("routes public parent links before router-wide therapist authentication", async () => {
    const app = express();
    app.set("trust proxy", 1);
    app.use(express.json());
    app.use("/api", apiRouter);

    const response = await request(app)
      .get("/api/home-practice/not-a-valid-token")
      .set("X-Forwarded-For", "198.51.100.1");
    expect(response.status).toBe(404);
    expect(response.body.error).toContain("הקישור אינו זמין");
    expect(response.body.error).not.toContain("להתחבר");

    const completionResponse = await request(app)
      .post("/api/home-practice/not-a-valid-token/exercises/0/complete")
      .send({ emoji: null, note: "" })
      .set("X-Forwarded-For", "198.51.100.1");
    expect(completionResponse.status).toBe(400);
    expect(completionResponse.body.error).not.toContain("להתחבר");
  });

  it("keeps malformed, expired, and revoked parent links indistinguishable and rate limited", async () => {
    const app = express();
    app.set("trust proxy", 1);
    app.use(express.json());
    app.use("/api", router);

    const responses = [];
    for (let index = 0; index < 13; index += 1) {
      responses.push(await request(app)
        .get("/api/home-practice/not-a-valid-token")
        .set("X-Forwarded-For", "198.51.100.2"));
    }
    expect(responses.slice(0, 12).every((response) => response.status === 404)).toBe(true);
    expect(responses[0].body.error).toContain("הקישור אינו זמין");
    expect(responses[12].status).toBe(429);
  });

  it("defines therapist-only RLS and no direct anonymous table access in the unapplied migration", async () => {
    const migration = await readFile(
      new URL("../../../supabase/migrations/20261206100000_home_practice_links.sql", import.meta.url),
      "utf8",
    );
    expect(migration).toContain("token_hash TEXT NOT NULL UNIQUE");
    expect(migration).toContain("expires_at TIMESTAMPTZ NOT NULL");
    expect(migration).toContain("token_version INTEGER NOT NULL");
    expect(migration).toContain("REVOKE ALL ON TABLE public.home_practice_assignments FROM PUBLIC, anon, authenticated");
    expect(migration).toContain("therapist_id = auth.uid()");
    expect(migration).toContain("child.therapist_id = auth.uid()");
    expect(migration).toContain("NOTIFY pgrst, 'reload schema'");
  });
});
