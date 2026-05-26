import { supabase } from "@/lib/supabase";
import { showSuccess, showError } from "./toast";

export type DocType = 'iep' | 'summary' | 'worksheet' | 'report';

export const generatePDF = async (type: DocType, data: any, filename: string) => {
  try {
    const { data: response, error } = await supabase.functions.invoke('generate-pdf', {
      body: { type, data, filename }
    });

    if (error) throw error;

    showSuccess(`הפקת ${filename} הושלמה בהצלחה!`);
    console.log("PDF Generation Response:", response);
    return response;
  } catch (error: any) {
    console.error("PDF Generation Error:", error);
    showError("שגיאה בהפקת הקובץ. אנא נסה שוב מאוחר יותר.");
    return null;
  }
};