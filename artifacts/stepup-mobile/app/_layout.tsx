import {
  Cairo_400Regular,
  Cairo_600SemiBold,
  Cairo_700Bold,
  useFonts,
} from "@expo-google-fonts/cairo";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Href, Stack, usePathname, useRouter, useSegments } from "expo-router";
import { setAuthTokenGetter, setBaseUrl } from "@workspace/api-client-react";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { useColors } from "@/hooks/useColors";
import { getAuthRedirect } from "@/lib/auth-routing";
import { canRenderProtectedRoute } from "@/lib/subscription";
import { supabase } from "@/lib/supabase";
import { WhatsAppIssueReport } from "@/components/WhatsAppIssueReport";

SplashScreen.preventAutoHideAsync();

const mobileApiDomain = process.env.EXPO_PUBLIC_DOMAIN?.trim();
setBaseUrl(mobileApiDomain ? `https://${mobileApiDomain}` : null);
setAuthTokenGetter(async () => {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token ?? null;
});

const queryClient = new QueryClient();
const GestureRoot = GestureHandlerRootView as unknown as React.ComponentType<
  React.PropsWithChildren<{ style?: object }>
>;

function RootLayoutNav() {
  const { session, loading, subscriptionCheck, authRestoreError } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const segments = useSegments();
  const intendedProtectedPath = useRef<string | null>(null);
  const inProtectedTree =
    segments[0] === "(tabs)" ||
    (segments[0] as string | undefined) === "patient" ||
    (segments[0] as string | undefined) === "support" ||
    (segments[0] as string | undefined) === "organization";

  const publicRoute =
    !inProtectedTree &&
    (pathname === "/" ||
      pathname === "/login" ||
      pathname === "/privacy" ||
      pathname === "/subscription-inactive");

  // Keep the originally requested protected route in memory while this root
  // remains mounted. Stack.Protected may move away from it before auth settles.
  if (!session && !publicRoute) {
    intendedProtectedPath.current = segments[0] === "(tabs)" ? "/(tabs)" : pathname;
  }

  // This is the sole redirect owner. Screens and nested layouts only render UI.
  useEffect(() => {
    const destination = getAuthRedirect({
      pathname,
      isPublicRoute: publicRoute,
      loading,
      hasSession: !!session,
      hasRestoreError: !!authRestoreError,
      subscriptionCheck,
      intendedProtectedPath: intendedProtectedPath.current,
    });
    if (destination) {
      if (session && subscriptionCheck === "allowed") {
        // Consume the intent only after it has safely been admitted.
        intendedProtectedPath.current = null;
      }
      router.replace(destination as Href);
    }
  }, [
    authRestoreError,
    loading,
    pathname,
    publicRoute,
    router,
    session,
    subscriptionCheck,
  ]);

  // Synchronous fail-closed gate: protected screens are not even mounted
  // unless the entitlement is positively 'allowed'. A deep link (e.g.
  // /patient/[id]) opened while the check is pending/blocked/unverified is
  // bounced to index, which routes to the appropriate screen.
  const protectedAllowed = canRenderProtectedRoute(!!session, subscriptionCheck);
  const supportScreenName =
    pathname.includes("/patient/")
      ? "פרטי מטופל"
      : pathname.includes("/patients")
        ? "מטופלים"
        : pathname.includes("/sessions")
          ? "פגישות"
          : pathname.includes("/progress")
            ? "התקדמות"
            : pathname.includes("/organization")
              ? "חיבור לארגון"
            : "לוח הבקרה";

  return (
    <View style={styles.root}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        <Stack.Screen name="privacy" options={{ headerShown: false }} />
        <Stack.Screen name="subscription-inactive" />
        <Stack.Protected guard={protectedAllowed}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="support" options={{ headerShown: false }} />
          <Stack.Screen
            name="organization"
            options={{ headerShown: false, presentation: "card" }}
          />
          <Stack.Screen
            name="patient/[id]"
            options={{ headerShown: false, presentation: "card" }}
          />
        </Stack.Protected>
      </Stack>
      {protectedAllowed && <WhatsAppIssueReport screenName={supportScreenName} />}
    </View>
  );
}

function FontGate({
  onRetry,
  onContinue,
}: {
  onRetry: () => void;
  onContinue: () => void;
}) {
  const [fontsLoaded, fontError] = useFonts({
    Cairo_400Regular,
    Cairo_600SemiBold,
    Cairo_700Bold,
  });
  const [timedOut, setTimedOut] = useState(false);
  const colors = useColors();

  useEffect(() => {
    if (fontsLoaded || fontError || timedOut) void SplashScreen.hideAsync();
  }, [fontsLoaded, fontError, timedOut]);

  useEffect(() => {
    if (fontsLoaded || fontError) return;
    const timeout = setTimeout(() => setTimedOut(true), 8_000);
    return () => clearTimeout(timeout);
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError && !timedOut) {
    return (
      <View style={[styles.fontLoading, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!fontsLoaded) {
    return (
      <View style={[styles.fontRecovery, { backgroundColor: colors.background }]}>
        <Text style={[styles.fontTitle, { color: colors.foreground }]}>הגופן לא נטען</Text>
        <Text style={[styles.fontMessage, { color: colors.mutedForeground }]}>
          אפשר לנסות שוב או להמשיך עם גופן המכשיר.
        </Text>
        <Pressable
          onPress={onRetry}
          style={[styles.fontPrimaryButton, { backgroundColor: colors.primary }]}
        >
          <Text style={[styles.fontPrimaryText, { color: colors.primaryForeground }]}>ניסיון נוסף</Text>
        </Pressable>
        <Pressable onPress={onContinue} style={styles.fontSecondaryButton}>
          <Text style={[styles.fontSecondaryText, { color: colors.foreground }]}>המשך בכל זאת</Text>
        </Pressable>
      </View>
    );
  }

  return <AppProviders />;
}

function AppProviders() {
  return (
    <QueryClientProvider client={queryClient}>
      <GestureRoot style={{ flex: 1 }}>
        <KeyboardProvider>
          <AuthProvider>
            <RootLayoutNav />
          </AuthProvider>
        </KeyboardProvider>
      </GestureRoot>
    </QueryClientProvider>
  );
}

export default function RootLayout() {
  const [fontAttempt, setFontAttempt] = useState(0);
  const [useFallbackFont, setUseFallbackFont] = useState(false);

  useEffect(() => {
    if (useFallbackFont) void SplashScreen.hideAsync();
  }, [useFallbackFont]);

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        {useFallbackFont ? (
          <AppProviders />
        ) : (
          <FontGate
            key={fontAttempt}
            onRetry={() => setFontAttempt((attempt) => attempt + 1)}
            onContinue={() => setUseFallbackFont(true)}
          />
        )}
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  fontLoading: { flex: 1, alignItems: "center", justifyContent: "center" },
  fontRecovery: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  fontTitle: { fontSize: 22, fontWeight: "700", textAlign: "center", marginBottom: 8 },
  fontMessage: { fontSize: 16, textAlign: "center", marginBottom: 24 },
  fontPrimaryButton: {
    minWidth: 220,
    minHeight: 50,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  fontPrimaryText: { fontSize: 16, fontWeight: "700" },
  fontSecondaryButton: {
    minWidth: 220,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  fontSecondaryText: { fontSize: 15, fontWeight: "600" },
});
