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
import type { GoalRecommendation } from "@/lib/smartContent";
import {
  getOrganizationProfessionFormConfig,
  getProfessionFormConfig,
} from "@/utils/profession-form-config";
import { displayClinicalText } from "@/utils/goal-bank";
import { normalizeDiagnosisForDisplay } from "@/utils/diagnosis";
import {
  getQuestionNote,
  getQuestionNotesText,
  setQuestionNote,
  setQuestionNotesText,
  trimQuestionNotesForSave,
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
  canEdit: boolean;
  schemaSetupRequired?: boolean;
  profiles: OrganizationClinicalProfile[];
  onSaved: () => Promise<void> | void;
};

function normalizeContent(value: unknown): OrganizationClinicalProfileContent {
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
  return { diagnosis: text("diagnosis"), background: text("background"), answers, notes, strengths: text("strengths"), adaptations: text("adaptations") };
}

export function OrganizationClinicalProfileEditor({
  childId,
  organizationId,
  currentUserId,
  currentUserProfession,
  organizationProfession,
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
  const savedProfileIdRef = useRef(myProfile?.id || "");
  const isReadyForIepDraft = isOrganizationClinicalProfileComplete(content);

  useEffect(() => {
    setContent(normalizeContent(myProfile?.content));
    if (myProfile?.id) savedProfileIdRef.current = myProfile.id;
  }, [myProfile?.id, myProfile?.updatedAt]);

  const invalidateGoalSuggestions = () => {
    if (!goalSuggestionsAttempted) return;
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
    const saved = await persistProfile(true);
    if (!saved) return;
    if (isKindergartenTeacher) {
      setGoalSuggestionsAttempted(false);
      setGoalSuggestions([]);
      setGoalSuggestionMessage(null);
      return;
    }
    setGoalSuggestionsAttempted(true);
    setGoalSuggestions([]);
    setGoalSuggestionMessage(null);
    if (!isReadyForIepDraft) {
      setGoalSuggestionMessage("כדי לקבל הצעות למטרות, יש להשלים פרופיל עם מידע תפקודי וגם רקע, חוזקה או התאמה.");
      return;
    }
    const profileId = savedProfileIdRef.current || myProfile?.id;
    if (!profileId) {
      setGoalSuggestionMessage("הפרופיל נשמר, אך לא ניתן לזהות אותו לצורך הצעת מטרות. נסו לשמור שוב.");
      return;
    }
    setLoadingGoalSuggestions(true);
    try {
      const result = await invokeApi(
        `school-clinic/children/${childId}/ieps/recommend-goals`,
        { profileId },
        { organizationId },
      );
      if (result.error || result.data?.error) {
        setGoalSuggestionMessage(result.data?.error || result.error?.message || "לא ניתן להציע מטרות כרגע.");
        return;
      }
      const suggestions = Array.isArray(result.data?.recommendations)
        ? result.data.recommendations.filter((item: any) =>
            typeof item?.id === "string" &&
            typeof item?.description === "string" &&
            item.description.trim(),
          ).slice(0, 3) as GoalRecommendation[]
        : [];
      setGoalSuggestions(suggestions);
      if (!suggestions.length) {
        setGoalSuggestionMessage(result.data?.message || "לא נמצאו כרגע מטרות מתאימות. אפשר לבחור מטרות במסך הכנת התל״א.");
      }
    } catch (error) {
      setGoalSuggestionMessage(error instanceof Error ? error.message : "לא ניתן להציע מטרות כרגע.");
    } finally {
      setLoadingGoalSuggestions(false);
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
              <div className={`grid gap-4 ${isKindergartenTeacher ? "" : "sm:grid-cols-2"}`}>
                {!isKindergartenTeacher && <div className="space-y-2">
                    <Label htmlFor="organization-profile-diagnosis">אבחנה פורמלית (אם ידועה)</Label>
                    <Input
                      id="organization-profile-diagnosis"
                      value={normalizeDiagnosisForDisplay(content.diagnosis)}
                      onChange={(event) => updateText("diagnosis", event.target.value)}
                      disabled={!canEdit}
                      data-testid="input-organization-profile-diagnosis"
                    />
                  </div>}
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
              </div>
              <GuidedQuestionnaire
                key={formConfig.professionKey}
                domains={formConfig.domains}
                professionLabel={formConfig.professionLabel}
                isOptionSelected={(question, option) =>
                  (content.answers[question.id] || []).includes(option)
                }
                isQuestionAnswered={(question) =>
                  (content.answers[question.id] || []).length > 0
                }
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
              <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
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
              {!canEdit && (
                <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900" data-testid="organization-profile-read-only">
                  אפשר לצפות בפרופיל שלך כאן. עריכת פרופיל זמינה למטפל/ת עם שיוך פעיל לילד/ה.
                </p>
              )}
      {canEdit && (
                <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs leading-5 text-slate-500">
                      {isKindergartenTeacher
                        ? "אפשר לשמור את הפרופיל בנפרד. שאלון הגננת האקולוגי נשאר בטופס הייעודי."
                        : isReadyForIepDraft
                          ? "הפרופיל כולל מידע תפקודי והקשר. לאחר השמירה ניתן יהיה לבחור אותו לתל״א."
                          : "אפשר לשמור טיוטה חלקית. לבחירת הפרופיל לתל״א נדרש לפחות מענה בתחום תפקודי וגם רקע, חוזקה או התאמה."}
                  </p>
                  <Button
                    type="button"
                    onClick={() => void save()}
                    disabled={saving || (!isKindergartenTeacher && loadingGoalSuggestions) || !hasOrganizationClinicalProfileDetails(content)}
                    className="gap-2"
                    data-testid="button-save-organization-clinical-profile"
                  >
                    {saving || (!isKindergartenTeacher && loadingGoalSuggestions) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    {saving ? "שומר/ת..." : !isKindergartenTeacher && loadingGoalSuggestions ? "מציע/ה מטרות..." : isKindergartenTeacher ? "שמירת הפרופיל" : goalSuggestionsAttempted ? "שמירה והצעות מעודכנות" : "שמירה והצעת מטרות"}
                  </Button>
                </div>
              )}
              {!isKindergartenTeacher && goalSuggestionsAttempted && (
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