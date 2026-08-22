import { supabase } from "@/integrations/supabase/client";
import { showError, showSuccess } from "@/utils/toast";

export async function openReportDocx(reportId: string): Promise<boolean> {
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
    anchor.download = json.fileName || "מסמך.docx";
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    showSuccess(`המסמך "${json.fileName || "Word"}" ירד למחשב`);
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
export async function openIepDocx(reportId: string): Promise<boolean> {
  return openReportDocx(reportId);
}
