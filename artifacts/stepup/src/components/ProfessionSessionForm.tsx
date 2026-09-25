import React, { type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { GoalStatus } from "@/lib/goal-progress";
import type {
  ProfessionSessionField,
  ProfessionSessionFormDefinition,
} from "@/utils/profession-session-form-schema";

type AnswerValue = string | string[];

interface ProfessionSessionFormProps {
  readonly form: ProfessionSessionFormDefinition;
  readonly answers: Record<string, AnswerValue>;
  readonly onChange: (fieldId: string, value: AnswerValue) => void;
  readonly childGoals: readonly { id: string; description: string }[];
  readonly selectedGoals: readonly string[];
  readonly goalStatuses: Record<string, GoalStatus>;
  readonly onToggleGoal: (goalId: string) => void;
  readonly onGoalStatusChange: (goalId: string, status: GoalStatus) => void;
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
                    : [...selected, option],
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
}: {
  field: ProfessionSessionField;
  childGoals: readonly { id: string; description: string }[];
  selectedGoals: readonly string[];
  goalStatuses: Record<string, GoalStatus>;
  onToggleGoal: (goalId: string) => void;
  onGoalStatusChange: (goalId: string, status: GoalStatus) => void;
}) {
  return (
    <div className="space-y-2">
      <FieldLabel field={field} />
      {childGoals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-500">
          אין כרגע מטרות מאושרות להצגה. אפשר להמשיך בתיעוד המפגש ולמלא את שאר השדות.
        </div>
      ) : (
        <div className="max-h-[190px] space-y-2 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50 p-3">
          {childGoals.map((goal) => {
            const checked = selectedGoals.includes(goal.id);
            return (
              <label
                key={goal.id}
                className="flex cursor-pointer items-start gap-2 rounded-lg p-1.5 hover:bg-white"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleGoal(goal.id)}
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
                <span className="flex-1 text-xs leading-relaxed text-slate-600">
                  {goal.description}
                </span>
                {checked && field.goal_progress_status && (
                  <Select
                    value={goalStatuses[goal.id] || "in_progress"}
                    onValueChange={(value) =>
                      onGoalStatusChange(goal.id, value as GoalStatus)
                    }
                  >
                    <SelectTrigger className="h-8 w-[122px] rounded-lg bg-white text-[10px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      {field.goal_progress_status.options.map((option, index) => (
                        <SelectItem
                          key={option}
                          value={(["not_started", "in_progress", "achieved"] as const)[
                            Math.min(index, 2)
                          ]}
                          className="text-xs"
                        >
                          {option}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </label>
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
}: ProfessionSessionFormProps) {
  return (
    <div className="space-y-5">
      {form.sections.map((section) => (
        <section key={section.section_id} className="space-y-3">
          <h3 className="border-b border-primary/10 pb-2 text-right text-sm font-black text-slate-800 md:text-base">
            {section.section_title}
          </h3>
          {section.fields.map((field) => {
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