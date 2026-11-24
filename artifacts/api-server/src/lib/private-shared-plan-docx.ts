import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import {
  isRepeatSection,
  organizationPlanSchemas,
  type OrganizationPlanDocumentType,
  type PlanDocumentContent,
} from "@workspace/stepup-catalog/plan-documents";

const TYPE_TO_SCHEMA: Record<"shared_tahi" | "shared_tala", OrganizationPlanDocumentType> = {
  shared_tahi: "tachi_inclusion_plan",
  shared_tala: "shared_ecological_tala",
};

const PERIOD_LABELS: Record<string, string> = {
  beginning: "תחילת שנה",
  mid: "הערכת ביניים",
  end: "הערכה מסכמת",
};

const STATUS_LABELS: Record<string, string> = {
  draft: "טיוטה",
  submitted: "הוגשה לבדיקה",
  approved: "מאושרת",
  returned: "הוחזרה לתיקון",
};

function safeText(value: unknown): string {
  if (typeof value === "string") {
    return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
  }
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(safeText).filter(Boolean).join(" · ");
  return "";
}

function isPlaceholderValue(value: string, fieldLabel: string): boolean {
  return value === fieldLabel
    || /^תיעוד סינתטי(?: לבדיקה| להמחשה בלבד)?(?:\s*[—–-].*)?$/u.test(value);
}

function formatReviewDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function paragraph(text: string, bold = false) {
  return new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.RIGHT,
    spacing: { after: 100 },
    children: [new TextRun({
      text: text || "לא תועד",
      rightToLeft: true,
      bold,
      size: bold ? 25 : 21,
      font: "Arial",
      color: bold ? "1D4ED8" : "1E3A8A",
    })],
  });
}

function grid(rows: Array<[string, string]>) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(([label, value], index) => new TableRow({
      children: [label, value || "לא תועד"].map((text) => new TableCell({
        width: { size: 50, type: WidthType.PERCENTAGE },
        margins: { top: 100, bottom: 100, left: 120, right: 120 },
        shading: index === 0 ? { fill: "EFF6FF" } : undefined,
        children: [new Paragraph({
          bidirectional: true,
          alignment: AlignmentType.RIGHT,
          children: [new TextRun({ text, rightToLeft: true, font: "Arial", size: 19 })],
        })],
      })),
    })),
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

export async function buildPrivateSharedPlanDocx(input: {
  planType: "shared_tahi" | "shared_tala";
  childName: string;
  schoolYear: string;
  settingLabel: string;
  period: string;
  status: string;
  version: number;
  content: PlanDocumentContent;
  contributors: Array<{ name: string; profession?: string | null }>;
  teamMembers: Array<{ id: string; name: string }>;
  reviewer?: { name: string; profession?: string | null } | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
}) {
  const schema = organizationPlanSchemas[TYPE_TO_SCHEMA[input.planType]];
  const content = input.content;
  const values = content.values ?? {};
  const sections = schema.sections.filter((section) => !section.nested_under);
  const teamNames = new Map(input.teamMembers.map((member) => [member.id, safeText(member.name)]));
  const fieldText = (field: { id: string; label: string; type?: string }, value: unknown, note?: string) => {
    const valueText = field.type === "team_member_select"
      ? teamNames.get(String(value ?? "")) ?? ""
      : safeText(value);
    const noteText = safeText(note);
    if (!isPlaceholderValue(valueText, field.label)) return valueText || noteText;
    return isPlaceholderValue(noteText, field.label) ? "" : noteText;
  };
  const children: Array<Paragraph | Table> = [
    paragraph(schema.title, true),
    paragraph(`שם הילד/ה: ${safeText(input.childName)}`),
    paragraph(`שנת לימודים: ${safeText(input.schoolYear)} · מסגרת: ${safeText(input.settingLabel)}`),
    paragraph(
      `תקופה: ${PERIOD_LABELS[input.period] ?? "לא צוינה"} · סטטוס: ${STATUS_LABELS[input.status] ?? "לא צוין"} · גרסה ${input.version}`,
    ),
    paragraph("תרומות למסמך", true),
    grid(input.contributors.map((person) => [
      safeText(person.profession) || "שותף/ה לתוכנית",
      safeText(person.name) || "איש/אשת צוות",
    ])),
  ];

  if (input.status === "approved" || input.status === "returned") {
    const approved = input.status === "approved";
    children.push(paragraph("בדיקה", true));
    const reviewDate = formatReviewDate(input.reviewedAt);
    children.push(grid([
      ["החלטת בדיקה", approved ? "אושרה" : "הוחזרה לתיקון"],
      ["שם הבודק/ת", safeText(input.reviewer?.name) || "לא צוין"],
      ["מקצוע הבודק/ת", safeText(input.reviewer?.profession) || "לא צוין"],
      ...(reviewDate ? [["תאריך הבדיקה", reviewDate] as [string, string]] : []),
    ]));
    const reviewNote = safeText(input.reviewNote);
    if (reviewNote) {
      children.push(paragraph(`${approved ? "הערת בדיקה" : "הערה לתיקון"}: ${reviewNote}`));
    }
  }

  for (const section of sections) {
    children.push(paragraph(section.section_title, true));
    if (isRepeatSection(section)) {
      const rows = content.repeatSections?.[section.section_id] ?? [];
      for (const [index, row] of rows.entries()) {
        children.push(paragraph(`רשומה ${index + 1}`, true));
        children.push(grid(section.fields.map((field) => [
          field.label,
          fieldText(field, row.values[field.id], row.fieldNotes?.[field.id]),
        ])));
        if (row.objectives?.length) {
          for (const [objectiveIndex, objective] of row.objectives.entries()) {
            children.push(paragraph(`יעד קצר ${objectiveIndex + 1}`, true));
            const nested = schema.sections.find((item) => item.nested_under === section.section_id);
            if (nested) children.push(grid(nested.fields.map((field) => [
              field.label,
              fieldText(field, objective.values[field.id], objective.fieldNotes?.[field.id]),
            ])));
          }
        }
      }
      continue;
    }
    children.push(grid(section.fields
      .filter((field) => !field.legacy || Boolean(values[field.id]))
      .map((field) => [
        field.label,
           fieldText(field, values[field.id], content.fieldNotes?.[field.id]),
      ])));
    const note = safeText(content.sectionNotes?.[section.section_id]);
    if (note) children.push(paragraph(`הערת סעיף: ${note}`));
  }

  const doc = new Document({
    sections: [{
      properties: { page: { margin: { top: 850, bottom: 850, left: 850, right: 850 } } },
      children,
    }],
  });
  return Packer.toBuffer(doc);
}
