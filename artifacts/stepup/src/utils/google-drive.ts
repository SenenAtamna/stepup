// Google Drive & Picker API client-side integration helper
// Loads scripts dynamically and handles authorization, file picking, and parsing

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
const GOOGLE_API_KEY = import.meta.env.VITE_GOOGLE_API_KEY || '';

let gapiLoaded = false;
let gsiLoaded = false;
let pdfjsLoaded = false;

// Dynamically load external scripts
export const loadScript = (src: string): Promise<void> => {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = (err) => reject(err);
    document.body.appendChild(script);
  });
};

// Load Google Identity Services (GSI) and Google API (GAPI) client
export const loadGoogleScripts = async (): Promise<void> => {
  try {
    if (!gapiLoaded) {
      await loadScript('https://apis.google.com/js/api.js');
      await new Promise<void>((resolve) => {
        (window as any).gapi.load('client:picker', resolve);
      });
      gapiLoaded = true;
    }
    if (!gsiLoaded) {
      await loadScript('https://accounts.google.com/gsi/client');
      gsiLoaded = true;
    }
  } catch (error) {
    console.error("[GoogleDrive] Error loading Google scripts:", error);
    throw new Error("שגיאה בטעינת שירותי Google");
  }
};

// Load PDF.js for client-side text extraction from PDF files
export const loadPdfJs = async (): Promise<void> => {
  if (pdfjsLoaded) return;
  try {
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
    const pdfjsLib = (window as any)['pdfjs-dist/build/pdf'];
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    pdfjsLoaded = true;
  } catch (error) {
    console.error("[GoogleDrive] Error loading PDF.js:", error);
    throw new Error("שגיאה בטעינת מפענח PDF");
  }
};

// Authenticate and open the picker dialog
export interface GoogleFileSelection {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
}

export const authenticateAndSelectFile = async (
  onSelected: (selection: GoogleFileSelection, accessToken: string) => void,
  onCancel?: () => void
): Promise<void> => {
  if (!GOOGLE_CLIENT_ID) {
    throw new Error("Google Client ID is missing. Please configure VITE_GOOGLE_CLIENT_ID in your environment.");
  }
  if (!GOOGLE_API_KEY) {
    throw new Error("Google API Key is missing. Please configure VITE_GOOGLE_API_KEY in your environment.");
  }

  await loadGoogleScripts();

  const tokenClient = (window as any).google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file',
    callback: async (response: any) => {
      if (response.error) {
        console.error("[GoogleDrive] OAuth token error:", response);
        throw new Error(response.error_description || "הרשאת גישה לגוגל דרייב נכשלה");
      }

      const accessToken = response.access_token;
      openPicker(accessToken, onSelected, onCancel);
    },
  });

  // Request the access token, showing the Google Auth popup
  tokenClient.requestAccessToken({ prompt: 'consent' });
};

// Open the Picker UI
const openPicker = (
  accessToken: string,
  onSelected: (selection: GoogleFileSelection, accessToken: string) => void,
  onCancel?: () => void
) => {
  const google = (window as any).google;
  
  // Custom DocView showing Google Docs and PDFs
  const view = new google.picker.DocsView()
    .setIncludeFolders(true)
    .setMimeTypes('application/pdf,application/vnd.google-apps.document');

  const picker = new google.picker.PickerBuilder()
    .addView(view)
    .setOAuthToken(accessToken)
    .setDeveloperKey(GOOGLE_API_KEY)
    .setCallback((data: any) => {
      if (data.action === google.picker.Action.PICKED) {
        const doc = data.docs[0];
        const selection: GoogleFileSelection = {
          id: doc.id,
          name: doc.name,
          mimeType: doc.mimeType,
          sizeBytes: doc.sizeBytes,
        };
        onSelected(selection, accessToken);
      } else if (data.action === google.picker.Action.CANCEL) {
        if (onCancel) onCancel();
      }
    })
    .build();

  picker.setVisible(true);
};

// Download a file blob and return content
export const downloadGoogleDriveFile = async (
  fileId: string,
  mimeType: string,
  accessToken: string
): Promise<{ blob: Blob; textContent?: string }> => {
  const isGoogleDoc = mimeType === 'application/vnd.google-apps.document';

  if (isGoogleDoc) {
    // 1. Export Google Doc as a PDF blob (for Supabase Storage)
    const exportPdfUrl = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=application/pdf`;
    const pdfResponse = await fetch(exportPdfUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!pdfResponse.ok) throw new Error("ייצוא מסמך Google Doc ל-PDF נכשל");
    const pdfBlob = await pdfResponse.blob();

    // 2. Export Google Doc as text/plain (for AI training/context)
    const exportTextUrl = `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text/plain`;
    const textResponse = await fetch(exportTextUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    let textContent = '';
    if (textResponse.ok) {
      textContent = await textResponse.text();
    }

    return { blob: pdfBlob, textContent };
  } else {
    // For standard PDF files, download the binary directly
    const downloadUrl = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
    const response = await fetch(downloadUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) throw new Error("הורדת קובץ PDF מגוגל דרייב נכשלה");
    const pdfBlob = await response.blob();

    // Extract text from the PDF in the browser
    let textContent = '';
    try {
      textContent = await extractTextFromPdfBlob(pdfBlob);
    } catch (err) {
      console.warn("[GoogleDrive] Could not extract text from PDF blob:", err);
    }

    return { blob: pdfBlob, textContent };
  }
};

// Extract plain text from PDF using PDF.js
export const extractTextFromPdfBlob = async (blob: Blob): Promise<string> => {
  await loadPdfJs();
  const pdfjsLib = (window as any)['pdfjs-dist/build/pdf'];
  const arrayBuffer = await blob.arrayBuffer();
  
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;
  
  let fullText = '';
  const numPages = pdf.numPages;

  // Read first 10 pages maximum to avoid locking the UI thread and exceeding prompt token limits
  const maxPagesToParse = Math.min(numPages, 15);

  for (let i = 1; i <= maxPagesToParse; i++) {
    try {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item: any) => item.str)
        .join(' ');
      fullText += pageText + '\n';
    } catch (e) {
      console.error(`[GoogleDrive] Error parsing page ${i}:`, e);
    }
  }

  return fullText;
};
