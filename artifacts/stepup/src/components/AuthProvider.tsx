"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { resolveSubscriptionCheck, SubscriptionCheck } from '@/lib/subscription';
import { clearAllIepWizardDrafts } from '@/utils/iep-wizard-draft';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  loading: boolean;
  /**
   * FAIL-CLOSED entitlement state for protected routes:
   * 'pending' until the profile lookup finishes, 'allowed' only on a
   * positively verified profile, 'blocked' for expired/cancelled,
   * 'unverified' when the lookup fails or the profile row is missing.
   */
  subscriptionCheck: SubscriptionCheck;
  refreshSubscription: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  loading: true,
  subscriptionCheck: 'pending',
  refreshSubscription: async () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [subscriptionCheck, setSubscriptionCheck] = useState<SubscriptionCheck>('pending');
  // Monotonic id so a slow, stale lookup can never overwrite a newer result.
  const checkSeq = useRef(0);
  const userIdRef = useRef<string | undefined>(undefined);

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
      const { data, error } = await supabase
        .from('profiles')
        .select('subscription_status, payment_exempt, is_admin')
        .eq('id', userId)
        .maybeSingle();
      next = resolveSubscriptionCheck({ data, error });
    } catch {
      next = 'unverified';
    }
    if (seq === checkSeq.current) setSubscriptionCheck(next);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      const userId = session?.user?.id;
      userIdRef.current = userId;
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
      void checkSubscription(userId, { replaceGate: true });
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        clearAllIepWizardDrafts();
        userIdRef.current = undefined;
        setSession(null);
        setUser(null);
        setLoading(false);
        setSubscriptionCheck('pending');
        return;
      }

      const nextUserId = session?.user?.id;
      const sameUser = Boolean(nextUserId) && nextUserId === userIdRef.current;
      userIdRef.current = nextUserId;
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
      // TOKEN_REFRESHED / INITIAL_SESSION / tab-focus SIGNED_IN keep the app
      // mounted and re-check entitlement in the background.
      void checkSubscription(nextUserId, { replaceGate: !sameUser });
    });

    return () => subscription.unsubscribe();
  }, [checkSubscription]);

  const refreshSubscription = useCallback(async () => {
    await checkSubscription(user?.id, { replaceGate: true });
  }, [checkSubscription, user?.id]);

  return (
    <AuthContext.Provider value={{ session, user, loading, subscriptionCheck, refreshSubscription }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
