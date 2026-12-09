import React, { useEffect, useState } from "react";
import { Loader2, Pencil, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { invokeApi } from "@/lib/apiClient";
import { showSuccess } from "@/utils/toast";

const CHILD_STATUSES = ["פעיל", "ממתין לשיבוץ", "בתהליך קליטה"] as const;
type ChildStatus = typeof CHILD_STATUSES[number];

type ChildDetails = {
  id: string;
  name: string;
  age?: number;
  classId?: string | null;
  className?: string;
  status?: string;
};

type ManagedClass = {
  id: string;
  name: string;
  kind: "class" | "group";
  schoolYear: string | null;
  isActive: boolean;
};

type Props = {
  child: ChildDetails;
  organizationId: string;
  onSaved: () => Promise<void> | void;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
};

function isChildStatus(value: string | undefined): value is ChildStatus {
  return CHILD_STATUSES.includes(value as ChildStatus);
}

export function OrganizationEditChildDetailsDialog({
  child,
  organizationId,
  onSaved,
  trigger,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
}: Props) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (nextOpen: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
  };
  const [name, setName] = useState(child.name);
  const [age, setAge] = useState(child.age === undefined ? "" : String(child.age));
  const [className, setClassName] = useState(child.className || "");
  const [classId, setClassId] = useState(child.classId || "");
  const [classes, setClasses] = useState<ManagedClass[]>([]);
  const [classesLoading, setClassesLoading] = useState(false);
  const [classesSetupRequired, setClassesSetupRequired] = useState(false);
  const [classesError, setClassesError] = useState("");
  const [status, setStatus] = useState<ChildStatus>(
    isChildStatus(child.status) ? child.status : "פעיל",
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(child.name);
    setAge(child.age === undefined ? "" : String(child.age));
    setClassName(child.className || "");
    setClassId(child.classId || "");
    setStatus(isChildStatus(child.status) ? child.status : "פעיל");
    setError("");
  }, [open, child.id, child.name, child.age, child.classId, child.className, child.status]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setClassesLoading(true);
    setClassesError("");
    void invokeApi("school-clinic/classes", {}, {
      method: "GET",
      query: { organization_id: organizationId },
    }).then((result) => {
      if (!active) return;
      if (result.error || result.data?.error) {
        setClassesError(result.data?.error || result.error?.message || "לא ניתן לטעון את הכיתות בארגון.");
        return;
      }
      const nextClasses = Array.isArray(result.data?.classes) ? result.data.classes : [];
      setClasses(nextClasses);
      setClassesSetupRequired(result.data?.setupRequired === true);
      const linked = child.classId && nextClasses.some((item: ManagedClass) => item.id === child.classId)
        ? child.classId
        : nextClasses.find((item: ManagedClass) =>
            item.isActive
            &&
            item.name.trim().replace(/\s+/gu, " ").toLocaleLowerCase("he")
              === (child.className || "").trim().replace(/\s+/gu, " ").toLocaleLowerCase("he"),
          )?.id;
      setClassId(linked || (child.className ? "__legacy__" : ""));
    }).catch(() => {
      if (active) setClassesError("לא ניתן לטעון את הכיתות בארגון. נסו שוב.");
    }).finally(() => {
      if (active) setClassesLoading(false);
    });
    return () => { active = false; };
  }, [open, organizationId, child.classId, child.className]);

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const trimmedName = name.trim();
    const trimmedClassName = className.trim();
    const numericAge = Number(age);
    if (!trimmedName || trimmedName.length > 200) {
      setError("יש להזין שם תקין לילד/ה.");
      return;
    }
    if (!Number.isInteger(numericAge) || numericAge < 1 || numericAge > 30) {
      setError("יש להזין גיל שלם בין 1 ל־30.");
      return;
    }
    if (className.length > 100) {
      setError("שם הכיתה או הקבוצה ארוך מדי.");
      return;
    }
    if (classesError || classesLoading) {
      setError("יש להמתין לטעינת הכיתות לפני שמירת הפרטים.");
      return;
    }
    const selectedClass = classes.find((item) => item.id === classId);
    const selectedClassName = classesSetupRequired
      ? trimmedClassName
      : selectedClass?.name ?? (classId === "__legacy__" ? trimmedClassName : "");
    const selectedClassId = classesSetupRequired || classId === "__legacy__" ? undefined : classId || null;

    setSaving(true);
    setError("");
    try {
      const result = await invokeApi(
        `school-clinic/children/${child.id}`,
        { name: trimmedName, age: numericAge, classId: selectedClassId, className: selectedClassName, status },
        { method: "PATCH", organizationId },
      );
      if (result.error || result.data?.error) {
        setError(result.data?.error || result.error?.message || "לא ניתן לשמור את פרטי הילד/ה.");
        return;
      }
      await onSaved();
      setOpen(false);
      showSuccess("פרטי הילד/ה עודכנו בתיק הארגוני");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "לא ניתן לשמור את פרטי הילד/ה.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!hideTrigger && (
        <DialogTrigger asChild>
          {trigger || (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-2 whitespace-normal"
              data-testid="button-edit-organization-child-details"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              עריכת פרטי הילד/ה
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent dir="rtl" data-testid="dialog-edit-organization-child-details">
        <DialogHeader>
          <DialogTitle>עריכת פרטי הילד/ה</DialogTitle>
          <DialogDescription>
            אפשר לעדכן את השם, הגיל, הכיתה או המסגרת והסטטוס. שיוכי הצוות נשארים ללא שינוי.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={save} noValidate>
          <div className="space-y-2">
            <Label htmlFor="organization-child-edit-name">שם הילד/ה</Label>
            <Input
              id="organization-child-edit-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={200}
              required
              data-testid="input-organization-child-edit-name"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="organization-child-edit-age">גיל</Label>
              <Input
                id="organization-child-edit-age"
                type="number"
                min={1}
                max={30}
                step={1}
                inputMode="numeric"
                value={age}
                onChange={(event) => setAge(event.target.value)}
                required
                data-testid="input-organization-child-edit-age"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="organization-child-edit-class">כיתה או קבוצה</Label>
              {classesSetupRequired ? (
                <>
                  <Input
                    id="organization-child-edit-class"
                    value={className}
                    onChange={(event) => setClassName(event.target.value)}
                    maxLength={100}
                    data-testid="input-organization-child-edit-class"
                  />
                  <p className="text-xs text-muted-foreground">הכיתות המנוהלות יופעלו לאחר התקנת עדכון הנתונים; הערך הקיים יישמר.</p>
                </>
              ) : (
                <select
                  id="organization-child-edit-class"
                  value={classId}
                  disabled={classesLoading || Boolean(classesError)}
                  onChange={(event) => {
                    setClassId(event.target.value);
                    const next = classes.find((item) => item.id === event.target.value);
                    if (next) setClassName(next.name);
                    else if (!event.target.value) setClassName("");
                  }}
                  className="min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  data-testid="select-organization-child-edit-class"
                >
                  <option value="">ללא שיוך לכיתה או לקבוצה</option>
                  {classId === "__legacy__" ? <option value="__legacy__">ערך קודם: {className}</option> : null}
                  {classes.map((item) => (
                    <option key={item.id} value={item.id} disabled={!item.isActive && item.id !== child.classId}>
                      {item.name}{item.schoolYear ? ` · ${item.schoolYear}` : ""}{item.isActive ? "" : " · מאורכבת"}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
          {classesError ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm leading-5 text-red-800" data-testid="organization-child-classes-error">{classesError}</p> : null}
          <div className="space-y-2">
            <Label htmlFor="organization-child-edit-status">סטטוס בתיק</Label>
            <select
              id="organization-child-edit-status"
              value={status}
              onChange={(event) => setStatus(event.target.value as ChildStatus)}
              className="min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              data-testid="select-organization-child-edit-status"
            >
              {CHILD_STATUSES.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </div>
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm leading-5 text-red-800" data-testid="organization-child-edit-error">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              ביטול
            </Button>
            <Button type="submit" disabled={saving || classesLoading || Boolean(classesError)} className="gap-2" data-testid="button-save-organization-child-details">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
              {saving ? "שומר/ת..." : "שמירת פרטים"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
