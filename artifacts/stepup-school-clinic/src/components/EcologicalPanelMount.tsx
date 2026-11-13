import { useMemo } from "react";
import { EcologicalPanel } from "@workspace/stepup-catalog/ecological-panel";
import type { EcoDelivery, EcoDraft, EcoTransport, EcoWorkspace } from "@workspace/stepup-catalog/ecological-types";
import { supabase } from "@/integrations/supabase/client";
import { SchoolClinicApiError } from "@/lib/schoolClinicApi";

async function call(organizationId: string, path: string, init: RequestInit = {}) {
  if (!supabase) throw new SchoolClinicApiError("חיבור Supabase לא מוגדר", undefined, "supabase_unconfigured");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new SchoolClinicApiError("יש להתחבר כדי לפתוח את מרחב הארגון", 401, "not_authenticated");
  const response = await fetch(`/api/${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Organization-Id": organizationId, ...(init.headers ?? {}) },
  });
  if (!response.ok) {
    let body: any = null;
    try { body = await response.json(); } catch { /* non-JSON proxy page */ }
    throw new SchoolClinicApiError(body?.error || `HTTP ${response.status}`, response.status, body?.code, body);
  }
  return response;
}

export function createClinicEcoTransport(organizationId: string, childId: string): EcoTransport {
  const base = `school-clinic/children/${encodeURIComponent(childId)}/ecological`;
  const q = (schoolYear: string, period: string) => `?${new URLSearchParams({ schoolYear, period }).toString()}`;
  return {
    async load(schoolYear, period) {
      return (await (await call(organizationId, `${base}${q(schoolYear, period)}`)).json()) as EcoWorkspace;
    },
    async mutate(schoolYear, period, input) {
      const res = await call(organizationId, `${base}${q(schoolYear, period)}`, { method: "POST", body: JSON.stringify(input) });
      return (await res.json()) as EcoDraft | { ok: true };
    },
    async download(planId, schoolYear, period) {
      const res = await call(organizationId, `${base}/${encodeURIComponent(planId)}/docx${q(schoolYear, period)}`);
      const blob = await res.blob();
      const name = (res.headers.get("content-disposition") || "").match(/filename\*?=(?:UTF-8''|")?([^";]+)/i)?.[1];
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name ? decodeURIComponent(name.replace(/"/g, "")) : `תלא-משותפת-${planId}.docx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    async sendDelivery(planId, schoolYear, period) {
      const response = await call(organizationId, `${base}/${encodeURIComponent(planId)}/delivery${q(schoolYear, period)}`, { method: "POST", body: "{}" });
      return ((await response.json()) as { delivery: EcoDelivery }).delivery;
    },
    async revokeDelivery(planId, schoolYear, period) {
      const response = await call(organizationId, `${base}/${encodeURIComponent(planId)}/delivery${q(schoolYear, period)}`, { method: "DELETE" });
      return ((await response.json()) as { delivery: EcoDelivery }).delivery;
    },
  };
}

export function EcologicalPanelMount({ organizationId, childId }: { organizationId: string; childId: string }) {
  const transport = useMemo(() => createClinicEcoTransport(organizationId, childId), [organizationId, childId]);
  // StepUp brand mark is served by the main StepUp app at the site root.
  return <div style={{ marginTop: 18 }}><EcologicalPanel organizationId={organizationId} childId={childId} transport={transport} logoSrc="/favicon.svg" /></div>;
}
