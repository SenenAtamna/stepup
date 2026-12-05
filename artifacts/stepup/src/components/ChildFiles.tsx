import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  FileText,
  Upload,
  Trash2,
  Download,
  FilePlus,
  Loader2,
  FileArchive,
  File as FileIcon
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { showError, showSuccess } from '@/utils/toast';
import { formatAppDate } from '@/lib/utils';
import { authenticateAndSelectFile, downloadGoogleDriveFile } from '@/utils/google-drive';
import { extractTextFromDocumentFile } from '@/utils/doc-extractor';
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog';
import { deliverDocxDocument, getDocxPlatformInfo, isDocxFile } from '@/lib/docx-delivery';

const GoogleDriveIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" {...props}>
    <path fill="#0066da" d="M15.427 12.986l-6.275 10.835h12.55L24 12.986z"/>
    <path fill="#00ac47" d="M0 12.986l3.137 5.428 6.015-10.414H3.137z"/>
    <path fill="#ffba00" d="M9.152 7.572L3.137 18.414h12.29l6.015-10.842z"/>
  </svg>
);

interface ChildFilesProps {
  childId: string;
}

interface ChildFile {
  id: string;
  file_name: string;
  file_url: string;
  file_type: string;
  storage_path: string;
  created_at: string;
}

type ChildFileUrlResponse = {
  signedUrl?: unknown;
  error?: unknown;
};

const ChildFiles: React.FC<ChildFilesProps> = ({ childId }) => {
  const [files, setFiles] = useState<ChildFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [sortBy, setSortBy] = useState<'date-desc' | 'date-asc' | 'name-asc' | 'name-desc' | 'type'>('date-desc');
  const [pendingDeleteFile, setPendingDeleteFile] = useState<ChildFile | null>(null);
  const isGoogleDriveConfigured = !!(import.meta.env.VITE_GOOGLE_CLIENT_ID && import.meta.env.VITE_GOOGLE_API_KEY);

  const fetchFiles = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('child_files')
        .select('*')
        .eq('child_id', childId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setFiles(data || []);
    } catch (error: any) {
      showError("שגיאה בטעינת קבצים");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFiles();
  }, [childId]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file size (20MB limit)
    const maxSizeBytes = 20 * 1024 * 1024;
    if (file.size > maxSizeBytes) {
      showError("גודל הקובץ עולה על המגבלה המותרת של 20MB. אנא בחר קובץ קטן יותר.");
      return;
    }

    // Restrict to document types only
    const allowedTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain'
    ];

    if (!allowedTypes.includes(file.type)) {
      showError("ניתן להעלות מסמכים בלבד (PDF, Word, Text). תמונות אינן נתמכות.");
      return;
    }

    setUploading(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${Math.random().toString(36).substring(2)}.${fileExt}`;
      const filePath = `${childId}/${fileName}`;

      // 1. Upload to Storage
      const { error: uploadError } = await supabase.storage
        .from('child-documents')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      // 2. Get Public URL
      const { data: { publicUrl } } = supabase.storage
        .from('child-documents')
        .getPublicUrl(filePath);

      let extractedText: string | null = null;
      try {
        extractedText = await extractTextFromDocumentFile(file);
      } catch (extractErr) {
        console.error('[ChildFiles] Text extraction failed:', extractErr);
      }

      // 3. Save metadata to Database
      const { error: dbError } = await supabase
        .from('child_files')
        .insert({
          child_id: childId,
          file_name: file.name,
          file_url: publicUrl,
          file_type: file.type,
          storage_path: filePath,
          extracted_text: extractedText,
        });

      if (dbError) throw dbError;

      showSuccess("הקובץ הועלה בהצלחה");
      fetchFiles();
    } catch (error: any) {
      showError(`שגיאה בהעלאת קובץ: ${error.message}`);
    } finally {
      setUploading(false);
      // Reset input
      event.target.value = '';
    }
  };

  const handleGoogleDriveImport = async () => {
    try {
      await authenticateAndSelectFile(async (selection, accessToken) => {
        setUploading(true);
        try {
          const { blob, textContent } = await downloadGoogleDriveFile(
            selection.id,
            selection.mimeType,
            accessToken
          );

          const originalName = selection.name;
          const isGoogleDoc = selection.mimeType === 'application/vnd.google-apps.document';
          const fileExt = isGoogleDoc ? 'pdf' : (originalName.split('.').pop() || 'pdf');
          const cleanName = isGoogleDoc 
            ? (originalName.endsWith('.pdf') ? originalName : `${originalName}.pdf`)
            : originalName;
          
          const dbFileName = `${Math.random().toString(36).substring(2)}.${fileExt}`;
          const filePath = `${childId}/${dbFileName}`;

          const { error: uploadError } = await supabase.storage
            .from('child-documents')
            .upload(filePath, blob, {
              contentType: 'application/pdf',
            });

          if (uploadError) throw uploadError;

          const { data: { publicUrl } } = supabase.storage
            .from('child-documents')
            .getPublicUrl(filePath);

          const { error: dbError } = await supabase
            .from('child_files')
            .insert({
              child_id: childId,
              file_name: cleanName,
              file_url: publicUrl,
              file_type: 'application/pdf',
              storage_path: filePath,
              extracted_text: textContent || null
            });

          if (dbError) throw dbError;

          showSuccess("הקובץ יובא מגוגל דרייב בהצלחה!");
          fetchFiles();
        } catch (error: any) {
          console.error("[GoogleDrive] Import error:", error);
          showError(`שגיאה בייבוא הקובץ מגוגל דרייב: ${error.message}`);
        } finally {
          setUploading(false);
        }
      }, () => {
        setUploading(false);
      });
    } catch (error: any) {
      console.error("[GoogleDrive] Authentication error:", error);
      showError(`שגיאה בחיבור לגוגל דרייב: ${error.message}`);
      setUploading(false);
    }
  };

  const handleDownload = async (file: ChildFile) => {
    try {
      // The child-documents bucket has no user storage policies, so signing
      // must happen on the server (after RLS verification of the file row).
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        showError("חיבור פג תוקף, אנא התחבר מחדש");
        return;
      }

      const response = await fetch(`${import.meta.env.BASE_URL}api/child-file-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ fileId: file.id }),
      });

      let json: ChildFileUrlResponse | null = null;
      try {
        json = await response.json() as ChildFileUrlResponse;
      } catch {
        // non-JSON response (e.g. proxy error page)
      }

      if (!response.ok || typeof json?.signedUrl !== "string") {
        throw new Error(typeof json?.error === "string" ? json.error : `HTTP ${response.status}`);
      }

      if (isDocxFile(file.file_name, file.file_type) && getDocxPlatformInfo().isIOS) {
        const fileResponse = await fetch(json.signedUrl);
        if (!fileResponse.ok) throw new Error("הורדת קובץ Word נכשלה");
        const blob = await fileResponse.blob();
        if (!blob.size) throw new Error("הקובץ שהתקבל ריק");
        deliverDocxDocument({
          blob,
          fileName: file.file_name.toLowerCase().endsWith(".docx")
            ? file.file_name
            : `${file.file_name}.docx`,
          title: file.file_name,
        });
        return;
      }

      window.open(json.signedUrl, '_blank');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "לא ניתן להוריד את הקובץ";
      showError(`שגיאה בהורדת קובץ: ${message}`);
    }
  };

  const handleDeleteFile = async (file: ChildFile) => {
    try {
      const path = file.storage_path || `${childId}/${file.file_url.split('/').pop()}`;
      
      await supabase.storage
        .from('child-documents')
        .remove([path]);

      const { error: dbError } = await supabase
        .from('child_files')
        .delete()
        .eq('id', file.id);

      if (dbError) throw dbError;

      showSuccess("הקובץ נמחק");
      setFiles(files.filter(f => f.id !== file.id));
    } catch (error: any) {
      showError(`שגיאה במחיקת קובץ: ${error.message}`);
    }
  };

  const getFileIcon = (type: string) => {
    if (type.includes('pdf')) return <FileText className="w-5 h-5 text-red-500" />;
    if (type.includes('word') || type.includes('msword')) return <FileText className="w-5 h-5 text-blue-600" />;
    if (type.includes('zip') || type.includes('rar')) return <FileArchive className="w-5 h-5 text-amber-500" />;
    return <FileIcon className="w-5 h-5 text-slate-400" />;
  };

  // Perform client-side sorting of files
  const sortedFiles = [...files].sort((a, b) => {
    if (sortBy === 'date-desc') {
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }
    if (sortBy === 'date-asc') {
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    }
    if (sortBy === 'name-asc') {
      return a.file_name.localeCompare(b.file_name, 'he');
    }
    if (sortBy === 'name-desc') {
      return b.file_name.localeCompare(a.file_name, 'he');
    }
    if (sortBy === 'type') {
      return a.file_type.localeCompare(b.file_type);
    }
    return 0;
  });

  return (
    <Card className="border-none shadow-sm bg-white overflow-hidden">
      <CardHeader className="pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 md:p-6">
        <CardTitle className="text-base md:text-lg font-bold flex items-center gap-2">
          <FilePlus className="text-primary w-4 h-4 md:w-5 md:h-5" />
          מסמכים וקבצים
        </CardTitle>
        <div className="flex items-center gap-2">
          <Select value={sortBy} onValueChange={(val: any) => setSortBy(val)}>
            <SelectTrigger className="w-32 md:w-40 h-9 rounded-xl border-slate-200 text-xs text-slate-500 bg-white">
              <SelectValue placeholder="מיון לפי..." />
            </SelectTrigger>
            <SelectContent dir="rtl">
              <SelectItem value="date-desc" className="text-xs text-right">תאריך יצירה (חדש קודם)</SelectItem>
              <SelectItem value="date-asc" className="text-xs text-right">תאריך יצירה (ישן קודם)</SelectItem>
              <SelectItem value="name-asc" className="text-xs text-right">שם הקובץ (א-ת)</SelectItem>
              <SelectItem value="name-desc" className="text-xs text-right">שם הקובץ (ת-א)</SelectItem>
              <SelectItem value="type" className="text-xs text-right">סוג קובץ</SelectItem>
            </SelectContent>
          </Select>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Input
                type="file"
                className="hidden"
                id="file-upload"
                onChange={handleFileUpload}
                disabled={uploading}
                accept=".pdf,.doc,.docx,.txt"
              />
              <Button
                asChild
                variant="outline"
                size="sm"
                className="gap-2 rounded-xl cursor-pointer text-xs md:text-sm h-9"
                disabled={uploading}
              >
                <label htmlFor="file-upload">
                  {uploading ? <Loader2 className="w-3 h-3 md:w-4 md:h-4 animate-spin" /> : <Upload className="w-3 h-3 md:w-4 md:h-4" />}
                  העלאת קובץ
                </label>
              </Button>
            </div>

            <Button
              variant="outline"
              size="sm"
              className={`gap-2 rounded-xl text-xs md:text-sm h-9 border-slate-200 hover:bg-slate-50 ${!isGoogleDriveConfigured ? 'opacity-50 cursor-not-allowed' : ''}`}
              disabled={uploading || !isGoogleDriveConfigured}
              onClick={handleGoogleDriveImport}
              title={!isGoogleDriveConfigured ? "חיבור ל-Google Drive לא מוגדר במערכת" : "ייבוא מ-Drive"}
            >
              {uploading ? <Loader2 className="w-3 h-3 md:w-4 md:h-4 animate-spin" /> : <GoogleDriveIcon className="w-3.5 h-3.5 md:w-4 md:h-4" />}
              ייבוא מ-Drive
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-4 md:p-6 pt-0">
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : sortedFiles.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 md:gap-3">
            {sortedFiles.map((file) => (
              <div
                key={file.id}
                className="flex items-center justify-between p-2.5 md:p-3 rounded-2xl border border-slate-100 hover:bg-slate-50 transition-colors group"
              >
                <div className="flex items-center gap-2.5 md:gap-3 overflow-hidden">
                  <div className="shrink-0">
                    {getFileIcon(file.file_type)}
                  </div>
                  <div className="overflow-hidden">
                    <p className="text-xs md:text-sm font-medium text-slate-700 truncate" title={file.file_name}>
                      {file.file_name}
                    </p>
                    <p className="text-[9px] md:text-[10px] text-slate-400">
                      {formatAppDate(file.created_at)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0 opacity-100 md:opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 md:h-8 md:w-8 text-slate-400 hover:text-primary"
                    onClick={() => handleDownload(file)}
                    title="הורדה"
                    aria-label={`הורדת ${file.file_name}`}
                    data-testid={`button-download-child-file-${file.id}`}
                  >
                    <Download className="w-3.5 h-3.5 md:w-4 md:h-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 md:h-8 md:w-8 text-slate-400 hover:text-red-500"
                    onClick={() => setPendingDeleteFile(file)}
                    title="מחיקה"
                  >
                    <Trash2 className="w-3.5 h-3.5 md:w-4 md:h-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8 md:py-10 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
            <p className="text-slate-400 text-xs md:text-sm">אין מסמכים שמורים למטופל זה.</p>
            <p className="text-[9px] md:text-[10px] text-slate-300 mt-1">ניתן להעלות מסמכי PDF או Word בלבד.</p>
          </div>
        )}

        <ConfirmDeleteDialog
          open={!!pendingDeleteFile}
          onOpenChange={(open) => { if (!open) setPendingDeleteFile(null); }}
          title="מחיקת קובץ"
          description={`האם אתה בטוח שברצונך למחוק את הקובץ "${pendingDeleteFile?.file_name || ""}"? פעולה זו אינה הפיכה.`}
          onConfirm={async () => {
            if (!pendingDeleteFile) return;
            await handleDeleteFile(pendingDeleteFile);
          }}
        />
      </CardContent>
    </Card>
  );
};

export default ChildFiles;
