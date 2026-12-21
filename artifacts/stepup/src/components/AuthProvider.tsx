"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { resolveSubscriptionCheck, SubscriptionCheck } from '@/lib/subscription';
import { clearAllIepWizardDrafts } from '@/utils/iep-wizard-draft';
import { withTimeout } from '@/lib/async-timeout';
import { clearCalendarQueryCache } from "@/lib/calendar-query-cache";
import { queryClient } from "@/lib/query";
import { reportPwaTelemetryForUser } from "@/lib/pwa-telemetry";
import { PWA_APP_INSTALLED_EVENT } from "@/lib/pwa-install";

const AUTH_WAIT_MS = 10_000;
const ENTITLEMENT_WAIT_MS = 10_000;

interface AuthContextType {
  session: Session | null;
  user: User | null;
  loading: boolean;
  authError: string | null;
  /**
   * FAIL-CLOSED entitlement state for protected routes:
   * 'pending' until the profile lookup finishes, 'allowed' only on a
   * positively verified profile, 'blocked' for expired/cancelled,
   * 'unverified' when the lookup fails or the profile row is missing.
   */
  subscriptionCheck: SubscriptionCheck;
  refreshSubscription: () => Promise<void>;
  retryAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  loading: true,
  authError: null,
  subscriptionCheck: 'pending',
  refreshSubscription: async () => {},
  retryAuth: async () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [subscriptionCheck, setSubscriptionCheck] = useState<SubscriptionCheck>('pending');
  // Monotonic id so a slow, stale lookup can never overwrite a newer result.
  const checkSeq = useRef(0);
  const userIdRef = useRef<string | undefined>(undefined);
  const mountedRef = useRef(false);
  const sessionSeq = useRef(0);

  const checkSubscription = useCallback(async (
    userId: string | undefined,
    { replaceGate = true }: { replaceGate?: boolean } = {},
  ) => {
    const seq = ++checkSeq.current;
    // FAIL CLOSED on a new / unknown user: reset synchronously so a stale
    // 'allowed' can never admit someone else. Same-user token refresh must
    // NOT flip back to pending — that unmounts the whole therapist shell.
    if (replaceGate) {
      setSubscriptionCheck('pending');
    }
    if (!userId) return; // no session — the gate redirects to /auth anyway
    let next: SubscriptionCheck;
    try {
      const { data, error } = await withTimeout(supabase
        .from('profiles')
        .select('subscription_status, payment_exempt, is_admin, subscription_expires_at')
        .eq('id', userId)
        .maybeSingle(), ENTITLEMENT_WAIT_MS, 'בדיקת ההרשאה ארכה זמן רב מדי');
      next = resolveSubscriptionCheck({ data, error });
    } catch {
      next = 'unverified';
    }
    if (mountedRef.current && seq === checkSeq.current) setSubscriptionCheck(next);
  }, []);

  const loadSession = useCallback(async () => {
    const seq = ++sessionSeq.current;
    setLoading(true);
    setAuthError(null);
    try {
      const { data: { session }, error } = await withTimeout(
        supabase.auth.getSession(),
        AUTH_WAIT_MS,
        'טעינת ההתחברות ארכה זמן רב מדי',
      );
      if (error) throw error;
      if (!mountedRef.current || seq !== sessionSeq.current) return;
      const userId = session?.user.id;
      if (userIdRef.current && userIdRef.current !== userId) {
        clearCalendarQueryCache(queryClient);
      }
      userIdRef.current = userId;
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
      void checkSubscription(userId, { replaceGate: true });
    } catch {
      if (!mountedRef.current || seq !== sessionSeq.current) return;
      if (userIdRef.current) clearCalendarQueryCache(queryClient);
      userIdRef.current = undefined;
      setSession(null);
      setUser(null);
      setSubscriptionCheck('unverified');
      setAuthError('לא ניתן לטעון את מצב ההתחברות. בדוק את החיבור ונסה שוב.');
      setLoading(false);
    }
  }, [checkSubscription, queryClient]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      const currentUserId = userIdRef.current;
      if (currentUserId) {
        void checkSubscription(currentUserId, { replaceGate: false });
      }
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [checkSubscription]);

  useEffect(() => {
    if (!user?.id) return;
    const report = () => {
      void reportPwaTelemetryForUser(user.id);
    };
    report();
    window.addEventListener(PWA_APP_INSTALLED_EVENT, report);
    return () => window.removeEventListener(PWA_APP_INSTALLED_EVENT, report);
  }, [user?.id]);

  useEffect(() => {
    mountedRef.current = true;
    void loadSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mountedRef.current) return;
      ++sessionSeq.current;
      setAuthError(null);
      if (event === 'SIGNED_OUT') {
        clearCalendarQueryCache(queryClient);
        clearAllIepWizardDrafts();
        userIdRef.current = undefined;
        setSession(null);
        setUser(null);
        setLoading(false);
        setSubscriptionCheck('pending');
        return;
      }

      const nextUserId = session?.user?.id;
      if (userIdRef.current && userIdRef.current !== nextUserId) {
        clearCalendarQueryCache(queryClient);
      }
      const sameUser = Boolean(nextUserId) && nextUserId === userIdRef.current;
      userIdRef.current = nextUserId;
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
      // TOKEN_REFRESHED / INITIAL_SESSION / tab-focus SIGNED_IN keep the app
      // mounted and re-check entitlement in the background.
      void checkSubscription(nextUserId, { replaceGate: !sameUser });
    });

    return () => {
      mountedRef.current = false;
      ++sessionSeq.current;
      ++checkSeq.current;
      subscription.unsubscribe();
    };
  }, [checkSubscription, loadSession, queryClient]);

  const refreshSubscription = useCallback(async () => {
    await checkSubscription(user?.id, { replaceGate: true });
  }, [checkSubscription, user?.id]);

  const retryAuth = useCallback(async () => {
    await loadSession();
  }, [loadSession]);

  return (
    <AuthContext.Provider value={{
      session,
      user,
      loading,
      authError,
      subscriptionCheck,
      refreshSubscription,
      retryAuth,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
