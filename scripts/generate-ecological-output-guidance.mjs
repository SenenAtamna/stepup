import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const checkOnly = process.argv.includes("--check");
const professionKeys = [
  "occupational_therapist",
  "speech_language_pathologist",
  "physical_therapist",
  "emotional_therapist",
  "behavior_analyst",
  "class_teacher",
  "kindergarten_teacher",
];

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

const earlyChildhood = readJson("lib/stepup-catalog/resources/ecological/early-childhood-output.json");
assert.equal(earlyChildhood.schema_version, 1);
assert.equal(earlyChildhood.max_age, 6);
assert.ok(Array.isArray(earlyChildhood.setting_types) && earlyChildhood.setting_types.includes("special_ed_kindergarten"));
assert.ok(Array.isArray(earlyChildhood.terminology_replacements));
assert.ok(earlyChildhood.terminology_replacements.length >= 10);
assert.equal(earlyChildhood.goal_measurement_rules?.distinct_across_goals, true);
assert.ok(earlyChildhood.goal_measurement_rules?.notice?.trim());
assert.ok(earlyChildhood.goal_measurement_rules?.dimensions?.length >= 3);
assert.ok(typeof earlyChildhood.measurement_example_notice === "string" && earlyChildhood.measurement_example_notice.trim());
const replacementSources = earlyChildhood.terminology_replacements.map((entry) => entry.from);
assert.equal(new Set(replacementSources).size, replacementSources.length, "duplicate early-childhood term");
for (const replacement of earlyChildhood.terminology_replacements) {
  assert.ok(replacement.from && replacement.to && replacement.from !== replacement.to);
}
assert.ok(Array.isArray(earlyChildhood.support_options) && earlyChildhood.support_options.length > 0);
const supportIds = earlyChildhood.support_options.map((entry) => entry.id);
assert.equal(new Set(supportIds).size, supportIds.length, "duplicate early-childhood support ID");
for (const support of earlyChildhood.support_options) assert.ok(support.id && support.label);

const professions = {};
for (const professionKey of professionKeys) {
  const guidance = readJson(
    `lib/stepup-catalog/resources/professions/${professionKey}/ecological-plan-guidance.json`,
  );
  assert.equal(guidance.schema_version, 1);
  assert.equal(guidance.profession_key, professionKey, `misfiled guidance for ${professionKey}`);
  assert.ok(Array.isArray(guidance.measurement_guidance));
  assert.ok(guidance.measurement_guidance.length >= 2, `missing measurement guidance for ${professionKey}`);
  assert.ok(guidance.measurement_guidance.every((item) => typeof item === "string" && item.trim()));
  assert.ok(Array.isArray(guidance.measurement_examples) && guidance.measurement_examples.length >= 3, `missing varied measurement examples for ${professionKey}`);
  assert.ok(guidance.measurement_examples.every((item) => typeof item === "string" && item.trim()));
  assert.equal(new Set(guidance.measurement_examples).size, guidance.measurement_examples.length, `duplicate measurement example for ${professionKey}`);
  professions[professionKey] = guidance;
}

const generated = [
  "// Generated from ecological output JSON resources by scripts/generate-ecological-output-guidance.mjs; do not edit.",
  `export const EARLY_CHILDHOOD_OUTPUT = ${JSON.stringify(earlyChildhood, null, 2)} as const;`,
  `export const ECOLOGICAL_PROFESSION_GUIDANCE = ${JSON.stringify(professions, null, 2)} as const;`,
  "",
].join("\n");

writeGenerated("lib/stepup-catalog/src/ecological-output-guidance.generated.ts", generated);
console.info(`Validated ecological output guidance for ${professionKeys.length} professions.`);
