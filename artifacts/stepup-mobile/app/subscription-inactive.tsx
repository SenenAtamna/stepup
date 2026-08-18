import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';

export default function SubscriptionInactiveScreen() {
  const { session, subscriptionCheck, refreshSubscription, signOut } = useAuth();
  const colors = useColors();
  const [checking, setChecking] = useState(false);

  // If the admin reactivated the subscription (or the user signed out),
  // leave this screen.
  if (!session) {
    return <Redirect href="/login" />;
  }
  if (subscriptionCheck === 'allowed') {
    return <Redirect href="/(tabs)" />;
  }

  const unverified = subscriptionCheck !== 'blocked';

  const s = makeStyles(colors);

  async function handleRefresh() {
    setChecking(true);
    await refreshSubscription();
    setChecking(false);
  }

  return (
    <View style={s.container}>
      <View style={s.iconWrap}>
        <Ionicons name="lock-closed" size={36} color={colors.destructive ?? '#ef4444'} />
      </View>
      <Text style={s.title}>{unverified ? 'לא ניתן לאמת את המנוי' : 'המנוי אינו פעיל'}</Text>
      <Text style={s.message}>
        {unverified
          ? 'לא ניתן לאמת את סטטוס המנוי כרגע. בדוק את חיבור האינטרנט ונסה שוב.'
          : 'המנוי שלך אינו פעיל. לחידוש הגישה, אנא פנה למנהל המערכת.'}
      </Text>
      <Pressable style={s.primaryButton} onPress={handleRefresh} disabled={checking}>
        {checking ? (
          <ActivityIndicator color={colors.primaryForeground} />
        ) : (
          <Text style={s.primaryButtonText}>בדיקה מחדש</Text>
        )}
      </Pressable>
      <Pressable style={s.secondaryButton} onPress={signOut}>
        <Text style={s.secondaryButtonText}>התנתקות</Text>
      </Pressable>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useColors>) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 24,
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
    secondaryButtonText: {
      color: colors.mutedForeground,
      fontSize: 15,
      fontFamily: 'Cairo_400Regular',
    },
  });
}
