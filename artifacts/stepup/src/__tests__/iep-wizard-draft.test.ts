/**
 * Tests for the IEP wizard draft browser-storage utility.
 *
 * The test environment is Node (no real localStorage), so we shim it with a
 * simple Map-backed implementation before each test.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  type IepWizardDraftScope,
  type IepWizardDraftPayload,
  iepWizardDraftKey,
  saveIepWizardDraft,
  loadIepWizardDraft,
  clearIepWizardDraft,
  clearAllIepWizardDrafts,
} from "../utils/iep-wizard-draft";

// ─── localStorage shim ───────────────────────────────────────────────────────

function makeLocalStorageShim() {
  const store = new Map<string, string>();
  return {
    _store: store,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    get length() {
      return store.size;
    },
    key: (index: number) => {
      return [...store.keys()][index] ?? null;
    },
    clear: () => store.clear(),
  };
}

let lsShim: ReturnType<typeof makeLocalStorageShim>;

beforeEach(() => {
  lsShim = makeLocalStorageShim();
  Object.defineProperty(globalThis, "localStorage", {
    value: lsShim,
    writable: true,
    configurable: true,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ─── Helper fixtures ─────────────────────────────────────────────────────────

const BASE_SCOPE: IepWizardDraftScope = {
  userId: "user-1",
  childId: "child-A",
  professionKey: "ot",
  schoolYear: "2024-2025",
  flowStartStep: "profile",
};

const SAMPLE_PAYLOAD: IepWizardDraftPayload = {
  currentStep: "goals",
  formData: { name: "Test  Child\n" }, // intentional trailing space + newline
  categoryNotes: { sensory: "note line 1\nline 2  " }, // trailing spaces/newlines
  approvedGoals: ["goal-1", "goal-2"],
  prefilledFromPrior: true,
  advancedOpen: false,
  selectedTemplateId: "tmpl-xyz",
  instructions: "  some instructions  \n",
  period: "beginning",
  result: { content: "generated\n" },
};

// ─── Key isolation tests ─────────────────────────────────────────────────────

describe("iepWizardDraftKey isolation", () => {
  it("differs by userId", () => {
    const k1 = iepWizardDraftKey({ ...BASE_SCOPE, userId: "user-1" });
    const k2 = iepWizardDraftKey({ ...BASE_SCOPE, userId: "user-2" });
    expect(k1).not.toBe(k2);
  });

  it("differs by childId", () => {
    const k1 = iepWizardDraftKey({ ...BASE_SCOPE, childId: "child-A" });
    const k2 = iepWizardDraftKey({ ...BASE_SCOPE, childId: "child-B" });
    expect(k1).not.toBe(k2);
  });

  it("differs by professionKey", () => {
    const k1 = iepWizardDraftKey({ ...BASE_SCOPE, professionKey: "ot" });
    const k2 = iepWizardDraftKey({ ...BASE_SCOPE, professionKey: "pt" });
    expect(k1).not.toBe(k2);
  });

  it("differs by schoolYear", () => {
    const k1 = iepWizardDraftKey({ ...BASE_SCOPE, schoolYear: "2024-2025" });
    const k2 = iepWizardDraftKey({ ...BASE_SCOPE, schoolYear: "2025-2026" });
    expect(k1).not.toBe(k2);
  });

  it("flowStartStep does NOT affect the key (profile/goals/generate/review share one slot)", () => {
    const kProfile  = iepWizardDraftKey({ ...BASE_SCOPE, flowStartStep: "profile" });
    const kGoals    = iepWizardDraftKey({ ...BASE_SCOPE, flowStartStep: "goals" });
    const kGenerate = iepWizardDraftKey({ ...BASE_SCOPE, flowStartStep: "generate" });
    const kReview   = iepWizardDraftKey({ ...BASE_SCOPE, flowStartStep: "review" });
    expect(kProfile).toBe(kGoals);
    expect(kProfile).toBe(kGenerate);
    expect(kProfile).toBe(kReview);
  });

  it("has the expected prefix (no collision with genjob or genprefs keys)", () => {
    const key = iepWizardDraftKey(BASE_SCOPE);
    expect(key.startsWith("stepup_iepdraft_")).toBe(true);
    expect(key).not.toContain("genjob");
    expect(key).not.toContain("genprefs");
  });
});

// ─── save / load round-trip ──────────────────────────────────────────────────

describe("saveIepWizardDraft / loadIepWizardDraft round-trip", () => {
  it("loads back exactly what was saved", () => {
    saveIepWizardDraft(BASE_SCOPE, SAMPLE_PAYLOAD);
    const loaded = loadIepWizardDraft(BASE_SCOPE);
    expect(loaded).toEqual(SAMPLE_PAYLOAD);
  });

  it("preserves trailing spaces and newlines in formData string values", () => {
    const payload: IepWizardDraftPayload = {
      formData: { field: "hello   \n\n" },
    };
    saveIepWizardDraft(BASE_SCOPE, payload);
    const loaded = loadIepWizardDraft(BASE_SCOPE);
    expect(loaded?.formData?.field).toBe("hello   \n\n");
  });

  it("preserves trailing spaces and newlines in categoryNotes", () => {
    const payload: IepWizardDraftPayload = {
      categoryNotes: { sensory: "line one\nline two  \n" },
    };
    saveIepWizardDraft(BASE_SCOPE, payload);
    const loaded = loadIepWizardDraft(BASE_SCOPE);
    expect(loaded?.categoryNotes?.sensory).toBe("line one\nline two  \n");
  });

  it("preserves trailing spaces and newlines in instructions", () => {
    const payload: IepWizardDraftPayload = {
      instructions: "  do this  \n",
    };
    saveIepWizardDraft(BASE_SCOPE, payload);
    const loaded = loadIepWizardDraft(BASE_SCOPE);
    expect(loaded?.instructions).toBe("  do this  \n");
  });

  it("profile-flow draft is resumed when wizard relaunches at startStep=goals (same slot)", () => {
    // Step 1: user enters wizard at profile, saves draft
    const scopeAtProfile: IepWizardDraftScope = { ...BASE_SCOPE, flowStartStep: "profile" };
    saveIepWizardDraft(scopeAtProfile, { currentStep: "profile", formData: { note: "initial" } });

    // Step 2: profile saved to DB, page reloads, wizard relaunches at goals
    const scopeAtGoals: IepWizardDraftScope = { ...BASE_SCOPE, flowStartStep: "goals" };
    const resumed = loadIepWizardDraft(scopeAtGoals);
    expect(resumed?.currentStep).toBe("profile");
    expect(resumed?.formData?.note).toBe("initial");

    // Step 3: goals step writes back the draft; profile scope still sees it
    saveIepWizardDraft(scopeAtGoals, { currentStep: "goals", approvedGoals: ["g1"] });
    const fromProfile = loadIepWizardDraft(scopeAtProfile);
    expect(fromProfile?.currentStep).toBe("goals");
    expect(fromProfile?.approvedGoals).toEqual(["g1"]);

    // Step 4: generate scope also sees the same draft
    const scopeAtGenerate: IepWizardDraftScope = { ...BASE_SCOPE, flowStartStep: "generate" };
    const fromGenerate = loadIepWizardDraft(scopeAtGenerate);
    expect(fromGenerate?.currentStep).toBe("goals");
  });

  it("returns null when no draft exists", () => {
    expect(loadIepWizardDraft(BASE_SCOPE)).toBeNull();
  });

  it("overwrites a previous draft for the same scope", () => {
    saveIepWizardDraft(BASE_SCOPE, { currentStep: "profile" });
    saveIepWizardDraft(BASE_SCOPE, { currentStep: "generate" });
    const loaded = loadIepWizardDraft(BASE_SCOPE);
    expect(loaded?.currentStep).toBe("generate");
  });

  it("drafts for different scopes do not overwrite each other", () => {
    const scopeA = { ...BASE_SCOPE, childId: "child-A" };
    const scopeB = { ...BASE_SCOPE, childId: "child-B" };
    saveIepWizardDraft(scopeA, { currentStep: "profile" });
    saveIepWizardDraft(scopeB, { currentStep: "review" });
    expect(loadIepWizardDraft(scopeA)?.currentStep).toBe("profile");
    expect(loadIepWizardDraft(scopeB)?.currentStep).toBe("review");
  });
});

// ─── Expiry tests ────────────────────────────────────────────────────────────

describe("TTL expiry", () => {
  it("returns null and removes the key for an expired record", () => {
    saveIepWizardDraft(BASE_SCOPE, SAMPLE_PAYLOAD);

    // Manually back-date updatedAt to 31 days ago
    const key = iepWizardDraftKey(BASE_SCOPE);
    const raw = lsShim._store.get(key)!;
    const record = JSON.parse(raw);
    record.updatedAt = Date.now() - 31 * 24 * 60 * 60 * 1000;
    lsShim._store.set(key, JSON.stringify(record));

    const loaded = loadIepWizardDraft(BASE_SCOPE);
    expect(loaded).toBeNull();
    // Key must be removed
    expect(lsShim._store.has(key)).toBe(false);
  });

  it("returns the payload for a record saved 29 days ago (not yet expired)", () => {
    saveIepWizardDraft(BASE_SCOPE, { currentStep: "goals" });

    const key = iepWizardDraftKey(BASE_SCOPE);
    const raw = lsShim._store.get(key)!;
    const record = JSON.parse(raw);
    record.updatedAt = Date.now() - 29 * 24 * 60 * 60 * 1000;
    lsShim._store.set(key, JSON.stringify(record));

    const loaded = loadIepWizardDraft(BASE_SCOPE);
    expect(loaded?.currentStep).toBe("goals");
  });
});

// ─── Corruption / version mismatch ──────────────────────────────────────────

describe("corrupt / invalid records", () => {
  it("returns null for non-JSON data and removes the key", () => {
    const key = iepWizardDraftKey(BASE_SCOPE);
    lsShim._store.set(key, "not-json{{{{");
    expect(loadIepWizardDraft(BASE_SCOPE)).toBeNull();
    expect(lsShim._store.has(key)).toBe(false);
  });

  it("returns null for a record with a wrong version and removes the key", () => {
    const key = iepWizardDraftKey(BASE_SCOPE);
    lsShim._store.set(
      key,
      JSON.stringify({ version: 99, updatedAt: Date.now(), payload: {} }),
    );
    expect(loadIepWizardDraft(BASE_SCOPE)).toBeNull();
    expect(lsShim._store.has(key)).toBe(false);
  });

  it("returns null for a record missing updatedAt and removes the key", () => {
    const key = iepWizardDraftKey(BASE_SCOPE);
    lsShim._store.set(
      key,
      JSON.stringify({ version: 1, payload: {} }),
    );
    expect(loadIepWizardDraft(BASE_SCOPE)).toBeNull();
    expect(lsShim._store.has(key)).toBe(false);
  });

  it("returns null for a record where payload is not an object and removes the key", () => {
    const key = iepWizardDraftKey(BASE_SCOPE);
    lsShim._store.set(
      key,
      JSON.stringify({ version: 1, updatedAt: Date.now(), payload: "bad" }),
    );
    expect(loadIepWizardDraft(BASE_SCOPE)).toBeNull();
    expect(lsShim._store.has(key)).toBe(false);
  });
});

// ─── clearIepWizardDraft ─────────────────────────────────────────────────────

describe("clearIepWizardDraft", () => {
  it("removes the targeted draft and leaves other drafts intact", () => {
    const scopeA = { ...BASE_SCOPE, childId: "child-A" };
    const scopeB = { ...BASE_SCOPE, childId: "child-B" };
    saveIepWizardDraft(scopeA, { currentStep: "profile" });
    saveIepWizardDraft(scopeB, { currentStep: "goals" });

    clearIepWizardDraft(scopeA);

    expect(loadIepWizardDraft(scopeA)).toBeNull();
    expect(loadIepWizardDraft(scopeB)?.currentStep).toBe("goals");
  });

  it("is a no-op when the draft does not exist", () => {
    // Should not throw
    expect(() => clearIepWizardDraft(BASE_SCOPE)).not.toThrow();
  });
});

// ─── clearAllIepWizardDrafts ─────────────────────────────────────────────────

describe("clearAllIepWizardDrafts", () => {
  it("removes all iepdraft keys", () => {
    const scope1 = { ...BASE_SCOPE, childId: "child-1" };
    const scope2 = { ...BASE_SCOPE, childId: "child-2" };
    const scope3 = { ...BASE_SCOPE, userId: "user-X", childId: "child-3" };
    saveIepWizardDraft(scope1, { currentStep: "profile" });
    saveIepWizardDraft(scope2, { currentStep: "goals" });
    saveIepWizardDraft(scope3, { currentStep: "review" });

    clearAllIepWizardDrafts();

    expect(loadIepWizardDraft(scope1)).toBeNull();
    expect(loadIepWizardDraft(scope2)).toBeNull();
    expect(loadIepWizardDraft(scope3)).toBeNull();
  });

  it("does not remove unrelated keys (genjob, genprefs)", () => {
    // Seed an unrelated key
    lsShim._store.set("stepup_genjob_child-A_ot", JSON.stringify({ jobId: "j1" }));
    lsShim._store.set("stepup_genprefs_child-A_ot", JSON.stringify({ templateId: "t1" }));

    saveIepWizardDraft(BASE_SCOPE, { currentStep: "profile" });
    clearAllIepWizardDrafts();

    expect(lsShim._store.has("stepup_genjob_child-A_ot")).toBe(true);
    expect(lsShim._store.has("stepup_genprefs_child-A_ot")).toBe(true);
  });

  it("is a no-op when there are no iepdraft keys", () => {
    expect(() => clearAllIepWizardDrafts()).not.toThrow();
  });
});

// ─── localStorage unavailability ─────────────────────────────────────────────

describe("localStorage unavailable", () => {
  beforeEach(() => {
    // Make every localStorage operation throw
    Object.defineProperty(globalThis, "localStorage", {
      value: {
        getItem: () => {
          throw new Error("SecurityError");
        },
        setItem: () => {
          throw new Error("SecurityError");
        },
        removeItem: () => {
          throw new Error("SecurityError");
        },
        get length() {
          throw new Error("SecurityError");
        },
        key: () => {
          throw new Error("SecurityError");
        },
      },
      writable: true,
      configurable: true,
    });
  });

  it("saveIepWizardDraft does not throw", () => {
    expect(() => saveIepWizardDraft(BASE_SCOPE, SAMPLE_PAYLOAD)).not.toThrow();
  });

  it("loadIepWizardDraft returns null without throwing", () => {
    expect(loadIepWizardDraft(BASE_SCOPE)).toBeNull();
  });

  it("clearIepWizardDraft does not throw", () => {
    expect(() => clearIepWizardDraft(BASE_SCOPE)).not.toThrow();
  });

  it("clearAllIepWizardDrafts does not throw", () => {
    expect(() => clearAllIepWizardDrafts()).not.toThrow();
  });
});
