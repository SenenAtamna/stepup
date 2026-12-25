import React, { useEffect, useMemo, useRef, useState } from "react";
import { Activity, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { invokeApi } from "@/lib/apiClient";
import GuidedQuestionnaire from "@/components/GuidedQuestionnaire";
import ProfileGoalSuggestions from "@/components/ProfileGoalSuggestions";
import ClinicalDomainSelectionCard from "@/components/ClinicalDomainSelectionCard";
import ClinicalProfileSummaryFields, {
  type ClinicalProfileSummaryField,
} from "@/components/ClinicalProfileSummaryFields";
import type { GoalRecommendation } from "@/lib/smartContent";
import {
  getOrganizationProfessionFormConfig,
  getProfessionFormConfig,
  isDomainRecommendedForDiagnosis,
  resolveVisibleDomainQuestions,
  type FormQuestion,
} from "@/utils/profession-form-config";
import { displayClinicalText } from "@/utils/goal-bank";
import {
  detectDiagnosisClusters,
  getDiagnosisRelatedDomainIds,
  parseStructuredDiagnosis,
  type DiagnosisStatus,
} from "@/utils/diagnosis";
import DiagnosisEditor from "@/components/DiagnosisEditor";
import {
  getQuestionNote,
  getQuestionNotesText,
  setQuestionNote,
  setQuestionNotesText,
  trimQuestionNotesForSave,
  hasQuestionnaireNoteContent,
} from "@/utils/questionnaire-storage";
import {
  emptyOrganizationClinicalProfile,
  hasOrganizationClinicalProfileDetails,
  isOrganizationClinicalProfileComplete,
  type OrganizationClinicalProfile,
  type OrganizationClinicalProfileContent,
} from "@/utils/organization-clinical-profile";
import { showError, showSuccess } from "@/utils/toast";
import { StudentDataPrivacyNotice } from "@/components/StudentDataPrivacyNotice";
import { resolveWorksheetProfession } from "@workspace/stepup-catalog/worksheet-professions";

type Props = {
  childId: string;
  organizationId?: string;
  currentUserId?: string;
  currentUserProfession?: string;
  organizationProfession?: string;
  childAge?: number;
  canEdit: boolean;
  schemaSetupRequired?: boolean;
  profiles: OrganizationClinicalProfile[];
  onSaved: () => Promise<void> | void;
};

function normalizeContent(value: unknown, domains?: ReturnType<typeof getProfessionFormConfig>["domains"]): OrganizationClinicalProfileContent {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return emptyOrganizationClinicalProfile();
  }
  const source = value as Record<string, unknown>;
  const text = (key: "diagnosis" | "background" | "strengths" | "adaptations") =>
    typeof source[key] === "string" ? source[key] as string : "";
  const answers = source.answers && typeof source.answers === "object" && !Array.isArray(source.answers)
    ? Object.fromEntries(Object.entries(source.answers as Record<string, unknown>).map(([key, entries]) => [
        key,
        Array.isArray(entries) ? entries.filter((entry): entry is string => typeof entry === "string") : [],
      ]))
    : {};
  const notes = source.notes && typeof source.notes === "object" && !Array.isArray(source.notes)
    ? Object.fromEntries(Object.entries(source.notes as Record<string, unknown>)
        .filter((entry): entry is [string, string] => typeof entry[1] === "string"))
    : {};
  const diagnosis = text("diagnosis");
  const parsedDiagnosis = parseStructuredDiagnosis(diagnosis);
  const rawStatus = source.diagnosisStatus;
  const diagnosisStatus: DiagnosisStatus = rawStatus === "confirmed" || rawStatus === "in_evaluation" || rawStatus === "none"
    ? rawStatus
    : parsedDiagnosis.status;
  const selectedDomainIds = Array.isArray(source.selectedDomainIds)
    ? source.selectedDomainIds.filter((id): id is string =>
        typeof id === "string" && (!domains || domains.some((domain) => domain.id === id)),
      )
    : domains?.filter((domain) =>
        domain.questions.some((question) => (answers[question.id] || []).some((answer) => answer.trim()))
        || hasQuestionnaireNoteContent(notes[domain.id] || ""),
      ).map((domain) => domain.id) || undefined;
  return {
    diagnosis,
    diagnosisStatus,
    selectedDomainIds,
    background: text("background"),
    answers,
    notes,
    strengths: text("strengths"),
    adaptations: text("adaptations"),
  };
}

export function OrganizationClinicalProfileEditor({
  childId,
  organizationId,
  currentUserId,
  currentUserProfession,
  organizationProfession,
  childAge,
  canEdit,
  schemaSetupRequired = false,
  profiles,
  onSaved,
}: Props) {
  const myProfile = profiles.find((profile) => profile.therapistId === currentUserId);
  const formConfig = useMemo(
    () => organizationProfession
      ? getOrganizationProfessionFormConfig(organizationProfession)
      : getProfessionFormConfig(currentUserProfession),
    [currentUserProfession, organizationProfession],
  );
  const supportedProfession = formConfig.professionKey !== "generic";
  const isKindergartenTeacher = formConfig.professionKey === "kindergarten_teacher";
  const activeProfession = organizationProfession || currentUserProfession || "";
  const storedProfessionMismatch = Boolean(
    myProfile?.profession
    && activeProfession
    && resolveWorksheetProfession(myProfile.profession) !== resolveWorksheetProfession(activeProfession),
  );
  const [content, setContent] = useState(emptyOrganizationClinicalProfile);
  const [saving, setSaving] = useState(false);
  const [goalSuggestions, setGoalSuggestions] = useState<GoalRecommendation[]>([]);
  const [loadingGoalSuggestions, setLoadingGoalSuggestions] = useState(false);
  const [goalSuggestionsAttempted, setGoalSuggestionsAttempted] = useState(false);
  const [goalSuggestionMessage, setGoalSuggestionMessage] = useState<string | null>(null);
  const [activeStage, setActiveStage] = useState<0 | 1 | 2 | 3>(0);
  const savedProfileIdRef = useRef(myProfile?.id || "");
  const loadedProfileIdRef = useRef("");
  const goalSuggestionRequestIdRef = useRef(0);
  const isReadyForIepDraft = isOrganizationClinicalProfileComplete(content, formConfig.domains);

  useEffect(() => {
    if (
      myProfile?.id
      && loadedProfileIdRef.current === myProfile.id
      && savedProfileIdRef.current === myProfile.id
    ) return;
    setActiveStage(0);
    setContent(normalizeContent(myProfile?.content, formConfig.domains));
    if (myProfile?.id) {
      savedProfileIdRef.current = myProfile.id;
      loadedProfileIdRef.current = myProfile.id;
    }
  }, [myProfile?.id, myProfile?.updatedAt, formConfig.domains]);

  const invalidateGoalSuggestions = () => {
    if (!goalSuggestionsAttempted) return;
    goalSuggestionRequestIdRef.current += 1;
    setLoadingGoalSuggestions(false);
    setGoalSuggestions([]);
    setGoalSuggestionMessage("הפרופיל השתנה מאז יצירת ההצעות. שמרו שוב כדי לקבל הצעות מעודכנות.");
  };

  if (schemaSetupRequired) {
    return (
      <Card className="border-none bg-white shadow-sm" dir="rtl" data-testid="organization-profile-schema-required">
        <CardHeader><CardTitle>נדרשת השלמת הגדרת הפרופילים המקצועיים</CardTitle></CardHeader>
        <CardContent>
          <p className="text-sm leading-6 text-slate-600">
            מבנה מסד הנתונים של פרופילים מקצועיים בארגון עדיין לא הוגדר. יש לפנות למנהל/ת המערכת; לאחר השלמת ההגדרה אפשר יהיה לשמור פרופילים ולהכין תל״א.
          </p>
        </CardContent>
      </Card>
    );
  }

  const updateText = (field: "diagnosis" | "background" | "strengths" | "adaptations", value: string) => {
    invalidateGoalSuggestions();
    setContent((current) => ({ ...current, [field]: value }));
  };

  const toggleAnswer = (questionId: string, option: string, answerType: "single" | "multiple") => {
    invalidateGoalSuggestions();
    setContent((current) => {
      const selected = current.answers[questionId] || [];
      const next = answerType === "single"
        ? (selected.includes(option) ? [] : [option])
        : selected.includes(option)
          ? selected.filter((value) => value !== option)
          : [...selected, option];
      return {
        ...current,
        answers: { ...current.answers, [questionId]: next },
      };
    });
  };

  const selectedDomains = formConfig.domains.filter((domain) =>
    content.selectedDomainIds?.includes(domain.id),
  );
  const isGroupAQuestionnaire = [
    "occupational_therapist",
    "speech_language_pathologist",
    "physical_therapist",
  ].includes(formConfig.professionKey);
  const diagnosisClusters = !isKindergartenTeacher && isGroupAQuestionnaire
    ? detectDiagnosisClusters(
        content.diagnosis,
        content.diagnosisStatus,
        formConfig.professionKey,
      )
    : [];
  const suggestedDomainIds = isKindergartenTeacher
    ? []
    : isGroupAQuestionnaire
      ? formConfig.domains
          .filter((domain) =>
            isDomainRecommendedForDiagnosis(domain, diagnosisClusters, childAge),
          )
          .map((domain) => domain.id)
      : getDiagnosisRelatedDomainIds(
          content.diagnosis,
          content.diagnosisStatus,
          formConfig.domains,
        );
  const isProfileQuestionAnswered = (question: FormQuestion) =>
    (content.answers[question.id] || []).some((answer) => answer.trim());
  const getProfileQuestionNote = (
    domain: (typeof formConfig.domains)[number],
    question: FormQuestion,
  ) => getQuestionNote(content.notes[domain.id] || "", question.id);
  const resolveDomainQuestionPreview = (domain: (typeof formConfig.domains)[number]) =>
    resolveVisibleDomainQuestions(domain, {
      ageYears: childAge,
      diagnosis: content.diagnosis,
      diagnosisStatus: content.diagnosisStatus,
      profession: formConfig.professionKey,
      suppressDiagnosisFocus: isKindergartenTeacher,
      isQuestionAnswered: isProfileQuestionAnswered,
      hasSavedQuestionNote: (question) => Boolean(getProfileQuestionNote(domain, question).trim()),
    });
  const isDomainComplete = (domain: (typeof formConfig.domains)[number]) =>
    domain.questions.some((question) =>
      (content.answers[question.id] || []).some((answer) => answer.trim()),
    ) || hasQuestionnaireNoteContent(content.notes[domain.id] || "");
  const allSelectedDomainsComplete = selectedDomains.length > 0
    && selectedDomains.every(isDomainComplete);

  const toggleSelectedDomain = (domainId: string) => {
    invalidateGoalSuggestions();
    setContent((current) => {
      const selected = current.selectedDomainIds || [];
      return {
        ...current,
        selectedDomainIds: selected.includes(domainId)
          ? selected.filter((id) => id !== domainId)
          : [...selected, domainId],
      };
    });
  };

  const persistProfile = async (showConfirmation = false, refreshWorkspace = true) => {
    if (!canEdit || !supportedProfession || saving) return false;
    if (!hasOrganizationClinicalProfileDetails(content)) return "skipped" as const;
    setSaving(true);
    try {
      const contentForSave = {
        ...content,
        notes: Object.fromEntries(
          Object.entries(content.notes).map(([domainId, note]) => [
            domainId,
            trimQuestionNotesForSave(note),
          ]),
        ),
      };
      const result = await invokeApi(
        `school-clinic/children/${childId}/professional-profile`,
        { content: contentForSave },
        { method: "PUT", organizationId },
      );
      if (result.error || result.data?.error) {
        const message = result.data?.error || result.error?.message || "לא ניתן לשמור את הפרופיל המקצועי";
        showError(message);
        return false;
      }
      if (typeof result.data?.profile?.id === "string") {
        savedProfileIdRef.current = result.data.profile.id;
        loadedProfileIdRef.current = result.data.profile.id;
      }
      if (refreshWorkspace) await onSaved();
      if (showConfirmation) showSuccess("הפרופיל המקצועי נשמר בתיק הארגוני");
      return true;
    } catch (error) {
      showError(error instanceof Error ? error.message : "לא ניתן לשמור את הפרופיל המקצועי");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    if (!canEdit || !supportedProfession || saving || !hasOrganizationClinicalProfileDetails(content)) return;
    if (!isKindergartenTeacher && !isReadyForIepDraft) {
      showError("יש להשלים בכל תחום שנבחר מענה או הערה, וכן רקע, חוזקה או התאמה.");
      setActiveStage(content.selectedDomainIds?.length ? 2 : 1);
      return;
    }
    const saved = await persistProfile(true);
    if (saved !== true) return;
    if (isKindergartenTeacher) {
      setGoalSuggestionsAttempted(false);
      setGoalSuggestions([]);
      setGoalSuggestionMessage(null);
      setActiveStage(3);
      return;
    }
    setGoalSuggestionsAttempted(true);
    setGoalSuggestions([]);
    setGoalSuggestionMessage(null);
    setLoadingGoalSuggestions(true);
    const requestId = ++goalSuggestionRequestIdRef.current;
    const profileId = savedProfileIdRef.current || myProfile?.id;
    if (!profileId) {
      setGoalSuggestionMessage("הפרופיל נשמר, אך לא ניתן לזהות אותו לצורך הצעת מטרות. נסו לשמור שוב.");
      setLoadingGoalSuggestions(false);
      return;
    }
    try {
      const result = await invokeApi(
        `school-clinic/children/${childId}/ieps/recommend-goals`,
        { profileId },
        { organizationId },
      );
      if (goalSuggestionRequestIdRef.current !== requestId) return;
      if (result.error || result.data?.error) {
        setGoalSuggestionMessage(result.data?.error || result.error?.message || "לא ניתן להציע מטרות כרגע.");
        return;
      }
      const suggestions = Array.isArray(result.data?.recommendations)
        ? result.data.recommendations.filter((item: any) =>
            typeof item?.id === "string" &&
            typeof item?.description === "string" &&
            item.description.trim(),
          ).slice(0, 6) as GoalRecommendation[]
        : [];
      setGoalSuggestions(suggestions);
      if (!suggestions.length) {
        setGoalSuggestionMessage(result.data?.message || "לא נמצאו כרגע מטרות מתאימות. אפשר לבחור מטרות במסך הכנת התל״א.");
      }
      setActiveStage(3);
    } catch (error) {
      if (goalSuggestionRequestIdRef.current !== requestId) return;
      setGoalSuggestionMessage(error instanceof Error ? error.message : "לא ניתן להציע מטרות כרגע.");
    } finally {
      if (goalSuggestionRequestIdRef.current === requestId) {
        setLoadingGoalSuggestions(false);
      }
    }
  };

  return (
    <div className="guided-profile-form w-full min-w-0 max-w-full space-y-5" dir="rtl" data-testid="organization-clinical-profile">
      <Card className="border-none bg-white shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Activity className="h-5 w-5 text-primary" />
            פרופיל מקצועי לתיק הארגוני
          </CardTitle>
          <p className="text-sm leading-6 text-slate-500">
            {isKindergartenTeacher
              ? "זהו פרופיל מקצועי נפרד של הגננת בתיק הארגוני. הוא נוסף לשאלון התצפית האקולוגי, אינו מחליף אותו ואינו מייצר מטרות קליניות."
              : "הפרופיל נשמר בנפרד לכל מטפל/ת ומשמש כבסיס מקצועי להכנת טיוטת התל״א."}
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          <StudentDataPrivacyNotice />
          {storedProfessionMismatch && (
            <p
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900"
              data-testid="organization-profile-profession-mismatch-guidance"
            >
              {canEdit
                ? "הפרופיל נשמר בעבר תחת מקצוע אחר. לחיצה על שמירת הפרופיל תעדכן אותו למקצוע הנוכחי שלך ותאפשר הפקת תוכנית שנתית."
                : "הפרופיל המקצועי נשמר בעבר תחת מקצוע אחר. יש לעדכן את המקצוע בפרופיל האישי ולשמור מחדש את הפרופיל הארגוני."}
            </p>
          )}
          {!supportedProfession ? (
            <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900" data-testid="organization-profile-profession-unavailable">
              לא ניתן לזהות מקצוע נתמך עבור המשתמש/ת. יש לעדכן את המקצוע בפרופיל לפני מילוי השאלון.
            </p>
          ) : (
            <>
              <div className="rounded-lg bg-primary/[0.04] p-3 text-sm">
                <span className="font-semibold text-slate-800">{formConfig.professionLabel}</span>
                {myProfile?.isComplete && <span className="mr-2 text-emerald-700">· הפרופיל הושלם ונשמר</span>}
                {myProfile && !myProfile.isComplete && (
                  <span className="mr-2 text-amber-700">
                    {isKindergartenTeacher
                      ? "· הפרופיל עדיין חלקי"
                      : "· נדרשים מענה בתחום תפקודי ורקע, חוזקה או התאמה כדי להשתמש בפרופיל בתל״א"}
                  </span>
                )}
              </div>
              {(activeStage === 0 || !canEdit) && (
                <div className="space-y-4" data-testid="organization-profile-context-step">
                  {!isKindergartenTeacher && (
                    <DiagnosisEditor
                      idPrefix="organization-profile"
                      value={content.diagnosis}
                      status={content.diagnosisStatus}
                      persistStatusInValue={false}
                      disabled={!canEdit}
                      onChange={(diagnosis, diagnosisStatus) => {
                        invalidateGoalSuggestions();
                        setContent((current) => ({ ...current, diagnosis, diagnosisStatus }));
                      }}
                    />
                  )}
                  <div className="space-y-4 sm:grid sm:grid-cols-2 sm:gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="organization-profile-background">{isKindergartenTeacher ? "הקשר חינוכי" : "רקע כללי"}</Label>
                      <Textarea
                        id="organization-profile-background"
                        value={content.background}
                        onChange={(event) => updateText("background", event.target.value)}
                        disabled={!canEdit}
                        className="min-h-20"
                        data-testid="textarea-organization-profile-background"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="organization-profile-strengths">חוזקות, תחומי עניין ומה שעובד היטב</Label>
                      <Textarea
                        id="organization-profile-strengths"
                        value={content.strengths}
                        onChange={(event) => updateText("strengths", event.target.value)}
                        disabled={!canEdit}
                        className="min-h-20"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="organization-profile-adaptations">התאמות סביבתיות ותמיכות</Label>
                      <Textarea
                        id="organization-profile-adaptations"
                        value={content.adaptations}
                        onChange={(event) => updateText("adaptations", event.target.value)}
                        disabled={!canEdit}
                        className="min-h-20"
                      />
                    </div>
                  </div>
                </div>
              )}

              {canEdit && activeStage === 1 && (
                <section className="space-y-4" data-testid="organization-profile-domain-selection">
                  <div className="rounded-xl border border-sky-100 bg-sky-50 p-3 text-sm leading-6 text-sky-950">
                    בחרו תחום אחד או יותר למילוי. לא סומנו תחומים מראש; פתחו כרטיס כדי לראות את תתי־הנושאים.
                  </div>
                  <p className="text-xs text-slate-600" aria-live="polite">
                    נבחרו {content.selectedDomainIds?.length || 0} מתוך {formConfig.domains.length} תחומים
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {formConfig.domains.map((domain) => {
                      const selected = content.selectedDomainIds?.includes(domain.id) || false;
                      return (
                        <ClinicalDomainSelectionCard
                          key={domain.id}
                          domain={domain}
                          checked={selected}
                          suggested={suggestedDomainIds.includes(domain.id)}
                          previewQuestions={resolveDomainQuestionPreview(domain).questions}
                          hiddenDiagnosisQuestionsCount={
                            resolveDomainQuestionPreview(domain).hiddenDiagnosisQuestionsCount
                          }
                          onToggle={() => toggleSelectedDomain(domain.id)}
                          disabled={!canEdit}
                          testId={`organization-profile-domain-${domain.id}`}
                          />
                      );
                    })}
                  </div>
                </section>
              )}

              {((canEdit && activeStage === 2) || !canEdit) && (
              <GuidedQuestionnaire
                key={`${formConfig.professionKey}:${canEdit ? selectedDomains.map((domain) => domain.id).join("|") : "all"}`}
                domains={canEdit ? selectedDomains : formConfig.domains}
                professionLabel={formConfig.professionLabel}
                ageYears={childAge}
                diagnosis={content.diagnosis}
                diagnosisStatus={content.diagnosisStatus}
                profession={formConfig.professionKey}
                suppressDiagnosisFocus={isKindergartenTeacher}
                isOptionSelected={(question, option) =>
                  (content.answers[question.id] || []).includes(option)
                }
                isQuestionAnswered={isProfileQuestionAnswered}
                isDomainComplete={canEdit ? (domain) => isDomainComplete(domain) : undefined}
                onToggleOption={(question, option) =>
                  toggleAnswer(question.id, option, question.answerType)
                }
                getNote={(domain) =>
                  getQuestionNotesText(content.notes[domain.id] || "")
                }
                onNoteChange={(domain, _index, value) =>
                  {
                    invalidateGoalSuggestions();
                    setContent((current) => ({
                      ...current,
                      notes: {
                        ...current.notes,
                        [domain.id]: setQuestionNotesText(
                          current.notes[domain.id] || "",
                          value,
                        ),
                      },
                    }));
                  }
                }
                getQuestionNote={(domain, question) =>
                  getQuestionNote(content.notes[domain.id] || "", question.id)
                }
                onQuestionNoteChange={(domain, question, value) => {
                  invalidateGoalSuggestions();
                  setContent((current) => ({
                    ...current,
                    notes: {
                      ...current.notes,
                      [domain.id]: setQuestionNote(
                        current.notes[domain.id] || "",
                        question.id,
                        displayClinicalText(question.text),
                        value,
                      ),
                    },
                  }));
                }}
                onBeforeNavigate={canEdit ? () => persistProfile(false, false) : undefined}
                onAutoSave={canEdit ? () => persistProfile(false, false) : undefined}
                inputsDisabled={!canEdit}
                navigationDisabled={saving}
              />
              )}
              {canEdit && activeStage === 2 && !allSelectedDomainsComplete && (
                <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  {selectedDomains.length
                    ? `עדיין חסר מענה או הערה ב: ${selectedDomains.filter((domain) => !isDomainComplete(domain)).map((domain) => displayClinicalText(domain.label || domain.id)).join(", ")}.`
                    : "יש לבחור לפחות תחום תפקודי אחד."}
                </p>
              )}
              {canEdit && activeStage === 2 && (
                <ClinicalProfileSummaryFields
                  idPrefix="organization-profile"
                  title="הערות מסכמות לפני שליחה לניתוח"
                  values={{
                    background: content.background,
                    strengths: content.strengths,
                    adaptations: content.adaptations,
                  }}
                  onChange={(field: ClinicalProfileSummaryField, value) => updateText(field, value)}
                  disabled={saving || loadingGoalSuggestions}
                />
              )}
              {canEdit && activeStage === 2 && goalSuggestionMessage && !loadingGoalSuggestions && (
                <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900" data-testid="organization-profile-recommendation-status">
                  {goalSuggestionMessage}
                </p>
              )}
              {canEdit && activeStage === 2 && loadingGoalSuggestions && (
                <p role="status" className="flex items-center gap-2 rounded-xl border border-violet-100 bg-violet-50 p-3 text-sm text-violet-900">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  הפרופיל נשמר ונשלח לניתוח AI. מסך המטרות ייפתח לאחר קבלת התשובה.
                </p>
              )}
              {!canEdit && (
                <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900" data-testid="organization-profile-read-only">
                  אפשר לצפות בפרופיל שלך כאן. עריכת פרופיל זמינה למטפל/ת עם שיוך פעיל לילד/ה.
                </p>
              )}
      {canEdit && activeStage === 0 && (
        <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:justify-between">
          <p className="text-xs leading-5 text-slate-500">
            {isKindergartenTeacher
              ? "הפרופיל נשאר נפרד משאלון הגננת האקולוגי."
              : "בשלב הבא בוחרים רק את התחומים הרלוונטיים לילד/ה."}
          </p>
          <Button type="button" onClick={() => setActiveStage(1)} className="gap-2" data-testid="organization-profile-next-domains">
            בחירת תחומים
          </Button>
        </div>
      )}
      {canEdit && activeStage === 1 && (
        <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:justify-between">
          <Button type="button" variant="outline" onClick={() => setActiveStage(0)}>חזרה לפרטים</Button>
          <Button
            type="button"
            onClick={() => {
              if (!selectedDomains.length) {
                showError("יש לבחור לפחות תחום תפקודי אחד.");
                return;
              }
              setActiveStage(2);
            }}
            disabled={!selectedDomains.length}
            data-testid="organization-profile-next-questionnaire"
          >
            מילוי התחומים שנבחרו
          </Button>
        </div>
      )}
      {canEdit && activeStage === 2 && (
        <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <Button type="button" variant="outline" onClick={() => setActiveStage(1)}>שינוי בחירת התחומים</Button>
          <div className="space-y-2 text-left">
            {!isKindergartenTeacher && !isReadyForIepDraft && (
              <p className="text-xs text-amber-800">
                יש להשלים תחומים שנבחרו ולמלא לפחות רקע, חוזקה או התאמה.
              </p>
            )}
            <Button
              type="button"
              onClick={() => void save()}
              disabled={
                saving
                || (!isKindergartenTeacher && loadingGoalSuggestions)
                || !hasOrganizationClinicalProfileDetails(content)
                || (!isKindergartenTeacher && !isReadyForIepDraft)
                || (isKindergartenTeacher && selectedDomains.length > 0 && !allSelectedDomainsComplete)
              }
              className="gap-2"
              data-testid="button-save-organization-clinical-profile"
            >
              {saving || (!isKindergartenTeacher && loadingGoalSuggestions) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {saving
                ? "שומר/ת..."
                : !isKindergartenTeacher && loadingGoalSuggestions
                  ? "שולח/ת לניתוח AI..."
                  : isKindergartenTeacher
                    ? "שמירת הפרופיל"
                    : goalSuggestionsAttempted
                      ? "שמירת העדכון ושליחה מחדש ל-AI"
                      : "שמירת הפרופיל ושליחה ל-AI"}
            </Button>
          </div>
        </div>
      )}
      {canEdit && activeStage === 3 && (
        <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:justify-between">
          <p className="text-xs leading-5 text-slate-500">
            {isKindergartenTeacher
              ? "הפרופיל נשמר; שאלון הגננת האקולוגי נשאר נפרד."
              : "ההצעות מבוססות על התחומים שנבחרו ונשמרו. אפשר לחזור ולעדכן את הפרופיל."}
          </p>
          <Button type="button" variant="outline" onClick={() => setActiveStage(0)}>עריכת הפרופיל</Button>
        </div>
      )}
      {!isKindergartenTeacher && canEdit && activeStage === 3 && goalSuggestionsAttempted && (
                <ProfileGoalSuggestions
                  suggestions={goalSuggestions}
                  loading={loadingGoalSuggestions}
                  message={goalSuggestionMessage}
                  testId="organization-profile-goal-suggestions"
                />
      )}
            </>
          )}
        </CardContent>
      </Card>

      {profiles.length > 0 && (
        <Card className="border-none bg-white shadow-sm" data-testid="organization-team-profiles">
          <CardHeader><CardTitle className="text-base">פרופילים מקצועיים של הצוות</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {profiles.map((profile) => (
              <div key={profile.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 p-3 text-sm" data-testid={`organization-team-profile-${profile.therapistId}`}>
                <span className="font-medium text-slate-800">{profile.profession} · {profile.therapistName}</span>
                <span className={profile.isComplete ? "text-emerald-700" : "text-amber-700"}>
                  {profile.isComplete ? "הושלם" : "טיוטה"}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}