export const VISUAL_WORKSHEET_CATALOG = {
  "coloring-garden": { activityType: "coloring", skill: "מוטוריקה עדינה וצביעה", difficulty: "easy", ageRange: "3–6" },
  "coloring-weather": { activityType: "coloring", skill: "תיאום עין–יד וצביעה", difficulty: "medium", ageRange: "5–8" },
  "cut-paste-shapes": { activityType: "cut-paste", skill: "גזירה, התאמה ומיון", difficulty: "easy", ageRange: "4–7" },
  "cut-paste-pattern": { activityType: "cut-paste", skill: "תכנון מוטורי ורצפים", difficulty: "medium", ageRange: "5–9" },
  "maze-garden": { activityType: "maze", skill: "תכנון חזותי ומעקב אחר מסלול", difficulty: "easy", ageRange: "4–7" },
  "maze-home": { activityType: "maze", skill: "פתרון בעיות ותכנון", difficulty: "challenge", ageRange: "6–10" },
  "matching-shapes": { activityType: "matching", skill: "סריקה חזותית והתאמה", difficulty: "easy", ageRange: "3–6" },
  "matching-objects": { activityType: "matching", skill: "קשב חזותי ומיון", difficulty: "medium", ageRange: "5–9" },
  "tracing-curves": { activityType: "tracing", skill: "אחיזת כלי ותיאום עין–יד", difficulty: "easy", ageRange: "3–6" },
  "tracing-paths": { activityType: "tracing", skill: "שליטה בקו ותכנון תנועה", difficulty: "challenge", ageRange: "5–9" },
} as const;

export type SafeVisualWorksheet = {
  templateId: keyof typeof VISUAL_WORKSHEET_CATALOG;
  activityType: (typeof VISUAL_WORKSHEET_CATALOG)[keyof typeof VISUAL_WORKSHEET_CATALOG]["activityType"];
  skill: string;
  difficulty: "easy" | "medium" | "challenge";
  ageRange: string;
  approvedGoalId?: string;
};

export function normalizeVisualWorksheet(value: unknown): SafeVisualWorksheet | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const templateId = String(input.templateId || "") as keyof typeof VISUAL_WORKSHEET_CATALOG;
  const template = VISUAL_WORKSHEET_CATALOG[templateId];
  if (!template) return null;
  if (input.activityType !== template.activityType) return null;
  if (!["easy", "medium", "challenge"].includes(String(input.difficulty))) return null;
  if (typeof input.skill !== "string" || input.skill.trim().length === 0 || input.skill.length > 120) return null;
  if (typeof input.ageRange !== "string" || input.ageRange.trim().length === 0 || input.ageRange.length > 30) return null;
  if (
    input.approvedGoalId !== undefined &&
    (typeof input.approvedGoalId !== "string" || input.approvedGoalId.length > 100)
  ) return null;
  return {
    templateId,
    activityType: template.activityType,
    skill: input.skill.trim(),
    difficulty: input.difficulty as SafeVisualWorksheet["difficulty"],
    ageRange: input.ageRange.trim(),
    ...(typeof input.approvedGoalId === "string" ? { approvedGoalId: input.approvedGoalId } : {}),
  };
}

export function normalizeWorksheetInput(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const clean: Record<string, unknown> = {};
  for (const field of ["title", "child_message", "instructions"] as const) {
    if (input[field] !== undefined) {
      if (typeof input[field] !== "string") return null;
      const maxLength = field === "title" ? 160 : field === "child_message" ? 400 : 2000;
      clean[field] = input[field].slice(0, maxLength);
    }
  }
  if (input.prompts !== undefined) {
    if (!Array.isArray(input.prompts) || input.prompts.length > 20) return null;
    if (input.prompts.some((prompt) => typeof prompt !== "string")) return null;
    clean.prompts = input.prompts.map((prompt) => (prompt as string).slice(0, 240));
  }
  if (input.visual !== undefined && input.visual !== null) {
    const visual = normalizeVisualWorksheet(input.visual);
    if (!visual) return null;
    clean.visual = visual;
  }
  return clean;
}
