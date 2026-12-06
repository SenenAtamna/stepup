import kindergartenTeacher from "@/professions/kindergarten_teacher/session-form.json";
import occupationalTherapy from "@/professions/occupational_therapist/session-form.json";
import speechLanguage from "@/professions/speech_language_pathologist/session-form.json";
import physicalTherapy from "@/professions/physical_therapist/session-form.json";
import emotionalTherapy from "@/professions/emotional_therapist/session-form.json";
import behaviorAnalysis from "@/professions/behavior_analyst/session-form.json";
import classTeacher from "@/professions/class_teacher/session-form.json";

export type ProfessionSessionFieldType =
  | "date"
  | "time"
  | "single_select"
  | "multi_select"
  | "text"
  | "long_text";

export interface ProfessionSessionField {
  readonly id: string;
  readonly label: string;
  readonly type: ProfessionSessionFieldType;
  readonly required: boolean;
  readonly options?: readonly string[];
  readonly neutral_option?: string;
  readonly dynamic_options?: string;
  readonly placeholder?: string;
  readonly goal_progress_status?: {
    readonly type: "single_select";
    readonly label: string;
    readonly options: readonly string[];
  };
}

export interface ProfessionSessionSection {
  readonly section_id: string;
  readonly section_title: string;
  readonly fields: readonly ProfessionSessionField[];
}

export interface ProfessionSessionFormDefinition {
  readonly professionKey: string;
  readonly profession: string;
  readonly aliases: readonly string[];
  readonly title: string;
  readonly framework: string;
  readonly quickTags?: readonly string[];
  readonly choice_options?: {
    readonly neutral: string;
    readonly other: string;
    readonly nonEducationalSettings: readonly string[];
  };
  readonly sections: readonly ProfessionSessionSection[];
  readonly ai_generation_contract: {
    readonly trigger_id: "ai_report";
    readonly trigger_label: string;
    readonly prompt_structure_rules: readonly string[];
  };
}

/**
 * Shared registry only: profession-specific fields and AI rules live in each
 * profession's session-form.json file.
 */
export const PROFESSION_SESSION_FORMS = {
  kindergarten_teacher: kindergartenTeacher,
  occupational_therapist: occupationalTherapy,
  speech_language_pathologist: speechLanguage,
  physical_therapist: physicalTherapy,
  emotional_therapist: emotionalTherapy,
  behavior_analyst: behaviorAnalysis,
  class_teacher: classTeacher,
} as unknown as Readonly<Record<string, ProfessionSessionFormDefinition>>;

export function getProfessionSessionForm(
  profession?: string | null,
): ProfessionSessionFormDefinition | null {
  const normalized = profession?.trim().toLocaleLowerCase("he-IL");
  if (!normalized) return null;
  return (
    Object.values(PROFESSION_SESSION_FORMS).find((form) =>
      form.aliases.some((alias) =>
        normalized.includes(alias.toLocaleLowerCase("he-IL")),
      ),
    ) || null
  );
}

export function getSessionFormFields(
  form: ProfessionSessionFormDefinition,
): readonly ProfessionSessionField[] {
  const settings = form.choice_options?.nonEducationalSettings || [];
  return form.sections.flatMap((section) =>
    section.fields.map((field) => {
      if (!field.options) return field;
      const options = [...field.options];
      const isSetting = /setting|environment|space|location/i.test(field.id);
      const extendedOptions = [
        ...options,
        ...(isSetting ? settings : []),
        ...(form.choice_options?.other ? [form.choice_options.other] : []),
        ...(form.choice_options?.neutral ? [form.choice_options.neutral] : []),
      ];
      return {
        ...field,
        options: [...new Set(extendedOptions)],
        ...(form.choice_options?.neutral
          ? { neutral_option: form.choice_options.neutral }
          : {}),
      };
    }),
  );
}
