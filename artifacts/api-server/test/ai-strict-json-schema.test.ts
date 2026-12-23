import { describe, expect, it } from "vitest";
import {
  buildEcologicalCandidateSelectionResponseFormat,
  buildOrganizationIepDraftResponseFormat,
  buildOrganizationIepReportResponseFormat,
  buildStrictJsonSchemaResponseFormat,
  validateJsonResponse,
} from "../src/routes/smart-content/engine";

type SchemaNode = Record<string, unknown>;

function isRecord(value: unknown): value is SchemaNode {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function expectStrictObjects(schema: unknown): void {
  expect(isRecord(schema)).toBe(true);
  if (!isRecord(schema)) return;

  if (schema.type === "object") {
    expect(schema.additionalProperties).toBe(false);
    expect(isRecord(schema.properties)).toBe(true);
    if (isRecord(schema.properties)) {
      expect(schema.required).toEqual(Object.keys(schema.properties));
      Object.values(schema.properties).forEach(expectStrictObjects);
    }
  }
  if (schema.type === "array") expectStrictObjects(schema.items);
  if (Array.isArray(schema.enum)) expect(schema.enum.length).toBeGreaterThan(0);
}

function matchesSchema(schema: unknown, value: unknown): boolean {
  if (!isRecord(schema)) return false;
  if (schema.type === "string") {
    return typeof value === "string"
      && (!Array.isArray(schema.enum) || schema.enum.includes(value));
  }
  if (schema.type === "array") {
    return Array.isArray(value) && value.every((item) => matchesSchema(schema.items, item));
  }
  if (schema.type === "object") {
    if (!isRecord(value) || !isRecord(schema.properties)) return false;
    const propertyNames = Object.keys(schema.properties);
    return (
      schema.additionalProperties === false &&
      Array.isArray(schema.required) &&
      propertyNames.length === schema.required.length &&
      propertyNames.every((key) => Object.hasOwn(value, key)
        && matchesSchema(schema.properties?.[key], value[key])) &&
      Object.keys(value).every((key) => propertyNames.includes(key))
    );
  }
  return false;
}

const sampleIep = {
  title: "תוכנית לימודים אישית",
  summary: "תוכנית לתקופת הלימודים.",
  present_level: "תיאור תפקוד נוכחי.",
  strengths_and_successes: [],
  goals: [{
    id: "goal-1",
    description: "הרחבת השתתפות",
    category: "חברתי",
    indicators: ["ייזום השתתפות"],
    strategies: ["תמיכה חזותית"],
    timeline: "שנת לימודים",
  }],
  recommendations: [],
  parent_recommendations: [],
};

const fixtures: Array<{ type: string; value: unknown }> = [
  { type: "initial_iep", value: sampleIep },
  {
    type: "session_preparation",
    value: { activities: [{ name: "משחק תורות" }], goal_links: [] },
  },
  { type: "session_note_improvement", value: { note: "תיעוד מפגש." } },
  {
    type: "parent_snapshot",
    value: {
      title: "עדכון להורים",
      kind: "parent_snapshot",
      summary: "עדכון קצר.",
      strengths_and_successes: [],
      homeTip: "",
    },
  },
  { type: "briefing", value: { greeting: "בוקר טוב", insight: "היום יש מפגש." } },
  {
    type: "intervention_alert",
    value: {
      title: "ניתוח",
      possible_causes: [],
      strategy_changes: [{ current: "תמיכה", suggested: "התאמה", rationale: "הקלה" }],
      environmental_adaptations: [],
      new_approaches: [],
      alert: { type: "stagnation", severity: "info", message: "נדרש מעקב." },
    },
  },
  { type: "health_check", value: { status: "ok" } },
  { type: "admin_email_draft", value: { subject: "עדכון", body: "שלום." } },
  { type: "home_practice", value: { exercises: [{ title: "בחירה", instructions: "הציעו שתי אפשרויות." }] } },
  {
    type: "adaptive_session_preparation",
    value: { opening: "פתיחה", core: "פעילות", closing: "סיום", materials: [] },
  },
  {
    type: "organization_iep_report",
    value: {
      summary: "רקע",
      strengths_and_successes: [],
      present_level: "תפקוד",
      goals: [{ description: "מטרה", category: "תחום", indicators: [], strategies: [], timeline: "שנה" }],
      recommendations: [],
      parent_recommendations: [],
    },
  },
  {
    type: "organization_iep_draft",
    value: {
      summary: "רקע",
      strengths_and_successes: "חוזקה",
      present_level: "תפקוד",
      goals: [{ description: "מטרה", category: "תחום", indicators: "יעד", strategies: "תמיכה", timeline: "שנה" }],
      recommendations: "המלצה",
      parent_recommendations: "המלצה להורים",
    },
  },
];

describe("strict AI JSON schema contracts", () => {
  it.each(fixtures)("$type has a complete strict contract and accepted sample", ({ type, value }) => {
    const responseFormat =
      type === "organization_iep_report"
        ? buildOrganizationIepReportResponseFormat()
        : type === "organization_iep_draft"
          ? buildOrganizationIepDraftResponseFormat()
          : buildStrictJsonSchemaResponseFormat(type);

    expect(responseFormat).toMatchObject({
      type: "json_schema",
      json_schema: { strict: true },
    });
    const schema = responseFormat?.json_schema.schema;
    expectStrictObjects(schema);
    expect(matchesSchema(schema, value)).toBe(true);
    expect(validateJsonResponse(JSON.stringify(value), type === "organization_iep_report" || type === "organization_iep_draft"
      ? "initial_iep"
      : type)).not.toBeNull();
  });

  it("leaves dynamic progress reports on json_object", () => {
    expect(buildStrictJsonSchemaResponseFormat("progress_check")).toBeUndefined();
  });

  it("uses an enum only for a non-empty, reasonably sized ecological candidate list", () => {
    const small = buildEcologicalCandidateSelectionResponseFormat(["goal-1", "goal-2"]);
    const smallItems = small.json_schema.schema.properties.candidateIds.items;
    expect(smallItems).toEqual({ type: "string", enum: ["goal-1", "goal-2"] });
    expectStrictObjects(small.json_schema.schema);

    for (const ids of [[], Array.from({ length: 101 }, (_, index) => `goal-${index}`)]) {
      const responseFormat = buildEcologicalCandidateSelectionResponseFormat(ids);
      const items = responseFormat.json_schema.schema.properties.candidateIds.items;
      expect(items).toEqual({ type: "string" });
      expectStrictObjects(responseFormat.json_schema.schema);
    }
  });
});
