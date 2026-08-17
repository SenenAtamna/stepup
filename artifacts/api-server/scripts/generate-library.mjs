// Generates the smart-content document library modules from the uploaded
// official md/ document collection (Israeli special-education templates).
//
// Usage:  node scripts/generate-library.mjs      (run from artifacts/api-server)
//
// Reads the curated source files listed in MANIFEST, strips the conversion
// boilerplate header (the "> **Original Source File:** ..." blockquote up to
// the first "---" separator), escapes the content for TS template literals,
// and writes one generated .ts module per document into
// src/routes/smart-content/library/generated/.
//
// To add a future document (e.g. an OT report template): drop the .md file
// under md/, add a MANIFEST entry, re-run this script, and (for report
// templates) map the profession in library/index.ts.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");
const mdRoot = join(repoRoot, "md");
const outDir = resolve(here, "../src/routes/smart-content/library/generated");

const MANIFEST = [
  // General תל"א guidance
  { src: "general_guidelines/iep_goal_drafting_guidelines.md", out: "goal-drafting-guidelines.ts", exportName: "GOAL_DRAFTING_GUIDELINES" },
  { src: "general_guidelines/iep_principles_presentation.md", out: "iep-principles.ts", exportName: "IEP_PRINCIPLES" },
  { src: "general_guidelines/feedback_and_improvement_points.md", out: "improvement-feedback.ts", exportName: "IMPROVEMENT_FEEDBACK_17_08" },
  { src: "general_guidelines/comprehensive_goals_objectives_bank_v2.md", out: "comprehensive-goals-bank.ts", exportName: "COMPREHENSIVE_GOALS_BANK_V2" },
  // Class-teacher תל"א formats + goals bank
  { src: "class_teacher/iep/iep_format_a.md", out: "iep-format-a.ts", exportName: "IEP_FORMAT_A" },
  { src: "class_teacher/iep/iep_format_b.md", out: "iep-format-b.ts", exportName: "IEP_FORMAT_B" },
  { src: "class_teacher/iep/goals_and_objectives_bank.md", out: "goals-bank.ts", exportName: "GOALS_AND_OBJECTIVES_BANK" },
  // Profession-specific summary-report templates
  { src: "speech_language_pathologist/speech_therapy_summary_report.md", out: "report-slp.ts", exportName: "REPORT_TEMPLATE_SLP" },
  { src: "emotional_therapist/emotional_therapy_summary_report.md", out: "report-emotional.ts", exportName: "REPORT_TEMPLATE_EMOTIONAL" },
  { src: "behavior_analyst/behavior_analyst_summary_report.md", out: "report-behavior-analyst.ts", exportName: "REPORT_TEMPLATE_BEHAVIOR_ANALYST" },
  { src: "class_teacher/integrative_functional_report.md", out: "report-class-teacher.ts", exportName: "REPORT_TEMPLATE_CLASS_TEACHER" },
  { src: "physical_therapist/physiotherapy_summary_report.md", out: "report-physio.ts", exportName: "REPORT_TEMPLATE_PHYSIO" },
];

/** Strips the conversion boilerplate: the blockquote header lines
 *  ("> **Original Source File:** ...") and the first "---" separator. */
function stripBoilerplate(md) {
  const lines = md.split(/\r?\n/);
  const cleaned = [];
  let separatorSeen = false;
  for (const line of lines) {
    if (line.trimStart().startsWith("> **Original")) continue;
    if (line.trimStart().startsWith("> **Markdown File Path")) continue;
    if (!separatorSeen && line.trim() === "---") {
      separatorSeen = true;
      continue;
    }
    cleaned.push(line);
  }
  return cleaned.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const escapeForTemplate = (s) =>
  s.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");

mkdirSync(outDir, { recursive: true });
for (const { src, out, exportName } of MANIFEST) {
  const raw = readFileSync(join(mdRoot, src), "utf8");
  const content = stripBoilerplate(raw);
  const ts = `// AUTO-GENERATED from md/${src} by scripts/generate-library.mjs — DO NOT EDIT.\n// Re-run: node scripts/generate-library.mjs (from artifacts/api-server)\n\nexport const ${exportName} = \`${escapeForTemplate(content)}\`;\n`;
  writeFileSync(join(outDir, out), ts);
  console.log(`wrote ${out} (${content.length} chars) from md/${src}`);
}
console.log("library generation complete");
