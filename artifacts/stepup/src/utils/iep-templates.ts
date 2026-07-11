import type { SupabaseClient } from '@supabase/supabase-js';
import { loadGenPrefs, type GenPrefs } from '@/utils/gen-prefs';

export interface IepTemplateRow {
  id: string;
  name: string;
  content: string;
  _scope: 'child' | 'global';
}

/**
 * Loads the therapist's תל"א templates: child-specific first, then
 * therapist-wide (child_id IS NULL). Same merge order used by the
 * report generator dialog.
 */
export async function fetchIepTemplates(
  supabase: SupabaseClient,
  childId?: string,
): Promise<IepTemplateRow[]> {
  let childSpecific: IepTemplateRow[] = [];
  if (childId) {
    const { data, error } = await supabase
      .from('therapist_templates')
      .select('*')
      .eq('type', 'iep')
      .eq('child_id', childId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    childSpecific = (data || []).map((t: any) => ({ ...t, _scope: 'child' as const }));
  }

  const { data: globalData, error: globalError } = await supabase
    .from('therapist_templates')
    .select('*')
    .eq('type', 'iep')
    .is('child_id', null)
    .order('created_at', { ascending: false });
  if (globalError) throw globalError;
  const global = (globalData || []).map((t: any) => ({ ...t, _scope: 'global' as const }));

  return [...childSpecific, ...global];
}

/**
 * Auto-resolves the template for one-click תל"א generation:
 * 1. the child's own template (newest child-scoped row), else
 * 2. the last template used for this child (local prefs), else
 * 3. null — the server falls back to the therapist default template
 *    (therapist_templates type='iep_default') and then the system template.
 */
export function resolveAutoIepTemplate(
  templates: IepTemplateRow[],
  childId: string,
  prefs?: GenPrefs,
): IepTemplateRow | null {
  const childTemplate = templates.find((t) => t._scope === 'child');
  if (childTemplate) return childTemplate;
  const effectivePrefs = prefs ?? loadGenPrefs(childId, 'iep');
  if (effectivePrefs.templateId) {
    const lastUsed = templates.find((t) => t.id === effectivePrefs.templateId);
    if (lastUsed) return lastUsed;
  }
  return null;
}
