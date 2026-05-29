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
      
      // אם הועבר שם אמיתי, נחזיר אותו לתוך ה-HTML לפני ההדפסה
      if (realName) {
        finalHtml = restoreRealName(finalHtml, realName);
      }

      // יצירת חלון חדש להדפסה
      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(`
          <html>
            <head>
              <title>${filename}</title>
              <style>
                @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap');
                body { 
                  font-family: 'Cairo', sans-serif; 
                  margin: 0; 
                  padding: 0;
                }
                @media print {
                  .no-print { display: none; }
                }
              </style>
            </head>
            <body>
              ${finalHtml}
              <script>
                window.onload = function() {
                  window.print();
                };
              </script>
            </body>
          </html>
        `);
        printWindow.document.close();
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