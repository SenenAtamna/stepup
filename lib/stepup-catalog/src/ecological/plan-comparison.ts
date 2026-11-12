import type { EcoObjective, EcoPlanContent } from "../ecological-types";
import { CONTEXT_FIELDS } from "./util";

export type ComparisonEntry = { key: string; label: string; value: string };
export type ComparisonRow = {
  key: string; label: string; before?: string; after?: string;
  status: "added" | "removed" | "changed" | "unchanged";
};

// Compare the saved snapshots only, never today's catalog or observations.
export function comparisonEntries(content: EcoPlanContent): ComparisonEntry[] {
  const entries: ComparisonEntry[] = CONTEXT_FIELDS.map(({ key, label }) => ({
    key: `context:${key}`, label: `הקשר · ${label}`, value: content.context[key] || "",
  }));
  const describe = (goal: EcoObjective) => {
    const candidate = content.candidates.find((c) => c.id === goal.candidateId);
    return [
      ...(candidate ? [
        `תחום: ${candidate.domainLabel} · ${candidate.profession}`,
        `מטרה: ${candidate.goal}`, `פעילות: ${candidate.activity}`,
        `חומרים: ${candidate.materials}`, `התאמות: ${candidate.adaptations.join(" · ") || "אין"}`,
        `מקור: ${candidate.source} · גילאי ${candidate.ageMin}-${candidate.ageMax}`,
        `תצפיות תומכות: ${candidate.evidenceContributionIds.map((id) => {
          const source = content.sources.find((s) => s.id === id);
          return source ? `${source.author_name} · ${source.profession} · גרסה ${source.version}` : id;
        }).sort().join("; ") || "אין"}`,
      ] : [`המלצה שמורה אינה זמינה (${goal.candidateId})`]),
      `לוח זמנים: ${goal.timeline || "ריק"}`, `הערכה: ${goal.evaluation || "ריק"}`,
    ].join("\n");
  };
  const occurrences = new Map<string, number>();
  const unique = (base: string) => {
    const n = occurrences.get(base) || 0;
    occurrences.set(base, n + 1);
    return `${base}:${n}`;
  };
  content.goals.forEach((goal, i) => {
    const key = unique(`goal:${goal.candidateId}`);
    entries.push({ key, label: `מטרה ${i + 1}`, value: describe(goal) });
    (goal.objectives || []).forEach((objective, j) => {
      entries.push({ key: unique(`${key}:objective:${objective.candidateId}`),
        label: `יעד ${i + 1}.${j + 1}`, value: describe(objective) });
    });
  });
  content.environments.forEach((env) => entries.push({
    key: `environment:${env.id}`, label: "סביבת הגן", value: env.label,
  }));
  content.sources.forEach((source) => entries.push({
    key: `source:${source.id}`, label: "מקור שנבחר",
    value: `${source.author_name} · ${source.profession} · גרסה ${source.version}\n${source.created_at}`,
  }));
  return entries;
}

export function comparePlans(before: EcoPlanContent, after: EcoPlanContent): ComparisonRow[] {
  const oldEntries = comparisonEntries(before);
  const newEntries = comparisonEntries(after);
  const oldMap = new Map(oldEntries.map((e) => [e.key, e]));
  const newMap = new Map(newEntries.map((e) => [e.key, e]));
  return [...new Set([...oldMap.keys(), ...newMap.keys()])].map((key) => {
    const old = oldMap.get(key);
    const next = newMap.get(key);
    return { key, label: old?.label || next!.label, before: old?.value, after: next?.value,
      status: !old ? "added" : !next ? "removed" : old.value === next.value ? "unchanged"
        : !old.value ? "added" : !next.value ? "removed" : "changed" };
  });
}
