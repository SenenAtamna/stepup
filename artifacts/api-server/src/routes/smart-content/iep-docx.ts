// Builds a Hebrew RTL Word (.docx) document for a תל"א (IEP) report and
// stores it once in the child's document storage. The stored file is linked
// back to the ai_reports row (content.docx) so it is created only once per
// plan version; later views just return a fresh signed URL to the same file.
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

import { isEmptyReturningError } from "../../lib/generation-jobs";
import { normalizeAutismWording, normalizeDiagnosisForDisplay } from "../../lib/diagnosis";
import { stripPrivateQuestionnaireMetadata } from "../../lib/clinical-domain-selection";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const BUCKET = "child-documents";
const IEP_DOCX_FORMAT_VERSION = 9;

async function insertChildFileRow(
  supabaseClient: any,
  row: Record<string, unknown>,
  storagePath: string,
): Promise<string | undefined> {
  const { error } = await supabaseClient.from("child_files").insert(row);
  if (error && !isEmptyReturningError(error.message)) {
    throw new Error(`child_files insert failed: ${error.message}`);
  }
  const { data: found } = await supabaseClient
    .from("child_files")
    .select("id")
    .eq("storage_path", storagePath)
    .maybeSingle();
  return found?.id;
}

// ── Storage client (privileged island) ────────────────────────────────────────
// The live Supabase project has NO storage.objects policies for authenticated
// users on the child-documents bucket (empirically verified: user-token uploads
// are rejected by RLS, and the bucket has never held a user upload). All
// DATABASE reads/writes here still go through the caller's RLS-scoped client —
// access to the report and child is proven BEFORE any storage operation runs.
// Only the two pure storage operations (upload, signed URL) use a lazily
// created service-role client, which is never exported and never touches
// PostgREST tables.
let storageClient: any = null;
async function getStorageClient(): Promise<any> {
  if (storageClient) return storageClient;
  const url = process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("storage credentials missing (SUPABASE_SERVICE_ROLE_KEY)");
  }
  const { createClient } = await import("@supabase/supabase-js");
  storageClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return storageClient;
}

// ── RTL helpers ───────────────────────────────────────────────────────────────
// Every paragraph is bidirectional (start side = right) and every run is
// marked rightToLeft so Word renders the Hebrew text correctly.

const run = (text: string, opts: { bold?: boolean; size?: number; color?: string } = {}) =>
  new TextRun({
    text,
    rightToLeft: true,
    bold: opts.bold,
    size: opts.size,
    color: opts.color,
  });

const para = (
  text: string,
  opts: {
    bold?: boolean;
    size?: number;
    color?: string;
    spacingAfter?: number;
    heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel];
  } = {},
) =>
  new Paragraph({
    bidirectional: true,
    heading: opts.heading,
    spacing: { after: opts.spacingAfter ?? 120 },
    children: [run(text, opts)],
  });

// Multi-line text (present_level often contains newlines) → one paragraph per line.
const multilineParas = (text: string): Paragraph[] =>
  String(text)
    .split(/\r?\n/)
    .map((line) =>
      new Paragraph({
        bidirectional: true,
        spacing: { after: 80 },
        children: [run(line || " ")],
      }),
    );

const sectionHeading = (text: string) =>
  new Paragraph({
    bidirectional: true,
    spacing: { before: 220, after: 120 },
    children: [run(text, { bold: true, size: 25, color: "0F766E" })],
  });

const subsectionHeading = (text: string) =>
  new Paragraph({
    bidirectional: true,
    spacing: { before: 220, after: 120 },
    children: [run(text, { bold: true, size: 25, color: "0F766E" })],
  });

const bulletList = (items: string[]): Paragraph[] =>
  items.map(
    (item) =>
      new Paragraph({
        bidirectional: true,
        bullet: { level: 0 },
        spacing: { after: 60 },
        children: [run(String(item))],
      }),
  );

const cellPara = (text: string, bold = false) =>
  new Paragraph({
    bidirectional: true,
    spacing: { after: 40 },
    children: [run(text, { bold, size: bold ? 18 : 17, color: "172B4D" })],
  });

const IEP_GOAL_CATEGORY_LABELS: Record<string, string> = {
  emotional_regulation: "ויסות רגשי",
  cognitive_executive: "תפקוד קוגניטיבי וניהולי",
  communication_language: "תקשורת ושפה",
  social_participation_play: "השתתפות חברתית ומשחק",
  sensory_processing: "עיבוד חושי",
  motor_function: "תפקוד מוטורי",
  adaptive_daily_living: "תפקודי יום-יום ועצמאות",
  learning_academic_participation: "למידה והשתתפות אקדמית",
  behavior_initiative_independence: "התנהגות, יוזמה ועצמאות",
  health_safety: "בריאות ובטיחות",
  motor_gross: "מוטוריקה גסה",
  motor_fine: "מוטוריקה עדינה",
  sensory: "עיבוד חושי",
  social: "חברתי",
};

function displayIepGoalCategory(value: unknown): string {
  const category = String(value ?? "");
  return IEP_GOAL_CATEGORY_LABELS[category] ?? category;
}

function formatIepSchoolYear(value: unknown, referenceDate?: string | null): string {
  const raw = value == null ? "" : String(value);
  const range = raw.match(/(\d{4})\s*[-–]\s*(\d{4})/);
  if (range) return `${range[1]}–${range[2]}`;
  const singleYear = raw.match(/\b(\d{4})\b/);
  if (singleYear) return `${singleYear[1]}–${Number(singleYear[1]) + 1}`;

  const date = referenceDate ? new Date(referenceDate) : new Date();
  const validDate = !Number.isNaN(date.getTime()) ? date : new Date();
  const startYear = validDate.getMonth() >= 7
    ? validDate.getFullYear()
    : validDate.getFullYear() - 1;
  return `${startYear}–${startYear + 1}`;
}

function iepTimelineFallback(schoolYear: unknown, referenceDate?: string | null): string {
  return `שנת לימודים ${formatIepSchoolYear(schoolYear, referenceDate)}`;
}

function normalizedNarrativeLine(value: string): string {
  return value
    .replace(/^#+\s*/, "")
    .replace(/^\d+[.)]\s*/, "")
    .replace(/^[\s*•\-–]+/, "")
    .replace(/[*_]/g, "")
    .replace(/[\s.,;:!?׳״"'“”()[\]]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("he");
}

const IEP_SECTION_HEADING = /^(רקע ותקציר|חוזקות(?:,|\s)|תפקוד נוכחי לפי תחומים|מטרות שנתיות|המלצות מקצועיות|המלצות להורים\/בית)\s*:?\s*(.*)$/;

function cleanIepNarrative(
  value: unknown,
  strengths: string[],
  section: "summary" | "present_level",
): string {
  const strengthLines = new Set(strengths.map(normalizedNarrativeLine).filter(Boolean));
  const lines = typeof value === "string" ? value.split(/\r?\n/) : [];
  const output: string[] = [];
  let droppingStrengthSection = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const headingText = trimmed
      .replace(/^#+\s*/, "")
      .replace(/^\d+[.)]\s*/, "")
      .replace(/^\*+|\*+$/g, "")
      .replace(/^_+|_+$/g, "")
    const heading = headingText.match(IEP_SECTION_HEADING);
    const headingName = heading?.[1] || "";
    const headingBody = heading?.[2] || "";

    if (section === "summary") {
      if (headingName === "רקע ותקציר") {
        if (headingBody.trim()) output.push(headingBody.trim());
        continue;
      }
      if (heading) break;
    } else {
      if (/^חוזקות(?:,|\s)/.test(headingName)) {
        droppingStrengthSection = true;
        continue;
      }
      if (droppingStrengthSection) {
        if (headingName === "תפקוד נוכחי לפי תחומים") {
          droppingStrengthSection = false;
          if (headingBody.trim()) output.push(headingBody.trim());
        }
        continue;
      }
      if (headingName === "תפקוד נוכחי לפי תחומים") {
        if (headingBody.trim()) output.push(headingBody.trim());
        continue;
      }
      if (heading) break;
    }

    if (strengthLines.has(normalizedNarrativeLine(trimmed))) continue;
    output.push(line);
  }

  return output.join("\n").trim();
}

function iepProfessionHeading(profession: string): { label: string; profession: string } {
  const trimmed = profession.trim();
  const key = trimmed.toLocaleLowerCase("he").replace(/[\s-]+/g, "_");
  if (key === "kindergarten_teacher" || /גננת|גנן/.test(trimmed)) {
    return { label: "תחום חינוכי", profession: "גננת" };
  }
  if (key === "class_teacher" || /מחנכ|מורה|חינוך/.test(trimmed)) {
    return {
      label: "תחום חינוכי",
      profession: key === "class_teacher" ? "מחנכת כיתה" : trimmed,
    };
  }
  return { label: "תחום טיפול", profession: trimmed };
}

function localizedProfession(value: unknown): string {
  const text = dossierText(value);
  const key = text.toLocaleLowerCase("en").replace(/[\s-]+/g, "_");
  const labels: Record<string, string> = {
    kindergarten_teacher: "גננת",
    class_teacher: "מחנכת כיתה",
    special_ed: "חינוך מיוחד",
    special_education: "חינוך מיוחד",
    speech_language_pathologist: "קלינאות תקשורת",
    speech_language_therapy: "קלינאות תקשורת",
    speech_therapy: "קלינאות תקשורת",
    occupational_therapist: "ריפוי בעיסוק",
    occupational_therapy: "ריפוי בעיסוק",
    physical_therapist: "פיזיותרפיה",
    physiotherapy: "פיזיותרפיה",
    emotional_therapist: "טיפול רגשי",
    emotional_therapy: "טיפול רגשי",
    behavior_analyst: "ניתוח התנהגות",
    behavior_analysis: "ניתוח התנהגות",
  };
  if (labels[key]) return labels[key];
  const cleaned = text.replace(/^custom:/, "").replace(/_/g, " ");
  return /^[a-z0-9\s-]+$/i.test(cleaned) ? "תחום מקצועי" : cleaned;
}

const headerCell = (text: string, widthPct: number) =>
  new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    shading: { fill: "EAF4F3" },
    margins: { top: 90, bottom: 90, left: 100, right: 100 },
    children: [cellPara(text, true)],
  });

const bodyCell = (text: string, widthPct: number) =>
  new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    margins: { top: 90, bottom: 90, left: 100, right: 100 },
    children: String(text).split(/\r?\n/).map((line) => cellPara(line)),
  });

// ── Document builder ─────────────────────────────────────────────────────────

interface IepDocMeta {
  childName: string;
  age?: string | number | null;
  diagnosis?: string | null;
  therapistProfession?: string | null;
  createdAt?: string | null;
}

export async function buildIepDocxBuffer(
  content: Record<string, any>,
  meta: IepDocMeta,
): Promise<Buffer> {
  const children: (Paragraph | Table)[] = [];
  const goals: any[] = Array.isArray(content.goals) ? content.goals : [];
  const agreedGoalRows = goals.map((goal: any) => {
    const normalized = typeof goal === "string" ? { description: goal } : goal || {};
    return [
      localizedProfession(normalized.category)
        || localizedProfession(normalized.profession)
        || localizedProfession(meta.therapistProfession)
        || "תחום מקצועי",
      dossierText(normalized.description ?? normalized.goal),
      dossierText(normalized.environmentLabel ?? normalized.environment ?? normalized.primaryEnvironment),
      goalIndicatorText(normalized),
    ];
  }).filter((row) => row[1]);

  const documentTitle = typeof content.document_title === "string" && content.document_title.trim()
    ? content.document_title.trim()
    : `תוכנית לימודים אישית (תל״א) — ${meta.childName}`;
  children.push(
    new Paragraph({
      bidirectional: true,
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        run(documentTitle, {
          bold: true,
          size: 30,
          color: "172B4D",
        }),
      ],
    }),
  );
  if (content.school_year) {
    children.push(
      new Paragraph({
        bidirectional: true,
        alignment: AlignmentType.CENTER,
        spacing: { after: 240 },
        children: [
          run(`שנת לימודים: ${content.school_year}`, {
            bold: true,
            size: 21,
            color: "65747B",
          }),
        ],
      }),
    );
  }
  children.push(
    sectionHeading("ריכוז המטרות המוסכמות לתוכנית"),
    dossierTable(
      ["תחום / מקצוע", "המטרה המוסכמת", "סביבת יישום", "מדד הצלחה"],
      agreedGoalRows.length
        ? agreedGoalRows
        : [["—", "עדיין לא נשמרו מטרות מאושרות לתוכנית.", "—", "—"]],
    ),
  );
  if (typeof content.simulation_note === "string" && content.simulation_note.trim()) {
    children.push(para(content.simulation_note.trim(), { bold: true, color: "475569" }));
  }

  // Child details
  children.push(sectionHeading("פרטי המטופל"));
  children.push(para(`שם: ${meta.childName}`));
  if (meta.age !== undefined && meta.age !== null && String(meta.age) !== "") {
    children.push(para(`גיל: ${meta.age}`));
  }
  const displayDiagnosis = normalizeDiagnosisForDisplay(meta.diagnosis);
  if (displayDiagnosis) children.push(para(`אבחנה: ${displayDiagnosis}`));
  if (meta.therapistProfession?.trim()) {
    const professionalField = iepProfessionHeading(meta.therapistProfession);
    children.push(para(`${professionalField.label}: ${professionalField.profession}`));
  }
  if (meta.createdAt) {
    const d = new Date(meta.createdAt);
    if (!Number.isNaN(d.getTime())) {
      children.push(para(`תאריך הפקה: ${d.toLocaleDateString("he-IL")}`));
    }
  }

  const strengthsAndSuccesses: string[] = Array.isArray(
    content.strengths_and_successes,
  )
    ? content.strengths_and_successes.filter(
        (item: unknown) => typeof item === "string" && item.trim(),
      )
    : [];
  const summary = cleanIepNarrative(content.summary, strengthsAndSuccesses, "summary");

  // Section 1: background & summary
  children.push(sectionHeading("רקע ותקציר"));
  children.push(...multilineParas(summary || "לא תועד רקע ותקציר."));
  children.push(sectionHeading("חוזקות, הצלחות ומשאבים תומכים"));
  if (strengthsAndSuccesses.length > 0) {
    children.push(...bulletList(strengthsAndSuccesses));
  } else {
    children.push(para("לא תועדו חוזקות או הצלחות."));
  }

  // Section 2: present level of functioning
  children.push(sectionHeading("תפקוד נוכחי לפי תחומים"));
  const presentLevel = cleanIepNarrative(content.present_level, strengthsAndSuccesses, "present_level");
  children.push(...multilineParas(presentLevel || "לא תועד תפקוד נוכחי לפי תחומים."));

  // Section 3: yearly goals — table (goal / category / indicators / strategies / timeline)
  const defaultGoalTimeline = iepTimelineFallback(content.school_year, meta.createdAt);
  children.push(sectionHeading("מטרות שנתיות"));
  if (goals.length > 0) {
    const rows: TableRow[] = [
      new TableRow({
        tableHeader: true,
        children: [
          headerCell("מס׳", 5),
          headerCell("מטרה", 35),
          headerCell("תחום", 12),
          headerCell("אינדיקטורים", 20),
          headerCell("אסטרטגיות", 20),
          headerCell("לוח זמנים", 8),
        ],
      }),
      ...goals.map((g: any, idx: number) => {
        const isString = typeof g === "string";
        const storedTimeline = !isString && typeof g?.timeline === "string"
          ? g.timeline.trim()
          : "";
        const timeline = storedTimeline && !/^לא צוין(?:\s|$)/.test(storedTimeline)
          ? storedTimeline
          : defaultGoalTimeline;
        const objectiveLines = !isString && Array.isArray(g?.objectives)
          ? g.objectives
            .filter((objective: unknown): objective is string => typeof objective === "string" && objective.trim().length > 0)
            .map((objective: string, objectiveIndex: number) => `יעד ${objectiveIndex + 1}: ${objective.trim()}`)
          : [];
        const goalDescription = [
          isString ? g : String(g?.description ?? ""),
          ...objectiveLines,
          !isString && typeof g?.environmentLabel === "string" && g.environmentLabel.trim()
            ? `סביבה: ${g.environmentLabel.trim()}`
            : "",
        ].filter(Boolean).join("\n");
        const indicatorText = !isString && typeof g?.indicators === "string"
          ? g.indicators.trim()
          : !isString && Array.isArray(g?.indicators)
            ? g.indicators.filter((item: unknown): item is string => typeof item === "string").join(", ")
            : "";
        const strategyText = [
          !isString && typeof g?.strategies === "string"
            ? g.strategies.trim()
            : !isString && Array.isArray(g?.strategies)
              ? g.strategies.filter((item: unknown): item is string => typeof item === "string").join(", ")
              : "",
          !isString && Array.isArray(g?.accommodations)
            ? g.accommodations.filter((item: unknown): item is string => typeof item === "string").join(", ")
            : "",
        ].filter(Boolean).join(", ");
        return new TableRow({
          children: [
            bodyCell(String(idx + 1), 5),
            bodyCell(goalDescription, 35),
            bodyCell(isString ? "" : displayIepGoalCategory(g?.category), 12),
            bodyCell(indicatorText, 20),
            bodyCell(strategyText, 20),
            bodyCell(timeline, 8),
          ],
        });
      }),
    ];
    children.push(
      new Table({
        visuallyRightToLeft: true,
        alignment: AlignmentType.LEFT,
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 5, color: "82959A" },
          bottom: { style: BorderStyle.SINGLE, size: 5, color: "82959A" },
          left: { style: BorderStyle.SINGLE, size: 5, color: "82959A" },
          right: { style: BorderStyle.SINGLE, size: 5, color: "82959A" },
          insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "82959A" },
          insideVertical: { style: BorderStyle.SINGLE, size: 4, color: "82959A" },
        },
        rows,
      }),
    );
  } else {
    children.push(para("טרם הוגדרו מטרות שנתיות."));
  }

  // Section 4: professional recommendations (the annual work plan for the team)
  const recommendations: string[] = Array.isArray(content.recommendations)
    ? content.recommendations
    : [];
  children.push(sectionHeading("המלצות מקצועיות"));
  if (recommendations.length > 0) {
    children.push(...bulletList(recommendations));
  } else {
    children.push(para("לא תועדו המלצות מקצועיות."));
  }

  // Section 5: recommendations for parents/home
  const parentRecommendations: string[] = Array.isArray(
    content.parent_recommendations,
  )
    ? content.parent_recommendations
    : [];
  children.push(sectionHeading("המלצות להורים/בית"));
  if (parentRecommendations.length > 0) {
    children.push(...bulletList(parentRecommendations));
  } else {
    children.push(para("לא תועדו המלצות נפרדות לבית."));
  }

  children.push(sectionHeading("חתימות"));
  children.push(dossierTable(["תפקיד", "שם", "חתימה", "תאריך"], [
    ["מטפל/ת אחראי/ת", "", "", ""],
    ["הורה / אפוטרופוס", "", "", ""],
    ["הורה / אפוטרופוס נוסף", "", "", ""],
  ]));

  // Footer note
  children.push(
    new Paragraph({
      bidirectional: true,
      alignment: AlignmentType.CENTER,
      spacing: { before: 400 },
      children: [
        run("הופק ע״י STEPUP", { size: 18, color: "65747B" }),
      ],
    }),
  );

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: "Arial", size: 21, rightToLeft: true },
        },
      },
    },
    sections: [{ properties: {}, children }],
  });

  return Packer.toBuffer(doc);
}

export interface ChildDossierDocxInput {
  child: Record<string, any>;
  reports: Array<Record<string, any>>;
  sessions: Array<Record<string, any>>;
  files: Array<Record<string, any>>;
  therapistProfession?: string;
}

const DOSSIER_STATUS_LABELS: Record<string, string> = {
  not_started: "טרם התחיל",
  in_progress: "בתהליך",
  achieved: "הושג",
};

function dossierText(value: unknown): string {
  if (typeof value === "string") {
    return normalizeAutismWording(stripPrivateQuestionnaireMetadata(value)).trim();
  }
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function goalIndicatorText(goal: Record<string, any>): string {
  const direct = goal.successIndicator
    ?? goal.success_indicator
    ?? goal.indicator
    ?? goal.evaluation
    ?? goal.measurable_objectives
    ?? goal.measurableObjectives
    ?? goal.indicators;
  if (Array.isArray(direct)) {
    const values = direct.map(dossierText).filter(Boolean);
    if (values.length) return values.join(" · ");
  } else if (dossierText(direct)) {
    return dossierText(direct);
  }
  if (!Array.isArray(goal.objectives)) return "";
  return goal.objectives.map((objective: unknown) => {
    const row = objective && typeof objective === "object" ? objective as Record<string, unknown> : {};
    return [dossierText(row.description ?? row.goal), dossierText(row.evaluation ?? row.successIndicator)]
      .filter(Boolean)
      .join(" — ");
  }).filter(Boolean).join(" · ");
}

function agreedGoalSummaryRows(
  reports: Array<Record<string, any>>,
  fallbackGoals: unknown[],
  defaultProfession?: string,
): string[][] {
  const rows: Array<{ profession: string; description: string; environment: string; indicator: string }> = [];
  for (const report of reports) {
    const content = report.content && typeof report.content === "object"
      ? report.content as Record<string, any>
      : {};
    if (Array.isArray(content.agreed_goals)) {
      for (const goal of content.agreed_goals) {
        const row = goal && typeof goal === "object" ? goal as Record<string, unknown> : {};
        const description = dossierText(row.description ?? row.goal);
        if (!description) continue;
        rows.push({
          profession: localizedProfession(row.profession ?? row.domain ?? defaultProfession) || "תחום מקצועי",
          description,
          environment: dossierText(row.environment ?? row.environmentLabel) || "לא צוינה סביבה",
          indicator: goalIndicatorText(row),
        });
      }
      continue;
    }
    if (report.type !== "iep" || !Array.isArray(content.goals)) continue;
    for (const goal of content.goals) {
      const row: Record<string, any> = typeof goal === "string"
        ? { description: goal }
        : goal && typeof goal === "object" ? goal as Record<string, any> : {};
      const description = dossierText(row.description ?? row.goal);
      if (!description) continue;
      rows.push({
        profession: localizedProfession(row.profession ?? row.category ?? defaultProfession) || "מטפל/ת",
        description,
        environment: dossierText(row.environmentLabel ?? row.environment ?? row.primaryEnvironment),
        indicator: goalIndicatorText(row),
      });
    }
  }
  if (rows.length === 0) {
    for (const goal of fallbackGoals) {
      const row: Record<string, any> = typeof goal === "string"
        ? { description: goal }
        : goal && typeof goal === "object" ? goal as Record<string, any> : {};
      const description = dossierText(row.description ?? row.goal);
      if (!description) continue;
      rows.push({
        profession: localizedProfession(row.profession ?? row.category ?? defaultProfession) || "מטפל/ת",
        description,
        environment: dossierText(row.environmentLabel ?? row.environment ?? row.primaryEnvironment),
        indicator: goalIndicatorText(row),
      });
    }
  }
  const seen = new Set<string>();
  return rows
    .filter((row) => {
      const key = [row.profession, row.description, row.environment, row.indicator]
        .map((value) => value.toLocaleLowerCase("he-IL").replace(/\s+/g, " ").trim())
        .join("|");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((row) => [row.profession, row.description, row.environment, row.indicator]);
}

function dossierGoalLabelsById(
  reports: Array<Record<string, any>>,
  fallbackGoals: unknown[],
  childId: string,
): Map<string, string> {
  const labels = new Map<string, string>();
  for (const report of reports) {
    const content = report.content && typeof report.content === "object"
      ? report.content as Record<string, any>
      : {};
    const agreedGoals = Array.isArray(content.agreed_goals) ? content.agreed_goals : [];
    for (const value of agreedGoals) {
      const goal = value && typeof value === "object" ? value as Record<string, unknown> : {};
      const description = dossierText(goal.description ?? goal.goal);
      if (description && goal.id) labels.set(String(goal.id), description);
    }
    if (report.type !== "iep" || !Array.isArray(content.goals)) continue;
    for (const [index, value] of content.goals.entries()) {
      const goal = typeof value === "string"
        ? { description: value }
        : value && typeof value === "object" ? value as Record<string, unknown> : {};
      const description = dossierText(goal.description ?? goal.goal);
      if (!description) continue;
      const id = dossierText(goal.id) || `iep-${report.id || "plan"}-${index}`;
      labels.set(id, description);
    }
  }
  fallbackGoals.forEach((value, index) => {
    const goal = typeof value === "string"
      ? { description: value }
      : value && typeof value === "object" ? value as Record<string, unknown> : {};
    const description = dossierText(goal.description ?? goal.goal);
    if (description) labels.set(dossierText(goal.id) || `child-${childId}-${index}`, description);
  });
  return labels;
}

function dossierSessionObservations(value: unknown, goalLabels: ReadonlyMap<string, string>): string {
  const statusLabels: Record<string, string> = {
    not_started: "טרם החל",
    in_progress: "בתהליך",
    achieved: "הושגה",
  };
  const output: string[] = [];
  const workedGoals: string[] = [];
  for (const line of dossierText(value).split("\n")) {
    if (line.startsWith("**מטרות שנעבדו:**")) {
      workedGoals.push(...line.slice("**מטרות שנעבדו:**".length)
        .split(";")
        .map((id) => goalLabels.get(id.trim()))
        .filter((label): label is string => Boolean(label)));
      continue;
    }
    if (line.startsWith("**מטרות מוסכמות:**")) {
      workedGoals.push(...line.slice("**מטרות מוסכמות:**".length).split(" · ").map((label) => label.trim()).filter(Boolean));
      continue;
    }
    if (line.startsWith("**התקדמות מטרות:**")) {
      const updates = line.slice("**התקדמות מטרות:**".length)
        .split(";")
        .flatMap((entry) => {
          const [id, status] = entry.trim().split("=");
          const description = goalLabels.get(id?.trim() || "");
          const label = statusLabels[status || ""];
          return description && label ? [`${description}: ${label}`] : [];
        });
      if (updates.length) output.push(`התקדמות מטרות: ${updates.join(" · ")}`);
      continue;
    }
    output.push(line);
  }
  const uniqueWorkedGoals = [...new Set(workedGoals)];
  if (uniqueWorkedGoals.length) output.push(`מטרות שתורגלו: ${uniqueWorkedGoals.join(" · ")}`);
  return output.join("\n").trim();
}

function dossierDate(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("he-IL");
}

function dossierTable(headers: string[], rows: string[][]): Table {
  const widths = headers.map(() => Math.floor(100 / headers.length));
  return new Table({
    visuallyRightToLeft: true,
    alignment: AlignmentType.LEFT,
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 5, color: "82959A" },
      bottom: { style: BorderStyle.SINGLE, size: 5, color: "82959A" },
      left: { style: BorderStyle.SINGLE, size: 5, color: "82959A" },
      right: { style: BorderStyle.SINGLE, size: 5, color: "82959A" },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "82959A" },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: "82959A" },
    },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((header, index) => headerCell(header, widths[index])),
      }),
      ...rows.map((row) => new TableRow({
        children: row.map((value, index) => bodyCell(value || "לא תועד", widths[index])),
      })),
    ],
  });
}

/** Builds a child dossier from records already scoped by its private or organization route. */
export async function buildChildDossierDocx(input: ChildDossierDocxInput): Promise<Buffer> {
  const child = input.child;
  const goals = Array.isArray(child.yearly_goals) ? child.yearly_goals : [];
  const reports = [...input.reports].sort((left, right) =>
    String(left.created_at || "").localeCompare(String(right.created_at || "")));
  const sessions = [...input.sessions].sort((left, right) =>
    String(left.date || "").localeCompare(String(right.date || "")));
  const files = [...input.files].sort((left, right) =>
    String(left.created_at || "").localeCompare(String(right.created_at || "")));
  const agreedGoals = agreedGoalSummaryRows(reports, goals, input.therapistProfession);
  const goalLabelsById = dossierGoalLabelsById(reports, goals, String(child.id || ""));
  const children: Array<Paragraph | Table> = [
    new Paragraph({
      bidirectional: true,
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [run(`תיק מטופל/ת — ${dossierText(child.name)}`, {
        bold: true, size: 32, color: "172B4D",
      })],
    }),
    para(`תאריך הפקה: ${new Date().toLocaleDateString("he-IL")}`, { color: "65747B" }),
    ...(typeof child.simulation_note === "string" && child.simulation_note.trim()
      ? [para(child.simulation_note.trim(), { bold: true, color: "475569" })]
      : []),
    sectionHeading("ריכוז המטרות המוסכמות לתוכנית"),
    dossierTable(
      ["תחום / מקצוע", "המטרה המוסכמת", "סביבת יישום", "מדד הצלחה"],
      agreedGoals.length
        ? agreedGoals
        : [["—", "עדיין לא נשמרו מטרות מאושרות לתוכנית.", "—", "—"]],
    ),
    sectionHeading("פרטי המטופל/ת"),
    dossierTable(["פרט", "מידע"], [
      ["שם", dossierText(child.name)],
      ["גיל", child.age == null ? "" : String(child.age)],
      ["מין", dossierText(child.gender)],
      ["אבחנה", normalizeDiagnosisForDisplay(child.diagnosis) || "לא תועדה"],
      ["רקע", dossierText(child.background)],
      ["תצפית ראשונית", dossierText(child.initial_observation)],
      ["חוזקות", dossierText(child.strengths)],
      ["התאמות ותמיכות", dossierText(child.adaptations)],
      ["תיעוד שיחת הורים", [
        dossierDate(child.parent_conversation_date),
        dossierText(child.parent_conversation_notes),
      ].filter(Boolean).join(" · ")],
    ]),
    sectionHeading("פרופיל תפקודי"),
    dossierTable(["תחום", "סטטוס", "תיאור ותצפיות"], [
      ["עיבוד חושי", dossierText(child.sensory_status), dossierText(child.sensory_notes)],
      ["מוטוריקה גסה", dossierText(child.motor_gross_status), dossierText(child.motor_gross_notes)],
      ["מוטוריקה עדינה", dossierText(child.motor_fine_status), dossierText(child.motor_fine_notes)],
      ["חברתי", dossierText(child.social_status), dossierText(child.social_notes)],
      ["קוגניטיבי", dossierText(child.cognitive_status), dossierText(child.cognitive_notes)],
      ["תפקודי יום־יום", dossierText(child.adl_status), dossierText(child.adl_notes)],
    ]),
    sectionHeading("מטרות שנתיות"),
    goals.length
      ? dossierTable(["מס׳", "מטרה", "תחום", "סטטוס"], goals.map((goal: any, index: number) => [
        String(index + 1),
        dossierText(typeof goal === "string" ? goal : goal?.description),
        goal?.category ? displayIepGoalCategory(goal.category) : "",
        DOSSIER_STATUS_LABELS[String(goal?.status || "")] || dossierText(goal?.status),
      ]))
      : para("לא תועדו מטרות שנתיות."),
    sectionHeading("תוכניות וסיכומים מקצועיים"),
  ];

  if (!reports.length) children.push(para("לא תועדו תוכניות או סיכומים מקצועיים."));
  for (const report of reports) {
    const content = normalizeAutismWording(
      report.content && typeof report.content === "object" ? report.content : {},
    ) as Record<string, any>;
    children.push(subsectionHeading([
      dossierText(report.title) || dossierReportType(report.type),
      dossierText(content.school_year),
      dossierDate(report.created_at),
    ].filter(Boolean).join(" · ")));
    const dossierSections = Array.isArray(content.dossier_sections)
      ? content.dossier_sections
      : [];
    if (dossierSections.length) {
      for (const section of dossierSections) {
        const title = dossierText(section?.title);
        const rows = Array.isArray(section?.rows)
          ? section.rows.flatMap((row: any) => {
              const label = dossierText(row?.label);
              const value = dossierText(row?.value);
              return label && value ? [[label, value]] : [];
            })
          : [];
        if (!rows.length) continue;
        if (title) children.push(para(title, { bold: true, color: "0F766E" }));
        children.push(dossierTable(["פרט", "מידע"], rows));
      }
      continue;
    }
    for (const [label, value] of [
      ["רקע ותקציר", content.summary],
      ["תפקוד נוכחי וממצאים", content.present_level],
      ["חוזקות והצלחות", Array.isArray(content.strengths_and_successes) ? content.strengths_and_successes.join("\n") : ""],
      ["המלצות מקצועיות", Array.isArray(content.recommendations) ? content.recommendations.join("\n") : ""],
      ["המלצות לבית", Array.isArray(content.parent_recommendations) ? content.parent_recommendations.join("\n") : ""],
    ]) {
      const text = dossierText(value);
      if (text) {
        children.push(para(label, { bold: true, color: "0F766E" }));
        children.push(...multilineParas(text));
      }
    }
    if (Array.isArray(content.goals) && content.goals.length) {
      children.push(para("מטרות שנכללו במסמך", { bold: true, color: "0F766E" }));
      children.push(dossierTable(["מס׳", "מטרה", "תחום", "מדדים", "אסטרטגיות"], content.goals.map((goal: any, index: number) => [
        String(index + 1),
        dossierText(typeof goal === "string" ? goal : goal?.description),
        goal?.category ? displayIepGoalCategory(goal.category) : "",
        Array.isArray(goal?.indicators) ? goal.indicators.map(dossierText).filter(Boolean).join(" · ") : "",
        Array.isArray(goal?.strategies) ? goal.strategies.map(dossierText).filter(Boolean).join(" · ") : "",
      ])));
    }
  }

  children.push(sectionHeading("תיעוד מפגשים"));
  if (!sessions.length) {
    children.push(para("לא תועדו מפגשים."));
  } else {
    children.push(dossierTable(["תאריך", "דף עבודה", "תצפיות ותיעוד"], sessions.map((session) => [
      dossierDate(session.date),
      dossierText(session.worksheet_name),
      dossierSessionObservations(session.observations, goalLabelsById),
    ])));
  }

  children.push(sectionHeading("מסמכים שהועלו לתיק"));
  if (!files.length) {
    children.push(para("לא הועלו מסמכים."));
  } else {
    for (const file of files) {
      children.push(subsectionHeading([
        dossierText(file.file_name) || "מסמך ללא שם",
        dossierDate(file.created_at),
      ].filter(Boolean).join(" · ")));
      const extractedText = dossierText(file.extracted_text);
      children.push(...multilineParas(extractedText || "לא נשמר טקסט שניתן להציג ממסמך זה."));
    }
  }

  children.push(new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.CENTER,
    spacing: { before: 400 },
    children: [run("הופק ע״י STEPUP", {
      size: 18, color: "65747B",
    })],
  }));

  return Packer.toBuffer(new Document({
    styles: { default: { document: { run: { font: "Arial", size: 21, rightToLeft: true } } } },
    sections: [{ properties: {}, children }],
  }));
}

function dossierReportType(type: unknown): string {
  const labels: Record<string, string> = {
    iep: "תוכנית לימודים אישית",
    iep_archive: "תוכנית לימודים אישית קודמת",
    progress: "סיכום התקדמות",
    summary: "סיכום טיפול",
    alert: "עדכון",
  };
  return labels[String(type || "")] || "מסמך מקצועי";
}

// ── Create-once & store ──────────────────────────────────────────────────────

export interface IepDocxLink {
  storage_path: string;
  file_name: string;
  file_id?: string;
  format_version?: number;
}

/**
 * Ensures a stored .docx exists for the given IEP report. Uses the caller's
 * RLS-scoped Supabase client for every read/write, so only therapists allowed
 * to see the child can create or fetch the document.
 *
 * Returns the docx link info ({ storage_path, file_name }) or throws.
 */
export async function ensureIepDocx(
  supabaseClient: any,
  report: {
    id: string;
    child_id: string;
    content: Record<string, any>;
    created_at?: string | null;
    therapist_profession?: string | null;
  },
  child: {
    id: string;
    name: string;
    age?: string | number | null;
    birth_date?: string | null;
    diagnosis?: string | null;
  },
): Promise<IepDocxLink> {
  const content = (report.content || {}) as Record<string, any>;
  const existing = content.docx as IepDocxLink | undefined;

  // Rebuild old cached documents once when their visual format changes.
  if (
    existing?.storage_path &&
    existing.format_version === IEP_DOCX_FORMAT_VERSION
  ) {
    const { data: fileRow } = await supabaseClient
      .from("child_files")
      .select("id")
      .eq("storage_path", existing.storage_path)
      .maybeSingle();
    if (fileRow) {
      return { ...existing, file_id: fileRow.id };
    }
    // File record was deleted (e.g. by the therapist) — fall through and recreate.
  }

  // Compute display name and age
  const schoolYear = content.school_year ? String(content.school_year) : "";
  const yearSuffix = schoolYear ? ` ${schoolYear}` : "";
  const fileName = `תל״א - ${child.name}${yearSuffix}.docx`;

  let age: string | null = child.age == null ? null : String(child.age);
  if (child.birth_date) {
    const birth = new Date(child.birth_date);
    if (!Number.isNaN(birth.getTime())) {
      const diff = Date.now() - birth.getTime();
      const years = Math.floor(diff / (365.25 * 24 * 3600 * 1000));
      if (years >= 0 && years < 120) age = String(years);
    }
  }

  const buffer = await buildIepDocxBuffer(content, {
    childName: child.name,
    age,
    diagnosis: child.diagnosis ?? null,
    therapistProfession: report.therapist_profession ?? null,
    createdAt: report.created_at ?? null,
  });

  // ASCII-safe storage path, unique per report (per plan version).
  const storagePath = `${report.child_id}/iep_${report.id}.docx`;

  // Storage-only privileged step — DB access was already RLS-verified above.
  const storage = await getStorageClient();
  const { error: uploadError } = await storage.storage
    .from(BUCKET)
    .upload(storagePath, buffer, { contentType: DOCX_MIME, upsert: true });
  if (uploadError) {
    throw new Error(`docx upload failed: ${uploadError.message}`);
  }

  const {
    data: { publicUrl },
  } = storage.storage.from(BUCKET).getPublicUrl(storagePath);

  // Register in the child's documents list (idempotent per storage_path).
  let fileId: string | undefined;
  const { data: existingRow } = await supabaseClient
    .from("child_files")
    .select("id")
    .eq("storage_path", storagePath)
    .maybeSingle();
  if (existingRow) {
    fileId = existingRow.id;
    const { error: fileUpdateError } = await supabaseClient
      .from("child_files")
      .update({ file_name: fileName })
      .eq("id", existingRow.id);
    if (fileUpdateError) {
      throw new Error(`child_files update failed: ${fileUpdateError.message}`);
    }
  } else {
    fileId = await insertChildFileRow(
      supabaseClient,
      {
        child_id: report.child_id,
        file_name: fileName,
        file_url: publicUrl,
        file_type: DOCX_MIME,
        storage_path: storagePath,
        extracted_text: null,
      },
      storagePath,
    );
  }

  const link: IepDocxLink = {
    storage_path: storagePath,
    file_name: fileName,
    file_id: fileId,
    format_version: IEP_DOCX_FORMAT_VERSION,
  };

  // Link the document to the plan version so it is never re-created.
  const { error: updateError } = await supabaseClient
    .from("ai_reports")
    .update({
      content: {
        ...content,
        docx: {
          storage_path: storagePath,
          file_name: fileName,
          format_version: IEP_DOCX_FORMAT_VERSION,
        },
      },
    })
    .eq("id", report.id);
  if (updateError) {
    // Non-fatal: the file exists and is listed; next view may retry the link.
    console.error(
      `[iep-docx] Failed to link docx to report ${report.id}: ${updateError.message}`,
    );
  }

  return link;
}

/**
 * Creates a short-lived signed download URL for ANY object in the
 * child-documents bucket.
 *
 * Callers MUST have already verified access via the user's RLS-scoped
 * client (e.g. by fetching the child_files / ai_reports row with the
 * forwarded user token) — the bucket has no user-level storage policies,
 * so signing uses the storage-only service client.
 */
export async function signChildDocumentUrl(
  storagePath: string,
  expiresInSeconds = 300,
): Promise<string> {
  const storage = await getStorageClient();
  const { data, error } = await storage.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds, {
      download: true,
    });
  if (error || !data?.signedUrl) {
    throw new Error(`signed url failed: ${error?.message || "unknown"}`);
  }
  return data.signedUrl;
}

/**
 * Creates a short-lived signed URL for a stored IEP docx.
 *
 * Callers MUST have already verified access to the report via the user's
 * RLS-scoped client — the bucket has no user-level storage policies, so
 * signing uses the storage-only service client.
 */
export async function signIepDocxUrl(
  _supabaseClient: any,
  storagePath: string,
  expiresInSeconds = 300,
): Promise<string> {
  return signChildDocumentUrl(storagePath, expiresInSeconds);
}

const STATUS_HE: Record<string, string> = {
  not_started: "טרם התחיל",
  in_progress: "בתהליך",
  achieved: "הושגה",
  progressing: "מתקדם",
  stagnant: "ללא שינוי משמעותי",
  not_addressed: "עדיין לא טופלה",
  good: "במגמת שיפור",
  moderate: "התקדמות מתונה",
  concerning: "דורש תשומת לב",
};

function hebrewStatus(value?: string | null): string {
  if (!value) return "";
  const mapped = STATUS_HE[String(value).trim().toLowerCase().replace(/\s+/g, "_")];
  if (mapped) return mapped;
  if (/^[a-z0-9_+\-./ ()]+$/i.test(String(value).trim())) return "";
  return String(value).trim();
}

export function buildProgressDocxBuffer(
  content: Record<string, any>,
  meta: {
    childName: string;
    therapistProfession?: string | null;
    createdAt?: string | null;
  },
): Promise<Buffer> {
  const isParent = content.kind === "parent_snapshot";
  const title = isParent
    ? `עדכון להורים - ${meta.childName}`
    : `סיכום טיפול - ${meta.childName}`;
  const children: (Paragraph | Table)[] = [
    new Paragraph({
      bidirectional: true,
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [run(title, { bold: true, size: 36, color: "1E3A8A" })],
    }),
  ];
  if (meta.therapistProfession) {
    children.push(para(`תחום טיפול: ${meta.therapistProfession}`));
  }
  if (meta.createdAt) {
    const d = new Date(meta.createdAt);
    if (!Number.isNaN(d.getTime())) {
      children.push(para(`תאריך הפקה: ${d.toLocaleDateString("he-IL")}`));
    }
  }

  const overall = hebrewStatus(content.overall_status);
  if (overall && !isParent) {
    children.push(sectionHeading("מצב כללי"));
    children.push(para(overall, { bold: true }));
  }

  const strengths: string[] = Array.isArray(content.strengths_and_successes)
    ? content.strengths_and_successes.filter(
        (item: unknown) => typeof item === "string" && item.trim(),
      )
    : [];
  if (strengths.length > 0) {
    children.push(subsectionHeading(isParent ? "נקודות אור" : "חוזקות והצלחות"));
    children.push(...bulletList(strengths));
  }

  if (content.summary) {
    children.push(sectionHeading(isParent ? "מה קרה בטיפול" : "תקציר"));
    children.push(...multilineParas(String(content.summary)));
  }

  const analysis = Array.isArray(content.goal_analysis) ? content.goal_analysis : [];
  if (analysis.length > 0 && !isParent) {
    children.push(sectionHeading("התקדמות במטרות"));
    for (const ga of analysis) {
      const status = hebrewStatus(ga?.status);
      const heading = status
        ? `${ga?.goal_description || "מטרה"} (${status})`
        : String(ga?.goal_description || "מטרה");
      children.push(para(heading, { bold: true }));
      if (ga?.evidence) children.push(...multilineParas(String(ga.evidence)));
      if (ga?.recommendation) children.push(para(`המלצה: ${ga.recommendation}`));
    }
  }

  const trends: string[] = Array.isArray(content.trends)
    ? content.trends.filter((t: unknown) => typeof t === "string" && t.trim())
    : [];
  if (trends.length > 0 && !isParent) {
    children.push(sectionHeading("מגמות"));
    children.push(...bulletList(trends));
  }

  if (content.sections && typeof content.sections === "object") {
    for (const [name, paragraph] of Object.entries(content.sections)) {
      if (!paragraph) continue;
      children.push(sectionHeading(String(name)));
      children.push(...multilineParas(String(paragraph)));
    }
  }

  const recommendations: string[] = Array.isArray(content.recommendations)
    ? content.recommendations.filter((r: unknown) => typeof r === "string" && r.trim())
    : [];
  if (recommendations.length > 0 && !isParent) {
    children.push(sectionHeading("המלצות להמשך"));
    children.push(...bulletList(recommendations));
  }

  if (content.homeTip) {
    children.push(sectionHeading("טיפ קטן לבית"));
    children.push(...multilineParas(String(content.homeTip)));
  }

  children.push(
    new Paragraph({
      bidirectional: true,
      alignment: AlignmentType.CENTER,
      spacing: { before: 400 },
      children: [
        run("הופק ע״י STEPUP", {
          size: 18,
          color: "94A3B8",
        }),
      ],
    }),
  );

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: "Arial", size: 22, rightToLeft: true },
        },
      },
    },
    sections: [{ properties: {}, children }],
  });
  return Packer.toBuffer(doc);
}

async function storeReportDocx(
  supabaseClient: any,
  report: {
    id: string;
    child_id: string;
    content: Record<string, any>;
  },
  buffer: Buffer,
  fileName: string,
  storagePath: string,
): Promise<IepDocxLink> {
  const content = (report.content || {}) as Record<string, any>;
  const storage = await getStorageClient();
  const { error: uploadError } = await storage.storage
    .from(BUCKET)
    .upload(storagePath, buffer, { contentType: DOCX_MIME, upsert: true });
  if (uploadError) {
    throw new Error(`docx upload failed: ${uploadError.message}`);
  }
  const {
    data: { publicUrl },
  } = storage.storage.from(BUCKET).getPublicUrl(storagePath);

  let fileId: string | undefined;
  const { data: existingRow } = await supabaseClient
    .from("child_files")
    .select("id")
    .eq("storage_path", storagePath)
    .maybeSingle();
  if (existingRow) {
    fileId = existingRow.id;
  } else {
    fileId = await insertChildFileRow(
      supabaseClient,
      {
        child_id: report.child_id,
        file_name: fileName,
        file_url: publicUrl,
        file_type: DOCX_MIME,
        storage_path: storagePath,
        extracted_text: null,
      },
      storagePath,
    );
  }

  const link: IepDocxLink = {
    storage_path: storagePath,
    file_name: fileName,
    file_id: fileId,
  };
  const { error: updateError } = await supabaseClient
    .from("ai_reports")
    .update({ content: { ...content, docx: { storage_path: storagePath, file_name: fileName } } })
    .eq("id", report.id);
  if (updateError) {
    console.error(
      `[report-docx] Failed to link docx to report ${report.id}: ${updateError.message}`,
    );
  }
  return link;
}

/**
 * Ensures a stored .docx exists for a treatment summary or parent update.
 */
export async function ensureReportDocx(
  supabaseClient: any,
  report: {
    id: string;
    child_id: string;
    type?: string;
    content: Record<string, any>;
    created_at?: string | null;
    therapist_profession?: string | null;
  },
  child: { id: string; name: string; birth_date?: string | null; diagnosis?: string | null },
): Promise<IepDocxLink> {
  const content = (report.content || {}) as Record<string, any>;
  const existing = content.docx as IepDocxLink | undefined;
  if (existing?.storage_path) {
    const { data: fileRow } = await supabaseClient
      .from("child_files")
      .select("id")
      .eq("storage_path", existing.storage_path)
      .maybeSingle();
    if (fileRow) {
      return { ...existing, file_id: fileRow.id };
    }
  }

  const isParent = content.kind === "parent_snapshot";
  const fileName = isParent
    ? `עדכון להורים - ${child.name}.docx`
    : `סיכום טיפול - ${child.name}.docx`;
  const storagePath = `${report.child_id}/report_${report.id}.docx`;
  const buffer = await buildProgressDocxBuffer(content, {
    childName: child.name,
    therapistProfession: report.therapist_profession ?? null,
    createdAt: report.created_at ?? null,
  });
  return storeReportDocx(supabaseClient, report, buffer, fileName, storagePath);
}
