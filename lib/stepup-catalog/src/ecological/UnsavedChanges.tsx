import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { errorMessage } from "./util";

type Editor = { dirty: () => boolean; save: () => Promise<void>; discard: () => void };
export type EcoGuard = {
  dirty: boolean;
  pending: boolean;
  saving: boolean;
  error: string | null;
  request: (proceed: () => void, cancel?: () => void, ids?: string[]) => void;
  decide: (choice: "save" | "discard" | "stay") => Promise<void>;
};
const Context = createContext<{
  register: (id: string, editor: Editor) => () => void;
  changed: () => void;
  request: EcoGuard["request"];
} | null>(null);

export function UnsavedChanges({ children, bridge }: {
  children: React.ReactNode; bridge?: (guard: EcoGuard) => React.ReactNode;
}) {
  const editors = useRef(new Map<string, Editor>());
  const [, update] = useState(0);
  const changed = useCallback(() => update((n) => n + 1), []);
  const transaction = useRef<{ proceed: () => void; cancel?: () => void; ids?: string[] } | null>(null);
  const lock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const selected = (ids?: string[]) => [...editors.current].filter(([id]) => !ids || ids.includes(id)).map(([, editor]) => editor);
  const register = useCallback((id: string, editor: Editor) => {
    editors.current.set(id, editor); changed();
    return () => { if (editors.current.get(id) === editor) editors.current.delete(id); changed(); };
  }, [changed]);
  const request = useCallback<EcoGuard["request"]>((proceed, cancel, ids) => {
    if (transaction.current) { cancel?.(); return; }
    if (!selected(ids).some((editor) => editor.dirty())) { proceed(); return; }
    // Other catalog hosts retain a basic discard warning until they supply
    // their own bridge. StepUp supplies the full save/discard/stay dialog.
    if (!bridge) {
      if (window.confirm("יש שינויים שלא נשמרו. לוותר עליהם ולהמשיך?")) proceed(); else cancel?.();
      return;
    }
    transaction.current = { proceed, cancel, ids }; setError(null); changed();
  }, [changed, !!bridge]);
  const dirty = selected().some((editor) => editor.dirty());
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!selected().some((editor) => editor.dirty())) return;
      event.preventDefault(); event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const decide: EcoGuard["decide"] = async (choice) => {
    const current = transaction.current;
    if (!current || lock.current) return;
    if (choice === "stay") {
      transaction.current = null; setError(null); current.cancel?.(); changed(); return;
    }
    lock.current = true; setError(null); changed();
    try {
      for (const editor of selected(current.ids)) {
        if (!editor.dirty()) continue;
        if (choice === "save") await editor.save(); else editor.discard();
      }
      if (choice === "save" && selected(current.ids).some((editor) => editor.dirty())) {
        throw new Error("נוספו שינויים בזמן השמירה. יש לשמור שוב או להישאר בעריכה.");
      }
      transaction.current = null;
      current.proceed();
    } catch (e) {
      setError(`${errorMessage(e, "השמירה נכשלה")} השינויים שלא נשמרו נשארו בטופס. ניתן לנסות שוב או להישאר בעריכה.`);
    } finally { lock.current = false; changed(); }
  };
  return <Context.Provider value={{ register, changed, request }}>
    {children}
    {bridge?.({ dirty, pending: !!transaction.current, saving: lock.current, error, request, decide })}
  </Context.Provider>;
}

export function useEcoTransition() { return useContext(Context)?.request ?? ((proceed: () => void) => proceed()); }

/** The registry holds live callbacks, never clinical content or browser-storage drafts. */
export function useEcoEditor(id: string, editor: Editor, signature: string) {
  const context = useContext(Context);
  const live = useRef(editor);
  live.current = editor;
  const register = context?.register;
  const changed = context?.changed;
  useEffect(() => register?.(id, {
    dirty: () => live.current.dirty(),
    save: () => live.current.save(),
    discard: () => live.current.discard(),
  }), [id, register]);
  useEffect(() => { changed?.(); }, [signature, changed]);
}
