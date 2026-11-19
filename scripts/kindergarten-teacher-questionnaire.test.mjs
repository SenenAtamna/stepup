import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const questionnaire = JSON.parse(readFileSync(
  new URL("../lib/stepup-catalog/resources/professions/kindergarten_teacher/ecological-questionnaire.json", import.meta.url),
  "utf8",
));
const classTeacherQuestionnaire = JSON.parse(readFileSync(
  new URL("../lib/stepup-catalog/resources/professions/class_teacher/ecological-questionnaire.json", import.meta.url),
  "utf8",
));

const fieldTypes = new Set(["date", "time", "single_select", "multi_select", "text", "long_text"]);
const fields = questionnaire.sections.flatMap((section) => section.fields);

test("teacher questionnaire is distinct from therapist knowledge and manager authority", () => {
  assert.equal(questionnaire.schema_version, 1);
  assert.equal(questionnaire.version, 2);
  assert.equal(questionnaire.profession_key, "kindergarten_teacher");
  assert.equal(questionnaire.profession, "גננת");
  assert.deepEqual(questionnaire.scope, [
    "organization_id", "child_id", "school_year", "period", "author_id",
  ]);
  assert.equal(questionnaire.generation_boundary.clinical_knowledge_source, false);
  assert.equal(questionnaire.generation_boundary.automatic_finalization, false);
  assert.equal(questionnaire.generation_boundary.infer_signature_from_participation, false);
  assert.equal(questionnaire.generation_boundary.infer_findings_from_options, false);
});

test("teacher forms distinguish kindergarten and classroom roles and use setting-neutral wording", () => {
  const kindergartenRole = fields.find(({ id }) => id === "teacher_role_subtype");
  assert.deepEqual(kindergartenRole.options, [
    "גננת חינוך מיוחד",
    "גננת שילוב בגן רגיל",
    "גננת בגן רגיל",
  ]);
  assert.ok(classTeacherQuestionnaire.title.includes("כיתה או בגן"));
  const classroomRole = classTeacherQuestionnaire.sections.flatMap((section) => section.fields)
    .find(({ id }) => id === "teacher_role_subtype");
  assert.deepEqual(classroomRole.options, [
    "מחנכת/מחנך בכיתה רגילה",
    "מחנכת/מחנך בחינוך מיוחד",
    "מורת/מורה שילוב",
    "גננת שילוב",
    "אחר — פירוט בהערה",
  ]);
  const goals = classTeacherQuestionnaire.sections.flatMap((section) => section.fields)
    .find(({ id }) => id === "worked_goals");
  assert.equal(goals.required, false);
  assert.ok(goals.dynamic_options);
});

test("all fields have stable unique IDs and supported JSON form definitions", () => {
  const ids = new Set();
  const sectionIds = new Set();
  for (const section of questionnaire.sections) {
    assert.match(section.section_id, /^[a-z][a-z0-9_]+$/);
    assert.ok(!sectionIds.has(section.section_id));
    sectionIds.add(section.section_id);
    assert.ok(section.section_title.trim());
    assert.ok(section.fields.length > 0);
    for (const field of section.fields) {
      assert.match(field.id, /^[a-z][a-z0-9_]+$/);
      assert.ok(!ids.has(field.id), `Duplicate field: ${field.id}`);
      ids.add(field.id);
      assert.ok(field.label.trim());
      assert.ok(fieldTypes.has(field.type), `Unsupported type: ${field.type}`);
      assert.equal(typeof field.required, "boolean");
      if (["single_select", "multi_select"].includes(field.type)) {
        assert.ok(field.options.length > 1);
        assert.ok(field.options.every((option) => typeof option === "string" && option.trim()));
        assert.equal(new Set(field.options).size, field.options.length);
      } else {
        assert.equal(field.options, undefined);
      }
      for (const exclusive of field.exclusive_options || []) {
        assert.equal(field.type, "multi_select");
        assert.ok(field.options.includes(exclusive));
      }
    }
  }
});

test("the ten original kindergarten environments remain separate observation contexts", () => {
  assert.deepEqual(questionnaire.environments.map(({ id }) => id), [
    "table_games", "yard", "group_meeting", "meal", "workshop_art",
    "toilets", "free_symbolic_play", "transitions",
    "therapy_adapted_teaching", "nonroutine_activities",
  ]);
  assert.equal(new Set(questionnaire.environments.map(({ label }) => label)).size, 10);
  const environments = questionnaire.sections.find(({ section_id }) => section_id === "environments");
  assert.equal(environments.repeat_for_environments, true);
  assert.deepEqual(environments.fields.map(({ id }) => id), [
    "evidence_status", "evidence_date", "evidence_source",
    "participation_description", "environment_strengths", "environment_barriers",
    "supports_used", "response_to_support",
  ]);
});

test("partial records never prefill findings and every question supports notes", () => {
  assert.deepEqual(questionnaire.answer_policy.default_answers, {});
  assert.equal(questionnaire.answer_policy.allow_partial_save, true);
  assert.equal(questionnaire.answer_policy.unknown_is_missing_evidence, true);
  assert.equal(questionnaire.answer_policy.optional_note_per_field, true);
  assert.equal(questionnaire.answer_policy.optional_note_per_section, true);
  assert.ok(fields.every((field) => !Object.hasOwn(field, "default")));
  for (const id of [
    "child_preferences", "child_expression_mode", "child_priorities", "parent_requests",
    "observed_successes", "different_observations", "missing_information", "formative_observations",
  ]) {
    assert.ok(fields.some((field) => field.id === id), `Missing coverage: ${id}`);
  }
});
