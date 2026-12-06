import React, { type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { GoalSessionStatus } from "@/lib/goal-progress";
import { GOAL_STATUS_LABELS } from "@/lib/session-loop";
import { AgreedGoalPicker } from "@/components/AgreedGoalPicker";
import type { AgreedGoal } from "@/lib/agreed-goals";
import {
  getSessionFormFields,
  type ProfessionSessionField,
  type ProfessionSessionFormDefinition,
} from "@/utils/profession-session-form-schema";

type AnswerValue = string | string[];

interface ProfessionSessionFormProps {
  readonly form: ProfessionSessionFormDefinition;
  readonly answers: Record<string, AnswerValue>;
  readonly onChange: (fieldId: string, value: AnswerValue) => void;
  readonly childGoals: readonly AgreedGoal[];
  readonly selectedGoals: readonly string[];
  readonly goalStatuses: Record<string, GoalSessionStatus>;
  readonly onToggleGoal: (goalId: string) => void;
  readonly onGoalStatusChange: (goalId: string, status: GoalSessionStatus) => void;
  readonly allowNotAssessed?: boolean;
  readonly disabled?: boolean;
}

const asArray = (value: AnswerValue | undefined): string[] =>
  Array.isArray(value) ? value : value ? [value] : [];

const asString = (value: AnswerValue | undefined): string =>
  Array.isArray(value) ? value.join("; ") : value || "";

const FieldLabel = ({ field }: { field: ProfessionSessionField }) => (
  <Label className="font-bold text-slate-700 text-xs md:text-sm leading-relaxed">
    {field.label}
    {field.required && <span className="text-primary mr-1">*</span>}
  </Label>
);

function ChoiceList({
  field,
  value,
  onChange,
}: {
  field: ProfessionSessionField;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue) => void;
}) {
  const selected = asArray(value);
  return (
    <div className="grid gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3">
      {(field.options || []).map((option) => {
        const checked = selected.includes(option);
        return (
          <label
            key={option}
            className="flex cursor-pointer items-start gap-2 rounded-lg p-1.5 text-right hover:bg-white"
          >
            <input
              type="checkbox"
              checked={checked}
              onChange={() =>
                onChange(
                  checked
                    ? selected.filter((item) => item !== option)
                    : option === field.neutral_option
                      ? [option]
                      : [...selected.filter((item) => item !== field.neutral_option), option],
                )
              }
              className="mt-0.5 h-4 w-4 accent-primary"
            />
            <span className="text-xs leading-relaxed text-slate-600">{option}</span>
          </label>
        );
      })}
    </div>
  );
}

function GoalField({
  field,
  childGoals,
  selectedGoals,
  goalStatuses,
  onToggleGoal,
  onGoalStatusChange,
  allowNotAssessed = true,
  disabled = false,
}: {
  field: ProfessionSessionField;
  childGoals: readonly AgreedGoal[];
  selectedGoals: readonly string[];
  goalStatuses: Record<string, GoalSessionStatus>;
  onToggleGoal: (goalId: string) => void;
  onGoalStatusChange: (goalId: string, status: GoalSessionStatus) => void;
  allowNotAssessed?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <AgreedGoalPicker
        goals={childGoals}
        selectedIds={selectedGoals}
        onToggle={onToggleGoal}
        label={field.label}
        disabled={disabled}
      />
      {field.goal_progress_status && selectedGoals.length > 0 && (
        <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-3">
          {selectedGoals.map((goalId) => {
            const goal = childGoals.find((item) => item.id === goalId);
            if (!goal) return null;
            return (
              <div key={goalId} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 flex-1 text-xs leading-relaxed text-slate-700">
                  {goal.description}
                </span>
                <Select
                   value={goalStatuses[goalId] || "in_progress"}
                   onValueChange={(value) => onGoalStatusChange(goalId, value as GoalSessionStatus)}
                >
                  <SelectTrigger className="h-8 w-[122px] rounded-lg bg-white text-[10px]" data-testid={`select-goal-status-${goalId}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent dir="rtl">
                    {(Object.entries(GOAL_STATUS_LABELS) as [keyof typeof GOAL_STATUS_LABELS, string][]).map(([status, label]) => (
                      <SelectItem key={status} value={status} className="text-xs">
                        {label}
                      </SelectItem>
                    ))}
                    {allowNotAssessed && field.goal_progress_status?.options.some((option) =>
                      option.includes("לא נבדק"),
                    ) && (
                      <SelectItem value="not_assessed" className="text-xs">
                        {field.goal_progress_status?.options.find((option) => option.includes("לא נבדק"))}
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function renderField(
  field: ProfessionSessionField,
  answers: Record<string, AnswerValue>,
  onChange: (fieldId: string, value: AnswerValue) => void,
): ReactNode {
  const value = answers[field.id];
  if (field.type === "multi_select") {
    return (
      <ChoiceList
        field={field}
        value={value}
        onChange={(nextValue) => onChange(field.id, nextValue)}
      />
    );
  }

  if (field.type === "single_select") {
    return (
      <Select
        value={asString(value)}
        onValueChange={(nextValue) => onChange(field.id, nextValue)}
      >
        <SelectTrigger className="h-10 w-full rounded-xl border-slate-200 bg-slate-50 text-right text-xs md:h-11 md:text-sm">
          <SelectValue placeholder="בחר/י..." />
        </SelectTrigger>
        <SelectContent dir="rtl">
          {(field.options || []).map((option) => (
            <SelectItem key={option} value={option} className="text-right text-xs md:text-sm">
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  if (field.type === "long_text") {
    return (
      <Textarea
        value={asString(value)}
        onChange={(event) => onChange(field.id, event.target.value)}
        placeholder={field.placeholder}
        className="min-h-[105px] rounded-2xl border-slate-200 bg-slate-50 text-right text-sm"
      />
    );
  }

  return (
    <Input
      type={field.type === "date" || field.type === "time" ? field.type : "text"}
      value={asString(value)}
      onChange={(event) => onChange(field.id, event.target.value)}
      placeholder={field.placeholder}
      className="h-10 rounded-xl border-slate-200 bg-slate-50 text-xs md:h-11 md:text-sm"
    />
  );
}

export function ProfessionSessionForm({
  form,
  answers,
  onChange,
  childGoals,
  selectedGoals,
  goalStatuses,
  onToggleGoal,
  onGoalStatusChange,
  allowNotAssessed = true,
  disabled = false,
}: ProfessionSessionFormProps) {
  const fieldsById = new Map(getSessionFormFields(form).map((field) => [field.id, field]));
  return (
    <div className="space-y-5">
      {form.sections.map((section) => (
        <section key={section.section_id} className="space-y-3">
          <h3 className="border-b border-primary/10 pb-2 text-right text-sm font-black text-slate-800 md:text-base">
            {section.section_title}
          </h3>
          {section.fields.map((sourceField) => {
            const field = fieldsById.get(sourceField.id) || sourceField;
            if (field.id === "session_date" || field.id === "session_time") {
              return null;
            }
            if (field.id === "worked_goals") {
              return (
                <GoalField
                  key={field.id}
                  field={field}
                  childGoals={childGoals}
                  selectedGoals={selectedGoals}
                  goalStatuses={goalStatuses}
                  onToggleGoal={onToggleGoal}
                  onGoalStatusChange={onGoalStatusChange}
                  allowNotAssessed={allowNotAssessed}
                  disabled={disabled}
                />
              );
            }
            return (
              <div key={field.id} className="space-y-2">
                <FieldLabel field={field} />
                {renderField(field, answers, onChange)}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}