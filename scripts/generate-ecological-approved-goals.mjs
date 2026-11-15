import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const checkOnly = process.argv.includes("--check");
const sources = {
  occupational_therapist: {
    bankProfession: "ריפוי בעיסוק",
    domains: ["ot_graphomotor_writing", "ot_sensory_regulation", "ot_fine_motor_scissors"],
  },
  speech_language_pathologist: {
    bankProfession: "קלינאות תקשורת",
    domains: ["slp_articulation_phonology", "slp_vocabulary_semantics", "slp_pragmatics_aac"],
  },
  physical_therapist: {
    bankProfession: "פיזיותרפיה",
    domains: ["pt_mobility_stairs", "pt_core_strength_posture"],
  },
  emotional_therapist: {
    bankProfession: "טיפול רגשי",
    domains: ["em_frustration_boundaries", "em_self_esteem_failure"],
  },
  behavior_analyst: {
    bankProfession: "מנתח/ת התנהגות",
    domains: ["aba_task_avoidance", "aba_compliance_transitions"],
  },
  class_teacher: {
    bankProfession: "חינוך מיוחד",
    domains: ["se_executive_initiation", "se_reading_comprehension"],
  },
};
const approvedGoalsByProfession = {};
const approvedSource = readJson(
  "attached_assets/Pasted--system-architecture-AI-Clinical-Decision-Engine-School_1788079749824.txt",
).professions_knowledge_base;

function readJson(path) {
  return JSON.parse(readFileSync(resolve(root, path), "utf8"));
}

function writeGenerated(path, content) {
  const absolutePath = resolve(root, path);
  if (checkOnly) {
    assert.equal(readFileSync(absolutePath, "utf8"), content, `Regenerate ${path}`);
    return;
  }
  mkdirSync(dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, content);
}

for (const [professionKey, { bankProfession, domains: approvedDomainIds }] of Object.entries(sources)) {
  const path = `lib/stepup-catalog/resources/professions/${professionKey}/ecological-approved-goals.json`;
  const approved = readJson(path);
  const clinical = readJson(`md/${professionKey}/clinical_decision_engine.json`);
  const bank = approvedSource[professionKey];
  assert.equal(approved.schema_version, 1, `${path}: unsupported schema`);
  assert.equal(approved.profession_key, professionKey, `${path}: profession mismatch`);
  assert.equal(approved.age_min, 3, `${path}: preschool goals must include age 3`);
  assert.equal(approved.age_max, 6, `${path}: preschool range must end at age 6`);
  assert.ok(approved.source, `${path}: missing approval source`);
  assert.ok(Array.isArray(approved.goals) && approved.goals.length > 0, `${path}: no goals`);

  const sourceDomains = new Map(clinical.clinical_domains.map((domain) => [domain.domain_id, domain]));
  assert.deepEqual(
    approved.goals.map((goal) => goal.domain_id).filter((id, index, ids) => ids.indexOf(id) === index).sort(),
    [...approvedDomainIds].sort(),
    `${path}: goal domains must match the approved profession scope`,
  );
  const sourceGoalKeys = new Set();
  const sourceActivityKeys = new Set();
  for (const domainId of approvedDomainIds) {
    const currentDomain = sourceDomains.get(domainId);
    const approvedDomain = bank.clinical_domains.find((domain) => domain.domain_id === domainId);
    assert.ok(currentDomain, `${path}: current source domain ${domainId} is missing`);
    assert.ok(approvedDomain, `${path}: approved source domain ${domainId} is missing`);
    for (const activity of currentDomain.activities) {
      sourceActivityKeys.add(`${domainId}\u0000${activity.name}`);
    }
    for (const activity of approvedDomain.activities) {
      sourceGoalKeys.add(`${domainId}\u0000${activity.goal}`);
    }
  }

  const resourceGoalKeys = new Set();
  for (const goal of approved.goals) {
    const key = `${goal.domain_id}\u0000${goal.goal}`;
    assert.ok(sourceActivityKeys.has(`${goal.domain_id}\u0000${goal.activity_name}`), `${path}: unknown activity`);
    assert.ok(sourceGoalKeys.has(key), `${path}: goal must exactly match the approved bank source for ${bankProfession}`);
    assert.ok(!resourceGoalKeys.has(key), `${path}: duplicate approved goal`);
    resourceGoalKeys.add(key);
  }
  assert.deepEqual(
    [...resourceGoalKeys].sort(),
    [...sourceGoalKeys].sort(),
    `${path}: include every approved source goal exactly once`,
  );

  approvedGoalsByProfession[professionKey] = approved;
}

const kindergartenTeacherPath =
  "lib/stepup-catalog/resources/professions/kindergarten_teacher/ecological-approved-goals.json";
const kindergartenTeacher = readJson(kindergartenTeacherPath);
const kindergartenApproval = readJson(
  "attached_assets/Pasted--approval-approved-true-target-profession-kindergarten-_1794650250333.txt",
);
assert.equal(kindergartenApproval.approval.approved, true, "kindergarten goals require explicit approval");
assert.equal(kindergartenApproval.approval.target_profession, "kindergarten_teacher");
assert.equal(kindergartenApproval.approval.share_special_ed_goals_with_kindergarten_teacher, true);
assert.equal(kindergartenTeacher.schema_version, 1);
assert.equal(kindergartenTeacher.profession_key, "kindergarten_teacher");
assert.equal(kindergartenTeacher.age_min, kindergartenApproval.approval.age_range.min_age);
assert.equal(kindergartenTeacher.age_max, kindergartenApproval.approval.age_range.max_age);
assert.deepEqual(kindergartenTeacher.setting_types, kindergartenApproval.approval.setting_types);
assert.equal(kindergartenTeacher.source, kindergartenApproval.approval.source);
const originallyApprovedKindergartenGoals = kindergartenTeacher.goals
  .filter((goal) => kindergartenApproval.goals.some((approved) => approved.id === goal.id))
  .map(({ objective_success_criteria, ...goal }) => goal);
assert.deepEqual(originallyApprovedKindergartenGoals, kindergartenApproval.goals);
assert.deepEqual(
  kindergartenTeacher.goals.filter((goal) => !kindergartenApproval.goals.some((approved) => approved.id === goal.id))
    .map((goal) => goal.id).sort(),
  ["kt_goal_09", "kt_goal_10"],
  "new kindergarten goals must use unused IDs and remain profession-scoped",
);
assert.equal(new Set(kindergartenTeacher.goals.map((goal) => goal.id)).size, kindergartenTeacher.goals.length);
for (const goal of kindergartenTeacher.goals) {
  assert.equal(goal.profession, "kindergarten_teacher");
  assert.ok(goal.min_age >= kindergartenTeacher.age_min);
  assert.equal(goal.max_age, kindergartenTeacher.age_max);
  assert.ok(goal.domain && goal.goal.trim() && goal.indicators.trim());
  assert.ok(goal.objectives.length > 0);
  assert.ok(goal.objectives.every((objective) => typeof objective === "string" && objective.trim()));
  assert.equal(goal.objective_success_criteria?.length, goal.objectives.length);
  assert.ok(goal.objective_success_criteria.every((criterion) => typeof criterion === "string" && criterion.trim()));
  assert.ok(goal.strategies.length > 0 && goal.accommodations.length > 0);
}
approvedGoalsByProfession.kindergarten_teacher = kindergartenTeacher;

const generated = [
  "// Generated from profession-scoped approved ecological goal JSON; do not edit.",
  `export const ECOLOGICAL_APPROVED_CLINICAL_GOALS = ${JSON.stringify(approvedGoalsByProfession, null, 2)} as const;`,
  "",
].join("\n");
writeGenerated(
  "lib/stepup-catalog/src/ecological-approved-clinical-goals.generated.ts",
  generated,
);
console.info(`Validated age 3–6 goals for ${Object.keys(approvedGoalsByProfession).length} professions.`);
