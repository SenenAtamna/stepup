import { invokeApi } from "@/lib/apiClient";
import { showSuccess, showError } from "./toast";
import { restoreRealName } from "./privacy";
import { buildExportFilename } from "@/lib/export-filename";

export type DocType = 'iep' | 'summary' | 'parent_snapshot' | 'worksheet' | 'session_preparation_worksheet' | 'report';

// Escape values interpolated into the preview window's HTML shell to avoid XSS.
const escapeHtml = (value: string) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const generatePDF = async (
  type: DocType,
  data: any,
  documentTypeLabel: string,
  realName?: string,
) => {
  try {
    // The standardized, patient-aware filename is generated in this browser.
    // The API receives only a document-type label, never a patient name.
    const { data: response, error } = await invokeApi('generate-pdf', {
      type,
      data,
      filename: documentTypeLabel,
    });

    if (error) throw error;

    if (response && response.htmlPreview) {
      let finalHtml = response.htmlPreview;
      
      if (realName) {
        // Escape the real name before restoring it into server-escaped HTML.
        finalHtml = restoreRealName(finalHtml, escapeHtml(realName));
      }

      const filename = buildExportFilename(documentTypeLabel, realName, "pdf");
      const safeFilename = escapeHtml(filename);

      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(`
          <!DOCTYPE html>
          <html dir="rtl" lang="he">
            <head>
              <meta charset="UTF-8">
              <title>${safeFilename}</title>
              <style>
                @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap');
                body { 
                  font-family: 'Cairo', sans-serif; 
                  margin: 0; 
                  padding: 0;
                  direction: rtl;
                  background-color: #f1f5f9;
                }
                .page-container {
                  background-color: white;
                  width: 210mm;
                  min-height: 297mm;
                  margin: 20px auto;
                  padding: 20mm;
                  box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);
                  box-sizing: border-box;
                }
                .no-print-header {
                  background: #1e293b;
                  color: white;
                  padding: 12px 20px;
                  display: flex;
                  justify-content: space-between;
                  align-items: center;
                  position: sticky;
                  top: 0;
                  z-index: 100;
                }
                .print-btn {
                  background: #3b82f6;
                  color: white;
                  border: none;
                  padding: 8px 20px;
                  border-radius: 8px;
                  cursor: pointer;
                  font-family: 'Cairo', sans-serif;
                  font-weight: bold;
                }
                @media print {
                  .no-print { display: none !important; }
                  body { background-color: white; }
                  .page-container { 
                    margin: 0; 
                    box-shadow: none;
                    width: 100%;
                  }
                }
                table { width: 100%; border-collapse: collapse; margin: 20px 0; }
                th, td { border: 1px solid #e2e8f0; padding: 12px; text-align: right; }
                th { background-color: #f8fafc; }
              </style>
            </head>
            <body>
              <div class="no-print-header no-print">
                <span>תצוגה מקדימה: ${safeFilename}</span>
                <button class="print-btn" onclick="window.print()">הדפס מסמך</button>
              </div>
              <div class="page-container">
                ${finalHtml}
              </div>
            </body>
          </html>
        `);
        
        printWindow.document.close();
        showSuccess(`המסמך "${filename}" נפתח לצפייה`);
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