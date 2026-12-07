import React, { Suspense, lazy, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { BookOpenCheck, FileText, Loader2, Share2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InstantShareRedeemer } from "@/components/InstantShareRedeemer";

const SharedWithMe = lazy(() => import("./SharedWithMe"));
const PrivateSharedPlans = lazy(() => import("./PrivateSharedPlans"));
const PrivateEcologicalShares = lazy(() => import("./PrivateEcologicalShares"));

export default function SharedWorkspace() {
  const { pathname } = useLocation();
  const initialTab = useMemo(
    () => pathname.startsWith("/private-shared-plans") ? "plans" : "reports",
    [pathname],
  );

  return (
    <main className="mx-auto max-w-5xl space-y-5" dir="rtl">
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Share2 className="h-6 w-6 text-primary" />
          שיתופים
        </h1>
        <p className="text-sm text-slate-600">
          שיתופים מוגבלים למסמך, לתוכנית או לתל״א האקולוגית שאושרו. הם אינם פותחים גישה לתיק הילד/ה או להרשאות בארגון.
        </p>
      </header>

      <InstantShareRedeemer />

      <Tabs key={initialTab} defaultValue={initialTab} dir="rtl" className="space-y-4">
        <TabsList className="grid h-auto w-full grid-cols-1 gap-1 rounded-xl bg-slate-100 p-1 sm:grid-cols-3">
          <TabsTrigger value="reports" className="min-h-11 gap-2 rounded-lg">
            <FileText className="h-4 w-4" />
            דוחות ותל״אות
          </TabsTrigger>
          <TabsTrigger value="plans" className="min-h-11 gap-2 rounded-lg">
            <Share2 className="h-4 w-4" />
            תוכניות משותפות
          </TabsTrigger>
          <TabsTrigger value="ecological" className="min-h-11 gap-2 rounded-lg">
            <BookOpenCheck className="h-4 w-4" />
            תל״א אקולוגית
          </TabsTrigger>
        </TabsList>

        <TabsContent value="reports" className="mt-0">
          <Suspense fallback={<LoadingSharedContent />}>
            <SharedWithMe />
          </Suspense>
        </TabsContent>
        <TabsContent value="plans" className="mt-0">
          <Suspense fallback={<LoadingSharedContent />}>
            <PrivateSharedPlans />
          </Suspense>
        </TabsContent>
        <TabsContent value="ecological" className="mt-0">
          <Suspense fallback={<LoadingSharedContent />}>
            <PrivateEcologicalShares />
          </Suspense>
        </TabsContent>
      </Tabs>
    </main>
  );
}

function LoadingSharedContent() {
  return (
    <p role="status" className="flex items-center gap-2 py-8 text-sm text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin" />
      טוען שיתופים…
    </p>
  );
}
