import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase, Child, Session } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';
import {
  PRIVATE_CHILD_RELATION_SELECT,
  restrictDirectChildrenToPrivate,
  restrictToPrivateChildren,
} from '@/lib/private-child-queries';

export default function DashboardScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  const {
    data: children = [],
    refetch: refetchChildren,
    isLoading: loadingChildren,
    isError: childrenError,
  } = useQuery({
    queryKey: ['children', user?.id],
    queryFn: async () => {
      if (!user) return [];
      const childrenQuery = restrictDirectChildrenToPrivate(supabase.from('children').select('*'));
      const { data, error } = await childrenQuery.order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Child[];
    },
    enabled: !!user,
  });

  const today = new Date().toISOString().split('T')[0];
  const {
    data: todaySessions = [],
    refetch: refetchSessions,
    isLoading: loadingSessions,
    isError: todaySessionsError,
  } = useQuery({
    queryKey: ['sessions-today', user?.id, today],
    queryFn: async () => {
      if (!user) return [];
      let sessionsQuery = restrictToPrivateChildren(
        supabase.from('sessions').select(`*, ${PRIVATE_CHILD_RELATION_SELECT}`),
      );
      const { data, error } = await sessionsQuery
        .gte('date', today)
        .lte('date', today + 'T23:59:59')
        .order('date', { ascending: true });
      if (error) throw error;
      return (data ?? []) as Session[];
    },
    enabled: !!user,
  });

  const {
    data: weeklySessions = [],
    isError: weeklySessionsError,
    refetch: refetchWeeklySessions,
  } = useQuery({
    queryKey: ['sessions-week', user?.id],
    queryFn: async () => {
      if (!user) return [];
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      const { data, error } = await supabase
        .from('sessions')
        .select('id')
        .eq('therapist_id', user.id)
        .gte('date', weekAgo.toISOString());
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!user,
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refetchChildren(), refetchSessions(), refetchWeeklySessions()]);
    } finally {
      setRefreshing(false);
    }
  }, [refetchChildren, refetchSessions, refetchWeeklySessions]);

  const loading = loadingChildren || loadingSessions;
  const hasDataError = childrenError || todaySessionsError || weeklySessionsError;

  const s = makeStyles(colors, insets);

  const todayStr = new Date().toLocaleDateString('he-IL', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <ScrollView
      style={s.container}
      contentContainerStyle={s.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
      }
    >
      <View style={s.header}>
        <View>
          <Text style={s.greeting}>שלום,</Text>
          <Text style={s.userName}>{user?.email?.split('@')[0] ?? 'מטפל'} 👋</Text>
        </View>
        <View style={s.headerActions}>
          <Pressable onPress={() => router.push('/privacy' as any)} style={s.privacyButton} accessibilityLabel="מרכז הפרטיות">
            <Ionicons name="shield-checkmark-outline" size={19} color={colors.primary} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/organization' as any)}
            style={s.privacyButton}
            accessibilityRole="button"
            accessibilityLabel="חיבור לארגון"
            testID="organization-link"
          >
            <Ionicons name="business-outline" size={19} color={colors.primary} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/support' as any)}
            style={s.privacyButton}
            accessibilityRole="button"
            accessibilityLabel="פניות ותשובות מהמנהל"
          >
            <Ionicons name="chatbubbles-outline" size={19} color={colors.primary} />
          </Pressable>
          <Text style={s.dateText}>{todayStr}</Text>
        </View>
      </View>

      {hasDataError ? (
        <View style={s.errorContainer}>
          <Ionicons name="cloud-offline-outline" size={40} color={colors.destructive} />
          <Text style={s.errorTitle}>לא ניתן לטעון את הנתונים</Text>
          <Text style={s.errorText}>בדוק את החיבור ונסה שוב.</Text>
          <Pressable style={s.retryButton} onPress={onRefresh} disabled={refreshing}>
            {refreshing ? (
              <ActivityIndicator color={colors.primaryForeground} />
            ) : (
              <Text style={s.retryButtonText}>ניסיון נוסף</Text>
            )}
          </Pressable>
        </View>
      ) : loading ? (
        <View style={s.loadingContainer}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : (
        <>
          <View style={s.statsGrid}>
            <StatCard
              icon="people"
              iconColor="#4f8ef7"
              label="מטופלים"
              value={String(children.length)}
              colors={colors}
            />
            <StatCard
              icon="today"
              iconColor="#34c78a"
              label="פגישות היום"
              value={String(todaySessions.length)}
              colors={colors}
            />
            <StatCard
              icon="calendar"
              iconColor="#f5a623"
              label="פגישות השבוע"
              value={String(weeklySessions.length)}
              colors={colors}
            />
          </View>

          <View style={s.section}>
            <View style={s.sectionHeader}>
              <Text style={s.sectionTitle}>לוח יומי</Text>
              <Ionicons name="calendar-outline" size={18} color={colors.mutedForeground} />
            </View>
            {todaySessions.length === 0 ? (
              <View style={s.emptyCard}>
                <Ionicons name="calendar-clear-outline" size={32} color={colors.mutedForeground} />
                <Text style={s.emptyText}>אין פגישות מתוכננות להיום</Text>
              </View>
            ) : (
              todaySessions.map((session) => (
                <SessionRow
                  key={session.id}
                  session={session}
                  colors={colors}
                  onPress={() => router.push(`/patient/${session.child_id}` as any)}
                />
              ))
            )}
          </View>

          <View style={s.section}>
            <View style={s.sectionHeader}>
              <Text style={s.sectionTitle}>מטופלים אחרונים</Text>
              <Pressable onPress={() => router.push('/(tabs)/patients' as any)}>
                <Text style={s.seeAll}>הכל</Text>
              </Pressable>
            </View>
            {children.length === 0 ? (
              <View style={s.emptyCard}>
                <Ionicons name="person-add-outline" size={32} color={colors.mutedForeground} />
                <Text style={s.emptyText}>אין מטופלים עדיין</Text>
              </View>
            ) : (
              children.slice(0, 4).map((child) => (
                <PatientRow
                  key={child.id}
                  child={child}
                  colors={colors}
                  onPress={() => router.push(`/patient/${child.id}` as any)}
                />
              ))
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}

function StatCard({
  icon,
  iconColor,
  label,
  value,
  colors,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  label: string;
  value: string;
  colors: ReturnType<typeof useColors>;
}) {
  const s = StyleSheet.create({
    card: {
      flex: 1,
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 16,
      alignItems: 'flex-end',
      borderWidth: 1,
      borderColor: colors.border,
    },
    iconWrapper: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: iconColor + '20',
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 12,
    },
    value: {
      fontSize: 28,
      fontWeight: '700' as const,
      color: colors.foreground,
      fontFamily: 'Cairo_700Bold',
    },
    label: {
      fontSize: 12,
      color: colors.mutedForeground,
      fontFamily: 'Cairo_400Regular',
      marginTop: 2,
      textAlign: 'right',
    },
  });
  return (
    <View style={s.card}>
      <View style={s.iconWrapper}>
        <Ionicons name={icon} size={18} color={iconColor} />
      </View>
      <Text style={s.value}>{value}</Text>
      <Text style={s.label}>{label}</Text>
    </View>
  );
}

function SessionRow({
  session,
  colors,
  onPress,
}: {
  session: Session;
  colors: ReturnType<typeof useColors>;
  onPress: () => void;
}) {
  const timeStr = session.date
    ? new Date(session.date).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })
    : '';
  const s = StyleSheet.create({
    row: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      backgroundColor: colors.card,
      borderRadius: colors.radius - 4,
      padding: 12,
      marginBottom: 8,
      borderWidth: 1,
      borderColor: colors.border,
    },
    dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#34c78a', marginLeft: 12 },
    info: { flex: 1, alignItems: 'flex-end' },
    name: { fontSize: 15, fontWeight: '600' as const, color: colors.foreground, fontFamily: 'Cairo_600SemiBold' },
    time: { fontSize: 12, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', marginTop: 2 },
    arrow: { marginRight: 4 },
  });
  return (
    <Pressable style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]} onPress={onPress}>
      <View style={s.dot} />
      <View style={s.info}>
        <Text style={s.name}>{session.children?.name ?? 'מטופל'}</Text>
        <Text style={s.time}>{timeStr}</Text>
      </View>
      <Ionicons name="chevron-back" size={16} color={colors.mutedForeground} style={s.arrow} />
    </Pressable>
  );
}

function PatientRow({
  child,
  colors,
  onPress,
}: {
  child: Child;
  colors: ReturnType<typeof useColors>;
  onPress: () => void;
}) {
  const initials = child.name?.split(' ').map((n) => n[0]).join('').slice(0, 2) ?? '?';
  const s = StyleSheet.create({
    row: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      backgroundColor: colors.card,
      borderRadius: colors.radius - 4,
      padding: 12,
      marginBottom: 8,
      borderWidth: 1,
      borderColor: colors.border,
    },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.primary + '30',
      justifyContent: 'center',
      alignItems: 'center',
      marginLeft: 12,
    },
    initials: { fontSize: 14, fontWeight: '700' as const, color: colors.primary, fontFamily: 'Cairo_700Bold' },
    info: { flex: 1, alignItems: 'flex-end' },
    name: { fontSize: 15, fontWeight: '600' as const, color: colors.foreground, fontFamily: 'Cairo_600SemiBold' },
    diagnosis: { fontSize: 12, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', marginTop: 2 },
  });
  return (
    <Pressable style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]} onPress={onPress}>
      <View style={s.avatar}>
        <Text style={s.initials}>{initials}</Text>
      </View>
      <View style={s.info}>
        <Text style={s.name}>{child.name}</Text>
        {child.diagnosis && <Text style={s.diagnosis}>{child.diagnosis}</Text>}
      </View>
      <Ionicons name="chevron-back" size={16} color={colors.mutedForeground} />
    </Pressable>
  );
}

function makeStyles(colors: ReturnType<typeof useColors>, insets: { top: number; bottom: number }) {
  const topPad = Platform.OS === 'web' ? 67 : insets.top + 16;
  const bottomPad = Platform.OS === 'web' ? 34 + 84 : insets.bottom + 84;
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingTop: topPad, paddingBottom: bottomPad, paddingHorizontal: 16 },
    header: {
      flexDirection: 'row-reverse',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: 24,
    },
    headerActions: { alignItems: 'flex-end', gap: 4 },
    privacyButton: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    greeting: { fontSize: 14, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', textAlign: 'right' },
    userName: { fontSize: 22, fontWeight: '700' as const, color: colors.foreground, fontFamily: 'Cairo_700Bold', textAlign: 'right' },
    dateText: { fontSize: 12, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', textAlign: 'left', marginTop: 4 },
    statsGrid: { flexDirection: 'row-reverse', gap: 10, marginBottom: 24 },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 60 },
    errorContainer: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 72 },
    errorTitle: {
      fontSize: 18,
      fontWeight: '700' as const,
      color: colors.foreground,
      fontFamily: 'Cairo_700Bold',
      marginTop: 14,
    },
    errorText: {
      fontSize: 14,
      color: colors.mutedForeground,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'center',
      marginTop: 6,
    },
    retryButton: {
      backgroundColor: colors.primary,
      borderRadius: colors.radius - 4,
      minWidth: 150,
      height: 46,
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: 18,
    },
    retryButtonText: {
      color: colors.primaryForeground,
      fontSize: 15,
      fontFamily: 'Cairo_700Bold',
    },
    section: { marginBottom: 24 },
    sectionHeader: {
      flexDirection: 'row-reverse',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    sectionTitle: { fontSize: 17, fontWeight: '700' as const, color: colors.foreground, fontFamily: 'Cairo_700Bold' },
    seeAll: { fontSize: 14, color: colors.primary, fontFamily: 'Cairo_600SemiBold' },
    emptyCard: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 24,
      alignItems: 'center',
      gap: 10,
      borderWidth: 1,
      borderColor: colors.border,
    },
    emptyText: { fontSize: 14, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular' },
  });
}
