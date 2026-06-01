"use client";

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  FileText, 
  Upload, 
  Trash2, 
  Download, 
  FilePlus, 
  Loader2,
  FileArchive,
  File as FileIcon,
  Copy,
  Check
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { showError, showSuccess } from '@/utils/toast';
import { formatAppDate } from '@/lib/utils';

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

const ChildFiles: React.FC<ChildFilesProps> = ({ childId }) => {
  const [files, setFiles] = useState<ChildFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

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

      // 3. Save metadata to Database
      const { error: dbError } = await supabase
        .from('child_files')
        .insert({
          child_id: childId,
          file_name: file.name,
          file_url: publicUrl,
          file_type: file.type,
          storage_path: filePath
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

  const handleDownload = async (file: ChildFile) => {
    try {
      const path = file.storage_path || `${childId}/${file.file_url.split('/').pop()}`;
      const { data, error } = await supabase.storage
        .from('child-documents')
        .createSignedUrl(path, 60);

      if (error) throw error;
      window.open(data.signedUrl, '_blank');
    } catch (error: any) {
      showError(`שגיאה בהורדת קובץ: ${error.message}`);
    }
  };

  const handleDeleteFile = async (file: ChildFile) => {
    if (!confirm("האם אתה בטוח שברצונך למחוק קובץ זה?")) return;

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

  return (
    <Card className="border-none shadow-sm bg-white overflow-hidden">
      <CardHeader className="pb-4 flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-lg font-bold flex items-center gap-2">
          <FilePlus className="text-primary w-5 h-5" />
          מסמכים וקבצים
        </CardTitle>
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
            className="gap-2 rounded-xl cursor-pointer"
            disabled={uploading}
          >
            <label htmlFor="file-upload">
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              העלאת קובץ
            </label>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : files.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {files.map((file) => (
              <div 
                key={file.id} 
                className="flex items-center justify-between p-3 rounded-2xl border border-slate-100 hover:bg-slate-50 transition-colors group"
              >
                <div className="flex items-center gap-3 overflow-hidden">
                  <div className="shrink-0">
                    {getFileIcon(file.file_type)}
                  </div>
                  <div className="overflow-hidden">
                    <p className="text-sm font-medium text-slate-700 truncate" title={file.file_name}>
                      {file.file_name}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {formatAppDate(file.created_at)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    className="h-8 w-8 text-slate-400 hover:text-primary"
                    onClick={() => handleDownload(file)}
                    title="הורדה"
                  >
                    <Download className="w-4 h-4" />
                  </Button>
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    className="h-8 w-8 text-slate-400 hover:text-red-500"
                    onClick={() => handleDeleteFile(file)}
                    title="מחיקה"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-10 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
            <p className="text-slate-400 text-sm">אין מסמכים שמורים למטופל זה.</p>
            <p className="text-[10px] text-slate-300 mt-1">ניתן להעלות מסמכי PDF או Word בלבד.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default ChildFiles;
