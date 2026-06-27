"use client";

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Users, UserPlus, Trash2, ShieldCheck, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { showSuccess, showError } from '@/utils/toast';

interface CollaboratorsDialogProps {
  childId: string;
  childName: string;
}

const CollaboratorsDialog = ({ childId, childName }: CollaboratorsDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [collaborators, setCollaborators] = useState<any[]>([]);
  const [inviteId, setInviteId] = useState("");

  const fetchCollaborators = async () => {
    const { data } = await supabase
      .from('child_collaborators')
      .select('*, profiles:collaborator_id(full_name, profession)')
      .eq('child_id', childId);
    setCollaborators(data || []);
  };

  useEffect(() => {
    if (open) fetchCollaborators();
  }, [open, childId]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    
    // In a real app, we'd search by email. Here we use ID for simplicity.
    const { error } = await supabase
      .from('child_collaborators')
      .insert([{ child_id: childId, collaborator_id: inviteId }]);

    if (error) {
      showError("לא ניתן להוסיף מטפל. וודא שה-ID תקין.");
    } else {
      showSuccess("המטפל נוסף לצוות!");
      setInviteId("");
      fetchCollaborators();
    }
    setLoading(false);
  };

  const removeCollaborator = async (id: string) => {
    const { error } = await supabase.from('child_collaborators').delete().eq('id', id);
    if (!error) {
      setCollaborators(collaborators.filter(c => c.id !== id));
      showSuccess("המטפל הוסר מהצוות");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2 text-slate-500 hover:text-primary text-xs md:text-sm">
          <Users className="w-4 h-4" />
          צוות טיפולי
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[450px] w-[95vw]" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-lg md:text-xl font-bold flex items-center gap-2">
            <Users className="text-primary" />
            צוות טיפולי: {childName}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 md:space-y-6 pt-4">
          <form onSubmit={handleInvite} className="space-y-3">
            <Label className="text-[10px] md:text-xs font-bold">הוספת מטפל שותף (לפי מזהה)</Label>
            <div className="flex gap-2">
              <Input
                placeholder="הזן מזהה מטפל..."
                value={inviteId}
                onChange={(e) => setInviteId(e.target.value)}
                className="h-10 rounded-xl text-sm"
              />
              <Button type="submit" disabled={loading || !inviteId} className="rounded-xl h-10 w-10 p-0">
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
              </Button>
            </div>
          </form>

          <div className="space-y-3">
            <Label className="text-[10px] md:text-xs font-bold">מטפלים שותפים בתיק</Label>
            {collaborators.length > 0 ? (
              <div className="space-y-2">
                {collaborators.map((c) => (
                  <div key={c.id} className="flex items-center justify-between p-2.5 md:p-3 bg-slate-50 rounded-xl border border-slate-100">
                    <div className="flex items-center gap-2.5 md:gap-3">
                      <div className="w-7 h-7 md:w-8 md:h-8 bg-primary/10 rounded-full flex items-center justify-center text-primary">
                        <ShieldCheck className="w-3.5 h-3.5 md:w-4 md:h-4" />
                      </div>
                      <div>
                        <p className="text-xs md:text-sm font-bold">{c.profiles?.full_name}</p>
                        <p className="text-[9px] md:text-[10px] text-slate-500">{c.profiles?.profession || 'מטפל'}</p>
                      </div>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => removeCollaborator(c.id)} className="text-red-400 hover:text-red-600 h-8 w-8">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[10px] md:text-xs text-slate-400 italic text-center py-4">אין מטפלים נוספים בתיק זה</p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default CollaboratorsDialog;