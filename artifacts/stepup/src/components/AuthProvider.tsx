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

  const checkSubscription = useCallback(async (userId: string | undefined) => {
    const seq = ++checkSeq.current;
    // FAIL CLOSED: reset synchronously so a stale 'allowed' from a previous
    // session can never admit a newly signed-in (possibly blocked) user.
    setSubscriptionCheck('pending');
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
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
      checkSubscription(session?.user?.id);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        clearAllIepWizardDrafts();
      }
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
      checkSubscription(session?.user?.id);
    });

    return () => subscription.unsubscribe();
  }, [checkSubscription]);

  const refreshSubscription = useCallback(async () => {
    await checkSubscription(user?.id);
  }, [checkSubscription, user?.id]);

  return (
    <AuthContext.Provider value={{ session, user, loading, subscriptionCheck, refreshSubscription }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
