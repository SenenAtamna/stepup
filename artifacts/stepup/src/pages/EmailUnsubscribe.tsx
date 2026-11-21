import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MailCheck, MailX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { invokeApi } from "@/lib/apiClient";

type UnsubscribeState = "ready" | "submitting" | "done" | "invalid" | "error";

export default function EmailUnsubscribe() {
  const [token, setToken] = useState("");
  const [state, setState] = useState<UnsubscribeState>("ready");
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    const value = new URLSearchParams(hash).get("token") ?? "";
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(value)) {
      setState("invalid");
      return;
    }
    setToken(value);
    // Keep the one-time token out of the visible address bar and browser history.
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  }, []);

  const unsubscribe = async () => {
    if (!token) {
      setState("invalid");
      return;
    }
    setState("submitting");
    const { error } = await invokeApi(
      "email-marketing-unsubscribe",
      { token },
      { allowAnon: true },
    );
    if (error) {
      setState("error");
      return;
    }
    setToken("");
    setState("done");
  };

  return (
    <main
      className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-teal-50/40 to-white px-4 py-12"
      dir="rtl"
    >
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-xl shadow-slate-900/5 sm:p-10">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
          {state === "done" ? <MailCheck className="h-7 w-7" /> : <MailX className="h-7 w-7" />}
        </div>
        <p className="mt-5 text-sm font-bold tracking-[0.18em] text-teal-700">STEPUP</p>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">
          {state === "done" ? "הוסרת מרשימת העדכונים" : "הסרה מעדכוני STEPUP"}
        </h1>
        {state === "done" ? (
          <p className="mt-3 leading-7 text-slate-600">
            לא נשלח אליך עוד עדכון שיווקי במייל. הודעות חיוניות הקשורות לחשבון עשויות להישלח כרגיל.
          </p>
        ) : state === "invalid" ? (
          <p role="alert" className="mt-3 leading-7 text-slate-600">
            קישור ההסרה חסר או אינו תקין. אפשר לנהל את ההעדפה מתוך הגדרות החשבון.
          </p>
        ) : state === "error" ? (
          <p role="alert" className="mt-3 leading-7 text-slate-600">
            לא הצלחנו לעדכן את ההעדפה כרגע. נסה שוב בעוד רגע.
          </p>
        ) : (
          <p className="mt-3 leading-7 text-slate-600">
            לחיצה על הכפתור תסיר אותך מעדכונים במייל. אין צורך להתחבר לחשבון; הדבר לא ישפיע על הודעות חשבון חיוניות.
          </p>
        )}

        {state === "ready" || state === "submitting" || state === "error" ? (
          <Button
            type="button"
            onClick={() => void unsubscribe()}
            disabled={state === "submitting" || !token}
            className="mt-6 w-full"
          >
            {state === "submitting" ? "מעדכן…" : state === "error" ? "ניסיון הסרה נוסף" : "הסרה מעדכונים"}
          </Button>
        ) : null}
        {state === "invalid" || state === "done" ? (
          <Button asChild variant="outline" className="mt-6 w-full">
            <Link to="/">חזרה ל-StepUp</Link>
          </Button>
        ) : null}
      </section>
    </main>
  );
}
