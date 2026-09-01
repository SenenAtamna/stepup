import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';
import { getSubscriptionScreenMode } from '@/lib/subscription';
import { WhatsAppIssueReport } from '@/components/WhatsAppIssueReport';

export default function SubscriptionInactiveScreen() {
  const { session, subscriptionCheck, refreshSubscription, signOut } = useAuth();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [checking, setChecking] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const mode = getSubscriptionScreenMode(subscriptionCheck);
  const unverified = mode === 'unverified';

  const s = makeStyles(colors, insets);

  async function handleRefresh() {
    setChecking(true);
    try {
      await refreshSubscription();
    } catch {
      Alert.alert('שגיאה', 'לא ניתן לבדוק את המנוי כרגע. בדוק את החיבור ונסה שוב.');
    } finally {
      setChecking(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
    } catch {
      Alert.alert(
        'ההתנתקות לא הושלמה בשרת',
        'החשבון נותק מהמכשיר. ייתכן שתידרש התחברות מחדש.',
      );
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <View style={s.container}>
      <View style={s.iconWrap}>
        <Ionicons name="lock-closed" size={36} color={colors.destructive ?? '#ef4444'} />
      </View>
      <Text style={s.title} testID="subscription-status-title">
        {unverified ? 'לא ניתן לאמת את המנוי' : 'המנוי אינו פעיל'}
      </Text>
      <Text style={s.message}>
        {unverified
          ? 'לא ניתן לאמת את סטטוס המנוי כרגע. בדוק את חיבור האינטרנט ונסה שוב.'
          : 'המנוי שלך אינו פעיל. לחידוש הגישה, אנא פנה למנהל המערכת.'}
      </Text>
      <Pressable
        style={[s.primaryButton, (checking || signingOut) && s.disabledButton]}
        onPress={handleRefresh}
        disabled={checking || signingOut || !session}
        accessibilityRole="button"
        accessibilityLabel="בדיקה מחדש"
        testID="subscription-retry"
      >
        {checking ? (
          <ActivityIndicator color={colors.primaryForeground} />
        ) : (
          <Text style={s.primaryButtonText}>בדיקה מחדש</Text>
        )}
      </Pressable>
      <Pressable
        style={[s.secondaryButton, (checking || signingOut) && s.disabledButton]}
        onPress={handleSignOut}
        disabled={checking || signingOut}
        accessibilityRole="button"
        accessibilityLabel="התנתקות"
        testID="subscription-sign-out"
      >
        {signingOut ? (
          <ActivityIndicator color={colors.mutedForeground} />
        ) : (
          <Text style={s.secondaryButtonText}>התנתקות</Text>
        )}
      </Pressable>
      <WhatsAppIssueReport screenName="מסך המנוי" />
    </View>
  );
}

function makeStyles(
  colors: ReturnType<typeof useColors>,
  insets: { top: number; bottom: number },
) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 24,
      paddingTop: insets.top + (Platform.OS === 'web' ? 67 : 24),
      paddingBottom: insets.bottom + (Platform.OS === 'web' ? 34 : 24),
    },
    iconWrap: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: '#fee2e2',
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 16,
    },
    title: {
      fontSize: 22,
      fontFamily: 'Cairo_700Bold',
      color: colors.foreground,
      marginBottom: 8,
      textAlign: 'center',
    },
    message: {
      fontSize: 15,
      fontFamily: 'Cairo_400Regular',
      color: colors.mutedForeground,
      textAlign: 'center',
      marginBottom: 24,
    },
    primaryButton: {
      backgroundColor: colors.primary,
      borderRadius: 12,
      height: 50,
      minWidth: 220,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 12,
    },
    primaryButtonText: {
      color: colors.primaryForeground,
      fontSize: 16,
      fontFamily: 'Cairo_700Bold',
    },
    secondaryButton: {
      height: 44,
      minWidth: 220,
      justifyContent: 'center',
      alignItems: 'center',
    },
    disabledButton: { opacity: 0.6 },
    secondaryButtonText: {
      color: colors.mutedForeground,
      fontSize: 15,
      fontFamily: 'Cairo_400Regular',
    },
  });
}
