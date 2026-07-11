import { supabase } from "@/integrations/supabase/client";
import { showError, showSuccess } from "@/utils/toast";

/**
 * Opens (downloads) the stored Word (.docx) file of a תל"א report.
 *
 * The server creates the document once per plan version (at generation time,
 * or backfilled on the first view for older plans) and returns a short-lived
 * signed URL. Later calls reuse the stored file, so the download is instant.
 */
export async function openIepDocx(reportId: string): Promise<boolean> {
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

    // Trigger the download via a temporary anchor — the signed URL carries a
    // download disposition, so this avoids popup blockers entirely.
    const anchor = document.createElement("a");
    anchor.href = json.signedUrl;
    anchor.download = json.fileName || 'תלא.docx';
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    showSuccess(`המסמך "${json.fileName || 'תל"א'}" ירד למחשב`);
    return true;
  } catch (err: any) {
    console.error("[iepDocx] Failed to open IEP docx:", err);
    showError(err?.message ? `שגיאה בפתיחת קובץ התל"א: ${err.message}` : 'שגיאה בפתיחת קובץ התל"א');
    return false;
  }
}
