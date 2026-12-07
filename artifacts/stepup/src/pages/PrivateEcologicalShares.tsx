import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { listPrivateEcologicalShares, type PrivateEcologicalShareEntry } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { BookOpenCheck, Loader2, UserRound } from "lucide-react";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat("he-IL", { dateStyle: "short" }).format(date);
}

export default function PrivateEcologicalShares() {
  const navigate = useNavigate();
  const [shares, setShares] = useState<PrivateEcologicalShareEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listPrivateEcologicalShares();
      setShares(result.shares);
    } catch {
      setError("לא ניתן לטעון כרגע תל״אות אקולוגיות ששיתפו איתך.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return <section className="space-y-3" data-testid="private-ecological-shares">
    <header>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <BookOpenCheck className="h-5 w-5 text-primary" />
        תל״אות אקולוגיות פרטיות
      </h2>
      <p className="mt-1 text-sm text-slate-600">השיתופים כאן מוגבלים לתל״א ולתצפיות שאושרו, ללא גישה לתיק הילד/ה.</p>
    </header>
    {error && <Card className="border-red-200 bg-red-50"><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-red-800">
      <p role="alert">{error}</p>
      <Button type="button" variant="outline" onClick={() => void load()} disabled={loading}>ניסיון חוזר</Button>
    </CardContent></Card>}
    {loading && <p role="status" className="flex items-center gap-2 text-sm text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin" />טוען שיתופים…
    </p>}
    {!loading && !error && shares.length === 0 && <Card className="border-dashed">
      <CardContent className="py-10 text-center text-sm text-slate-500">אין כרגע תל״אות אקולוגיות ששיתפו איתך.</CardContent>
    </Card>}
    {!loading && !error && shares.map((share) => <Card key={share.accessId} className="hover:shadow-sm" data-testid={`private-ecological-share-${share.accessId}`}>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <strong>{share.childName} · תל״א אקולוגית</strong>
          <p className="mt-1 flex items-center gap-1 text-sm text-slate-500">
            <UserRound className="h-4 w-4" />
            {share.ownerName} · {share.role === "contributor" ? "הרשאת תצפית מקצועית" : "צפייה בלבד"} · שותף/ה בתאריך {formatDate(share.createdAt)}
          </p>
        </div>
        <Button type="button" onClick={() => navigate(`/private-ecological/${encodeURIComponent(share.childId)}?accessId=${encodeURIComponent(share.accessId)}`)}
          data-testid={`button-open-private-ecological-share-${share.accessId}`}>
          פתיחת התל״א
        </Button>
      </CardContent>
    </Card>)}
  </section>;
}
