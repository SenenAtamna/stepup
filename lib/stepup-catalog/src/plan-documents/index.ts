import { ORGANIZATION_PLAN_SCHEMAS } from "./schemas.generated";

export type OrganizationPlanDocumentType = keyof typeof ORGANIZATION_PLAN_SCHEMAS;
export type PlanFieldValue = string | number | string[];
export type PlanNestedRow = {
  id: string;
  values: Record<string, PlanFieldValue>;
  fieldNotes?: Record<string, string>;
};

export type PlanDocumentContent = {
  values: Record<string, PlanFieldValue>;
  fieldNotes?: Record<string, string>;
  sectionNotes?: Record<string, string>;
  repeatSections?: Record<string, Array<{
    id: string;
    values: Record<string, PlanFieldValue>;
    fieldNotes?: Record<string, string>;
    linkedGoalIds?: string[];
    objectives?: PlanNestedRow[];
  }>>;
};

export type PlanFieldSchema = {
  id: string;
  label: string;
  type: "single_select" | "multi_select" | "number" | "long_text" | "text" | "date" | "team_member_select";
  required?: boolean;
  legacy?: boolean;
  options?: readonly string[];
  placeholder?: string;
};

export type PlanSectionSchema = {
  section_id: string;
  section_title: string;
  repeat_for_goals?: boolean;
  repeat_for_shared_goals?: boolean;
  repeat_for_tachi_goals?: boolean;
  repeat_for_functional_profile?: boolean;
  align_to_overarching_goals?: boolean;
  fixed_rows?: boolean;
  nested_under?: string;
  nested_key?: string;
  repeat_count?: number;
  fields: readonly PlanFieldSchema[];
};

export type PlanDocumentSchema = {
  schema_version: number;
  document_type: OrganizationPlanDocumentType;
  version: number;
  title: string;
  purpose: string;
  instructions: readonly string[];
  scope: readonly string[];
  answer_policy: Record<string, boolean>;
  sections: readonly PlanSectionSchema[];
  generation_boundary: Record<string, unknown>;
};

export const organizationPlanSchemas = ORGANIZATION_PLAN_SCHEMAS as unknown as Record<
  OrganizationPlanDocumentType,
  PlanDocumentSchema
>;

export function isNestedSection(section: PlanSectionSchema): boolean {
  return Boolean(section.nested_under && section.nested_key);
}

export function isRepeatSection(section: PlanSectionSchema): boolean {
  return !isNestedSection(section) && Boolean(
    section.repeat_for_goals
      || section.repeat_for_shared_goals
      || section.repeat_for_tachi_goals
      || section.repeat_for_functional_profile,
  );
}

export type PlanContentValidationOptions = {
  requireComplete?: boolean;
  allowIncomplete?: boolean;
};

export function validatePlanDocumentContent(
  type: OrganizationPlanDocumentType,
  input: unknown,
  options: PlanContentValidationOptions = {},
): { ok: true; content: PlanDocumentContent } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input) || JSON.stringify(input).length > 120_000) {
    return { ok: false, error: "תוכן התוכנית אינו תקין או גדול מדי" };
  }
  const raw = input as Record<string, unknown>;
  const values = raw.values;
  const fieldNotes = raw.fieldNotes ?? {};
  const sectionNotes = raw.sectionNotes ?? {};
  const repeatSections = raw.repeatSections ?? {};
  if (![values, fieldNotes, sectionNotes, repeatSections].every((part) => part && typeof part === "object" && !Array.isArray(part))) {
    return { ok: false, error: "מבנה התשובות אינו תקין" };
  }

  const schema = organizationPlanSchemas[type];
  const sections = new Map(schema.sections.map((section) => [section.section_id, section]));
  const nestedSections = schema.sections.filter(isNestedSection);
  const normalFields = new Map(
    schema.sections.filter((section) => !isRepeatSection(section) && !isNestedSection(section))
      .flatMap((section) => section.fields.map((field) => [field.id, field] as const)),
  );
  const repeated = new Map(
    schema.sections.filter(isRepeatSection).map((section) => [section.section_id, section]),
  );
  const safeValues: Record<string, PlanFieldValue> = {};
  const safeFieldNotes: Record<string, string> = {};
  const safeSectionNotes: Record<string, string> = {};
  const safeRepeatSections: PlanDocumentContent["repeatSections"] = {};

  const validateValue = (field: PlanFieldSchema, value: unknown): PlanFieldValue | null => {
    if (value === "" || value === null || value === undefined) return "";
    if (field.type === "multi_select") {
      if (!Array.isArray(value) || value.length > 30 || value.some((item) => typeof item !== "string" || (field.options && !field.options.includes(item)))) return null;
      return [...new Set(value as string[])];
    }
    if (field.type === "single_select") {
      return typeof value === "string" && (!field.options || field.options.includes(value)) ? value : null;
    }
    if (field.type === "number") {
      return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 168 ? value : null;
    }
    if (field.type === "team_member_select") {
      return typeof value === "string" && value.length <= 100
        && (!value || /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))
        ? value
        : null;
    }
    if (field.type === "date") {
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
      const parsedDate = new Date(`${value}T00:00:00.000Z`);
      return Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== value ? null : value;
    }
    return typeof value === "string" && value.length <= 10_000 ? value : null;
  };
  const validateNotes = (source: unknown, allowed: Set<string>, target: Record<string, string>) => {
    if (!source || typeof source !== "object" || Array.isArray(source)) return false;
    const entries = Object.entries(source as Record<string, unknown>);
    if (entries.length > allowed.size) return false;
    for (const [key, value] of entries) {
      if (!allowed.has(key) || typeof value !== "string" || value.length > 2_000) return false;
      if (value.trim()) target[key] = value.trim();
    }
    return true;
  };

  const rawValues = values as Record<string, unknown>;
  if (Object.keys(rawValues).some((key) => !normalFields.has(key))) return { ok: false, error: "נשלח שדה שאינו קיים בתוכנית" };
  for (const [id, field] of normalFields) {
    const normalized = validateValue(field, rawValues[id]);
    if (normalized === null) return { ok: false, error: `התשובה לשדה „${field.label}” אינה תקינה` };
    if (!options.allowIncomplete && field.required && (normalized === "" || (Array.isArray(normalized) && !normalized.length))) {
      return { ok: false, error: `יש למלא את השדה „${field.label}”` };
    }
    if (normalized !== "") safeValues[id] = normalized;
  }
  if (!validateNotes(fieldNotes, new Set(normalFields.keys()), safeFieldNotes)) {
    return { ok: false, error: "הערות השדות אינן תקינות" };
  }
  if (!validateNotes(sectionNotes, new Set(sections.keys()), safeSectionNotes)) {
    return { ok: false, error: "הערות הסעיפים אינן תקינות" };
  }
  const rawRepeats = repeatSections as Record<string, unknown>;
  if (Object.keys(rawRepeats).some((key) => !repeated.has(key))) return { ok: false, error: "נשלח סעיף חוזר שאינו קיים בתוכנית" };
  for (const [sectionId, section] of repeated) {
    const rows = rawRepeats[sectionId] ?? [];
    if (!Array.isArray(rows) || rows.length > 20) return { ok: false, error: `מספר השורות בסעיף „${section.section_title}” אינו תקין` };
    const rowFields = new Map(section.fields.map((field) => [field.id, field]));
    safeRepeatSections![sectionId] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object" || Array.isArray(row)) return { ok: false, error: "שורת מטרה אינה תקינה" };
      const rawRow = row as Record<string, unknown>;
      const rowValues = rawRow.values;
      const alignedGoalIds = rawRow.linkedGoalIds ?? [];
      if (!rawRow.id || typeof rawRow.id !== "string" || rawRow.id.length > 100
        || !rowValues || typeof rowValues !== "object" || Array.isArray(rowValues)
        || Object.keys(rowValues as Record<string, unknown>).some((key) => !rowFields.has(key))
        || (section.align_to_overarching_goals
          ? !Array.isArray(alignedGoalIds) || alignedGoalIds.length > 20
            || alignedGoalIds.some((id) => typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))
            || new Set(alignedGoalIds).size !== alignedGoalIds.length
          : !Array.isArray(alignedGoalIds) || alignedGoalIds.length > 0)) {
        return { ok: false, error: "שורת מטרה אינה תקינה" };
      }
      if (type === "child_overarching_goals" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawRow.id)) {
        return { ok: false, error: "מזהה מטרת־על אינו תקין" };
      }
      const safeLinkedGoalIds = section.align_to_overarching_goals ? alignedGoalIds as string[] : [];
      const normalizedRow: Record<string, PlanFieldValue> = {};
      for (const [id, value] of Object.entries(rowValues as Record<string, unknown>)) {
        const field = rowFields.get(id)!;
        const normalized = validateValue(field, value);
        if (normalized === null) return { ok: false, error: `התשובה לשדה „${field.label}” אינה תקינה` };
        if (!options.allowIncomplete && field.required && (normalized === "" || (Array.isArray(normalized) && !normalized.length))) {
          return { ok: false, error: `יש למלא את השדה „${field.label}”` };
        }
        if (normalized !== "") normalizedRow[id] = normalized;
      }
      const normalizedNotes: Record<string, string> = {};
      if (!validateNotes(rawRow.fieldNotes ?? {}, new Set(rowFields.keys()), normalizedNotes)) {
        return { ok: false, error: "הערות שורת המטרה אינן תקינות" };
      }
      const nestedSchema = nestedSections.find((nested) => nested.nested_under === sectionId);
      let safeObjectives: PlanNestedRow[] | undefined;
      if (nestedSchema) {
        const rawObjectives = rawRow[nestedSchema.nested_key!];
        const objectiveRows = rawObjectives ?? [];
        const expectedCount = nestedSchema.repeat_count ?? 3;
        if (!Array.isArray(objectiveRows) || objectiveRows.length > expectedCount
          || options.requireComplete && objectiveRows.length !== expectedCount) {
          return { ok: false, error: `לכל מטרה נדרשים ${expectedCount} יעדים קצרי טווח` };
        }
        const objectiveFields = new Map(nestedSchema.fields.map((field) => [field.id, field]));
        safeObjectives = [];
        for (const objective of objectiveRows) {
          if (!objective || typeof objective !== "object" || Array.isArray(objective)) {
            return { ok: false, error: "מבנה היעד הקצר אינו תקין" };
          }
          const rawObjective = objective as Record<string, unknown>;
          const objectiveValues = rawObjective.values;
          if (typeof rawObjective.id !== "string" || !rawObjective.id || rawObjective.id.length > 100
            || !objectiveValues || typeof objectiveValues !== "object" || Array.isArray(objectiveValues)
            || Object.keys(objectiveValues as Record<string, unknown>).some((key) => !objectiveFields.has(key))) {
            return { ok: false, error: "פרטי היעד הקצר אינם תקינים" };
          }
          const safeObjectiveValues: Record<string, PlanFieldValue> = {};
          for (const [fieldId, rawValue] of Object.entries(objectiveValues as Record<string, unknown>)) {
            const field = objectiveFields.get(fieldId)!;
            const normalized = validateValue(field, rawValue);
            if (normalized === null) return { ok: false, error: `התשובה לשדה „${field.label}” אינה תקינה` };
            if (normalized !== "") safeObjectiveValues[fieldId] = normalized;
          }
          const objectiveNotes: Record<string, string> = {};
          if (!validateNotes(rawObjective.fieldNotes ?? {}, new Set(objectiveFields.keys()), objectiveNotes)) {
            return { ok: false, error: "הערות היעד הקצר אינן תקינות" };
          }
          if (options.requireComplete) {
            const requiredObjectiveFields = [
              "objective",
              "success_criteria",
              "timeframe",
              "accommodations",
              "responsible_role",
              "responsible_person_id",
            ];
            if (requiredObjectiveFields.some((fieldId) => typeof safeObjectiveValues[fieldId] !== "string"
              || !(safeObjectiveValues[fieldId] as string).trim())) {
              return { ok: false, error: "יש להשלים לכל יעד קצר ניסוח, מדד הצלחה, מועד, אמצעי התאמה ואחראי/ת" };
            }
            const accommodationTypes = safeObjectiveValues.accommodation_types;
            if (!Array.isArray(accommodationTypes) || !accommodationTypes.length) {
              return { ok: false, error: "יש לבחור סוג התאמה, שינוי, חלופה או לציין שלא נדרשת התאמה נוספת" };
            }
          }
          safeObjectives.push({
            id: rawObjective.id,
            values: safeObjectiveValues,
            ...(Object.keys(objectiveNotes).length ? { fieldNotes: objectiveNotes } : {}),
          });
        }
      }
      safeRepeatSections![sectionId].push({
        id: rawRow.id,
        values: normalizedRow,
        ...(Object.keys(normalizedNotes).length ? { fieldNotes: normalizedNotes } : {}),
        ...(safeLinkedGoalIds.length
          ? { linkedGoalIds: [...new Set(safeLinkedGoalIds)] }
          : {}),
        ...(safeObjectives ? { objectives: safeObjectives } : {}),
      });
    }
  }

  if (options.requireComplete && type === "tachi_inclusion_plan") {
    const tachiSchema = schema.sections.find((section) => section.section_id === "tachi_goals");
    const goalRows = tachiSchema ? safeRepeatSections?.[tachiSchema.section_id] ?? [] : [];
    if (!goalRows.length) return { ok: false, error: "יש להוסיף לפחות מטרה שנתית אחת לתח״י" };
    const requiredAnnualFields = [
      "goal_area",
      "annual_goal",
      "class_curriculum_link",
      "goal_baseline",
      "goal_success_criteria",
      "goal_timeframe",
    ];
    for (const goal of goalRows) {
      if (requiredAnnualFields.some((fieldId) => typeof goal.values[fieldId] !== "string"
        || !(goal.values[fieldId] as string).trim())) {
        return { ok: false, error: "יש להשלים לכל מטרה שנתית תחום, פעולה נצפית, זיקה לתוכנית הלימודים, נקודת מוצא, מדד הצלחה ולוח זמנים" };
      }
      const role = goal.values.goal_responsible_role;
      const person = goal.values.goal_responsible_person_id;
      if (typeof role !== "string" || !role.trim() || typeof person !== "string" || !person.trim()) {
        return { ok: false, error: "יש לבחור תפקיד ואחראי/ת מתוך הצוות לכל מטרה שנתית" };
      }
    }
    const profileSchema = schema.sections.find((section) => section.section_id === "functional_profile");
    const profileRows = profileSchema ? safeRepeatSections?.[profileSchema.section_id] ?? [] : [];
    const domains = profileRows.map((row) => row.values.functional_domain).filter((value): value is string => typeof value === "string");
    if (new Set(domains).size !== 6 || domains.length !== 6) {
      return { ok: false, error: "יש להציג כל אחד מששת תחומי התפקוד פעם אחת בפרופיל" };
    }
    const selectedSupport = safeValues.support_services_allocated;
    const aideIncluded = Array.isArray(selectedSupport) && selectedSupport.includes("תמיכת סייע/ת (משלב/ת)");
    if (safeValues.aide_eligibility === "כן" && !(typeof safeValues.aide_role_definition === "string" && safeValues.aide_role_definition.trim())) {
      return { ok: false, error: "כשמתועדת זכאות לסייעת, יש להגדיר את תפקידה בקידום עצמאות" };
    }
    if (aideIncluded && safeValues.aide_eligibility === "לא") {
      return { ok: false, error: "נבחרה תמיכת סייעת אך הזכאות סומנה כלא קיימת. יש לבדוק את הנתונים המתועדים." };
    }
    if (!["גיבוש תחילת שנה", "הערכת ביניים", "הערכה מסכמת"].includes(String(safeValues.evaluation_stage ?? ""))) {
      return { ok: false, error: "יש לבחור את שלב התוכנית לפני שליחה לבדיקה" };
    }
  }

  return {
    ok: true,
    content: {
      values: safeValues,
      ...(Object.keys(safeFieldNotes).length ? { fieldNotes: safeFieldNotes } : {}),
      ...(Object.keys(safeSectionNotes).length ? { sectionNotes: safeSectionNotes } : {}),
      ...(Object.keys(safeRepeatSections!).length ? { repeatSections: safeRepeatSections } : {}),
    },
  };
}
