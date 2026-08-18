import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { resolveSubscriptionCheck, SubscriptionCheck } from '@/lib/subscription';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  loading: boolean;
  /**
   * Entitlement state (FAIL CLOSED):
   * - 'pending'    — check not finished yet; hold protected routes
   * - 'allowed'    — verified active/trial/admin/payment-exempt
   * - 'blocked'    — verified expired/cancelled (פג תוקף / מבוטל)
   * - 'unverified' — profile lookup failed; do NOT admit to protected routes
   */
  subscriptionCheck: SubscriptionCheck;
  subscriptionBlocked: boolean;
  refreshSubscription: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  loading: true,
  subscriptionCheck: 'pending',
  subscriptionBlocked: false,
  refreshSubscription: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [subscriptionCheck, setSubscriptionCheck] = useState<SubscriptionCheck>('pending');
  // Monotonic id so a slow, stale lookup can never overwrite a newer result.
  const checkSeq = React.useRef(0);

  const checkSubscription = useCallback(async (userId: string | undefined) => {
    const seq = ++checkSeq.current;
    // FAIL CLOSED: entitlement is unknown until this lookup finishes —
    // reset synchronously so a stale 'allowed' from a previous session can
    // never admit a newly signed-in (possibly blocked) user.
    setSubscriptionCheck('pending');
    if (!userId) return; // no session — guards already require a session
    let next: SubscriptionCheck;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('subscription_status, payment_exempt, is_admin')
        .eq('id', userId)
        .maybeSingle();
      next = resolveSubscriptionCheck({ data, error });
    } catch {
      // FAIL CLOSED: lookup crashed — entitlement unknown.
      next = 'unverified';
    }
    if (seq === checkSeq.current) setSubscriptionCheck(next);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      await checkSubscription(session?.user?.id);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      // checkSubscription resets entitlement to 'pending' synchronously
      // before the async lookup, closing the stale-'allowed' window.
      checkSubscription(session?.user?.id).finally(() => setLoading(false));
    });

    return () => subscription.unsubscribe();
  }, [checkSubscription]);

  const refreshSubscription = useCallback(async () => {
    await checkSubscription(user?.id);
  }, [checkSubscription, user?.id]);

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        loading,
        subscriptionCheck,
        subscriptionBlocked: subscriptionCheck === 'blocked',
        refreshSubscription,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
