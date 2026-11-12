import React, { useEffect, useRef } from "react";
import { useBlocker } from "react-router-dom";
import type { EcoGuard } from "@workspace/stepup-catalog/ecological-panel";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogCancel } from "./ui/alert-dialog";
import { Button } from "./ui/button";

export function EcologicalLeaveGuard({ guard }: { guard: EcoGuard }) {
  const blocker = useBlocker(guard.dirty);
  const asked = useRef(false);
  useEffect(() => {
    if (blocker.state !== "blocked") { asked.current = false; return; }
    if (asked.current) return;
    asked.current = true;
    guard.request(() => blocker.proceed(), () => blocker.reset());
  }, [blocker, guard.request]);
  // Ordinary document links (including links to another artifact) are not router
  // transitions. Intercept only same-window user clicks, never history methods.
  useEffect(() => {
    if (!guard.dirty) return;
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element)?.closest?.("a");
      if (!anchor || anchor.hasAttribute("download") || (anchor.target && anchor.target !== "_self")) return;
      const href = anchor.href;
      if (!/^https?:/.test(href) || href === window.location.href) return;
      event.preventDefault();
      guard.request(() => window.location.assign(href));
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, [guard.dirty, guard.request]);
  return <AlertDialog open={guard.pending} onOpenChange={(open) => { if (!open) void guard.decide("stay"); }}>
    <AlertDialogContent dir="rtl" className="text-right" onEscapeKeyDown={(e) => { if (guard.saving) e.preventDefault(); }}>
      <AlertDialogTitle>יש שינויים שלא נשמרו</AlertDialogTitle>
      <AlertDialogDescription>
        לשמור לפני המעבר? התצפיות והתוכנית שבעריכה יישמרו. תוכנית משותפת תישמר כטיוטה בלבד, ללא אישור סופי.
      </AlertDialogDescription>
      {guard.error && <p role="alert" className="text-sm text-destructive">{guard.error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button disabled={guard.saving} onClick={() => void guard.decide("save")}>{guard.saving ? "שומר..." : "שמירה והמשך"}</Button>
        <Button variant="destructive" disabled={guard.saving} onClick={() => void guard.decide("discard")}>ויתור על השינויים והמשך</Button>
        <AlertDialogCancel disabled={guard.saving} onClick={() => void guard.decide("stay")}>להישאר בעריכה</AlertDialogCancel>
      </div>
    </AlertDialogContent>
  </AlertDialog>;
}
