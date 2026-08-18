import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';

export default function Index() {
  const { session, loading, subscriptionCheck } = useAuth();
  const colors = useColors();

  if (loading || (session && subscriptionCheck === 'pending')) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  if (session) {
    // FAIL CLOSED: only a positively verified entitlement enters the app.
    if (subscriptionCheck !== 'allowed') {
      return <Redirect href="/subscription-inactive" />;
    }
    return <Redirect href="/(tabs)" />;
  }

  return <Redirect href="/login" />;
}
