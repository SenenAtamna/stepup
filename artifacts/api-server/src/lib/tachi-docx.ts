import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";
import {
  type PlanDocumentContent,
  type PlanFieldSchema,
} from "@workspace/stepup-catalog/plan-documents";

export type TachiDocxInput = {
  documentType?: "individual_discipline_tala" | "tachi_inclusion_plan";
  childName: string;
  age?: number | null;
  className?: string;
  organizationName?: string;
  schoolYear: string;
  period: string;
  status: "draft" | "submitted" | "approved";
  version: number;
  authorName: string;
  professionLabel?: string;
  updatedAt: string;
  generatedAt?: string;
  content: PlanDocumentContent;
  overarchingGoalLabels: Record<string, string>;
  institutionalApproverName?: string | null;
  institutionalApprovedAt?: string | null;
  teamMembers?: Array<{
    id: string;
    name: string;
    profession?: string;
    role?: string;
    isManager?: boolean;
  }>;
  practiceSummary?: Array<{
    parentGoal: string;
    objective: string;
    sessionCount: number;
    lastPracticeDate: string;
    lastStatus: "not_started" | "in_progress" | "achieved";
    lastNote: string;
    teamMemberNames: string[];
  }>;
  demoLabel?: string;
};

function safeText(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((item) => safeText(item)).filter(Boolean).join(" · ");
  }
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
}

const DEMO_ONLY_COPY = /נתוני בדיקה|נתוני המחשה|נתונים אנונימיים להמחשה בלבד|נוסח המחשה|מידע המחשה אנונימי בלבד/i;

function removeDemoOnlyCopy(value: unknown): unknown {
  if (typeof value === "string") {
    return value
      .split(/(?<=[.!?])\s+|\r?\n+/u)
      .filter((sentence) => !DEMO_ONLY_COPY.test(sentence))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }
  if (Array.isArray(value)) return value.map(removeDemoOnlyCopy);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, nested]) => [
      key,
      removeDemoOnlyCopy(nested),
    ]));
  }
  return value;
}

function responsiblePartyLabel(roleValue: unknown, personValue: unknown): string {
  const role = safeText(roleValue);
  const person = safeText(personValue);
  if (!role) return person;
  if (!person) return role;

  const normalizedPerson = person.replace(/[\s./־–—·()[\]]/g, "").toLocaleLowerCase("he-IL");
  const roleParts = role.split(/[\/·]/).map((part) => part.trim()).filter(Boolean);
  if (roleParts.some((part) => {
    const normalizedRole = part.replace(/[\s./־–—·()[\]]/g, "").toLocaleLowerCase("he-IL");
    return normalizedRole.length >= 4 && normalizedPerson.includes(normalizedRole);
  })) return person;

  const roleLabel = /^צוות פרא.?רפואי\s*\/\s*טיפולי$/i.test(role)
    ? "צוות פרא־רפואי"
    : role;
  return `${roleLabel} · ${person}`;
}

function parentGuardianNames(value: unknown): string[] {
  const values = Array.isArray(value)
    ? value.flatMap((item) => safeText(item).split(/\r?\n|;|•/))
    : safeText(value).split(/\r?\n|;|•/);
  return uniqueNonempty(values).slice(0, 2);
}
function paragraph(text: string, heading = false) {
  return new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.RIGHT,
    spacing: { before: heading ? 220 : 0, after: heading ? 120 : 80 },
    children: [new TextRun({
      text: text || "לא תועד",
      rightToLeft: true,
      bold: heading,
      size: heading ? 25 : 21,
      font: "Arial",
      color: heading ? "2563EB" : "1E3A8A",
    })],
  });
}

function centeredParagraph(text: string, options: { bold?: boolean; size?: number; color?: string } = {}) {
  return new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.CENTER,
    spacing: { before: 40, after: 100 },
    children: [new TextRun({
      text: text || " ",
      rightToLeft: true,
      bold: options.bold ?? false,
      size: options.size ?? 21,
      font: "Arial",
      color: options.color ?? "1E3A8A",
    })],
  });
}

function gridCell(text: string, width: number, header = false) {
  return new TableCell({
    children: [new Paragraph({
      bidirectional: true,
      alignment: AlignmentType.RIGHT,
      spacing: { after: 12, line: 220, lineRule: "auto" },
      children: (text || "לא תועד").split("\n").flatMap((line, index) => [
        ...(index ? [new TextRun({ break: 1 })] : []),
        new TextRun({
          text: line || " ",
          rightToLeft: true,
          bold: header,
          size: header ? 18 : 17,
          font: "Arial",
          color: "1E3A8A",
        }),
      ]),
    })],
    width: { size: width, type: WidthType.DXA },
    margins: { top: 35, bottom: 35, left: 70, right: 70 },
    verticalAlign: VerticalAlign.TOP,
    shading: { fill: header ? "EFF6FF" : "FFFFFF" },
  });
}

function grid(headers: string[], rows: string[][], widths: number[]) {
  return new Table({
    rows: [headers, ...rows].map((row, rowIndex) => new TableRow({
      tableHeader: rowIndex === 0,
      children: row.map((value, columnIndex) =>
        gridCell(value, widths[columnIndex] ?? widths[widths.length - 1], rowIndex === 0)),
    })),
    width: { size: 100, type: WidthType.PERCENTAGE },
    alignment: AlignmentType.RIGHT,
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: true,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 5, color: "BFDBFE" },
      bottom: { style: BorderStyle.SINGLE, size: 5, color: "BFDBFE" },
      left: { style: BorderStyle.SINGLE, size: 5, color: "BFDBFE" },
      right: { style: BorderStyle.SINGLE, size: 5, color: "BFDBFE" },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "BFDBFE" },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: "BFDBFE" },
    },
  });
}

function dateLabel(value: string) {
  if (!value) return "לא צוין";
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00.000Z`)
    : new Date(value);
  if (Number.isNaN(parsed.getTime())) return safeText(value) || "לא צוין";
  return new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}

function uniqueNonempty(values: string[]) {
  return [...new Set(values.map((value) => safeText(value)).filter(Boolean))];
}

function listParagraphs(values: string[]) {
  const items = uniqueNonempty(values);
  return items.length
    ? items.map((value) => new Paragraph({
      bidirectional: true,
      alignment: AlignmentType.RIGHT,
      bullet: { level: 0 },
      spacing: { after: 70 },
      children: [new TextRun({ text: value, rightToLeft: true, size: 21, font: "Arial", color: "1E3A8A" })],
    }))
    : [paragraph("לא תועד")];
}

function fieldParagraph(field: PlanFieldSchema, values: Record<string, unknown>, notes?: Record<string, unknown>) {
  const value = safeText(values[field.id]);
  const paragraphs = [paragraph(`${field.label}: ${value || "לא תועד"}`)];
  const note = safeText(notes?.[field.id]);
  if (note) paragraphs.push(paragraph(`הערה — ${note}`));
  return paragraphs;
}

function labeledValue(label: string, value: unknown, emptyLabel = "למילוי") {
  const text = safeText(value);
  return paragraph(`${label}: ${text || emptyLabel}`);
}

function personLabel(personId: unknown, teamMembers: NonNullable<TachiDocxInput["teamMembers"]>) {
  const id = safeText(personId);
  if (!id) return "";
  return teamMembers.find((member) => member.id === id)?.name ?? "איש/אשת צוות";
}

function goalStatusLabel(status: "not_started" | "in_progress" | "achieved") {
  return status === "achieved" ? "הושג" : status === "in_progress" ? "בתהליך" : "טרם התחיל";
}

function buildTachiInclusionChildren(input: TachiDocxInput): Array<Paragraph | Table> {
  const content = input.demoLabel
    ? input.content
    : removeDemoOnlyCopy(input.content) as PlanDocumentContent;
  const values = content.values;
  const repeatSections = content.repeatSections ?? {};
  const profileRows = repeatSections.functional_profile ?? [];
  const goalRows = repeatSections.tachi_goals ?? [];
  const teamMembers = input.teamMembers ?? [];
  const stage = safeText(values.evaluation_stage);
  const isBeginning = !stage || stage === "גיבוש תחילת שנה";
  const isInterim = stage === "הערכת ביניים";
  const isFinal = stage === "הערכה מסכמת";
  const statusLabel = input.status === "approved"
    ? "אושרה מוסדית"
    : input.status === "submitted"
      ? "הוגשה לבדיקה — טרם אושרה מוסדית"
      : "טיוטה — טרם הוגשה לאישור";
  const generatedAt = dateLabel(input.generatedAt || new Date().toISOString());
  const manager = teamMembers.find((member) => member.isManager || member.role === "מנהל/ת המסגרת" || member.role === "מנהל/ת ארגון");
  const homeroomTeacher = teamMembers.find((member) =>
    /kindergarten|class_teacher|מחנכ|גננת/i.test(`${member.profession ?? ""} ${member.role ?? ""}`));
  const inclusionTeacher = teamMembers.find((member) =>
    /integration|inclusion|שילוב/i.test(`${member.profession ?? ""} ${member.role ?? ""}`));
  const signatureRows: string[][] = [];
  const occupiedIds = new Set<string>();
  signatureRows.push(["מנהל/ת המסגרת", manager?.name || "________________", "________________", "________________"]);
  if (manager) occupiedIds.add(manager.id);
  signatureRows.push(["מחנכת הכיתה / גננת", homeroomTeacher?.name || "________________", "________________", "________________"]);
  if (homeroomTeacher) occupiedIds.add(homeroomTeacher.id);
  signatureRows.push(["מורת שילוב / גננת שילוב", inclusionTeacher?.name || "________________", "________________", "________________"]);
  if (inclusionTeacher) occupiedIds.add(inclusionTeacher.id);
  const multidisciplinary = teamMembers.filter((member) => !occupiedIds.has(member.id) && !member.isManager);
  if (multidisciplinary.length) {
    for (const member of multidisciplinary) {
      signatureRows.push([
        `חבר/ת צוות רב־מקצועי${member.profession ? ` · ${member.profession}` : ""}`,
        member.name,
        "________________",
        "________________",
      ]);
    }
  } else {
    signatureRows.push(["חברי הצוות הרב־מקצועי המשתתפים", "________________", "________________", "________________"]);
  }
  const parentNames = parentGuardianNames(values.parent_guardian_names);
  signatureRows.push(["הורה / אפוטרופוס", parentNames[0] || "________________", "________________", "________________"]);
  signatureRows.push(["הורה / אפוטרופוס נוסף", parentNames[1] || "________________", "________________", "________________"]);

  const functionalRows = profileRows.map((row) => [
    safeText(row.values.functional_domain),
    safeText(row.values.strengths),
    safeText(row.values.support_focus),
    safeText(row.values.documented_evidence),
  ]);
  const interventionModels = safeText(values.intervention_models);
  const aideGuidance = values.aide_eligibility === "כן" ? safeText(values.aide_role_definition) : "";
  const objectivesFor = (row: NonNullable<PlanDocumentContent["repeatSections"]>[string][number]) =>
    Array.from({ length: 3 }, (_, index) => row.objectives?.[index]?.values ?? {});

  const children: Array<Paragraph | Table> = [
    centeredParagraph("תח״י — תוכנית חינוכית יחידנית", { bold: true, size: 31 }),
    centeredParagraph("תוכנית המבוססת על תפקוד התלמיד/ה ועל זיקה לתוכנית הלימודים הכיתתית", { size: 21 }),
    paragraph(`סטטוס המסמך: ${statusLabel}`, true),
    ...(input.status === "approved"
      ? [paragraph(`אושרה על ידי: ${safeText(input.institutionalApproverName) || "לא תועד"} · תאריך אישור: ${dateLabel(input.institutionalApprovedAt ?? "")}`)]
      : [paragraph("אישור מוסדי וחתימות נדרשים להשלמת התוכנית.")]),
    paragraph("פרטי התלמיד/ה והמסגרת", true),
    grid(
      ["פרט", "מידע"],
      [
        ["שם התלמיד/ה", safeText(input.childName)],
        ["גיל", input.age == null ? "" : String(input.age)],
        ["מסגרת", safeText(input.organizationName)],
        ["כיתה / קבוצה", safeText(input.className)],
        ["שנת לימודים", safeText(input.schoolYear)],
        ["שלב התוכנית", stage],
        ["תאריך הפקה", generatedAt],
      ],
      [3300, 6700],
    ),
    ...(input.demoLabel ? [paragraph(`נתוני בדיקה — ${safeText(input.demoLabel)}`, true)] : []),
    paragraph("פרופיל תפקודי — מוקדי כוח ומוקדים לחיזוק", true),
    paragraph("הפרופיל משקף מידע שנבחר ותועד בתיק; הוא אינו מוסיף אבחנות או מסיק זכאות."),
    grid(
      ["תחום תפקוד", "מוקדי כוח", "מוקדים לחיזוק", "מידע מתועד"],
      functionalRows.length ? functionalRows : [["", "", "", ""]],
      [1700, 2800, 2800, 2700],
    ),
    paragraph("שיתוף התלמיד/ה והמשפחה", true),
    labeledValue("חוזקות, תחומי עניין והצלחות", values.student_strengths_and_interests),
    labeledValue("עמדת התלמיד/ה, רצונותיו/ה וביטוי עצמי", values.student_voice),
    labeledValue("בקשות ההורים ושיתוף המשפחה", values.parent_requests),
    paragraph("מסגרת התמיכה ואופן ההתערבות", true),
    labeledValue("מקור הזכאות המתועד", values.committee_reference_type),
    labeledValue("שירותי התמיכה שהוקצו", values.support_services_allocated),
    labeledValue("היקף ואופן מתן התמיכה", values.support_schedule_summary),
    labeledValue("מודלי התערבות בתוכנית", values.intervention_models),
    labeledValue("התאמות בסביבת הלמידה", values.pedagogical_and_environmental_accommodations),
    ...(safeText(values.assessment_accommodations) ? [labeledValue("התאמות בהערכה ובהיבחנות", values.assessment_accommodations)] : []),
    ...(aideGuidance ? [
      labeledValue("הנחיית הסייעת / המשלבת לקידום עצמאות", aideGuidance),
    ] : []),
    paragraph("מטרות שנתיות ויעדים קצרי טווח", true),
    paragraph("בכל מטרה מוצגים שלושה יעדים קצרים. מדדים, לוחות זמנים, התאמות ואחריות מופיעים כפי שתועדו בתוכנית."),
    ...(goalRows.length ? goalRows.flatMap((row, index) => {
      const goal = row.values;
      const responsibleParty = responsiblePartyLabel(
        goal.goal_responsible_role,
        personLabel(goal.goal_responsible_person_id, teamMembers),
      );
      const objectiveRows = objectivesFor(row).map((objective, objectiveIndex) => [
        String(objectiveIndex + 1),
        safeText(objective.objective),
        safeText(objective.success_criteria),
        safeText(objective.timeframe),
        safeText(objective.accommodation_types),
        safeText(objective.accommodations),
        responsiblePartyLabel(
          objective.responsible_role,
          personLabel(objective.responsible_person_id, teamMembers),
        ),
      ]);
      return [
        paragraph(`מטרה שנתית ${index + 1} · ${safeText(goal.goal_area) || "תחום לא צוין"}`, true),
        labeledValue("מטרה שנתית", goal.annual_goal),
        labeledValue("זיקה לתוכנית הלימודים הכיתתית", goal.class_curriculum_link),
        labeledValue("נקודת מוצא מתועדת", goal.goal_baseline),
        labeledValue("תוצאה שנתית ומדד הצלחה", goal.goal_success_criteria),
        labeledValue("מועד להשגת המטרה", goal.goal_timeframe),
        labeledValue("בעלי התפקידים האחראים", responsibleParty),
        labeledValue("מודל ההתערבות", interventionModels),
        ...(aideGuidance ? [labeledValue("הנחיית הסייעת / המשלבת למטרה זו", aideGuidance)] : []),
        grid(
          ["מס׳", "יעד קצר טווח", "אמת מידה להצלחה", "פרק זמן", "סוג התאמה / שינוי / חלופה", "אמצעים והנגשות", "בעלי תפקידים"],
          objectiveRows,
          [500, 1700, 1600, 1000, 1400, 2100, 1600],
        ),
      ];
    }) : [paragraph("טרם תועדו מטרות שנתיות.")]),
    paragraph("הערכה ועדכון לפי שלב התוכנית", true),
    ...(isBeginning
      ? [
        paragraph("ההערכה לא מולאה בתחילת השנה; הטבלה מיועדת למילוי במועד המתאים."),
        grid(
          ["שלב", "תאריך", "תיאור התפקוד ביחס למטרות", "התאמות להמשך"],
          [
            ["הערכת ביניים", "________________", "____________________________", "____________________________"],
            ["הערכה מסכמת", "________________", "____________________________", "____________________________"],
          ],
          [1800, 1500, 3500, 3200],
        ),
      ]
      : [
        grid(
          ["שלב", "תאריך", "תיאור התפקוד ביחס למטרות", "התאמות להמשך"],
          [
            [isInterim ? "הערכת ביניים" : isFinal ? "הערכה מסכמת" : stage, dateLabel(safeText(values.evaluation_date)), safeText(values.progress_and_adjustments_needed), ""],
            [isInterim ? "הערכה מסכמת בהמשך" : isFinal ? "מעקב נוסף, אם נדרש" : "המשך מעקב", "________________", "____________________________", "____________________________"],
          ],
          [1800, 1500, 3500, 3200],
        ),
      ]),
    paragraph("נתוני תרגול שנצברו לצורך הערכה תקופתית", true),
    paragraph("הנתונים משקפים תיעוד מפגשים שקושר ליעדי התח״י; הם מסייעים לצוות בהערכה ואינם ממלאים או מחליפים אותה באופן אוטומטי."),
    grid(
      ["מטרה שנתית", "יעד קצר", "מספר תרגולים", "תרגול אחרון", "חיווי אחרון", "בעלי תפקידים", "תיעוד אחרון"],
      input.practiceSummary?.length
        ? input.practiceSummary.map((item) => [
            item.parentGoal,
            item.objective,
            String(item.sessionCount),
            dateLabel(item.lastPracticeDate),
            goalStatusLabel(item.lastStatus),
            uniqueNonempty(item.teamMemberNames).join(" · "),
            item.lastNote,
          ])
        : [["לא נמצא תיעוד תרגול מקושר", "", "0", "", "", "", ""]],
      [2000, 2100, 900, 1200, 1000, 1500, 1300],
    ),
    paragraph("חתימות", true),
    paragraph("החתימות מאשרות השתתפות ובחינה של התוכנית. מסמך זה אינו חתימה דיגיטלית."),
    grid(["תפקיד", "שם", "חתימה", "תאריך"], signatureRows, [3300, 2500, 2300, 1900]),
    paragraph("הופק ע״י STEPUP", false),
  ];
  return children;
}

function buildIndividualTalaChildren(input: TachiDocxInput): Array<Paragraph | Table> {
  const values = input.content.values;
  const goalRows = input.content.repeatSections?.discipline_goals ?? [];
  const strengths = safeText(values.domain_strengths);
  const challenges = safeText(values.domain_challenges);
  const assessmentNote = safeText(input.content.sectionNotes?.discipline_assessment);
  const ageSummary = input.age == null ? "" : `הילד/ה בגיל ${input.age}. `;
  const background = assessmentNote || [
    ageSummary,
    strengths ? `חוזקות שתועדו: ${strengths}` : "",
    challenges ? `מוקדי תמיכה שתועדו: ${challenges}` : "",
  ].filter(Boolean).join(" ");
  const profession = safeText(input.professionLabel) || safeText(values.discipline_role) || "לא צוין";
  const goalLabels = input.overarchingGoalLabels;
  const agreedGoalRows = input.status === "submitted" ? goalRows.flatMap((row) => {
    const values = row.values;
    const description = safeText(values.long_term_goal);
    if (!description) return [];
    return [[
      [safeText(values.goal_domain_category), profession].filter(Boolean).join(" · "),
      description,
      safeText(values.primary_environment ?? values.environment ?? values.target_environments)
        || "לא צוינה סביבה בתל״א האישית",
      safeText(values.success_indicators ?? values.success_indicator ?? values.measurable_objectives),
    ]];
  }) : [];

  const annualGoalRows = goalRows.length
    ? goalRows.map((row, index) => {
      const rowValues = row.values;
      const linkedGoals = (row.linkedGoalIds ?? []).map((id) => goalLabels[id]).filter(Boolean);
      const goalText = [
        safeText(rowValues.long_term_goal) || "לא תועד",
        ...linkedGoals.map((label) => `מטרת־על מקושרת: ${label}`),
      ].join("\n");
      const timeline = safeText(rowValues.timeline) || safeText(rowValues.timeframe) || "לא צוין";
      return [
        String(index + 1),
        goalText,
        safeText(rowValues.goal_domain_category) || "לא צוין",
        safeText(rowValues.measurable_objectives) || "לא תועד",
        safeText(rowValues.intervention_strategies) || "לא תועד",
        timeline,
      ];
    })
    : [["1", "לא הוגדרו מטרות", "לא צוין", "לא תועד", "לא תועד", "לא צוין"]];

  const professionalRecommendations = uniqueNonempty(goalRows.map((row) =>
    safeText(row.values.carryover_recommendations)));
  const homeRecommendations = uniqueNonempty([
    safeText(values.parent_home_recommendations),
    safeText(input.content.sectionNotes?.parent_home_recommendations),
  ]);

  const children: Array<Paragraph | Table> = [
    centeredParagraph(`תוכנית לימודים אישית (תל״א) — ${safeText(input.childName) || "לא צוין"}`, { bold: true, size: 30 }),
    centeredParagraph(`שנת לימודים: ${safeText(input.schoolYear)}`),
    centeredParagraph(input.status === "submitted" ? "הוגש לבדיקה" : "טרם הוגש לבדיקה", { color: "65747B" }),
    paragraph("ריכוז המטרות המוסכמות לתוכנית", true),
    grid(
      ["תחום / מקצוע", "המטרה המוסכמת", "סביבת יישום", "מדד הצלחה"],
      agreedGoalRows.length
        ? agreedGoalRows
        : [["—", "עדיין לא נשמרו מטרות מאושרות לתוכנית.", "—", "—"]],
      [2400, 3000, 2200, 2400],
    ),
    ...(input.demoLabel ? [paragraph(`נתוני בדיקה — ${safeText(input.demoLabel)}`)] : []),
    paragraph("פרטי הילד/ה", true),
    paragraph(`שם: ${safeText(input.childName) || "לא צוין"}`),
    paragraph(`תחום טיפול: ${profession}`),
    paragraph(`תאריך הפקה: ${dateLabel(input.updatedAt)}`),
    paragraph("רקע ותקציר", true),
    paragraph(background || "לא תועד רקע נוסף בתחום המקצועי."),
    paragraph("חוזקות, הצלחות ומשאבים תומכים", true),
    ...listParagraphs(strengths ? strengths.split(/\n+/) : []),
    paragraph("תפקוד נוכחי לפי תחומים", true),
    paragraph(`${profession}: ${[
      strengths ? `חוזקות ויכולות: ${strengths}` : "",
      challenges ? `מוקדי תמיכה: ${challenges}` : "",
    ].filter(Boolean).join(" · ") || "לא תועד תפקוד בתחום המקצועי."}`),
    paragraph("מטרות שנתיות", true),
    grid(["מס׳", "מטרה", "תחום", "אינדיקטורים", "אסטרטגיות", "לוח זמנים"], annualGoalRows, [500, 2000, 1400, 2700, 2500, 1200]),
    paragraph("המדדים ותאריכי היעד במסמך זה נוצרו לצורך בדיקת המערכת ואינם משקפים נתונים קליניים אמיתיים.", false),
    paragraph("המלצות מקצועיות", true),
    ...listParagraphs(professionalRecommendations),
    paragraph("המלצות להורים/בית", true),
    ...(homeRecommendations.length
      ? listParagraphs(homeRecommendations)
      : [paragraph("לא תועדו המלצות נפרדות לבית.")]),
    paragraph("הקובץ נוצר על ידי מערכת סטפאפ", false),
  ];

  return children;
}

async function buildIndividualTalaDocx(input: TachiDocxInput): Promise<Buffer> {
  const title = `תוכנית לימודים אישית (תל״א) — ${safeText(input.childName) || "לא צוין"}`;
  return Packer.toBuffer(new Document({
    creator: "מערכת סטפאפ",
    title,
    styles: { default: { document: { run: { font: "Arial", size: 21, rightToLeft: true } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 600, right: 500, bottom: 600, left: 500 } } },
      children: buildIndividualTalaChildren(input),
    }],
  }));
}

export async function buildTachiInclusionDocx(input: TachiDocxInput): Promise<Buffer> {
  return buildTachiDocx(input);
}

export async function buildOrganizationPlanDocx(input: TachiDocxInput): Promise<Buffer> {
  if (input.documentType === "individual_discipline_tala") {
    return buildIndividualTalaDocx(input);
  }
  return buildTachiDocx(input);
}

async function buildTachiDocx(input: TachiDocxInput): Promise<Buffer> {
  const title = "תח״י — תוכנית חינוכית יחידנית";
  return Packer.toBuffer(new Document({
    creator: "מערכת סטפאפ",
    title,
    styles: {
      default: { document: { run: { font: "Arial", size: 21, rightToLeft: true } } },
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 600, right: 500, bottom: 600, left: 500 } } },
      children: buildTachiInclusionChildren(input),
    }],
  }));
}
