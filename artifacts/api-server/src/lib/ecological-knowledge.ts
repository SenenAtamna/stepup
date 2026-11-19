import { createHash } from "node:crypto";
import { PROFESSION_CLINICAL_DECISION_ENGINE as knowledge } from "../routes/smart-content/library/generated/profession-clinical-decision-engine";
import type { EcoCandidate, EcoContribution, EcoGoal, EcoPlanContent, EcoWorkspace } from "@workspace/stepup-catalog/ecological-types";
import { emptyEcoContext } from "@workspace/stepup-catalog/ecological-types";
import { ECOLOGICAL_APPROVED_CLINICAL_GOALS } from "@workspace/stepup-catalog/ecological-approved-clinical-goals";
import { ECO_QUESTIONNAIRES } from "@workspace/stepup-catalog/ecological-questionnaires";
import {
  adaptEcologicalCandidateForAge,
  adaptEcologicalTextForAge,
  ECOLOGICAL_PROFESSION_GUIDANCE,
} from "@workspace/stepup-catalog/ecological-output-guidance";

// Do not import library/index: it includes markdown knowledge for legacy flows.
const sources = {
  school: "attached_assets/Pasted--system-architecture-AI-Clinical-Decision-Engine-School_1788079749824.txt",
  adolescent: "attached_assets/Pasted--profession-label-clinical-domains-domain-id-a-17898145_1789814507385.txt",
  kindergartenTeacher: "approved_kindergarten_teacher_goals",
};
const sharedEcologicalPolishSettings = new Set(["special_ed_kindergarten", "rehabilitative_daycare"]);
const sharedEcologicalTextReplacements: ReadonlyArray<readonly [string, string]> = [
  [
    "יציאה 2 דקות לפני הצלצול למניעת היתקלות בעומס התלמידים במסדרון",
    "יציאה 2 דקות לפני שאר ילדי הגן למניעת עומס בפתח היציאה לחצר",
  ],
  [
    "יציאה 2 דקות לפני הצלצול למניעת היתקלות בעומס הילדים במסדרון",
    "יציאה 2 דקות לפני שאר ילדי הגן למניעת עומס בפתח היציאה לחצר",
  ],
  [
    "הפסקות תנועה מובנות כל 20 דקות (שליחות למזכירות, מחיקת לוח)",
    "הפסקות תנועה מובנות (חלוקת חומרים לילדים או הבאת סלסילת ציוד בגן)",
  ],
];

function polishSharedEcologicalCandidate(candidate: EcoCandidate, settingType?: string): EcoCandidate {
  if (!settingType || !sharedEcologicalPolishSettings.has(settingType)) return candidate;
  return {
    ...candidate,
    adaptations: candidate.adaptations.map((adaptation) =>
      sharedEcologicalTextReplacements.reduce(
        (text, [find, replace]) => text.replaceAll(find, replace),
        adaptation,
      ),
    ),
  };
}

type ClinicalApprovedGoalSource = {
  age_min: number;
  age_max: number;
  goals: readonly { domain_id: string; activity_name: string; goal: string }[];
};
export function clinicalDomains(profession: string | null, age: number | null, settingType?: string) {
  if (age === null || !Number.isFinite(age) || age < 3 || age > 18 || !profession) return [];
  if (profession === "kindergarten_teacher") {
    const approvedGoals = ECOLOGICAL_APPROVED_CLINICAL_GOALS.kindergarten_teacher;
    if (age < approvedGoals.age_min || age > approvedGoals.age_max) return [];
    if (settingType && !approvedGoals.setting_types.includes(settingType as typeof approvedGoals.setting_types[number])) return [];
    return approvedGoals.goals.filter((goal) => age >= goal.min_age && age <= goal.max_age).map((goal) => ({
      domain_id: goal.id,
      domain_name: goal.domain,
      triggers: [],
      activities: [
        {
          name: "מטרה שנתית",
          age_group: `${goal.min_age}-${goal.max_age}`,
          materials: "",
          goal: goal.goal,
        },
        ...goal.objectives.map((objective, index) => ({
          name: `יעד ${index + 1}`,
          age_group: `${goal.min_age}-${goal.max_age}`,
          materials: "",
          goal: objective,
        })),
      ],
      scaffolding: { if_too_hard: "", if_too_easy: "" },
      environmental_adaptations: [...goal.strategies, ...goal.accommodations],
      ai_decision_rule: "",
    }));
  }
  const key = profession === "emotional_therapist" && age >= 13 ? "emotional_therapist_adolescent" : profession;
  const entry = knowledge[key as keyof typeof knowledge];
  if (!entry) return [];
  const approvedPreschoolGoals = age <= 6
    ? ECOLOGICAL_APPROVED_CLINICAL_GOALS[
        key as Exclude<keyof typeof ECOLOGICAL_APPROVED_CLINICAL_GOALS, "kindergarten_teacher">
      ] as unknown as ClinicalApprovedGoalSource
    : undefined;
  const approvedBySource = new Map<string, { ageGroup: string; goal: string }>(
    (approvedPreschoolGoals?.goals || []).map((goal) => [
      `${goal.domain_id}\u0000${goal.activity_name}`,
      {
        ageGroup: `${approvedPreschoolGoals!.age_min}-${approvedPreschoolGoals!.age_max}`,
        goal: goal.goal,
      },
    ]),
  );
  return entry.clinical_domains.map((domain) => {
    const activities = domain.activities.flatMap((activity) => {
      const approved = approvedBySource.get(`${domain.domain_id}\u0000${activity.name}`);
      if (age === 3 && !approved) return [];
      return approved
        ? [{ ...activity, age_group: approved.ageGroup, goal: approved.goal }]
        : [activity];
    });
    return { ...domain, activities };
  }).filter((domain) => domain.activities.some((activity) => {
    const [min, max] = activity.age_group.split("-").map(Number);
    return age >= min && age <= max;
  }));
}

export function candidatesFor(sourcesSelected: EcoContribution[], age: number | null, settingType?: string): EcoCandidate[] {
  const candidates = new Map<string, EcoCandidate>();
  for (const contribution of sourcesSelected) {
    for (const domain of clinicalDomains(contribution.profession, age, settingType)) {
      if (!contribution.content.domainEvidence?.[domain.domain_id]?.trim()) continue;
      const kindergartenGoal = contribution.profession === "kindergarten_teacher"
        ? ECOLOGICAL_APPROVED_CLINICAL_GOALS.kindergarten_teacher.goals
          .find((goal) => goal.id === domain.domain_id)
        : undefined;
      const parentActivity = kindergartenGoal
        ? domain.activities.find((item) => item.name === "מטרה שנתית")
        : undefined;
      for (const activity of domain.activities) {
        const [min, max] = activity.age_group.split("-").map(Number);
        if (age === null || age < min || age > max) continue;
        const objectiveIndex = /^יעד (\d+)$/.exec(activity.name);
        const approvedIndicators = kindergartenGoal
          ? activity.name === "מטרה שנתית"
            ? [kindergartenGoal.indicators]
            : objectiveIndex
              ? [kindergartenGoal.objective_success_criteria[Number(objectiveIndex[1]) - 1]]
              : []
          : [];
        const parentCandidateId = kindergartenGoal
          && objectiveIndex
          && parentActivity
          ? `${contribution.profession}:${domain.domain_id}:${createHash("sha256")
            .update(JSON.stringify({ activity: parentActivity, adaptations: domain.environmental_adaptations }))
            .digest("hex").slice(0, 16)}`
          : undefined;
        // Content hash prevents a later corpus edit from silently reinterpreting an ID.
        const hash = createHash("sha256").update(JSON.stringify({ activity, adaptations: domain.environmental_adaptations })).digest("hex").slice(0, 16);
        const id = `${contribution.profession}:${domain.domain_id}:${hash}`;
        const existing = candidates.get(id);
        if (existing) existing.evidenceContributionIds.push(contribution.id);
        else {
          const variations = (activity as { variations?: Record<string, string> }).variations || {};
          const ageVariation = Object.entries(variations)
            .flatMap(([key, text]) => {
              const match = /^ages_(\d+)_(\d+)$/.exec(key);
              if (!match) return [];
              const variationMin = Number(match[1]);
              const variationMax = Number(match[2]);
              return age >= variationMin && age <= variationMax
                ? [{ text: String(text), min: variationMin, max: variationMax }]
                : [];
            })
            .sort((left, right) => (left.max - left.min) - (right.max - right.min))[0];
          const candidate = {
            id, profession: contribution.profession, domainId: domain.domain_id,
            domainLabel: adaptEcologicalTextForAge(domain.domain_name, age, settingType),
            goal: activity.goal,
            activity: [activity.name, ageVariation ? `התאמה לגיל ${ageVariation.min}–${ageVariation.max}: ${ageVariation.text}` : ""]
              .filter(Boolean).join(" · "),
            materials: activity.materials,
            adaptations: [...domain.environmental_adaptations],
            ...(parentCandidateId ? { parentCandidateId } : {}),
            ...(kindergartenGoal && (activity.name === "מטרה שנתית" || objectiveIndex)
              ? {
                  indicators: approvedIndicators,
                  ...(activity.name === "מטרה שנתית"
                    ? {
                  objectives: [...kindergartenGoal.objectives],
                  strategies: [...kindergartenGoal.strategies],
                  accommodations: [...kindergartenGoal.accommodations],
                  timeline: kindergartenGoal.timeline,
                    }
                    : {}),
                }
                : {}),
            measurementGuidance: kindergartenGoal
              ? approvedIndicators
              : [...ECOLOGICAL_PROFESSION_GUIDANCE[contribution.profession as keyof typeof ECOLOGICAL_PROFESSION_GUIDANCE]
                .measurement_guidance],
            source: contribution.profession === "kindergarten_teacher"
              ? sources.kindergartenTeacher
              : contribution.profession === "emotional_therapist" && age >= 13
                ? sources.adolescent
                : sources.school,
            ageMin: min, ageMax: max, evidenceContributionIds: [contribution.id],
          } satisfies EcoCandidate;
          const localized = adaptEcologicalCandidateForAge(candidate, age, settingType);
          candidates.set(id, polishSharedEcologicalCandidate(localized, settingType));
        }
      }
    }
  }
  return [...candidates.values()];
}

export class EcoError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export function selectedSources(workspace: EcoWorkspace, ids: unknown): EcoContribution[] {
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some((id) => typeof id !== "string") || new Set(ids).size !== ids.length) {
    throw new EcoError(400, "eco_sources_required", "יש לבחור במפורש תרומות שמורות לתוכנית.");
  }
  const selected = ids.map((id) => workspace.contributions.find((entry) => entry.id === id));
  if (selected.some((source) => !source)) throw new EcoError(409, "eco_stale_sources", "התרומות השתנו או אינן זמינות עוד. יש לטעון מחדש ולבחור מקורות.");
  return selected as EcoContribution[];
}
export function buildEcologicalDraft(workspace: EcoWorkspace, selected: EcoContribution[]): EcoPlanContent {
  const candidates = candidatesFor(selected, workspace.child.age, workspace.educationalSettingType);
  const gaps: string[] = [];
  if (!candidates.length) gaps.push("אין כיסוי ידע JSON מתאים לגיל ולתחומים עם ראיות שנבחרו. לא נוספו מטרות מקצועיות.");
  for (const contribution of selected) {
    const answered = (value: unknown): boolean => typeof value === "string" ? Boolean(value.trim())
      : Array.isArray(value) && value.some(answered);
    const answers = Object.values(contribution.content.answers || {});
    const environmental = Object.values(contribution.content.environmentAnswers || {}).flatMap((entry) => Object.values(entry));
    if (![...answers, ...environmental].some(answered)) {
      gaps.push(`${contribution.author_name}: השאלון חסר; יש להשלים תצפיות.`);
    }
    const questionnaire = ECO_QUESTIONNAIRES[contribution.profession];
    let missing = 0;
    for (const section of questionnaire?.sections || []) for (const field of section.fields) {
      if (!field.required || field.dynamic_options) continue;
      if (section.repeat_for_environments) missing += workspace.environments.filter((env) => !answered(contribution.content.environmentAnswers?.[env.id]?.[field.id])).length;
      else if (!answered(contribution.content.answers?.[field.id])) missing++;
    }
    if (missing) gaps.push(`${contribution.author_name}: חסרים ${missing} שדות נדרשים בשאלון המקצועי.`);
    if (!Object.values(contribution.content.domainEvidence || {}).some((text) => text.trim())) {
      gaps.push(`${contribution.author_name}: לא תועדו ראיות לתחום מקצועי; לא הוצעו מטרות מתרומה זו.`);
    }
  }
  for (const environment of workspace.environments) {
    if (!selected.some((entry) => Object.entries(entry.content.environmentAnswers?.[environment.id] || {})
      .some(([key, value]) => key === "participation_description" && typeof value === "string" && value.trim()))) {
      gaps.push(`${environment.label}: חסרה תצפית מפורטת בסביבה.`);
    }
  }
  const domainReports = new Map<string, Set<string>>();
  for (const entry of selected) for (const [domain, text] of Object.entries(entry.content.domainEvidence || {})) {
    if (!text.trim()) continue;
    const values = domainReports.get(domain) || new Set<string>();
    values.add(text.trim()); domainReports.set(domain, values);
  }
  if ([...domainReports.values()].some((values) => values.size > 1)) {
    gaps.push("קיימים תיאורים שונים לאותו תחום. יש להשוות ביניהם ולתעד הסכמה או מחלוקת; אין להסיק סתירה אוטומטית.");
  }
  return { schemaVersion: 1, configVersion: workspace.configVersion, educationalSettingType: workspace.educationalSettingType,
    context: emptyEcoContext(), goals: [],
    candidates, sources: selected, environments: workspace.environments, overarchingGoals: workspace.overarchingGoals,
    child: workspace.child, gaps };
}

/** Model is allowed to choose source IDs only, never write clinical prose. */
export function validateModelSelection(output: unknown, candidates: EcoCandidate[]): string[] {
  const selectableCandidates = candidates.filter((candidate) => !candidate.parentCandidateId);
  const obj = output as { candidateIds?: unknown };
  if (!obj || typeof obj !== "object" || Array.isArray(obj) || Object.keys(obj).some((key) => key !== "candidateIds")
    || !Array.isArray(obj.candidateIds) || obj.candidateIds.length > selectableCandidates.length
    || obj.candidateIds.some((id) => typeof id !== "string" || !selectableCandidates.some((candidate) => candidate.id === id))
    || new Set(obj.candidateIds).size !== obj.candidateIds.length) {
    throw new EcoError(502, "eco_invalid_ai", "תשובת ה-AI לא תאמה את מקורות ה-JSON המאושרים. לא נשמרה תוכנית; אפשר לנסות שוב.");
  }
  return obj.candidateIds as string[];
}

export function ecologicalGoalsFromModelSelection(
  output: unknown,
  candidates: EcoCandidate[],
): EcoGoal[] {
  const candidateById = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  return validateModelSelection(output, candidates).map((candidateId) => {
    const parent = candidateById.get(candidateId);
    const children = candidates.filter((candidate) => candidate.parentCandidateId === candidateId);
    return {
      candidateId,
      timeline: parent?.timeline ?? "",
      evaluation: parent?.indicators?.[0] ?? "",
      ...(children.length ? {
        objectives: children.map((child) => ({
          candidateId: child.id,
          timeline: parent?.timeline ?? "",
          evaluation: child.indicators?.[0] ?? "",
        })),
      } : {}),
    };
  });
}
