/**
 * Browser-local draft storage for the IEP (תל"א) wizard.
 *
 * Scope keys isolate drafts by userId, childId, professionKey, and schoolYear.
 * flowStartStep is kept in the scope interface for caller convenience but is
 * intentionally excluded from the storage key: a profile-flow draft must be
 * resumable after a page reload that relaunches the wizard at startStep=goals
 * (which happens after the profile DB save), so all entry-points for the same
 * user/child/profession/year must share a single draft slot.
 *
 * Storage layout
 * ──────────────
 *  key   : stepup_iepdraft_<userId>_<childId>_<professionKey>_<schoolYear>
 *  value : JSON-serialised IepWizardDraftRecord
 *
 * Records carry version=1, updatedAt (ms epoch), and a 30-day TTL.
 * Any record whose version mismatches or whose JSON is corrupt is silently
 * discarded and removed from storage.
 *
 * The prefix "stepup_iepdraft_" is deliberately distinct from the
 * "stepup_genjob_" and "stepup_genprefs_" prefixes to avoid any collision.
 */

import type { IepPeriod } from "@/utils/iep-period";

// ─── Public scope / payload types ──────────────────────────────────────────

/** Identifies which unique draft slot to read/write. */
export interface IepWizardDraftScope {
  /** Supabase user id of the currently signed-in therapist. */
  userId: string;
  /** UUID of the child the plan is for. */
  childId: string;
  /** e.g. "ot", "pt", "speech" – matches profession-form-config keys. */
  professionKey: string;
  /** e.g. "2024-2025" */
  schoolYear: string;
  /**
   * The wizard step the user entered from (e.g. "profile", "goals").
   * Kept here for caller convenience / documentation, but NOT included in the
   * localStorage key — all entry-points for the same user/child/profession/year
   * share one draft slot so that a profile-flow draft survives the page reload
   * that relaunches the wizard at startStep=goals after the profile DB save.
   */
  flowStartStep: WizardStep;
}

export type WizardStep = "profile" | "goals" | "observation" | "generate" | "review";

/** All per-domain category notes, keyed by the domain storage key. */
export type CategoryNotesMap = Record<string, string>;

/**
 * The full wizard state that is persisted.  All fields are optional so the
 * payload can be built up incrementally as the user progresses.
 */
export interface IepWizardDraftPayload {
  /** The active wizard step when the draft was last saved. */
  currentStep?: WizardStep;
  /**
   * Raw react-hook-form data for the profile/goals/generate form.
   * Typed as unknown here; the wizard component owns the concrete shape.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  formData?: Record<string, any>;
  /** Per-domain category notes as stored in the questionnaire. */
  categoryNotes?: CategoryNotesMap;
  /** Selected questionnaire domains and the active profile substep. */
  selectedDomainIds?: string[];
  profileStage?: number;
  /** Goal IDs that the therapist approved in the goals step. */
  approvedGoals?: string[];
  /** Explicitly checked profile suggestions and therapist-edited wording. */
  selectedRecommendedGoalIds?: string[];
  recommendedGoalEdits?: Record<string, string>;
  /**
   * Whether any displayed goals were pre-filled from a prior year's plan
   * (used to show a UI badge).
   */
  prefilledFromPrior?: boolean;
  /** Whether the advanced-settings accordion was open. */
  advancedOpen?: boolean;
  /** ID of the selected template in the generate step. */
  selectedTemplateId?: string;
  /** Free-text instructions the therapist typed for the generation step. */
  instructions?: string;
  /** IEP period (beginning / mid / end) chosen by the therapist. */
  period?: IepPeriod;
  /** Optional manual initial observation sent with the IEP generation request. */
  initialObservation?: string;
  /**
   * The generation result, if the wizard reached the review step.
   * Typed loosely; the wizard owns the concrete shape.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  result?: any;
}

// ─── Internal record shape ──────────────────────────────────────────────────

const RECORD_VERSION = 1;
const TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

interface IepWizardDraftRecord {
  version: typeof RECORD_VERSION;
  updatedAt: number; // ms since epoch
  payload: IepWizardDraftPayload;
}

// ─── Storage key helpers ────────────────────────────────────────────────────

/**
 * Returns the localStorage key for a given scope.
 *
 * Pattern: stepup_iepdraft_<userId>_<childId>_<professionKey>_<schoolYear>
 *
 * flowStartStep is deliberately excluded so that a profile-flow draft written
 * at startStep="profile" is found unchanged when the wizard is relaunched at
 * startStep="goals" after the profile DB save.
 */
export function iepWizardDraftKey(scope: IepWizardDraftScope): string {
  const { userId, childId, professionKey, schoolYear } = scope;
  // Encode each segment to avoid accidental "_" inside values breaking the key.
  const enc = (s: string) => encodeURIComponent(s);
  return `stepup_iepdraft_${enc(userId)}_${enc(childId)}_${enc(professionKey)}_${enc(schoolYear)}`;
}

const KEY_PREFIX = "stepup_iepdraft_";

// ─── localStorage availability guard ───────────────────────────────────────

function isStorageAvailable(): boolean {
  try {
    const probe = "__stepup_iepdraft_probe__";
    localStorage.setItem(probe, "1");
    localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

// ─── Core CRUD functions ────────────────────────────────────────────────────

/**
 * Persists the wizard payload for the given scope.
 * Silently no-ops when localStorage is unavailable (e.g. private browsing
 * with storage blocked, or SSR).
 */
export function saveIepWizardDraft(
  scope: IepWizardDraftScope,
  payload: IepWizardDraftPayload,
): void {
  if (!isStorageAvailable()) return;
  const record: IepWizardDraftRecord = {
    version: RECORD_VERSION,
    updatedAt: Date.now(),
    payload,
  };
  try {
    localStorage.setItem(iepWizardDraftKey(scope), JSON.stringify(record));
  } catch {
    // Ignore quota errors
  }
}

/**
 * Loads the wizard payload for the given scope, or returns null when:
 * - localStorage is unavailable
 * - no record exists for this scope
 * - the record is corrupt / unparseable
 * - the record has an unrecognised version
 * - the record has expired (> 30 days)
 *
 * Expired or corrupt records are removed from storage so they don't
 * accumulate.
 */
export function loadIepWizardDraft(
  scope: IepWizardDraftScope,
): IepWizardDraftPayload | null {
  if (!isStorageAvailable()) return null;
  const key = iepWizardDraftKey(scope);
  let raw: string | null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    return null;
  }
  if (!raw) return null;

  let record: unknown;
  try {
    record = JSON.parse(raw);
  } catch {
    // Corrupt JSON – evict and return null
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    return null;
  }

  // Runtime shape + version validation
  if (
    !record ||
    typeof record !== "object" ||
    (record as IepWizardDraftRecord).version !== RECORD_VERSION ||
    typeof (record as IepWizardDraftRecord).updatedAt !== "number" ||
    typeof (record as IepWizardDraftRecord).payload !== "object"
  ) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    return null;
  }

  const typed = record as IepWizardDraftRecord;

  // TTL check
  if (Date.now() - typed.updatedAt > TTL_MS) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    return null;
  }

  return typed.payload;
}

/**
 * Removes the draft for a single scope (e.g. after the plan has been
 * successfully generated and saved).
 */
export function clearIepWizardDraft(scope: IepWizardDraftScope): void {
  if (!isStorageAvailable()) return;
  try {
    localStorage.removeItem(iepWizardDraftKey(scope));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Removes every IEP wizard draft from localStorage.
 * Called on SIGNED_OUT to ensure no cross-user data leakage.
 *
 * Only keys with the "stepup_iepdraft_" prefix are touched; all other
 * localStorage entries (pending-job records, genprefs, etc.) are left alone.
 */
export function clearAllIepWizardDrafts(): void {
  if (!isStorageAvailable()) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(KEY_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      try {
        localStorage.removeItem(k);
      } catch {
        /* ignore individual removal errors */
      }
    }
  } catch {
    // Ignore errors enumerating storage (e.g. SecurityError)
  }
}
