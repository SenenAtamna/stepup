import {
  AlignmentType,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import {
  isRepeatSection,
  organizationPlanSchemas,
  type PlanDocumentContent,
  type PlanFieldSchema,
} from "@workspace/stepup-catalog/plan-documents";
import { ECO_STEPUP_LOGO_BASE64 } from "./ecological-brand.generated";

type TachiDocxInput = {
  documentType?: "individual_discipline_tala" | "tachi_inclusion_plan";
  childName: string;
  schoolYear: string;
  period: string;
  status: "draft" | "submitted";
  version: number;
  authorName: string;
  professionLabel?: string;
  updatedAt: string;
  content: PlanDocumentContent;
  overarchingGoalLabels: Record<string, string>;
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
      color: heading ? "0F766E" : "172B4D",
    })],
  });
}

function fieldParagraph(field: PlanFieldSchema, values: Record<string, unknown>, notes?: Record<string, unknown>) {
  const value = safeText(values[field.id]);
  const paragraphs = [paragraph(`${field.label}: ${value || "לא תועד"}`)];
  const note = safeText(notes?.[field.id]);
  if (note) paragraphs.push(paragraph(`הערה — ${note}`));
  return paragraphs;
}

export async function buildTachiInclusionDocx(input: TachiDocxInput): Promise<Buffer> {
  return buildOrganizationPlanDocx({ ...input, documentType: "tachi_inclusion_plan" });
}

export async function buildOrganizationPlanDocx(input: TachiDocxInput): Promise<Buffer> {
  const schema = organizationPlanSchemas[input.documentType ?? "tachi_inclusion_plan"];
  const content = input.content;
  const paragraphs: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new ImageRun({
        type: "png",
        data: Buffer.from(ECO_STEPUP_LOGO_BASE64, "base64"),
        transformation: { width: 64, height: 64 },
        altText: { title: "StepUp", description: "StepUp logo", name: "StepUp" },
      })],
    }),
    paragraph("StepUp", true),
    paragraph(schema.title, true),
    paragraph(`תלמיד/ה: ${input.childName} · שנת לימודים: ${input.schoolYear} · תקופה: ${input.period}`),
    paragraph(`גרסה ${input.version} · ${input.status === "submitted" ? "הוגש לבדיקה" : "טיוטה"} · ${input.authorName}${input.professionLabel ? ` · ${input.professionLabel}` : ""} · עודכן: ${input.updatedAt}`),
  ];
  if (input.demoLabel) paragraphs.push(paragraph(`דוגמה בדיונית — ${safeText(input.demoLabel)}`, true));

  for (const section of schema.sections) {
    paragraphs.push(paragraph(section.section_title, true));
    if (isRepeatSection(section)) {
      const rows = content.repeatSections?.[section.section_id] ?? [];
      if (!rows.length) paragraphs.push(paragraph("לא נוספו יעדים בסעיף זה."));
      rows.forEach((row, index) => {
        paragraphs.push(paragraph(`יעד ${index + 1}`, true));
        for (const field of section.fields) {
          paragraphs.push(...fieldParagraph(field, row.values, row.fieldNotes));
        }
        const linked = (row.linkedGoalIds ?? [])
          .map((id) => input.overarchingGoalLabels[id])
          .filter(Boolean);
        if (linked.length) paragraphs.push(paragraph(`מטרות־על מקושרות: ${linked.join(" · ")}`));
      });
    } else {
      for (const field of section.fields) {
        paragraphs.push(...fieldParagraph(field, content.values, content.fieldNotes));
      }
    }
    const sectionNote = safeText(content.sectionNotes?.[section.section_id]);
    if (sectionNote) paragraphs.push(paragraph(`הערת סעיף: ${sectionNote}`));
  }

  paragraphs.push(paragraph("המסמך נוצר מתוך המידע שנשמר במערכת. אין בו חתימה דיגיטלית או קביעה אוטומטית של זכאות."));
  return Packer.toBuffer(new Document({
    creator: "StepUp",
    title: schema.title,
    styles: { default: { document: { run: { font: "Arial", size: 21, rightToLeft: true } } } },
    sections: [{ properties: {}, children: paragraphs }],
  }));
}
