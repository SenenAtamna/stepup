import { AlignmentType, Document, ImageRun, Packer, Paragraph, TextRun } from "docx";
import { ECO_QUESTIONNAIRES } from "@workspace/stepup-catalog/ecological-questionnaires";
import type { EcoPlan } from "@workspace/stepup-catalog/ecological-types";
import { ECO_STEPUP_LOGO_BASE64 } from "./ecological-brand.generated";

export const ECO_CONTEXT_LABELS = {
  institution: "פרטי המוסד", meetingDate: "תאריך הישיבה", meetingDetails: "פרטי הישיבה והמשתתפים",
  documentsUsed: "מסמכים ומידע ששימשו להכנת התוכנית", childWishes: "רצונות הילד/ה וסדרי עדיפויות",
  parentRequests: "בקשות ההורים", team: "הצוות הרב מקצועי", signOff: "שדות חתימת הצוות — ללא חתימה אוטומטית",
  formativeEvaluation: "הערכה מעצבת", continuationRecommendations: "המלצות להמשך",
  disagreements: "פערים, חילוקי דעות וסיכום דיון המנהלת",
} as const;
const PERIOD_LABELS: Record<string, string> = {
  beginning: "תחילת שנה",
  mid: "אמצע שנה",
  end: "סוף שנה",
};
function localizedPeriod(period: string) {
  return PERIOD_LABELS[period] || period;
}
const p = (text: string, heading = false) => new Paragraph({
  bidirectional: true, spacing: { before: heading ? 200 : 0, after: 100 },
  children: [new TextRun({ text: text || "לא תועד", rightToLeft: true,
    bold: heading, size: heading ? 26 : 22, font: "Arial", color: heading ? "0F766E" : "172B4D" })],
});
/** Streams a new file from an immutable saved version: no private exporter changes. */
export async function buildEcologicalDocx(plan: EcoPlan): Promise<Buffer> {
  const content = plan.content;
  const paragraphs: Paragraph[] = [
    new Paragraph({ alignment: AlignmentType.CENTER, children: [
      new ImageRun({ type: "png", data: Buffer.from(ECO_STEPUP_LOGO_BASE64, "base64"),
        transformation: { width: 64, height: 64 }, altText: { title: "StepUp", description: "StepUp logo", name: "StepUp" } }),
    ] }),
    p("StepUp — תוכנית לימודים אקולוגית אישית", true),
    p(`${content.child.name} · גיל: ${content.child.age ?? "לא צוין"} · ${plan.school_year} · ${localizedPeriod(plan.period)}`),
    p(`גרסה ${plan.version} · ${plan.status === "final" ? "אושרה בידי מנהלת" : "טיוטה — לא מאושרת"} · ${plan.author_name} · ${plan.created_at}`),
  ];
  for (const [key, label] of Object.entries(ECO_CONTEXT_LABELS)) {
    paragraphs.push(p(label, true), p(content.context[key as keyof typeof content.context]));
  }
  paragraphs.push(p("סביבות התוכנית", true));
  content.environments.forEach((env) => paragraphs.push(p(env.label)));
  paragraphs.push(p("תרומות שנבחרו — מקורות ותצפיות נפרדים", true));
  for (const source of content.sources) {
    const form = ECO_QUESTIONNAIRES[source.profession];
    const labels = Object.fromEntries((form?.sections || []).flatMap((section) => [
      [section.section_id, section.section_title], ...section.fields.map((field) => [field.id, field.label]),
    ]));
    paragraphs.push(p(`${source.author_name} · ${form?.profession || source.profession} · גרסה ${source.version}`, true));
    paragraphs.push(p(`מועד: ${source.created_at} · מזהה מקור: ${source.id}`));
    const renderAnswers = (answers: Record<string, string | string[]>, labelMap: Record<string, string>) => {
      for (const [key, value] of Object.entries(answers)) {
        paragraphs.push(p(`${labelMap[key] || key}: ${Array.isArray(value) ? value.join(" · ") : value}`));
      }
    };
    renderAnswers(source.content.answers, labels);
    renderAnswers(source.content.notes, labels);
    const envLabels = Object.fromEntries(ECO_QUESTIONNAIRES.kindergarten_teacher.sections
      .filter((section) => section.repeat_for_environments).flatMap((section) => section.fields.map((field) => [field.id, field.label])));
    for (const env of content.environments) {
      paragraphs.push(p(env.label, true));
      const values = source.content.environmentAnswers[env.id] || {};
      if (!Object.keys(values).length) paragraphs.push(p("לא תועדה תצפית בסביבה זו."));
      renderAnswers(values, envLabels);
      renderAnswers(source.content.environmentNotes[env.id] || {}, envLabels);
    }
    paragraphs.push(p("ראיות לתחומים מקצועיים", true));
    renderAnswers(source.content.domainEvidence, {});
  }
  paragraphs.push(p("מטרות ארוכות טווח ויעדים — דרכי פעולה, פעילות ולוחות זמנים", true));
  if (!content.goals.length) paragraphs.push(p("לא נבחרו מטרות. יש להשלים ראיות וכיסוי ידע מאושר."));
  content.goals.forEach((goal, index) => {
    const candidate = content.candidates.find((item) => item.id === goal.candidateId);
    if (!candidate) throw new Error("Saved ecological plan contains an unresolved source identifier");
    paragraphs.push(p(`${index + 1}. ${candidate.goal}`, true));
    const linkedGoals = (goal.overarchingGoalIds || []).map((id) => content.overarchingGoals?.find((item) => item.id === id)?.label).filter(Boolean);
    if (linkedGoals.length) paragraphs.push(p(`מטרות־על מקושרות: ${linkedGoals.join(" · ")}`));
    paragraphs.push(p(`תחום: ${candidate.domainLabel}`), p(`פעילות / התערבות: ${candidate.activity}`),
      p(`דרכי פעולה ואמצעים: ${candidate.materials}`), p(`מסגרת זמן: ${goal.timeline}`),
      p(`אמות מידה והערכה בתיעוד המנהלת: ${goal.evaluation}`));
    paragraphs.push(p("התאמות מהמקור המקצועי", true));
    candidate.adaptations.forEach((adaptation) => paragraphs.push(p(adaptation)));
    paragraphs.push(p(`מקור JSON: ${candidate.source} · ${candidate.id}`),
      p(`טווח גיל: ${candidate.ageMin}–${candidate.ageMax} · תרומות תומכות: ${candidate.evidenceContributionIds.join(", ")}`));
    for (const [objectiveIndex, objective] of (goal.objectives || []).entries()) {
      const item = content.candidates.find((entry) => entry.id === objective.candidateId);
      if (!item) throw new Error("Saved ecological objective contains an unresolved source identifier");
      paragraphs.push(p(`יעד קצר טווח ${index + 1}.${objectiveIndex + 1}: ${item.goal}`, true),
        p(`דרך פעולה: ${item.activity} · ${item.materials}`),
        p(`התאמות: ${item.adaptations.join(" · ")}`),
        p(`מסגרת זמן: ${objective.timeline}`), p(`הערכה: ${objective.evaluation}`),
        p(`מקור: ${item.source} · ${item.id}`),
        p(`טווח גיל: ${item.ageMin}–${item.ageMax} · תרומות תומכות: ${item.evidenceContributionIds.join(", ")}`));
    }
  });
  paragraphs.push(p("מידע חסר ונושאים לבדיקה", true));
  content.gaps.forEach((gap) => paragraphs.push(p(gap)));
  paragraphs.push(p("StepUp · מסמך ארגוני. השתתפות בצוות אינה חתימה. אין במסמך חתימה דיגיטלית."));
  return Packer.toBuffer(new Document({
    creator: "StepUp", title: "תל״א אקולוגית משותפת",
    styles: { default: { document: { run: { font: "Arial", size: 22, rightToLeft: true } } } },
    sections: [{ properties: {}, children: paragraphs }],
  }));
}
