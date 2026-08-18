import {
  Cairo_400Regular,
  Cairo_600SemiBold,
  Cairo_700Bold,
  useFonts,
} from "@expo-google-fonts/cairo";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack, usePathname, useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { canRenderProtectedRoute } from "@/lib/subscription";

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

function RootLayoutNav() {
  const { session, loading, subscriptionCheck } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  // Root-level subscription gate: covers every route (including deep links
  // like /patient/[id]) and reacts to a fresh login on the login screen.
  // FAIL CLOSED: both 'blocked' and 'unverified' entitlements are ejected
  // from protected routes; only 'allowed' may stay.
  useEffect(() => {
    if (loading) return;
    if (
      session &&
      (subscriptionCheck === "blocked" || subscriptionCheck === "unverified") &&
      pathname !== "/subscription-inactive" &&
      pathname !== "/login"
    ) {
      router.replace("/subscription-inactive");
    }
    // A blocked user who just signed in on /login is redirected too.
    if (session && pathname === "/login" && subscriptionCheck !== "pending") {
      router.replace(
        subscriptionCheck === "allowed" ? "/(tabs)" : "/subscription-inactive",
      );
    }
  }, [loading, session, subscriptionCheck, pathname, router]);

  // Synchronous fail-closed gate: protected screens are not even mounted
  // unless the entitlement is positively 'allowed'. A deep link (e.g.
  // /patient/[id]) opened while the check is pending/blocked/unverified is
  // bounced to index, which routes to the appropriate screen.
  const protectedAllowed = canRenderProtectedRoute(!!session, subscriptionCheck);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="login" />
      <Stack.Screen name="subscription-inactive" />
      <Stack.Protected guard={protectedAllowed}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="patient/[id]"
          options={{ headerShown: false, presentation: "card" }}
        />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Cairo_400Regular,
    Cairo_600SemiBold,
    Cairo_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <KeyboardProvider>
              <AuthProvider>
                <RootLayoutNav />
              </AuthProvider>
            </KeyboardProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
