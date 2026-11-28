import {
  downloadStandaloneVisualWorksheetDocx,
  emailStandaloneVisualWorksheetDocx,
  type StandaloneVisualWorksheetDocxInput,
  type StandaloneVisualWorksheetEmailInput,
} from "@workspace/api-client-react";
import { supabase } from "@/integrations/supabase/client";
import { buildExportFilename } from "@/lib/export-filename";

export async function downloadVisualWorksheetDocx(
  input: StandaloneVisualWorksheetDocxInput,
  childName?: string | null,
  extraHeaders: Record<string, string> = {},
  documentTypeLabel = "דף עבודה",
): Promise<void> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error("חיבור פג תוקף. יש להתחבר מחדש.");

  try {
    const blob = await downloadStandaloneVisualWorksheetDocx(input, {
      headers: { Authorization: `Bearer ${token}`, ...extraHeaders },
    });
    if (!blob.size) throw new Error("הקובץ שהתקבל ריק");
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = buildExportFilename(documentTypeLabel, childName, "docx");
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  } catch (error) {
    const apiError = error as { data?: { error?: unknown }; message?: string };
    const message = typeof apiError.data?.error === "string"
      ? apiError.data.error
      : apiError.message || "לא ניתן להוריד את קובץ ה-Word כרגע.";
    throw new Error(message);
  }
}

export async function emailVisualWorksheetDocx(
  input: StandaloneVisualWorksheetEmailInput,
): Promise<void> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error("חיבור פג תוקף. יש להתחבר מחדש.");

  try {
    await emailStandaloneVisualWorksheetDocx(input, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (error) {
    const apiError = error as { data?: { error?: unknown }; message?: string };
    const message = typeof apiError.data?.error === "string"
      ? apiError.data.error
      : apiError.message || "לא ניתן לשלוח את הקובץ למייל כרגע.";
    throw new Error(message);
  }
}
