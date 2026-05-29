import { supabase } from "@/lib/supabase";
import { showSuccess, showError } from "./toast";
import { restoreRealName } from "./privacy";

export type DocType = 'iep' | 'summary' | 'worksheet' | 'report';

export const generatePDF = async (type: DocType, data: any, filename: string, realName?: string) => {
  try {
    const { data: response, error } = await supabase.functions.invoke('generate-pdf', {
      body: { type, data, filename }
    });

    if (error) throw error;

    if (response && response.htmlPreview) {
      let finalHtml = response.htmlPreview;
      
      if (realName) {
        finalHtml = restoreRealName(finalHtml, realName);
      }

      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(`
          <!DOCTYPE html>
          <html dir="rtl" lang="he">
            <head>
              <meta charset="UTF-8">
              <title>${filename}</title>
              <style>
                @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap');
                body { 
                  font-family: 'Cairo', sans-serif; 
                  margin: 40px; 
                  padding: 0;
                  direction: rtl;
                  text-align: right;
                }
                @media print {
                  .no-print { display: none; }
                  body { margin: 20mm; }
                }
                table { width: 100%; border-collapse: collapse; margin: 20px 0; }
                th, td { border: 1px solid #e2e8f0; padding: 12px; text-align: right; }
                th { background-color: #f8fafc; }
              </style>
            </head>
            <body>
              ${finalHtml}
            </body>
          </html>
        `);
        
        printWindow.document.close();
        
        // Give the browser a moment to render the content before triggering print
        setTimeout(() => {
          printWindow.focus();
          printWindow.print();
        }, 500);

        showSuccess(`המסמך "${filename}" מוכן להורדה/הדפסה`);
      } else {
        showError("הדפדפן חסם את פתיחת החלון החדש. אנא אשר פופ-אפים.");
      }
    }

    return response;
  } catch (error: any) {
    console.error("PDF Generation Error:", error);
    showError("שגיאה בהפקת הקובץ. אנא נסה שוב מאוחר יותר.");
    return null;
  }
};