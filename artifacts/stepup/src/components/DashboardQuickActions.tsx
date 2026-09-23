"use client";

import React, { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import AddChildDialog from "@/components/AddChildDialog";
import SessionDialog from "@/components/SessionDialog";
import InitialObservationDialog from "@/components/InitialObservationDialog";
import ParentConversationDialog from "@/components/ParentConversationDialog";
import {
  ArrowLeft,
  FileText,
  Heart,
  Search,
  Target,
  UserRoundPlus,
  X,
} from "lucide-react";
import type { Child } from "@/lib/models";

type PickerMode = "iep" | "parent-summary" | "documentation" | null;
type DocumentationType = "session" | "observation" | "parent-conversation";

interface DashboardQuickActionsProps {
  children: Child[];
  childrenLoading?: boolean;
  childrenRefreshing?: boolean;
  childrenError?: unknown;
  onRetryChildren?: () => void | Promise<unknown>;
  profession?: string | null;
  addChildDisabled?: boolean;
  onChildAdded: () => void | Promise<void>;
  onParentSummary: (childId: string) => void;
  onDocumentationSuccess: () => void;
  onOpenChild: (childId: string, query?: string) => void;
}

const actionCardClass =
  "group relative flex min-h-[106px] flex-col items-start justify-between overflow-hidden rounded-2xl border bg-white p-3 text-right shadow-[0_8px_24px_-18px_rgba(25,63,75,0.38)] transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-18px_rgba(25,63,75,0.42)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";

const DashboardQuickActions = ({
  children,
  childrenLoading = false,
  childrenRefreshing = false,
  childrenError,
  onRetryChildren,
  profession,
  addChildDisabled = false,
  onChildAdded,
  onParentSummary,
  onDocumentationSuccess,
  onOpenChild,
}: DashboardQuickActionsProps) => {
  const [pickerMode, setPickerMode] = useState<PickerMode>(null);
  const [pickerSearch, setPickerSearch] = useState("");
  const [iepChildId, setIepChildId] = useState<string | null>(null);
  const [documentationChildId, setDocumentationChildId] = useState<string | null>(null);
  const [documentationType, setDocumentationType] = useState<DocumentationType | null>(null);
  const [documentationTypePickerOpen, setDocumentationTypePickerOpen] = useState(false);

  const selectedIepChild = children.find((child) => child.id === iepChildId);
  const selectedDocumentationChild = children.find((child) => child.id === documentationChildId);

  const filteredChildren = useMemo(() => {
    const query = pickerSearch.trim().toLocaleLowerCase();
    if (!query) return children;
    return children.filter((child) => child.name.toLocaleLowerCase().includes(query));
  }, [children, pickerSearch]);

  const openPicker = (mode: Exclude<PickerMode, null>) => {
    setPickerMode(mode);
    setPickerSearch("");
  };

  const closePicker = () => {
    setPickerMode(null);
    setPickerSearch("");
  };

  const selectChild = (childId: string) => {
    if (pickerMode === "iep") setIepChildId(childId);
    if (pickerMode === "documentation") setDocumentationChildId(childId);
    if (pickerMode === "parent-summary") onParentSummary(childId);
    closePicker();
  };

  const openDocumentationTypePicker = () => {
    setDocumentationTypePickerOpen(true);
  };

  const selectDocumentationType = (type: DocumentationType) => {
    setDocumentationType(type);
    setDocumentationTypePickerOpen(false);
    openPicker("documentation");
  };

  const closeDocumentationFlow = () => {
    setDocumentationChildId(null);
    setDocumentationType(null);
  };

  const continueAfterAddingChild = async (childId: string) => {
    const mode = pickerMode;
    await onChildAdded();

    if (mode === "iep") {
      setIepChildId(childId);
      closePicker();
      return;
    }
    if (mode === "documentation") {
      setDocumentationChildId(childId);
      closePicker();
      return;
    }
    if (mode === "parent-summary") {
      closePicker();
      onParentSummary(childId);
    }
  };

  return (
    <section
      dir="rtl"
      aria-labelledby="dashboard-quick-actions-title"
      data-testid="dashboard-quick-actions"
      className="relative overflow-hidden rounded-3xl border border-[#d7e6e8] bg-[#eef7f6] p-3 shadow-[0_18px_45px_-30px_rgba(25,63,75,0.5)] sm:p-4"
    >
      <div className="pointer-events-none absolute -left-14 -top-16 h-36 w-36 rounded-full bg-[#d5ece9] opacity-70" />
      <div className="relative mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold tracking-[0.12em] text-[#527477]">הקיצורים שעושים סדר</p>
          <h2 id="dashboard-quick-actions-title" className="mt-1 text-xl font-bold text-[#173f49]">
            מה בא לך לעשות עכשיו?
          </h2>
        </div>
        <p className="max-w-xs text-xs leading-5 text-[#527477]">
          ארבעה קיצורים שימושיים — בלי לחפש ובלי להסתבך.
        </p>
      </div>

      <div className="relative grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className={`${actionCardClass} border-[#b9dcd8]`} data-testid="quick-action-new-patient">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#d8efeb] text-[#176b68]">
              <UserRoundPlus className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-bold text-[#173f49]">מתחילים מכאן?</h3>
              <p className="mt-1 text-xs leading-5 text-slate-500">פותחים כרטיס חדש ויוצאים לדרך.</p>
            </div>
          </div>
            <AddChildDialog
            onSuccess={onChildAdded}
            disabled={addChildDisabled}
            trigger={
              <Button
                type="button"
                disabled={addChildDisabled}
                 className="h-9 w-full gap-2 rounded-xl bg-[#176b68] px-3 text-xs shadow-sm hover:bg-[#125b59]"
                data-testid="button-quick-action-add-patient"
              >
                 <UserRoundPlus className="h-3.5 w-3.5" aria-hidden="true" />
                יאללה, כרטיס חדש · פתיחת כרטיס חדש
              </Button>
            }
          />
        </div>

        <button
          type="button"
          className={`${actionCardClass} border-[#d8d5ee]`}
          onClick={() => openPicker("iep")}
          data-testid="button-quick-action-iep"
          aria-haspopup="dialog"
        >
          <div className="flex w-full items-start justify-between gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#eceafa] text-[#625c98]">
              <Target className="h-4 w-4" aria-hidden="true" />
            </span>
            <ArrowLeft className="mt-1 h-4 w-4 text-[#8c88b4] transition-transform group-hover:-translate-x-1" aria-hidden="true" />
          </div>
          <span>
            <span className="block font-bold text-[#173f49]">בונים תל״א</span>
            <span className="mt-1 block text-xs leading-5 text-slate-500">תוכנית חדשה או ממשיכים מאיפה שעצרנו.</span>
          </span>
        </button>

        <button
          type="button"
          className={`${actionCardClass} border-[#efd9cf]`}
          onClick={() => openPicker("parent-summary")}
          data-testid="button-quick-action-parent-summary"
          aria-haspopup="dialog"
        >
          <div className="flex w-full items-start justify-between gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f9e9e1] text-[#a9654f]">
              <Heart className="h-4 w-4" aria-hidden="true" />
            </span>
            <ArrowLeft className="mt-1 h-4 w-4 text-[#c49382] transition-transform group-hover:-translate-x-1" aria-hidden="true" />
          </div>
          <span>
            <span className="block font-bold text-[#173f49]">מעדכנים את ההורים · סיכום להורים</span>
            <span className="mt-1 block text-xs leading-5 text-slate-500">סיכום נעים וברור, בלי להתחיל מאפס.</span>
          </span>
        </button>

        <button
          type="button"
          className={`${actionCardClass} border-[#d5e1ec]`}
          onClick={openDocumentationTypePicker}
          data-testid="button-quick-action-documentation"
          aria-haspopup="dialog"
        >
          <div className="flex w-full items-start justify-between gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e6eff6] text-[#3f6f89]">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </span>
            <ArrowLeft className="mt-1 h-4 w-4 text-[#7e9caf] transition-transform group-hover:-translate-x-1" aria-hidden="true" />
          </div>
          <span>
            <span className="block font-bold text-[#173f49]">מתעדים בכיף · תיעוד</span>
            <span className="mt-1 block text-xs leading-5 text-slate-500">מפגש, תצפית או שיחת הורים — הכול במקום.</span>
          </span>
        </button>
      </div>

      {selectedIepChild ? (
        <div className="relative mt-3 flex flex-col gap-3 rounded-2xl border border-[#d8d5ee] bg-white/80 p-3 sm:flex-row sm:items-center sm:justify-between" data-testid="quick-action-iep-followup">
          <div className="flex items-center gap-2 text-sm text-[#173f49]">
            <Target className="h-4 w-4 text-[#625c98]" aria-hidden="true" />
            <span>נבחר/ה: <strong>{selectedIepChild.name}</strong></span>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              size="sm"
              className="gap-2 rounded-xl"
              onClick={() => onOpenChild(selectedIepChild.id, "?action=iep")}
              data-testid="button-quick-action-new-iep"
            >
              <Target className="h-4 w-4" aria-hidden="true" />
              תל״א חדשה
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-2 rounded-xl"
              onClick={() => onOpenChild(selectedIepChild.id, "?report=1")}
              data-testid="button-quick-action-existing-iep"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              פתיחת תל״א קיימת
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-9 w-9 shrink-0 rounded-xl"
              onClick={() => setIepChildId(null)}
              aria-label="סגירת בחירת תל״א"
              data-testid="button-close-quick-action-iep"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      {selectedDocumentationChild && documentationType === "session" ? (
        <SessionDialog
          childId={selectedDocumentationChild.id}
          childName={selectedDocumentationChild.name}
          profession={profession}
          open
          onOpenChange={(open) => {
            if (!open) closeDocumentationFlow();
          }}
          onSuccess={onDocumentationSuccess}
        />
      ) : null}

      {selectedDocumentationChild && documentationType === "observation" ? (
        <InitialObservationDialog
          child={selectedDocumentationChild}
          open
          onOpenChange={(open) => {
            if (!open) closeDocumentationFlow();
          }}
          onSuccess={onDocumentationSuccess}
        />
      ) : null}

      {selectedDocumentationChild && documentationType === "parent-conversation" ? (
        <ParentConversationDialog
          child={selectedDocumentationChild}
          open
          onOpenChange={(open) => {
            if (!open) closeDocumentationFlow();
          }}
          onSuccess={onDocumentationSuccess}
        />
      ) : null}

      <Dialog
        open={documentationTypePickerOpen}
        onOpenChange={setDocumentationTypePickerOpen}
      >
        <DialogContent dir="rtl" className="w-[calc(100%-2rem)] max-w-md rounded-3xl p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-right text-xl text-[#173f49]">בחירת סוג תיעוד</DialogTitle>
            <DialogDescription className="text-right text-sm leading-6">
              בחר/י את סוג התיעוד, ולאחר מכן את המטופל/ת.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 sm:grid-cols-3">
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-16 justify-start gap-2 rounded-xl px-3 text-right"
              onClick={() => selectDocumentationType("session")}
              data-testid="button-quick-document-type-session"
            >
              <FileText className="h-4 w-4 text-[#176b68]" aria-hidden="true" />
              תיעוד מפגש
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-16 justify-start gap-2 rounded-xl px-3 text-right"
              onClick={() => selectDocumentationType("observation")}
              data-testid="button-quick-document-type-observation"
            >
              <Target className="h-4 w-4 text-[#625c98]" aria-hidden="true" />
              תצפית
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-16 justify-start gap-2 rounded-xl px-3 text-right"
              onClick={() => selectDocumentationType("parent-conversation")}
              data-testid="button-quick-document-type-parent-conversation"
            >
              <Heart className="h-4 w-4 text-[#a9654f]" aria-hidden="true" />
              שיחת הורים
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={pickerMode !== null} onOpenChange={(open) => !open && closePicker()}>
        <DialogContent dir="rtl" className="w-[calc(100%-2rem)] max-w-md rounded-3xl p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-right text-xl text-[#173f49]">
              {pickerMode === "iep"
                ? "בחירת מטופל/ת לתל״א"
                : pickerMode === "parent-summary"
                  ? "בחירת מטופל/ת לסיכום להורים"
                  : "בחירת מטופל/ת לתיעוד"}
            </DialogTitle>
            <DialogDescription className="text-right text-sm leading-6">
              בחר/י כרטיס כדי להמשיך. אפשר לחפש לפי שם.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute right-3 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
              <Input
                value={pickerSearch}
                onChange={(event) => setPickerSearch(event.target.value)}
                placeholder="חיפוש מטופל/ת"
                className="h-11 rounded-xl border-slate-200 bg-slate-50 pr-9"
                autoFocus
                data-testid="input-quick-action-child-search"
                aria-label="חיפוש מטופל/ת"
              />
            </div>
            <div className="max-h-64 space-y-2 overflow-y-auto" role="listbox" aria-label="רשימת מטופלים">
              {childrenLoading ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500" role="status">
                  טוען את רשימת המטופלים...
                </div>
              ) : childrenError ? (
                <div
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-6 text-center text-sm text-red-800"
                  role="alert"
                  data-testid="error-quick-action-children"
                >
                  <p>לא הצלחנו לטעון את רשימת המטופלים.</p>
                  <p className="mt-1 text-xs text-red-700">אפשר לנסות שוב בלי לסגור את החלון.</p>
                  {onRetryChildren ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-4 h-10 rounded-xl border-red-300 bg-white px-4 text-sm text-red-800 hover:bg-red-100"
                      onClick={() => void onRetryChildren()}
                      disabled={childrenRefreshing}
                      data-testid="button-quick-action-retry-children"
                    >
                      {childrenRefreshing ? "טוען מחדש..." : "ניסיון חוזר"}
                    </Button>
                  ) : null}
                </div>
              ) : filteredChildren.length > 0 ? (
                filteredChildren.map((child) => (
                  <button
                    key={child.id}
                    type="button"
                    className="flex min-h-12 w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3 text-right text-sm font-semibold text-[#173f49] transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    onClick={() => selectChild(child.id)}
                    role="option"
                    data-testid={`button-quick-action-child-${child.id}`}
                  >
                    <span>{child.name}</span>
                    <ArrowLeft className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  </button>
                ))
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500" data-testid="empty-quick-action-children">
                   {children.length === 0 ? (
                     <>
                       <p>כדי להמשיך, צריך להוסיף מטופל/ת לכרטיסים שלך.</p>
                       {!addChildDisabled ? (
                         <AddChildDialog
                           onSuccess={continueAfterAddingChild}
                           navigateOnSuccess={false}
                           trigger={
                             <Button
                               type="button"
                               className="mt-4 h-10 gap-2 rounded-xl bg-[#176b68] px-4 text-sm shadow-sm hover:bg-[#125b59]"
                               data-testid="button-quick-action-add-patient-empty"
                             >
                               <UserRoundPlus className="h-4 w-4" aria-hidden="true" />
                               הוספת מטופל/ת
                             </Button>
                           }
                         />
                       ) : null}
                     </>
                   ) : "לא נמצאו מטופלים תואמים."}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
};

export default DashboardQuickActions;