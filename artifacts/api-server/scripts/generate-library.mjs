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
// Questionnaires are emitted to both API and web; session-note templates
// are emitted to the API. Helper pages get general guidelines plus the
// current IEP questions (Hebrew-only view of each profession questionnaire).
// Pass --check to validate sources and generated-file drift without writing files.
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
const webOutDir = join(repoRoot, "artifacts/stepup/src/generated");
const checkOnly = process.argv.includes("--check");
const CLINICAL_DECISION_ENGINE_SOURCE =
  "attached_assets/Pasted--system-architecture-AI-Clinical-Decision-Engine-School_1788079749824.txt";
const ADOLESCENT_CLINICAL_DECISION_ENGINE_SOURCE =
  "attached_assets/Pasted--profession-label-clinical-domains-domain-id-a-17898145_1789814507385.txt";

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

const QUESTIONNAIRE_SOURCES = [
  { src: "occupational_therapist/intake_questionnaire.md", professionKey: "occupational_therapist" },
  { src: "speech_language_pathologist/intake_questionnaire.md", professionKey: "speech_language_pathologist" },
  { src: "class_teacher/intake_questionnaire.md", professionKey: "class_teacher" },
  { src: "behavior_analyst/intake_questionnaire.md", professionKey: "behavior_analyst" },
  { src: "emotional_therapist/intake_questionnaire.md", professionKey: "emotional_therapist" },
  { src: "physical_therapist/intake_questionnaire.md", professionKey: "physical_therapist" },
  { src: "general_guidelines/generic_developmental_intake_questionnaire.md", professionKey: "generic" },
];

const SESSION_NOTE_SOURCES = [
  { src: "occupational_therapist/session_note_template.md", professionKey: "occupational_therapist" },
  { src: "speech_language_pathologist/session_note_template.md", professionKey: "speech_language_pathologist" },
  { src: "class_teacher/session_note_template.md", professionKey: "class_teacher" },
  { src: "behavior_analyst/session_note_template.md", professionKey: "behavior_analyst" },
  { src: "emotional_therapist/session_note_template.md", professionKey: "emotional_therapist" },
  { src: "physical_therapist/session_note_template.md", professionKey: "physical_therapist" },
  { src: "general_guidelines/generic_session_note_template.md", professionKey: "generic" },
];

const HELPER_DOCS = [
  {
    src: "general_guidelines/iep_principles_presentation.md",
    id: "iep_principles",
    title: 'עקרונות לכתיבת תל"א',
    category: "הנחיות תל״א",
  },
  {
    src: "general_guidelines/iep_goal_drafting_guidelines.md",
    id: "iep_goal_drafting",
    title: 'ניסוח מטרות לתל"א',
    category: "הנחיות תל״א",
  },
  {
    src: "class_teacher/iep/iep_format_a.md",
    id: "iep_format_a",
    title: 'שאלות ומבנה תל"א — פורמט א׳',
    category: "שאלות תל״א",
  },
  {
    src: "class_teacher/iep/iep_format_b.md",
    id: "iep_format_b",
    title: 'שאלות ומבנה תל"א — פורמט ב׳',
    category: "שאלות תל״א",
  },
  {
    src: "general_guidelines/feedback_and_improvement_points.md",
    id: "writing_guidelines",
    title: "הנחיות כתיבה כלליות",
    category: "הנחיות כלליות",
  },
];

const REQUIRED_SESSION_NOTE_HEADINGS = [
  "## מטרת התבנית",
  "## מוקדים מקצועיים",
  "## סדר הכתיבה",
  "## גבולות ראייתיים",
];

const REQUIRED_CATEGORY_IDS = [
  "emotional_regulation",
  "cognitive_executive",
  "communication_language",
  "social_participation_play",
  "sensory_processing",
  "motor_function",
  "adaptive_daily_living",
  "learning_academic_participation",
  "behavior_independence",
  "health_safety",
];

const REQUIRED_CLINICAL_PROFESSIONS = [
  "occupational_therapist",
  "speech_language_pathologist",
  "physical_therapist",
  "emotional_therapist",
  "behavior_analyst",
  "class_teacher",
];

const STORAGE_KEYS = new Set([
  "sensory",
  "motor_gross",
  "motor_fine",
  "social",
  "cognitive",
  "adl",
]);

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

function writeGenerated(path, content) {
  if (checkOnly) {
    let existing = "";
    try {
      existing = readFileSync(path, "utf8");
    } catch {
      throw new Error(`Missing generated file: ${path}`);
    }
    if (existing !== content) {
      throw new Error(`Generated file is stale: ${path}`);
    }
    return;
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function parseMetadata(markdown, label) {
  const professionKey = markdown.match(/^> \*\*Profession Key:\*\* `([^`]+)`\s*$/m)?.[1]?.trim();
  const professionLabel = markdown.match(/^> \*\*Profession Label:\*\* (.+)\s*$/m)?.[1]?.trim();
  const aliasesText = markdown.match(/^> \*\*Aliases:\*\* (.+)\s*$/m)?.[1]?.trim();
  const aliases = aliasesText?.split(";").map((alias) => alias.trim()).filter(Boolean) || [];
  if (!professionKey || !professionLabel || aliases.length === 0) {
    throw new Error(`${label}: missing Profession Key, Profession Label, or Aliases metadata`);
  }
  return { professionKey, professionLabel, aliases };
}

function parseQuestionnaire(markdown, source) {
  const metadata = parseMetadata(markdown, source.src);
  if (metadata.professionKey !== source.professionKey) {
    throw new Error(
      `${source.src}: expected profession key ${source.professionKey}, got ${metadata.professionKey}`,
    );
  }

  const categories = [];
  let currentCategory = null;
  let currentQuestion = null;

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("## ")) {
      const parts = line.slice(3).split("|").map((part) => part.trim());
      if (parts.length !== 4 || parts.some((part) => !part)) {
        throw new Error(`${source.src}: malformed category heading: ${line}`);
      }
      const [id, label, labelEn, notesStorageKey] = parts;
      if (!STORAGE_KEYS.has(notesStorageKey)) {
        throw new Error(`${source.src}: invalid category storage key ${notesStorageKey}`);
      }
      currentCategory = { id, label, labelEn, notesStorageKey, questions: [] };
      categories.push(currentCategory);
      currentQuestion = null;
      continue;
    }

    if (line.startsWith("### ")) {
      if (!currentCategory) {
        throw new Error(`${source.src}: question appears before a category`);
      }
      const parts = line.slice(4).split("|").map((part) => part.trim());
      if (parts.length !== 4 || parts.some((part) => !part)) {
        throw new Error(`${source.src}: malformed question heading: ${line}`);
      }
      const [id, answerType, storageKey, text] = parts;
      if (!/^[a-z][a-z0-9_]+$/.test(id)) {
        throw new Error(`${source.src}: invalid question id ${id}`);
      }
      if (answerType !== "multiple") {
        throw new Error(
          `${source.src}: answer type must be "multiple" for ${id}; got "${answerType}" — all intake questionnaire questions must support multi-select`,
        );
      }
      if (!STORAGE_KEYS.has(storageKey)) {
        throw new Error(`${source.src}: invalid question storage key ${storageKey} for ${id}`);
      }
      currentQuestion = { id, text, answerType, storageKey, options: [] };
      currentCategory.questions.push(currentQuestion);
      continue;
    }

    if (line.startsWith("- ") && currentQuestion) {
      const option = line.slice(2).trim();
      if (!option) throw new Error(`${source.src}: empty option for ${currentQuestion.id}`);
      currentQuestion.options.push(option);
    }
  }

  const categoryIds = categories.map((category) => category.id);
  if (JSON.stringify(categoryIds) !== JSON.stringify(REQUIRED_CATEGORY_IDS)) {
    throw new Error(
      `${source.src}: categories must exactly match the shared taxonomy in order; got ${categoryIds.join(", ")}`,
    );
  }

  for (const category of categories) {
    if (category.questions.length < 2) {
      throw new Error(`${source.src}: category ${category.id} must contain at least two questions`);
    }
    for (const question of category.questions) {
      if (question.options.length < 3 || question.options.length > 6) {
        throw new Error(
          `${source.src}: ${question.id} must contain 3-6 options; got ${question.options.length}`,
        );
      }
      if (new Set(question.options).size !== question.options.length) {
        throw new Error(`${source.src}: ${question.id} contains duplicate options`);
      }
    }
  }

  const motorStorageKeys = new Set(
    categories
      .find((category) => category.id === "motor_function")
      ?.questions.map((question) => question.storageKey),
  );
  if (!motorStorageKeys.has("motor_gross") || !motorStorageKeys.has("motor_fine")) {
    throw new Error(`${source.src}: motor_function must cover both gross and fine/oral motor storage`);
  }

  return {
    key: metadata.professionKey,
    professionLabel: metadata.professionLabel,
    aliases: metadata.aliases,
    categories,
  };
}

function parseSessionNoteTemplate(markdown, source) {
  const metadata = parseMetadata(markdown, source.src);
  if (metadata.professionKey !== source.professionKey) {
    throw new Error(
      `${source.src}: expected profession key ${source.professionKey}, got ${metadata.professionKey}`,
    );
  }
  const content = stripBoilerplate(markdown)
    .split(/\r?\n/)
    .filter(
      (line) =>
        !/^> \*\*(Profession Key|Profession Label|Aliases):\*\*/.test(
          line.trim(),
        ),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  for (const heading of REQUIRED_SESSION_NOTE_HEADINGS) {
    if (!content.includes(heading)) {
      throw new Error(`${source.src}: missing required heading ${heading}`);
    }
  }
  if (content.length < 700) {
    throw new Error(
      `${source.src}: session-note template is too short (${content.length} chars)`,
    );
  }

  return {
    key: metadata.professionKey,
    professionLabel: metadata.professionLabel,
    aliases: metadata.aliases,
    content,
  };
}

function renderQuestionnaireModule(questionnaires) {
  return `// AUTO-GENERATED from the profession intake questionnaires under md/.\n// Generated by artifacts/api-server/scripts/generate-library.mjs — DO NOT EDIT.\n\nexport const PROFESSION_QUESTIONNAIRES = ${JSON.stringify(questionnaires, null, 2)} as const;\n\nexport type QuestionnaireProfessionKey = keyof typeof PROFESSION_QUESTIONNAIRES;\nexport type GeneratedProfessionQuestionnaire = (typeof PROFESSION_QUESTIONNAIRES)[QuestionnaireProfessionKey];\nexport type GeneratedQuestionnaireCategory = GeneratedProfessionQuestionnaire[\"categories\"][number];\nexport type GeneratedQuestionnaireQuestion = GeneratedQuestionnaireCategory[\"questions\"][number];\n`;
}

function renderSessionNoteTemplatesModule(templates) {
  return `// AUTO-GENERATED from the profession session-note templates under md/.
// Generated by artifacts/api-server/scripts/generate-library.mjs — DO NOT EDIT.

export const PROFESSION_SESSION_NOTE_TEMPLATES = ${JSON.stringify(templates, null, 2)} as const;

export type SessionNoteProfessionKey = keyof typeof PROFESSION_SESSION_NOTE_TEMPLATES;
export type GeneratedSessionNoteTemplate = (typeof PROFESSION_SESSION_NOTE_TEMPLATES)[SessionNoteProfessionKey];
`;
}

function parseClinicalDecisionEngine(rawText) {
  let source;
  try {
    source = JSON.parse(rawText);
  } catch (error) {
    throw new Error(`${CLINICAL_DECISION_ENGINE_SOURCE}: invalid JSON (${error.message})`);
  }
  if (
    !source ||
    source.system_architecture !== "AI Clinical Decision Engine - School Setting (Ages 4-18)" ||
    !source.professions_knowledge_base ||
    typeof source.professions_knowledge_base !== "object"
  ) {
    throw new Error(
      `${CLINICAL_DECISION_ENGINE_SOURCE}: missing architecture header or professions_knowledge_base`,
    );
  }

  const actualKeys = Object.keys(source.professions_knowledge_base);
  if (
    actualKeys.length !== REQUIRED_CLINICAL_PROFESSIONS.length ||
    REQUIRED_CLINICAL_PROFESSIONS.some((key) => !actualKeys.includes(key))
  ) {
    throw new Error(
      `${CLINICAL_DECISION_ENGINE_SOURCE}: professions must exactly match ${REQUIRED_CLINICAL_PROFESSIONS.join(", ")}`,
    );
  }

  const domainIds = new Set();
  for (const professionKey of REQUIRED_CLINICAL_PROFESSIONS) {
    const profession = source.professions_knowledge_base[professionKey];
    if (
      !profession ||
      typeof profession.profession_label !== "string" ||
      !profession.profession_label.trim() ||
      !Array.isArray(profession.clinical_domains) ||
      profession.clinical_domains.length === 0
    ) {
      throw new Error(`${CLINICAL_DECISION_ENGINE_SOURCE}: invalid profession ${professionKey}`);
    }

    for (const domain of profession.clinical_domains) {
      if (
        !domain ||
        !/^[a-z][a-z0-9_]+$/.test(domain.domain_id || "") ||
        domainIds.has(domain.domain_id) ||
        typeof domain.domain_name !== "string" ||
        !domain.domain_name.trim() ||
        !Array.isArray(domain.triggers) ||
        domain.triggers.length === 0 ||
        !domain.triggers.every((trigger) => typeof trigger === "string" && trigger.trim()) ||
        !Array.isArray(domain.activities) ||
        domain.activities.length === 0 ||
        !domain.scaffolding ||
        typeof domain.scaffolding.if_too_hard !== "string" ||
        typeof domain.scaffolding.if_too_easy !== "string" ||
        !Array.isArray(domain.environmental_adaptations) ||
        domain.environmental_adaptations.length === 0 ||
        typeof domain.ai_decision_rule !== "string" ||
        !domain.ai_decision_rule.trim()
      ) {
        throw new Error(
          `${CLINICAL_DECISION_ENGINE_SOURCE}: invalid clinical domain in ${professionKey}`,
        );
      }
      domainIds.add(domain.domain_id);

      for (const activity of domain.activities) {
        if (
          !activity ||
          typeof activity.name !== "string" ||
          !activity.name.trim() ||
          typeof activity.age_group !== "string" ||
          !/^\d{1,2}-\d{1,2}$/.test(activity.age_group) ||
          typeof activity.materials !== "string" ||
          !activity.materials.trim() ||
          typeof activity.goal !== "string" ||
          !activity.goal.trim()
        ) {
          throw new Error(
            `${CLINICAL_DECISION_ENGINE_SOURCE}: invalid activity in ${domain.domain_id}`,
          );
        }
        const [min, max] = activity.age_group.split("-").map(Number);
        if (min < 4 || max > 18 || min > max) {
          throw new Error(
            `${CLINICAL_DECISION_ENGINE_SOURCE}: activity age_group outside 4-18 in ${domain.domain_id}`,
          );
        }
        if (activity.variations && typeof activity.variations !== "object") {
          throw new Error(
            `${CLINICAL_DECISION_ENGINE_SOURCE}: variations must be an object in ${domain.domain_id}`,
          );
        }
      }
    }
  }
  return source.professions_knowledge_base;
}

function parseAdolescentClinicalDecisionEngine(rawText) {
  let profession;
  try {
    profession = JSON.parse(rawText);
  } catch (error) {
    throw new Error(`${ADOLESCENT_CLINICAL_DECISION_ENGINE_SOURCE}: invalid JSON (${error.message})`);
  }

  if (
    !profession ||
    typeof profession.profession_label !== "string" ||
    !profession.profession_label.trim() ||
    !Array.isArray(profession.clinical_domains) ||
    profession.clinical_domains.length === 0
  ) {
    throw new Error(`${ADOLESCENT_CLINICAL_DECISION_ENGINE_SOURCE}: invalid adolescent profession`);
  }

  const domainIds = new Set();
  for (const domain of profession.clinical_domains) {
    if (
      !domain ||
      !/^[a-z][a-z0-9_]+$/.test(domain.domain_id || "") ||
      domainIds.has(domain.domain_id) ||
      typeof domain.domain_name !== "string" ||
      !domain.domain_name.trim() ||
      !Array.isArray(domain.triggers) ||
      domain.triggers.length === 0 ||
      !domain.triggers.every((trigger) => typeof trigger === "string" && trigger.trim()) ||
      !Array.isArray(domain.activities) ||
      domain.activities.length === 0 ||
      !domain.scaffolding ||
      typeof domain.scaffolding.if_too_hard !== "string" ||
      typeof domain.scaffolding.if_too_easy !== "string" ||
      !Array.isArray(domain.environmental_adaptations) ||
      domain.environmental_adaptations.length === 0 ||
      typeof domain.ai_decision_rule !== "string" ||
      !domain.ai_decision_rule.trim()
    ) {
      throw new Error(
        `${ADOLESCENT_CLINICAL_DECISION_ENGINE_SOURCE}: invalid clinical domain ${domain?.domain_id || ""}`,
      );
    }
    domainIds.add(domain.domain_id);

    for (const activity of domain.activities) {
      if (
        !activity ||
        typeof activity.name !== "string" ||
        !activity.name.trim() ||
        typeof activity.age_group !== "string" ||
        !/^\d{1,2}-\d{1,2}$/.test(activity.age_group) ||
        typeof activity.materials !== "string" ||
        !activity.materials.trim() ||
        typeof activity.goal !== "string" ||
        !activity.goal.trim()
      ) {
        throw new Error(
          `${ADOLESCENT_CLINICAL_DECISION_ENGINE_SOURCE}: invalid activity in ${domain.domain_id}`,
        );
      }
      const [min, max] = activity.age_group.split("-").map(Number);
      if (min < 13 || max > 18 || min > max) {
        throw new Error(
          `${ADOLESCENT_CLINICAL_DECISION_ENGINE_SOURCE}: activity age_group outside 13-18 in ${domain.domain_id}`,
        );
      }
      if (activity.variations && typeof activity.variations !== "object") {
        throw new Error(
          `${ADOLESCENT_CLINICAL_DECISION_ENGINE_SOURCE}: variations must be an object in ${domain.domain_id}`,
        );
      }
    }
  }

  return profession;
}

function renderClinicalDecisionEngineModule(knowledgeBase) {
  return `// AUTO-GENERATED from ${CLINICAL_DECISION_ENGINE_SOURCE} and ${ADOLESCENT_CLINICAL_DECISION_ENGINE_SOURCE}.\n// Generated by artifacts/api-server/scripts/generate-library.mjs — DO NOT EDIT.\n\nexport const PROFESSION_CLINICAL_DECISION_ENGINE = ${JSON.stringify(knowledgeBase, null, 2)} as const;\n\nexport type ClinicalDecisionProfessionKey = keyof typeof PROFESSION_CLINICAL_DECISION_ENGINE;\nexport type GeneratedClinicalProfessionKnowledge = (typeof PROFESSION_CLINICAL_DECISION_ENGINE)[ClinicalDecisionProfessionKey];\nexport type GeneratedClinicalDomain = GeneratedClinicalProfessionKnowledge["clinical_domains"][number];\nexport type GeneratedClinicalActivity = GeneratedClinicalDomain["activities"][number];\n`;
}

for (const { src, out, exportName } of MANIFEST) {
  const raw = readFileSync(join(mdRoot, src), "utf8");
  const content = stripBoilerplate(raw);
  const ts = `// AUTO-GENERATED from md/${src} by scripts/generate-library.mjs — DO NOT EDIT.\n// Re-run: node scripts/generate-library.mjs (from artifacts/api-server)\n\nexport const ${exportName} = \`${escapeForTemplate(content)}\`;\n`;
  writeGenerated(join(outDir, out), ts);
  console.log(`${checkOnly ? "checked" : "wrote"} ${out} (${content.length} chars) from md/${src}`);
}

const questionnaires = {};
const questionIds = new Set();
for (const source of QUESTIONNAIRE_SOURCES) {
  const raw = readFileSync(join(mdRoot, source.src), "utf8");
  const questionnaire = parseQuestionnaire(raw, source);
  for (const category of questionnaire.categories) {
    for (const question of category.questions) {
      if (questionIds.has(question.id)) {
        throw new Error(`${source.src}: duplicate question id across library: ${question.id}`);
      }
      questionIds.add(question.id);
    }
  }
  questionnaires[questionnaire.key] = questionnaire;
}

const questionnaireModule = renderQuestionnaireModule(questionnaires);
writeGenerated(join(outDir, "profession-questionnaires.ts"), questionnaireModule);
writeGenerated(join(webOutDir, "profession-questionnaires.ts"), questionnaireModule);
console.log(
  `${checkOnly ? "checked" : "wrote"} profession-questionnaires.ts (${questionIds.size} questions, ${QUESTIONNAIRE_SOURCES.length} questionnaires) for API and web`,
);

const sessionNoteTemplates = {};
for (const source of SESSION_NOTE_SOURCES) {
  const raw = readFileSync(join(mdRoot, source.src), "utf8");
  const template = parseSessionNoteTemplate(raw, source);
  if (sessionNoteTemplates[template.key]) {
    throw new Error(`${source.src}: duplicate session-note profession key ${template.key}`);
  }
  sessionNoteTemplates[template.key] = template;
}
const sessionNoteTemplatesModule =
  renderSessionNoteTemplatesModule(sessionNoteTemplates);
writeGenerated(
  join(outDir, "profession-session-note-templates.ts"),
  sessionNoteTemplatesModule,
);
console.log(
  `${checkOnly ? "checked" : "wrote"} profession-session-note-templates.ts (${SESSION_NOTE_SOURCES.length} templates) for API`,
);

const clinicalDecisionEngine = parseClinicalDecisionEngine(
  readFileSync(join(repoRoot, CLINICAL_DECISION_ENGINE_SOURCE), "utf8"),
);
clinicalDecisionEngine.emotional_therapist_adolescent = parseAdolescentClinicalDecisionEngine(
  readFileSync(join(repoRoot, ADOLESCENT_CLINICAL_DECISION_ENGINE_SOURCE), "utf8"),
);
writeGenerated(
  join(outDir, "profession-clinical-decision-engine.ts"),
  renderClinicalDecisionEngineModule(clinicalDecisionEngine),
);
console.log(
  `${checkOnly ? "checked" : "wrote"} profession-clinical-decision-engine.ts (${Object.keys(clinicalDecisionEngine).length} professions) for API`,
);

function extractQuestionnaireIntro(markdown) {
  const lines = [];
  for (const line of markdown.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith("# ")) continue;
    if (trimmed.startsWith("> **")) continue;
    if (trimmed === "---" || trimmed.startsWith("## ")) break;
    lines.push(line);
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function renderQuestionnaireHelperMarkdown(questionnaire, intro) {
  const parts = [`# שאלון תל״א — ${questionnaire.professionLabel}`, ""];
  if (intro) {
    parts.push(intro, "");
  }
  for (const category of questionnaire.categories) {
    parts.push(`## ${category.label}`, "");
    for (const question of category.questions) {
      parts.push(`### ${question.text}`, "");
      for (const option of question.options) {
        parts.push(`- ${option}`);
      }
      parts.push("");
    }
  }
  return parts.join("\n").trim();
}

const helperDocs = [
  ...HELPER_DOCS.map((doc) => {
    const raw = readFileSync(join(mdRoot, doc.src), "utf8");
    return {
      id: doc.id,
      title: doc.title,
      category: doc.category,
      markdown: stripBoilerplate(raw),
    };
  }),
  ...QUESTIONNAIRE_SOURCES.map((source) => {
    const questionnaire = questionnaires[source.professionKey];
    const raw = readFileSync(join(mdRoot, source.src), "utf8");
    return {
      id: `iep_questions_${source.professionKey}`,
      title: `שאלון תל״א — ${questionnaire.professionLabel}`,
      category: "שאלות תל״א",
      markdown: renderQuestionnaireHelperMarkdown(
        questionnaire,
        extractQuestionnaireIntro(raw),
      ),
    };
  }),
];
const helperModule = `// AUTO-GENERATED from md/ by scripts/generate-library.mjs — DO NOT EDIT.\n// Re-run: node scripts/generate-library.mjs (from artifacts/api-server)\n\nexport const HELPER_LIBRARY = ${JSON.stringify(helperDocs, null, 2)} as const;\n\nexport type HelperDocument = (typeof HELPER_LIBRARY)[number];\n`;
writeGenerated(join(webOutDir, "helper-library.ts"), helperModule);
console.log(
  `${checkOnly ? "checked" : "wrote"} helper-library.ts (${helperDocs.length} documents) for web helper pages`,
);

console.log(`library generation ${checkOnly ? "check " : ""}complete`);
