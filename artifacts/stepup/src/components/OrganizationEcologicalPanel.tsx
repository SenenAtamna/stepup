import { useMemo } from "react";
import { EcologicalPanel } from "@workspace/stepup-catalog/ecological-panel";
import type { EcoDraft, EcoTransport, EcoWorkspace } from "@workspace/stepup-catalog/ecological-types";
import { downloadApiBlob, invokeApi } from "@/lib/apiClient";
import { buildExportFilename } from "@/lib/export-filename";
import { deliverDocxDocument } from "@/lib/docx-delivery";
import { useAuth } from "./AuthProvider";
import { EcologicalLeaveGuard } from "./EcologicalLeaveGuard";
import { ClinicalWorkDisclaimer } from "@/components/ClinicalWorkDisclaimer";
import { STEPUP_LOGO_SRC } from "@/components/BrandMark";

function fail(error: any, data: any): never {
  const err = new Error(data?.error || error?.message || "הבקשה נכשלה") as Error & { status?: number };
  err.status = error?.status;
  throw err;
}

export function createStepUpEcoTransport(
  organizationId: string,
  childId: string,
  childName?: string | null,
): EcoTransport {
  const route = `school-clinic/children/${encodeURIComponent(childId)}/ecological`;
  return {
    async load(schoolYear, period) {
      const { data, error } = await invokeApi(route, {}, { method: "GET", query: { schoolYear, period }, organizationId });
      if (error || data?.error) fail(error, data);
      return data as EcoWorkspace;
    },
    async mutate(schoolYear, period, input) {
      const { data, error } = await invokeApi(route, input as unknown as Record<string, unknown>, { method: "POST", query: { schoolYear, period }, organizationId });
      if (error || data?.error) fail(error, data);
      return data as EcoDraft | { ok: true };
    },
    async download(planId, schoolYear, period) {
      const { blob, error } = await downloadApiBlob(`${route}/${encodeURIComponent(planId)}/docx`, { query: { schoolYear, period }, organizationId });
      if (error || !blob) fail(error, null);
      deliverDocxDocument({
        blob,
        fileName: buildExportFilename("תל״א אקולוגית", childName, "docx"),
        title: "תל״א אקולוגית",
      });
    },
    async sendDelivery(planId, schoolYear, period) {
      const { data, error } = await invokeApi(`${route}/${encodeURIComponent(planId)}/delivery`, {}, {
        method: "POST", query: { schoolYear, period }, organizationId,
      });
      if (error || data?.error || !data?.delivery) fail(error, data);
      return data.delivery;
    },
    async revokeDelivery(planId, schoolYear, period) {
      const { data, error } = await invokeApi(`${route}/${encodeURIComponent(planId)}/delivery`, {}, {
        method: "DELETE", query: { schoolYear, period }, organizationId,
      });
      if (error || data?.error || !data?.delivery) fail(error, data);
      return data.delivery;
    },
  };
}

export function OrganizationEcologicalPanel({
  organizationId,
  childId,
  childName,
}: {
  organizationId: string;
  childId: string;
  childName?: string | null;
}) {
  const { user } = useAuth();
  const transport = useMemo(
    () => createStepUpEcoTransport(organizationId, childId, childName),
    [organizationId, childId, childName],
  );
  return <div className="space-y-3">
    <ClinicalWorkDisclaimer />
    <EcologicalPanel userId={user?.id} organizationId={organizationId} childId={childId} transport={transport} logoSrc={STEPUP_LOGO_SRC}
      guardBridge={(guard) => <EcologicalLeaveGuard guard={guard} />} />
  </div>;
}
