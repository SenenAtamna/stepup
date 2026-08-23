"use client";

import React from 'react';
import { Navigate } from 'react-router-dom';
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

/**
 * Global FAIL-CLOSED gate for protected routes. Protected content renders
 * ONLY when the signed-in user's entitlement is positively 'allowed':
 * - no session            → redirect to /auth
 * - 'pending'             → loader (content withheld)
 * - 'blocked'             → subscription-inactive screen
 * - 'unverified' (lookup failed / missing profile) → error screen with retry
 */
const SubscriptionGate = ({ children }: { children: React.ReactNode }) => {
  const { session, loading, subscriptionCheck, refreshSubscription } = useAuth();
  const [busy, setBusy] = React.useState(false);
  const admittedUserIdRef = React.useRef<string | null>(null);

  const sessionUserId = session?.user?.id ?? null;
  if (sessionUserId && subscriptionCheck === 'allowed') {
    admittedUserIdRef.current = sessionUserId;
  }
  if (!sessionUserId) {
    admittedUserIdRef.current = null;
  }

  if (loading) return <PageLoader />;
  if (!session) return <Navigate to="/auth" replace />;
  // Keep the already-admitted app mounted while a same-user re-check runs
  // (tab focus / token refresh). First visit and user switches stay pending.
  if (subscriptionCheck === 'pending') {
    if (admittedUserIdRef.current === session.user.id) return <>{children}</>;
    return <PageLoader />;
  }

  if (subscriptionCheck === 'allowed') return <>{children}</>;

  const blocked = subscriptionCheck === 'blocked';

  const handleRetry = async () => {
    setBusy(true);
    try {
      await refreshSubscription();
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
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
        <AdminWhatsAppHelp preset={blocked ? "renew" : "help"} />
        <div className="flex justify-center gap-3">
          {!blocked && (
            <Button onClick={handleRetry} disabled={busy}>
              <RefreshCw className="w-4 h-4 ml-2" />
              נסה שוב
            </Button>
          )}
          {blocked && (
            <Button onClick={handleRetry} variant="outline" disabled={busy}>
              <RefreshCw className="w-4 h-4 ml-2" />
              בדיקה מחדש
            </Button>
          )}
          <Button onClick={handleSignOut} variant={blocked ? 'default' : 'outline'}>
            <LogOut className="w-4 h-4 ml-2" />
            התנתקות
          </Button>
        </div>
      </div>
    </div>
  );
};

export default SubscriptionGate;
