import {
  isRepeatSection,
  organizationPlanSchemas,
} from "@workspace/stepup-catalog/plan-documents";
import { ecologicalProfessionLabel } from "@workspace/stepup-catalog/ecological-plan-layout";
import type { EcoPlan } from "@workspace/stepup-catalog/ecological-types";
import { matchingApprovedOverarchingGoal } from "./ecological-plan-rules";

type DossierSection = {
  title: string;
  rows: Array<{ label: string; value: string }>;
};

type DossierAgreedGoal = {
  id: string;
  profession: string;
  description: string;
  environment: string;
  successIndicator: string;
  sourceLabel: string;
};

type DossierReport = {
  title: string;
  type: string;
  created_at: string;
  content: {
    school_year: string;
    dossier_sections: DossierSection[];
    agreed_goals?: DossierAgreedGoal[];
  };
};

type OrganizationPlanDocument = {
  id?: string;
  document_type?: string;
  discipline_key?: string | null;
  school_year?: string;
  period?: string;
  content?: unknown;
  status?: string;
  updated_at?: string;
  created_at?: string;
  author_id?: string;
};

const PERIOD_LABELS: Record<string, string> = {
  beginning: "תחילת שנה",
  mid: "אמצע שנה",
  end: "סוף שנה",
};

function record(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, any>
    : {};
}

function valueText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) return value.map(valueText).filter(Boolean).join(" · ");
  return "";
}

function fieldRows(
  fields: readonly { id: string; label: string }[],
  values: Record<string, unknown>,
  fieldNotes: Record<string, unknown> = {},
): Array<{ label: string; value: string }> {
  return fields.flatMap((field) => {
    const value = valueText(values[field.id]);
    const note = valueText(fieldNotes[field.id]);
    return [
      ...(value ? [{ label: field.label, value }] : []),
      ...(note ? [{ label: `הערה — ${field.label}`, value: note }] : []),
    ];
  });
}

function professionName(key: string | null | undefined): string {
  const names: Record<string, string> = {
    kindergarten_teacher: "גננת",
    speech_language_therapy: "קלינאות תקשורת",
    speech_language_pathology: "קלינאות תקשורת",
    occupational_therapy: "ריפוי בעיסוק",
    occupational_therapist: "ריפוי בעיסוק",
    physiotherapy: "פיזיותרפיה",
    physical_therapist: "פיזיותרפיה",
    special_education: "חינוך מיוחד",
    behavior_analysis: "ניתוח התנהגות",
    emotional_therapy: "טיפול רגשי",
    psychology: "פסיכולוגיה",
    arts_therapy: "טיפול באמצעות אומנויות",
  };
  if (!key) return "איש/אשת צוות";
  return names[key] || key.replace(/^custom:/, "").replace(/_/g, " ");
}

function individualPlanReport(
  document: OrganizationPlanDocument,
  authorNames: ReadonlyMap<string, string>,
  currentSchoolYear?: string,
): DossierReport | null {
  if (document.document_type !== "individual_discipline_tala") return null;
  const schema = organizationPlanSchemas.individual_discipline_tala;
  const content = record(document.content);
  const values = record(content.values);
  const fieldNotes = record(content.fieldNotes);
  const sectionNotes = record(content.sectionNotes);
  const repeated = record(content.repeatSections);
  const goalRows = Array.isArray(repeated.discipline_goals)
    ? repeated.discipline_goals as Array<Record<string, unknown>>
    : [];
  const sections: DossierSection[] = [];

  for (const section of schema.sections) {
    if (!isRepeatSection(section)) {
      const rows = fieldRows(section.fields, values, fieldNotes);
      const note = valueText(sectionNotes[section.section_id]);
      if (note) rows.push({ label: "הערת סעיף", value: note });
      if (rows.length) sections.push({ title: section.section_title, rows });
      continue;
    }

    const rows = section.section_id === "discipline_goals"
      ? goalRows
      : Array.isArray(repeated[section.section_id])
        ? repeated[section.section_id] as Array<Record<string, unknown>>
        : [];
    rows.forEach((row, index) => {
      const rowValues = record(row.values);
      const rowNotes = record(row.fieldNotes);
      const rowFields = fieldRows(section.fields, rowValues, rowNotes);
      if (rowFields.length) {
        sections.push({
          title: `${section.section_title} — מטרה ${index + 1}`,
          rows: rowFields,
        });
      }
    });
  }

  const profession = professionName(document.discipline_key);
  const author = document.author_id ? authorNames.get(document.author_id) : "";
  const status = document.status === "submitted" ? "הוגש לבדיקה" : "טרם הוגש לבדיקה";
  const title = [
    "תל״א אישית",
    profession,
    document.school_year,
    PERIOD_LABELS[String(document.period || "")] || "",
    author,
    status,
  ].filter(Boolean).join(" · ");
  const agreed_goals = document.status === "submitted"
    && (!currentSchoolYear || document.school_year === currentSchoolYear)
    ? goalRows.flatMap((row, index) => {
        const rowValues = record(row.values);
        const description = valueText(rowValues.long_term_goal);
        if (!description) return [];
        return [{
          id: `${document.id || document.author_id || "individual"}-${valueText(row.id) || index}`,
          profession,
          description,
          environment: valueText(
            rowValues.primary_environment
              ?? rowValues.environment
              ?? rowValues.goal_environment
              ?? rowValues.target_environments,
          ) || "לא צוינה סביבה בתל״א האישית",
          successIndicator: valueText(
            rowValues.success_indicators
              ?? rowValues.success_indicator
              ?? rowValues.measurable_objectives,
          ),
          sourceLabel: "תל״א אישית",
        }];
      })
    : [];

  return {
    title,
    type: "summary",
    created_at: document.updated_at || document.created_at || "",
    content: {
      school_year: String(document.school_year || ""),
      dossier_sections: sections,
      agreed_goals,
    },
  };
}

function ecologicalPlanReport(
  plan: EcoPlan,
  activeMemberIds: ReadonlySet<string>,
  currentSchoolYear?: string,
): DossierReport | null {
  const content = plan.content;
  const activeSources = content.sources.filter((source) => activeMemberIds.has(source.author_id));
  if (!activeSources.length) return null;

  const sourceById = new Map(activeSources.map((source) => [source.id, source]));
  const activeSourceIds = new Set(sourceById.keys());
  const activeCandidates = content.candidates.filter((candidate) =>
    candidate.evidenceContributionIds.some((id) => activeSourceIds.has(id)));
  const candidateById = new Map(activeCandidates.map((candidate) => [candidate.id, candidate]));
  const environmentLabels = new Map(content.environments.map((environment) => [environment.id, environment.label]));
  const approvedOverarchingGoals = content.overarchingGoals || [];
  const context = record(content.context);
  const activeProfessionLabels = [...new Set(activeSources.map((source) => ecologicalProfessionLabel(source.profession)))];
  const sections: DossierSection[] = [];
  const contextFields: Array<[string, string]> = [
    ["רצונות ותחומי עניין של הילד/ה", "childWishes"],
    ["בקשות ההורים", "parentRequests"],
    ["מידע ומסמכים ששימשו לדיון", "documentsUsed"],
    ["פרטים נוספים על הישיבה", "meetingDetails"],
    ["תאריך הישיבה", "meetingDate"],
    ["הנגשה פיזית ומבנית", "accessibilityPhysical"],
    ["ריהוט וציוד", "accessibilityFurniture"],
    ["טיולים ופעילויות מחוץ לגן", "accessibilityTrips"],
    ["טכנולוגיה מסייעת", "accessibilityAssistiveTech"],
    ["המלצות להמשך והנגשה", "accessibilityRecommendations"],
    ["תאריך הערכה", "evaluationDate"],
    ["תיאור התפקוד ביחס למטרות", "formativeEvaluation"],
    ["המלצות להמשך השנה", "continuationRecommendations"],
    ["המלצות והפניות לגורמים בקהילה", "communityReferrals"],
    ["פערים או עמדות שונות לבירור", "disagreements"],
  ];
  const contextRows = contextFields.flatMap(([label, key]) => {
    const value = valueText(context[key]);
    return value ? [{ label, value }] : [];
  });
  contextRows.push({ label: "אנשי צוות פעילים", value: activeProfessionLabels.join(" · ") });
  if (contextRows.length) sections.push({ title: "רקע ופרטי התוכנית", rows: contextRows });

  const goalRows = content.goals.flatMap((goal, index) => {
    const candidate = candidateById.get(goal.candidateId);
    if (!candidate) return [];
    const objectiveRows = (goal.objectives || []).flatMap((objective, objectiveIndex) => {
      const objectiveCandidate = candidateById.get(objective.candidateId);
      if (!objectiveCandidate) return [];
      return [{
        label: `יעד קצר ${objectiveIndex + 1}`,
        value: [
          objectiveCandidate.goal,
          valueText(objective.evaluation) ? `מדד הצלחה: ${valueText(objective.evaluation)}` : "",
          valueText(objective.timeline) ? `לוח זמנים: ${valueText(objective.timeline)}` : "",
        ].filter(Boolean).join(" · "),
      }];
    });
    const environmentNames = (goal.environmentIds || [])
      .map((id) => environmentLabels.get(id))
      .filter((label): label is string => Boolean(label));
    const linkedGoalNames = (goal.overarchingGoalIds || [])
      .map((id) => approvedOverarchingGoals.find((item) => item.id === id)?.label)
      .filter((label): label is string => Boolean(label));
    if (!linkedGoalNames.length) {
      const fallback = matchingApprovedOverarchingGoal(candidate.domainLabel, approvedOverarchingGoals);
      if (fallback) linkedGoalNames.push(fallback.label);
    }
    const linkedSourceIds = new Set(candidate.evidenceContributionIds.filter((id) => activeSourceIds.has(id)));
    for (const objective of goal.objectives || []) {
      const objectiveCandidate = candidateById.get(objective.candidateId);
      objectiveCandidate?.evidenceContributionIds
        .filter((id) => activeSourceIds.has(id))
        .forEach((id) => linkedSourceIds.add(id));
    }
    const linkedProfessions = [...new Set([...linkedSourceIds]
      .map((id) => sourceById.get(id)?.profession)
      .filter((item): item is string => Boolean(item))
      .map(ecologicalProfessionLabel))];
    return [{
      label: `מטרה ${index + 1}`,
      value: [
        environmentNames.length ? `סביבה: ${environmentNames.join(" · ")}` : "",
        candidate.goal,
        linkedGoalNames.length ? `מטרת־על: ${linkedGoalNames.join(" · ")}` : "",
        valueText(goal.evaluation) ? `מדד הצלחה: ${valueText(goal.evaluation)}` : "",
        ...objectiveRows.map((row) => `${row.label}: ${row.value}`),
        linkedProfessions.length ? `דרכי פעולה לפי מקצוע: ${linkedProfessions.join(" · ")}` : "",
        valueText(goal.timeline) ? `לוח זמנים: ${valueText(goal.timeline)}` : "",
      ].filter(Boolean).join("\n"),
    }];
  });
  const agreed_goals: DossierAgreedGoal[] = plan.status === "final"
    && (!currentSchoolYear || plan.school_year === currentSchoolYear)
    ? content.goals.flatMap((goal, index) => {
        const candidate = candidateById.get(goal.candidateId);
        if (!candidate) return [];
        const environment = (goal.environmentIds || [])
          .map((id) => environmentLabels.get(id))
          .find((label): label is string => Boolean(label));
        const objectiveIndicators = (goal.objectives || []).flatMap((objective) => {
          const candidateForObjective = candidateById.get(objective.candidateId);
          if (!candidateForObjective) return [];
          const hasActiveEvidence = candidateForObjective.evidenceContributionIds
            .some((id) => activeSourceIds.has(id));
          const indicator = valueText(objective.evaluation);
          return hasActiveEvidence && indicator ? [indicator] : [];
        });
        return [{
          id: `${plan.id}-${goal.candidateId || "goal"}-${index}`,
          profession: ecologicalProfessionLabel(candidate.profession),
          description: candidate.goal,
          environment: environment || "לא צוינה סביבה",
          successIndicator: valueText(goal.evaluation) || [...new Set(objectiveIndicators)].join(" · "),
          sourceLabel: "תל״א אקולוגית",
        }];
      })
    : [];
  if (goalRows.length) sections.push({ title: "מטרות לפי סביבות השתתפות", rows: goalRows });

  const homeRows = (content.professionalProfileFallbacks || [])
    .filter((profile) => activeSourceIds.has(profile.sourceId))
    .flatMap((profile) => profile.homeRecommendations.map((value) => ({
      label: ecologicalProfessionLabel(profile.profession),
      value: valueText(value),
    })))
    .filter((row) => row.value);
  if (homeRows.length) sections.push({ title: "המלצות לבית", rows: homeRows });

  return {
    title: `תל״א כללית · ${plan.school_year} · ${PERIOD_LABELS[plan.period] || ""} · גרסה ${plan.version}`,
    type: "summary",
    created_at: plan.created_at,
    content: {
      school_year: plan.school_year,
      dossier_sections: sections,
      agreed_goals,
    },
  };
}

export function buildOrganizationDossierReports(input: {
  individualPlans: OrganizationPlanDocument[];
  ecologicalPlans: EcoPlan[];
  activeMemberIds: readonly string[];
  authorNames: ReadonlyMap<string, string>;
  currentSchoolYear?: string;
}): DossierReport[] {
  const activeMemberIds = new Set(input.activeMemberIds);
  const individualReports = input.individualPlans
    .filter((document) => typeof document.author_id === "string" && activeMemberIds.has(document.author_id))
    .map((document) => individualPlanReport(document, input.authorNames, input.currentSchoolYear))
    .filter((report): report is DossierReport => Boolean(report));
  const ecologicalReports = input.ecologicalPlans
    .map((plan) => ecologicalPlanReport(plan, activeMemberIds, input.currentSchoolYear))
    .filter((report): report is DossierReport => Boolean(report));
  return [...individualReports, ...ecologicalReports]
    .sort((left, right) => left.created_at.localeCompare(right.created_at));
}
