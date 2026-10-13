"use client";

import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Lock, RefreshCw, LogOut, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/components/AuthProvider';
import PageLoader from '@/components/PageLoader';
import {
  SUBSCRIPTION_INACTIVE_MESSAGE,
  SUBSCRIPTION_UNVERIFIED_MESSAGE,
} from '@/lib/subscription';
import { AdminWhatsAppHelp } from '@/components/AdminWhatsAppHelp';
import { ContactAdminDialog } from '@/components/ContactAdminDialog';
import { withTimeout } from '@/lib/async-timeout';

/**
 * Global FAIL-CLOSED gate for protected routes. Protected content renders
 * ONLY when the signed-in user's entitlement is positively 'allowed':
 * - no session            → redirect to /auth
 * - 'pending'             → loader (content withheld)
 * - 'blocked'             → subscription-inactive screen
 * - 'unverified' (lookup failed / missing profile) → error screen with retry
 */
const SubscriptionGate = ({ children }: { children: React.ReactNode }) => {
  const { session, loading, authError, subscriptionCheck, refreshSubscription, retryAuth } = useAuth();
  const location = useLocation();
  const [busy, setBusy] = React.useState<'retry' | 'signout' | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const admittedUserIdRef = React.useRef<string | null>(null);

  const sessionUserId = session?.user?.id ?? null;
  if (sessionUserId && subscriptionCheck === 'allowed') {
    admittedUserIdRef.current = sessionUserId;
  }
  if (!sessionUserId) {
    admittedUserIdRef.current = null;
  }

  if (loading) return <PageLoader />;
  if (authError) {
    const handleAuthRetry = async () => {
      setBusy('retry');
      setActionError(null);
      try {
        await retryAuth();
      } catch {
        setActionError('הניסיון נכשל. בדוק את החיבור ונסה שוב.');
      } finally {
        setBusy(null);
      }
    };
    return (
      <div dir="rtl" className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="max-w-md text-center space-y-4">
          <AlertCircle className="w-12 h-12 mx-auto text-muted-foreground" />
          <h1 className="text-xl font-bold">לא ניתן לטעון את ההתחברות</h1>
          <p className="text-muted-foreground">{authError}</p>
          {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
          <Button onClick={handleAuthRetry} disabled={busy !== null} data-testid="retry-auth">
            <RefreshCw className="w-4 h-4 ml-2" />
            נסה שוב
          </Button>
        </div>
      </div>
    );
  }
  if (!session) {
    const returnTo = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/auth?returnTo=${encodeURIComponent(returnTo)}`} replace />;
  }
  // Keep the already-admitted app mounted while a same-user re-check runs
  // (tab focus / token refresh). First visit and user switches stay pending.
  if (subscriptionCheck === 'pending') {
    if (admittedUserIdRef.current === session.user.id) return <>{children}</>;
    return <PageLoader />;
  }

  if (subscriptionCheck === 'allowed') return <>{children}</>;

  const blocked = subscriptionCheck === 'blocked';

  const handleRetry = async () => {
    setBusy('retry');
    setActionError(null);
    try {
      await refreshSubscription();
    } catch {
      setActionError('הבדיקה נכשלה. בדוק את החיבור ונסה שוב.');
    } finally {
      setBusy(null);
    }
  };

  const handleSignOut = async () => {
    setBusy('signout');
    setActionError(null);
    try {
      const { error } = await withTimeout(
        supabase.auth.signOut(),
        10_000,
        'ההתנתקות ארכה זמן רב מדי',
      );
      if (error) throw error;
    } catch {
      setActionError('ההתנתקות נכשלה. אפשר לנסות שוב.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div dir="rtl" className="min-h-screen flex items-center justify-center bg-background p-6">
      <div className="max-w-md w-full text-center space-y-4">
        <div className="mx-auto w-16 h-16 rounded-full bg-muted flex items-center justify-center">
          {blocked ? (
            <Lock className="w-8 h-8 text-muted-foreground" />
          ) : (
            <AlertCircle className="w-8 h-8 text-muted-foreground" />
          )}
        </div>
        <h1 className="text-xl font-bold">
          {blocked ? 'המנוי אינו פעיל' : 'לא ניתן לאמת את החשבון'}
        </h1>
        <p className="text-muted-foreground">
          {blocked ? SUBSCRIPTION_INACTIVE_MESSAGE : SUBSCRIPTION_UNVERIFIED_MESSAGE}
        </p>
        <AdminWhatsAppHelp preset={blocked ? "renew" : "support"} />
        <ContactAdminDialog />
        {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
        <div className="flex justify-center gap-3">
          {!blocked && (
            <Button onClick={handleRetry} disabled={busy !== null} data-testid="retry-subscription">
              <RefreshCw className="w-4 h-4 ml-2" />
              נסה שוב
            </Button>
          )}
          {blocked && (
            <Button onClick={handleRetry} variant="outline" disabled={busy !== null} data-testid="retry-subscription">
              <RefreshCw className="w-4 h-4 ml-2" />
              בדיקה מחדש
            </Button>
          )}
          <Button onClick={handleSignOut} disabled={busy !== null} variant={blocked ? 'default' : 'outline'} data-testid="signout-subscription">
            <LogOut className="w-4 h-4 ml-2" />
            התנתקות
          </Button>
        </div>
      </div>
    </div>
  );
};

export default SubscriptionGate;
