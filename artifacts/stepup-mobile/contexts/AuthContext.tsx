import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { AppState } from 'react-native';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { resolveSubscriptionCheck, SubscriptionCheck } from '@/lib/subscription';

const AUTH_TIMEOUT_MS = 10_000;

function withTimeout<T>(promise: PromiseLike<T>, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(message)), AUTH_TIMEOUT_MS);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timeout);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timeout);
        reject(error);
      },
    );
  });
}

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
  authRestoreError: string | null;
  retrySessionRestore: () => Promise<void>;
  refreshSubscription: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  loading: true,
  subscriptionCheck: 'pending',
  subscriptionBlocked: false,
  authRestoreError: null,
  retrySessionRestore: async () => {},
  refreshSubscription: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [subscriptionCheck, setSubscriptionCheck] = useState<SubscriptionCheck>('pending');
  const [authRestoreError, setAuthRestoreError] = useState<string | null>(null);
  const mounted = React.useRef(true);
  // Monotonic id so a slow, stale lookup can never overwrite a newer result.
  const checkSeq = React.useRef(0);
  const restoreSeq = React.useRef(0);

  const checkSubscription = useCallback(async (
    userId: string | undefined,
    { replaceGate = true }: { replaceGate?: boolean } = {},
  ) => {
    const seq = ++checkSeq.current;
    // FAIL CLOSED: entitlement is unknown until this lookup finishes —
    // reset synchronously so a stale 'allowed' from a previous session can
    // never admit a newly signed-in (possibly blocked) user.
    if (mounted.current && replaceGate) setSubscriptionCheck('pending');
    if (!userId) return; // no session — guards already require a session
    let next: SubscriptionCheck;
    try {
      const { data, error } = await withTimeout(
        supabase
          .from('profiles')
          .select('subscription_status, payment_exempt, is_admin, subscription_expires_at')
          .eq('id', userId)
          .maybeSingle(),
        'Subscription lookup timed out',
      );
      next = resolveSubscriptionCheck({ data, error });
    } catch {
      // FAIL CLOSED: lookup crashed — entitlement unknown.
      next = 'unverified';
    }
    if (mounted.current && seq === checkSeq.current) setSubscriptionCheck(next);
  }, []);

  const restoreSession = useCallback(async () => {
    const seq = ++restoreSeq.current;
    if (mounted.current) {
      setLoading(true);
      setAuthRestoreError(null);
    }
    try {
      const result = await withTimeout(
        supabase.auth.getSession(),
        'Session restore timed out',
      );
      if (!mounted.current || seq !== restoreSeq.current) return;
      if (result.error) throw result.error;
      const restoredSession = result.data.session;
      setSession(restoredSession);
      setUser(restoredSession?.user ?? null);
      await checkSubscription(restoredSession?.user?.id);
    } catch {
      if (!mounted.current || seq !== restoreSeq.current) return;
      ++checkSeq.current;
      setSession(null);
      setUser(null);
      setSubscriptionCheck('unverified');
      setAuthRestoreError('לא ניתן לשחזר את ההתחברות. בדוק את החיבור ונסה שוב.');
    } finally {
      if (mounted.current && seq === restoreSeq.current) setLoading(false);
    }
  }, [checkSubscription]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (user?.id) {
        void checkSubscription(user.id, { replaceGate: false });
      }
    }, 60_000);
    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && user?.id) {
        void checkSubscription(user.id, { replaceGate: false });
      }
    });
    return () => {
      clearInterval(interval);
      appStateSubscription.remove();
    };
  }, [checkSubscription, user?.id]);

  useEffect(() => {
    mounted.current = true;
    void restoreSession();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      ++restoreSeq.current;
      if (!mounted.current) return;
      setSession(session);
      setUser(session?.user ?? null);
      setAuthRestoreError(null);
      setLoading(true);
      // checkSubscription resets entitlement to 'pending' synchronously
      // before the async lookup, closing the stale-'allowed' window.
      void checkSubscription(session?.user?.id).finally(() => {
        if (mounted.current) setLoading(false);
      });
    });

    return () => {
      mounted.current = false;
      ++checkSeq.current;
      ++restoreSeq.current;
      subscription.unsubscribe();
    };
  }, [checkSubscription, restoreSession]);

  const refreshSubscription = useCallback(async () => {
    await checkSubscription(user?.id);
  }, [checkSubscription, user?.id]);

  const signOut = useCallback(async () => {
    ++checkSeq.current;
    ++restoreSeq.current;
    if (mounted.current) {
      setSession(null);
      setUser(null);
      setLoading(false);
      setSubscriptionCheck('pending');
      setAuthRestoreError(null);
    }
    try {
      const result = await withTimeout(supabase.auth.signOut(), 'Sign out timed out');
      if (result.error) throw result.error;
    } finally {
      // Remote sign-out can fail or time out. Never retain an authenticated
      // in-memory state after the user explicitly requested sign-out.
      if (mounted.current) {
        setSession(null);
        setUser(null);
        setLoading(false);
        setSubscriptionCheck('pending');
      }
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        loading,
        subscriptionCheck,
        subscriptionBlocked: subscriptionCheck === 'blocked',
        authRestoreError,
        retrySessionRestore: restoreSession,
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
