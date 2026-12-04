import { supabase } from "@/integrations/supabase/client";
import { showError } from "@/utils/toast";
import { buildExportFilename } from "@/lib/export-filename";
import type { DocxPreviewDocument } from "@/lib/docx-preview";

export async function openReportDocx(
  reportId: string,
  childName?: string | null,
  documentTypeLabel = "מסמך",
): Promise<DocxPreviewDocument | null> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      showError("חיבור פג תוקף, אנא התחבר מחדש");
      return null;
    }

    const response = await fetch(`${import.meta.env.BASE_URL}api/iep-docx`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ reportId }),
    });

    let json: { signedUrl?: unknown; error?: unknown } | null = null;
    try {
      json = await response.json() as { signedUrl?: unknown; error?: unknown };
    } catch {
      // non-JSON response (e.g. proxy error page)
    }

    if (!response.ok || typeof json?.signedUrl !== "string") {
      throw new Error("docx_request_failed");
    }
    const fileResponse = await fetch(json.signedUrl);
    if (!fileResponse.ok) throw new Error("docx_download_failed");
    const blob = await fileResponse.blob();
    if (!blob.size) throw new Error("docx_empty");
    return {
      blob,
      fileName: buildExportFilename(documentTypeLabel, childName, "docx"),
      title: documentTypeLabel,
    };
  } catch {
    showError("לא ניתן לפתוח את קובץ Word כרגע. אפשר לנסות שוב.");
    return null;
  }
}

/** Loads the stored Word file of a תל״א report for in-app preview. */
export async function openIepDocx(
  reportId: string,
  childName?: string | null,
): Promise<DocxPreviewDocument | null> {
  return openReportDocx(reportId, childName, "תל״א");
}

export async function downloadChildDossier(
  childId: string,
  childName: string,
): Promise<DocxPreviewDocument | null> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      showError("חיבור פג תוקף, אנא התחבר מחדש");
      return null;
    }

    const response = await fetch(`${import.meta.env.BASE_URL}api/child-dossier-docx`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ childId }),
    });
    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        const error = await response.json();
        if (typeof error?.error === "string") message = error.error;
      } catch {
        // Leave the HTTP status as the explicit failure.
      }
      throw new Error(message);
    }

    const blob = await response.blob();
    if (!blob.size) throw new Error("docx_empty");
    return {
      blob,
      fileName: buildExportFilename("תיק מטופל", childName, "docx"),
      title: "תיק מטופל",
    };
  } catch {
    showError("לא ניתן להכין את תיק המטופל/ת כרגע. אפשר לנסות שוב.");
    return null;
  }
}
