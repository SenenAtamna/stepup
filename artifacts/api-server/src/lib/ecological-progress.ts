import type { EcoGoal, EcoWorkspace } from "@workspace/stepup-catalog/ecological-types";
import { EcoError } from "./ecological-knowledge";

export function validateProgress(body: Record<string, unknown>, state: EcoWorkspace) {
  const invalid = () => { throw new EcoError(400, "eco_invalid_progress", "יש לבחור יעד מתוכנית סופית, תאריך תקין ותיאור מעקב (עד 4,000 תווים)."); };
  const plan = state.plans.find((p) => p.id === body.planId && p.status === "final");
  if (!plan || !Number.isInteger(body.goalIndex) || (body.goalIndex as number) < 0) return invalid();
  let target: EcoGoal | undefined = plan.content.goals[body.goalIndex as number];
  if (body.objectiveIndex !== null) {
    if (!Number.isInteger(body.objectiveIndex) || (body.objectiveIndex as number) < 0) return invalid();
    target = target?.objectives?.[body.objectiveIndex as number];
  }
  if (!target || typeof body.entryId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.entryId)) return invalid();
  if (typeof body.observedOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.observedOn)) return invalid();
  const date = new Date(`${body.observedOn}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== body.observedOn || body.observedOn > new Date().toISOString().slice(0, 10)) return invalid();
  if (typeof body.note !== "string" || !body.note.trim() || body.note.trim().length > 4000) return invalid();
  return { entryId: body.entryId, planId: plan.id, goalIndex: body.goalIndex,
    objectiveIndex: body.objectiveIndex, observedOn: body.observedOn, note: body.note.trim() };
}
