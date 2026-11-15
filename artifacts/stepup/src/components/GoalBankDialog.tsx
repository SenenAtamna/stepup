"use client";

import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  UnifiedGoalSelectionModal,
  type GoalSelectionDetails,
  type GoalSelectionOption,
} from "@workspace/stepup-catalog/goal-selection";
import { inferGoalEnvironmentIds, type SmartGoalCandidate, type SmartGoalContext } from "@workspace/stepup-catalog/smart-goal-recommender";
import { KINDERGARTEN_TEACHER_GOAL_BANK } from "@/generated/kindergarten-teacher-goal-bank";

const GENERAL_ENVIRONMENTS: GoalSelectionOption[] = [
  { id: "therapy_session", label: "מפגש טיפולי" },
  { id: "home", label: "בית" },
  { id: "kindergarten", label: "גן" },
  { id: "school", label: "בית ספר" },
  { id: "community", label: "קהילה" },
  { id: "transitions", label: "מעברים" },
];

const EARLY_CHILDHOOD_ENVIRONMENTS: GoalSelectionOption[] = [
  { id: "group_meeting", label: "מפגש קבוצתי" },
  { id: "workshop_art_and_table_games", label: "סדנה ויצירה ומשחקי שולחן" },
  { id: "yard", label: "חצר" },
  { id: "meal", label: "ארוחה" },
  { id: "toilets", label: "שירותים" },
  { id: "transitions", label: "מעברים" },
  { id: "free_symbolic_play", label: "משחק חופשי וסמלי" },
  { id: "non_routine_activities", label: "פעילויות לא שגרתיות" },
  { id: "therapy_session", label: "מפגש טיפולי" },
  { id: "home", label: "בית" },
];
type GoalBankRow = {
  id?: string;
  profession?: string;
  category?: string;
  base_goal?: string;
  age_min?: number | null;
  age_max?: number | null;
  indicators?: unknown;
  strategies?: unknown;
};

type GoalBankDialogProps = {
  onSelect: (selection: GoalSelectionDetails) => void;
  profession?: string | null;
  age?: number | null;
  childId?: string;
  settingType?: string | null;
  supportFocuses?: readonly string[];
  observations?: SmartGoalContext["observations"];
  overarchingGoals?: readonly GoalSelectionOption[];
  onOpen?: () => void;
  organizationObservationMessage?: string | null;
};

const PROFESSION_LOOKUPS: Record<string, string[]> = {
  "ריפוי בעיסוק": ["ריפוי בעיסוק", "occupational_therapy", "occupational_therapist"],
  "קלינאות תקשורת": ["קלינאות תקשורת", "קלינאית תקשורת", "speech_language_therapy", "speech_language_pathologist"],
  "פיזיותרפיה": ["פיזיותרפיה", "physiotherapy", "physical_therapist"],
  "חינוך מיוחד": ["חינוך מיוחד", "חינוך (חינוך מיוחד)", "special_education", "מחנך", "מחנכת", "class_teacher"],
  "ניתוח התנהגות": ["מנתח/ת התנהגות", "ניתוח התנהגות", "מנתח התנהגות", "behavior_analysis", "behavior_analyst"],
  "טיפול רגשי": ["טיפול רגשי", "emotional_therapy", "emotional_therapist"],
};

function strings(value: unknown): string[] {
  if (typeof value === "string") return value.trim() ? [value.trim()] : [];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .map((item) => item.trim())
    : [];
}

function normalizeProfession(profession?: string | null): string {
  const value = profession?.trim().toLocaleLowerCase("he-IL") || "";
  if (value.includes("kindergarten_teacher") || value.includes("גננ")) return "גננת";
  if (value.includes("speech_language") || value.includes("קלינ") || value.includes("שפה ותקשורת")) return "קלינאות תקשורת";
  if (value.includes("occupational_therapy") || value.includes("occupational_therapist") || value.includes("ריפוי בעיסוק") || value.includes("מרפא")) return "ריפוי בעיסוק";
  if (value.includes("physiotherapy") || value.includes("physical_therapist") || value.includes("פיזיותרפ")) return "פיזיותרפיה";
  if (value.includes("special_education") || value.includes("class_teacher") || value.includes("חינוך מיוחד") || value.includes("הוראה מותאמת") || value.includes("מחנכת") || value.includes("מחנך")) return "חינוך מיוחד";
  if (value.includes("behavior_analysis") || value.includes("behavior_analyst") || value.includes("ניתוח התנהגות") || value.includes("מנתח")) return "ניתוח התנהגות";
  if (value.includes("emotional_therapy") || value.includes("emotional_therapist") || value.includes("טיפול רגשי") || value.includes("מטפל רגשי") || value.includes("מטפלת רגשית")) return "טיפול רגשי";
  return profession?.trim() || "";
}

function kindergartenGoals(age?: number | null): SmartGoalCandidate[] {
  if (typeof age !== "number" || !Number.isFinite(age)) return [];
  const bank = KINDERGARTEN_TEACHER_GOAL_BANK;
  return bank.goals
    .filter((goal) => age >= goal.min_age && age <= goal.max_age)
    .map((goal) => ({
      id: goal.id,
      profession: "גננת",
      domain: goal.domain,
      goal: goal.goal,
      minAge: goal.min_age,
      maxAge: goal.max_age,
      settingTypes: bank.approval.setting_types,
      tags: [goal.domain],
      environments: inferGoalEnvironmentIds(
        `${goal.domain} ${goal.goal} ${goal.strategies.join(" ")}`,
        true,
      ),
      overarchingGoalLabel: goal.overarching_goal,
      objectives: goal.objectives,
      indicators: goal.indicators,
      strategies: goal.strategies,
      accommodations: goal.accommodations,
      timeline: goal.timeline,
    }));
}

function databaseGoals(rows: GoalBankRow[], profession: string, earlyChildhood: boolean): SmartGoalCandidate[] {
  return rows.flatMap((row) => {
    if (
      typeof row.id !== "string"
      || typeof row.base_goal !== "string"
      || !row.base_goal.trim()
      || typeof row.category !== "string"
      || typeof row.age_min !== "number"
      || typeof row.age_max !== "number"
    ) return [];
    const strategies = strings(row.strategies);
    return [{
      id: row.id,
      profession,
      domain: row.category,
      goal: row.base_goal.trim(),
      minAge: row.age_min,
      maxAge: row.age_max,
      tags: [row.category],
      environments: inferGoalEnvironmentIds(`${row.category} ${row.base_goal} ${strategies.join(" ")}`, earlyChildhood),
      indicators: strings(row.indicators),
      strategies,
    }];
  });
}

export default function GoalBankDialog({
  onSelect,
  profession,
  age,
  childId,
  settingType,
  supportFocuses = [],
  observations = [],
  overarchingGoals = [],
  onOpen,
  organizationObservationMessage,
}: GoalBankDialogProps) {
  const [candidates, setCandidates] = useState<SmartGoalCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recordedDifficultyEnvironments, setRecordedDifficultyEnvironments] =
    useState<SmartGoalContext["observations"]>([]);
  const [observationMessage, setObservationMessage] = useState<string | null>(null);
  const normalizedProfession = useMemo(() => normalizeProfession(profession), [profession]);
  const environmentOptions = useMemo(
    () => normalizedProfession === "גננת"
      || ["special_ed_kindergarten", "rehabilitative_daycare", "mainstream_personal_eligibility", "mainstream_institutional_inclusion"].includes(settingType || "")
      ? EARLY_CHILDHOOD_ENVIRONMENTS
      : GENERAL_ENVIRONMENTS,
    [normalizedProfession, settingType],
  );

  useEffect(() => {
    let current = true;
    setError(null);
    if (!normalizedProfession || age === null || age === undefined || !Number.isFinite(age)) {
      setCandidates([]);
      setError("נדרשים מקצוע וגיל כדי להציג מטרות מאושרות.");
      return () => { current = false; };
    }
    if (normalizedProfession === "גננת") {
      setCandidates(kindergartenGoals(age));
      return () => { current = false; };
    }

    const professionValues = PROFESSION_LOOKUPS[normalizedProfession];
    if (!professionValues) {
      setCandidates([]);
      setError("לא נמצא מאגר מטרות מאושר למקצוע שנבחר.");
      return () => { current = false; };
    }
    if (!shouldLoad) {
      setCandidates([]);
      return () => { current = false; };
    }

    setLoading(true);
    const goalBankQuery = supabase
      .from("goal_bank")
      .select("id,profession,category,base_goal,age_min,age_max,indicators,strategies")
      .in("profession", professionValues);
    void Promise.resolve(goalBankQuery)
      .then(({ data, error: queryError }) => {
        if (!current) return;
        if (queryError) {
          setCandidates([]);
          setError("לא ניתן לטעון את המאגר המאושר. לא הוצגו מטרות חלופיות.");
          return;
        }
        const earlyChildhood = normalizedProfession === "גננת"
          || ["special_ed_kindergarten", "rehabilitative_daycare", "mainstream_personal_eligibility", "mainstream_institutional_inclusion"].includes(settingType || "");
        setCandidates(databaseGoals((data ?? []) as GoalBankRow[], normalizedProfession, earlyChildhood));
        if (!data?.length) setError("לא נמצאו מטרות מאושרות למקצוע שנבחר.");
      })
      .catch(() => {
        if (current) {
          setCandidates([]);
          setError("לא ניתן לטעון את המאגר המאושר. לא הוצגו מטרות חלופיות.");
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => { current = false; };
  }, [age, normalizedProfession, settingType, shouldLoad]);

  useEffect(() => {
    let current = true;
    if (!shouldLoad) return () => { current = false; };
    if (!childId) {
      setRecordedDifficultyEnvironments([]);
      return () => { current = false; };
    }
    const sessionsQuery = supabase
      .from("sessions")
      .select("observations")
      .eq("child_id", childId)
      .order("date", { ascending: false })
      .limit(50);
    void Promise.resolve(sessionsQuery)
      .then(({ data, error: queryError }) => {
        if (!current) return;
        if (queryError) {
          setRecordedDifficultyEnvironments([]);
          setObservationMessage("רישומי המפגשים לא נטענו; ניקוד לפי סביבות לא חושב.");
          return;
        }
        const entries = (data ?? []).flatMap((row: { observations?: unknown }) => {
          if (typeof row.observations !== "string") return [];
          const note = row.observations;
          if (!/(קושי|מתקשה|קשה|זקוק(?:ה)? לתיווך|זקוק(?:ה)? לעזרה|מאתגר|נמנע|התנגד)/u.test(note)) return [];
          const earlyChildhood = normalizedProfession === "גננת"
            || ["special_ed_kindergarten", "rehabilitative_daycare", "mainstream_personal_eligibility", "mainstream_institutional_inclusion"].includes(settingType || "");
          return inferGoalEnvironmentIds(note, earlyChildhood)
            .map((environment) => ({ environment, documentsDifficulty: true }));
        });
        setRecordedDifficultyEnvironments(entries);
        setObservationMessage(null);
      })
      .catch(() => {
        if (current) {
          setRecordedDifficultyEnvironments([]);
          setObservationMessage("רישומי המפגשים לא נטענו; ניקוד לפי סביבות לא חושב.");
        }
      });
    return () => { current = false; };
  }, [childId, normalizedProfession, settingType, shouldLoad]);

  const context: SmartGoalContext = {
    age: typeof age === "number" ? age : null,
    settingType,
    profession: normalizedProfession,
    supportFocuses,
    observations: [...(observations ?? []), ...(recordedDifficultyEnvironments ?? [])],
  };

  return (
    <div className="grid gap-1">
      <UnifiedGoalSelectionModal
        candidates={candidates}
        context={context}
        environments={environmentOptions}
        overarchingGoals={overarchingGoals}
        triggerLabel={loading ? "טוען מטרות מאושרות..." : "בחירת מטרות מאושרות"}
        disabled={loading || !normalizedProfession || typeof age !== "number" || !Number.isFinite(age)
          || (normalizedProfession !== "גננת" && !PROFESSION_LOOKUPS[normalizedProfession])}
        onOpen={() => { setShouldLoad(true); onOpen?.(); }}
        onSelect={onSelect}
      />
      {error && <p role="status" className="text-xs text-amber-800" data-testid="goal-bank-load-message">{error}</p>}
      {observationMessage && <p role="status" className="text-xs text-amber-800" data-testid="goal-bank-observation-message">{observationMessage}</p>}
      {organizationObservationMessage && <p role="status" className="text-xs text-amber-800" data-testid="goal-bank-organization-observation-message">{organizationObservationMessage}</p>}
    </div>
  );
}
