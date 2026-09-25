import React, { useEffect, useMemo, useState } from "react";
import { Activity, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { invokeApi } from "@/lib/apiClient";
import { displayClinicalText, displayDomainLabel } from "@/utils/goal-bank";
import { getProfessionFormConfig } from "@/utils/profession-form-config";
import {
  emptyOrganizationClinicalProfile,
  hasOrganizationClinicalProfileDetails,
  isOrganizationClinicalProfileComplete,
  type OrganizationClinicalProfile,
  type OrganizationClinicalProfileContent,
} from "@/utils/organization-clinical-profile";
import { showError, showSuccess } from "@/utils/toast";

type Props = {
  childId: string;
  organizationId?: string;
  currentUserId?: string;
  currentUserProfession?: string;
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
  canEdit,
  schemaSetupRequired = false,
  profiles,
  onSaved,
}: Props) {
  const myProfile = profiles.find((profile) => profile.therapistId === currentUserId);
  const formConfig = useMemo(
    () => getProfessionFormConfig(currentUserProfession),
    [currentUserProfession],
  );
  const supportedProfession = formConfig.professionKey !== "generic";
  const [content, setContent] = useState(emptyOrganizationClinicalProfile);
  const [saving, setSaving] = useState(false);
  const isReadyForIepDraft = isOrganizationClinicalProfileComplete(content);

  useEffect(() => {
    setContent(normalizeContent(myProfile?.content));
  }, [myProfile?.id, myProfile?.updatedAt]);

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

  const updateText = (field: "diagnosis" | "background" | "strengths" | "adaptations", value: string) =>
    setContent((current) => ({ ...current, [field]: value }));

  const toggleAnswer = (questionId: string, option: string, answerType: "single" | "multiple") => {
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

  const save = async () => {
    if (!canEdit || !supportedProfession || saving || !hasOrganizationClinicalProfileDetails(content)) return;
    setSaving(true);
    const result = await invokeApi(
      `school-clinic/children/${childId}/professional-profile`,
      { content },
      { method: "PUT", organizationId },
    );
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן לשמור את הפרופיל המקצועי";
      showError(message);
      setSaving(false);
      return;
    }
    await onSaved();
    showSuccess("הפרופיל המקצועי נשמר בתיק הארגוני");
    setSaving(false);
  };

  return (
    <div className="space-y-5" dir="rtl" data-testid="organization-clinical-profile">
      <Card className="border-none bg-white shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Activity className="h-5 w-5 text-primary" />
            פרופיל מקצועי לתיק הארגוני
          </CardTitle>
          <p className="text-sm leading-6 text-slate-500">
            הפרופיל נשמר בנפרד לכל מטפל/ת ומשמש כבסיס מקצועי להכנת טיוטת התל״א.
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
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
                  <span className="mr-2 text-amber-700">· נדרשים מענה בתחום תפקודי ורקע, חוזקה או התאמה כדי להשתמש בפרופיל בתל״א</span>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="organization-profile-diagnosis">אבחנה פורמלית (אם ידועה)</Label>
                  <Input
                    id="organization-profile-diagnosis"
                    value={content.diagnosis}
                    onChange={(event) => updateText("diagnosis", event.target.value)}
                    disabled={!canEdit}
                    data-testid="input-organization-profile-diagnosis"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="organization-profile-background">רקע כללי</Label>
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
              <section className="space-y-4 border-t pt-4">
                <h3 className="font-bold text-slate-900">ניתוח תחומי תפקוד — {formConfig.professionLabel}</h3>
                {formConfig.domains.map((domain) => (
                  <div key={domain.id} className="grid gap-4 rounded-xl border border-slate-100 bg-slate-50/50 p-4 lg:grid-cols-2" data-testid={`organization-profile-domain-${domain.id}`}>
                    <div className="space-y-3">
                      <h4 className="text-sm font-bold text-primary">{displayDomainLabel(domain.label || domain.id)}</h4>
                      {domain.questions.map((question) => (
                        <fieldset key={question.id} className="space-y-2">
                          <legend className="text-xs font-semibold text-slate-600">{displayClinicalText(question.text)}</legend>
                          <div className="grid gap-2 rounded-lg border border-slate-100 bg-white p-3 sm:grid-cols-2">
                            {question.options.map((option, index) => {
                              const checked = (content.answers[question.id] || []).includes(option);
                              const inputId = `organization-profile-${question.id}-${index}`;
                              return (
                                <div key={option} className="flex min-w-0 items-start gap-2">
                                  <Checkbox
                                    id={inputId}
                                    checked={checked}
                                    disabled={!canEdit}
                                    onCheckedChange={() => toggleAnswer(question.id, option, question.answerType)}
                                    className="mt-0.5"
                                    data-testid={`organization-profile-option-${question.id}-${index}`}
                                  />
                                  <label htmlFor={inputId} className="min-w-0 flex-1 cursor-pointer break-words text-xs leading-5 text-slate-600">
                                    {displayClinicalText(option)}
                                  </label>
                                </div>
                              );
                            })}
                          </div>
                        </fieldset>
                      ))}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`organization-profile-notes-${domain.id}`} className="text-xs font-bold text-slate-500">
                        פירוט מקצועי, הצלחות ותמיכות שעוזרות
                      </Label>
                      <Textarea
                        id={`organization-profile-notes-${domain.id}`}
                        value={content.notes[domain.id] || ""}
                        onChange={(event) => setContent((current) => ({
                          ...current,
                          notes: { ...current.notes, [domain.id]: event.target.value },
                        }))}
                        disabled={!canEdit}
                        className="min-h-28 bg-white"
                        placeholder="תאר/י תפקוד, הצלחות, אתגרים ותמיכה יעילה בתחום."
                        data-testid={`organization-profile-notes-${domain.id}`}
                      />
                    </div>
                  </div>
                ))}
              </section>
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
                    {isReadyForIepDraft
                      ? "הפרופיל כולל מידע תפקודי והקשר. לאחר השמירה ניתן יהיה לבחור אותו לתל״א."
                      : "אפשר לשמור טיוטה חלקית. לבחירת הפרופיל לתל״א נדרש לפחות מענה בתחום תפקודי וגם רקע, חוזקה או התאמה."}
                  </p>
                  <Button
                    type="button"
                    onClick={() => void save()}
                    disabled={saving || !hasOrganizationClinicalProfileDetails(content)}
                    className="gap-2"
                    data-testid="button-save-organization-clinical-profile"
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    שמירת הפרופיל
                  </Button>
                </div>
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