import { supabase } from "@/integrations/supabase/client";
import { showError, showSuccess } from "@/utils/toast";
import { buildExportFilename } from "@/lib/export-filename";

export async function openReportDocx(
  reportId: string,
  childName?: string | null,
  documentTypeLabel = "מסמך",
): Promise<boolean> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      showError("חיבור פג תוקף, אנא התחבר מחדש");
      return false;
    }

    const response = await fetch(`${import.meta.env.BASE_URL}api/iep-docx`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ reportId }),
    });

    let json: any = null;
    try {
      json = await response.json();
    } catch {
      // non-JSON response (e.g. proxy error page)
    }

    if (!response.ok || !json?.signedUrl) {
      throw new Error(json?.error || `HTTP ${response.status}`);
    }

    const anchor = document.createElement("a");
    anchor.href = json.signedUrl;
    anchor.download = buildExportFilename(documentTypeLabel, childName, "docx");
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    showSuccess("קובץ ה-Word ירד למכשיר");
    return true;
  } catch (err: any) {
    console.error("[iepDocx] Failed to open report docx:", err);
    showError(err?.message ? `שגיאה בפתיחת הקובץ: ${err.message}` : "שגיאה בפתיחת הקובץ");
    return false;
  }
}

/**
 * Opens (downloads) the stored Word (.docx) file of a תל"א report.
 */
export async function openIepDocx(reportId: string, childName?: string | null): Promise<boolean> {
  return openReportDocx(reportId, childName, "תל״א");
}

export async function downloadChildDossier(childId: string, childName: string): Promise<boolean> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      showError("חיבור פג תוקף, אנא התחבר מחדש");
      return false;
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
    if (!blob.size) throw new Error("המסמך שהתקבל ריק");
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = buildExportFilename("תיק מטופל", childName, "docx");
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    showSuccess("תיק המטופל/ת ירד כקובץ Word");
    return true;
  } catch (error: any) {
    console.error("[childDossierDocx] Failed to download dossier:", error);
    showError(error?.message ? `שגיאה בהורדת התיק: ${error.message}` : "שגיאה בהורדת התיק");
    return false;
  }
}
