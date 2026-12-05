// Per-child smart defaults (last used template + instructions), kept locally.
// Shared preference storage keeps the "last used" template resolution
// consistent in the onboarding wizard's generation flow.

export interface GenPrefs {
  templateId?: string;
  instructions?: string;
}

const prefsKey = (childId: string, type: string) => `stepup_genprefs_${childId}_${type}`;

export const loadGenPrefs = (childId: string, type: string): GenPrefs => {
  try {
    const raw = localStorage.getItem(prefsKey(childId, type));
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

export const saveGenPrefs = (childId: string, type: string, prefs: GenPrefs) => {
  try {
    localStorage.setItem(prefsKey(childId, type), JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
};
