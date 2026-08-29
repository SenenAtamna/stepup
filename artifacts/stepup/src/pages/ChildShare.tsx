"use client";

import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from '@/components/AuthProvider';
import { showSuccess, showError } from '@/utils/toast';
import { FileText, Loader2, XCircle, ArrowRight, ShieldCheck } from 'lucide-react';
import { usePreviewChildShare, useAcceptChildShare, useDeclineChildShare } from '@/hooks/use-child-shares';
import PageLoader from '@/components/PageLoader';

const ChildShare = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loading: authLoading } = useAuth();

  const [token, setToken] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);

  // 1. Capture token and sanitize URL
  useEffect(() => {
    const urlToken = searchParams.get('token');
    if (urlToken) {
      sessionStorage.setItem('child_share_token', urlToken);
      setToken(urlToken);
      navigate('/child-share', { replace: true });
    } else {
      const storedToken = sessionStorage.getItem('child_share_token');
      if (storedToken) {
        setToken(storedToken);
      }
      setIsInitializing(false);
    }
  }, [searchParams, navigate]);

  // 2. Enforce Authentication
  useEffect(() => {
    if (isInitializing || authLoading) return;

    if (!user) {
      navigate('/auth?returnTo=/child-share');
    }
  }, [user, authLoading, isInitializing, navigate]);

  // 3. Fetch preview (enabled only if token exists and user is loaded)
  const { data: preview, isLoading: previewLoading, isError: previewError, error } = usePreviewChildShare(
    user && token ? token : null
  );

  const acceptMutation = useAcceptChildShare();
  const declineMutation = useDeclineChildShare();

  const handleAccept = () => {
    if (!token) return;
    acceptMutation.mutate(token, {
      onSuccess: (data) => {
        sessionStorage.removeItem('child_share_token');
        if (data.alreadyAccepted) {
          showSuccess("כבר אישרת את ההזמנה הזו בעבר");
        } else {
          showSuccess("קיבלת גישה לצפייה בתל״א בהצלחה");
        }
        navigate(data.shareId ? `/shared-with-me/${data.shareId}` : '/shared-with-me');
      },
      onError: (err: any) => {
        showError(err.message || "שגיאה בקבלת ההזמנה");
      }
    });
  };

  const handleDecline = () => {
    if (!token) return;
    declineMutation.mutate(token, {
      onSuccess: () => {
        sessionStorage.removeItem('child_share_token');
        showSuccess("ההזמנה נדחתה");
        navigate('/dashboard');
      },
      onError: (err: any) => {
        showError(err.message || "לא ניתן לדחות את ההזמנה כרגע");
      },
    });
  };

  if (isInitializing || authLoading || previewLoading) {
    return <PageLoader />;
  }

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 font-sans" dir="rtl">
        <Card className="max-w-md w-full border-none shadow-lg">
          <CardContent className="p-8 flex flex-col items-center text-center space-y-4">
            <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mb-2">
              <XCircle className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-bold text-slate-800">קישור לא חוקי או חסר</h2>
            <p className="text-sm text-slate-500 pb-4">
              לא נמצא קוד הזמנה תקין. ייתכן שהקישור שגוי, פג תוקף, או שכבר השתמשת בו.
            </p>
            <Button variant="default" onClick={() => navigate('/dashboard')} className="w-full h-11 rounded-xl">
              <ArrowRight className="w-4 h-4 ml-2" />
              חזרה לראשי
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (previewError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 font-sans" dir="rtl">
        <Card className="max-w-md w-full border-none shadow-lg">
          <CardContent className="p-8 flex flex-col items-center text-center space-y-4">
            <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center mb-2">
              <XCircle className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-bold text-slate-800">ההזמנה אינה זמינה</h2>
            <p className="text-sm text-slate-500 pb-4">
              {(error as any)?.message || "ייתכן שהקישור פג תוקף או שהאימייל שאיתו התחברת לא תואם להזמנה."}
            </p>
            <Button variant="default" onClick={() => navigate('/dashboard')} className="w-full h-11 rounded-xl">
              <ArrowRight className="w-4 h-4 ml-2" />
              חזרה לראשי
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!preview) return null;

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 font-sans" dir="rtl">
      <Card className="max-w-md w-full border-none shadow-xl overflow-hidden rounded-3xl">
        <div className="h-3 bg-primary" />
        <CardContent className="p-8 pt-10 flex flex-col items-center text-center space-y-6">
          <div className="w-20 h-20 bg-primary/10 text-primary rounded-full flex items-center justify-center shadow-inner">
            <FileText className="w-10 h-10" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-slate-900">הוזמנת לצפות בתל״א</h1>
            <p className="text-slate-500 text-sm leading-relaxed">
              הוזמנת על ידי <strong className="text-slate-800">{preview.inviter?.full_name || 'מטפל'}</strong>{' '}
              ({preview.inviter?.profession || 'מטפל'}) 
              לצפות בתל״א של <strong className="text-primary text-base">{preview.child?.name}</strong>.
            </p>
          </div>

          <div className="w-full bg-slate-50 border border-slate-100 rounded-2xl p-4 flex items-start gap-3 text-right">
            <ShieldCheck className="w-5 h-5 text-green-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-800">גישה לצפייה בלבד</p>
              <p className="text-xs text-slate-500">
                אישור ההזמנה יאפשר לך לצפות בתל״א הזו בלבד. לא ניתן לערוך את התל״א, את תיק המטופל או מידע קליני אחר.
              </p>
            </div>
          </div>

          <div className="w-full space-y-3 pt-2">
            <Button
              className="w-full h-12 text-base font-bold rounded-xl gap-2 shadow-md hover:shadow-lg transition-all"
              onClick={handleAccept}
              disabled={acceptMutation.isPending || declineMutation.isPending}
            >
              {acceptMutation.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <ShieldCheck className="w-5 h-5" />}
              קבלת הזמנה
            </Button>
            <Button
              variant="ghost"
              className="w-full h-12 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl"
              onClick={handleDecline}
              disabled={acceptMutation.isPending || declineMutation.isPending}
            >
              {declineMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              דחייה
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default ChildShare;
