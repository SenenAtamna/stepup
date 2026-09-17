import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase, YearlyGoal } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';
import { parseWorkedGoalIds } from '@/lib/goal-progress';
import {
  PRIVATE_CHILD_RELATION_ID_SELECT,
  PRIVATE_CHILD_RELATION_SELECT,
  restrictToPrivateChildren,
} from '@/lib/private-child-queries';

const STATUS_COLORS: Record<string, string> = {
  completed: '#34c78a',
  in_progress: '#f5a623',
  not_started: '#8a9bb0',
  default: '#8a9bb0',
};

const STATUS_LABELS: Record<string, string> = {
  completed: 'הושלם',
  in_progress: 'בתהליך',
  not_started: 'טרם התחיל',
  default: 'לא ידוע',
};

interface SessionProgressPoint {
  id: string;
  date: string;
  observations?: string | null;
}

export default function ProgressScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  const { data: goals = [], refetch, isLoading, isError } = useQuery({
    queryKey: ['goals', user?.id],
    queryFn: async () => {
      if (!user) return [];
      const goalsQuery = restrictToPrivateChildren(
        supabase.from('yearly_goals').select(`*, ${PRIVATE_CHILD_RELATION_SELECT}`),
      );
      const { data, error } = await goalsQuery
        .eq('therapist_id', user.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as YearlyGoal[];
    },
    enabled: !!user,
  });

  const { data: sessionProgress = [], isLoading: loadingSessions, isError: sessionsError } = useQuery({
    queryKey: ['progress-sessions', user?.id],
    queryFn: async () => {
      if (!user) return [];
      const sessionsQuery = restrictToPrivateChildren(
        supabase.from('sessions').select(`id, child_id, date, observations, ${PRIVATE_CHILD_RELATION_ID_SELECT}`),
      );
      const { data, error } = await sessionsQuery
        .order('date', { ascending: false })
        .limit(6);
      if (error) throw error;
      return (data ?? []) as SessionProgressPoint[];
    },
    enabled: !!user,
  });

  const completed = goals.filter((g) => g.status === 'completed').length;
  const inProgress = goals.filter((g) => g.status === 'in_progress').length;
  const notStarted = goals.filter((g) => g.status === 'not_started' || !g.status).length;
  const completionRate = goals.length > 0 ? Math.round((completed / goals.length) * 100) : 0;

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refetch(), queryClient.invalidateQueries({ queryKey: ['progress-sessions', user?.id] })]);
    setRefreshing(false);
  };

  const s = makeStyles(colors, insets);

  return (
    <View style={s.container}>
      <View style={s.header}>
        <Text style={s.title}>התקדמות</Text>
        <Text style={s.count}>{goals.length} מטרות</Text>
      </View>

      {!isLoading && goals.length > 0 && (
        <View style={s.summaryCard}>
          <Text style={s.summaryTitle}>סיכום מטרות</Text>
          <View style={s.progressBarWrapper}>
            <View style={[s.progressBar, { width: `${completionRate}%` as any }]} />
          </View>
          <Text style={s.progressLabel}>{completionRate}% הושלמו</Text>
          <View style={s.statRow}>
            <View style={s.statItem}>
              <View style={[s.statDot, { backgroundColor: STATUS_COLORS.completed }]} />
              <Text style={s.statText}>{completed} הושלם</Text>
            </View>
            <View style={s.statItem}>
              <View style={[s.statDot, { backgroundColor: STATUS_COLORS.in_progress }]} />
              <Text style={s.statText}>{inProgress} בתהליך</Text>
            </View>
            <View style={s.statItem}>
              <View style={[s.statDot, { backgroundColor: STATUS_COLORS.not_started }]} />
              <Text style={s.statText}>{notStarted} טרם התחיל</Text>
            </View>
          </View>
        </View>
      )}

      <View style={s.trendCard}>
        <Text style={s.summaryTitle}>פעילות מטרות במפגשים האחרונים</Text>
        {sessionsError ? (
          <Text style={s.trendMessage}>לא ניתן לטעון את מגמת המפגשים. נסה שוב מאוחר יותר.</Text>
        ) : loadingSessions ? (
          <ActivityIndicator color={colors.primary} />
        ) : sessionProgress.length === 0 ? (
          <Text style={s.trendMessage}>לא תועדו עדיין מפגשים עם מטרות מסומנות.</Text>
        ) : (
          <View style={s.chartRow}>
            {[...sessionProgress].reverse().map((session) => {
              const goalCount = parseWorkedGoalIds(session.observations).length;
              const height = goalCount > 0 ? Math.min(92, 22 + goalCount * 18) : 8;
              return (
                <View key={session.id} style={s.chartColumn}>
                  <Text style={s.chartValue}>{goalCount || '—'}</Text>
                  <View style={s.chartTrack}>
                    <View
                      style={[
                        s.chartBar,
                        {
                          height,
                          backgroundColor: goalCount > 0 ? colors.primary : colors.border,
                        },
                      ]}
                    />
                  </View>
                  <Text style={s.chartDate}>
                    {new Date(session.date).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {isLoading || isError ? (
        <View style={s.loadingContainer}>
          {isError ? (
            <Text style={s.trendMessage}>לא ניתן לטעון את המטרות. נסה שוב מאוחר יותר.</Text>
          ) : (
            <ActivityIndicator color={colors.primary} size="large" />
          )}
        </View>
      ) : (
        <FlatList
          data={goals}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
          scrollEnabled={!!goals.length}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
          ListEmptyComponent={
            <View style={s.emptyContainer}>
              <Ionicons name="flag-outline" size={48} color={colors.mutedForeground} />
              <Text style={s.emptyTitle}>אין מטרות עדיין</Text>
              <Text style={s.emptySubtitle}>הוסף מטרות שנתיות למטופלים שלך</Text>
            </View>
          }
          renderItem={({ item: goal }) => {
            const statusColor = STATUS_COLORS[goal.status ?? 'default'] ?? STATUS_COLORS.default;
            const statusLabel = STATUS_LABELS[goal.status ?? 'default'] ?? STATUS_LABELS.default;
            return (
              <Pressable
                style={({ pressed }) => [s.goalCard, pressed && s.cardPressed]}
                onPress={() => goal.child_id && router.push(`/patient/${goal.child_id}` as any)}
              >
                <View style={s.goalHeader}>
                  <Text style={s.goalTitle} numberOfLines={2}>{goal.title}</Text>
                  <View style={[s.statusBadge, { backgroundColor: statusColor + '20' }]}>
                    <View style={[s.statusDot, { backgroundColor: statusColor }]} />
                    <Text style={[s.statusText, { color: statusColor }]}>{statusLabel}</Text>
                  </View>
                </View>
                {goal.children?.name && (
                  <View style={s.patientChip}>
                    <Ionicons name="person-outline" size={12} color={colors.mutedForeground} />
                    <Text style={s.patientChipText}>{goal.children.name}</Text>
                  </View>
                )}
                {goal.description && (
                  <Text style={s.goalDescription} numberOfLines={2}>
                    {goal.description}
                  </Text>
                )}
                {goal.target_date && (
                  <Text style={s.targetDate}>
                    יעד: {new Date(goal.target_date).toLocaleDateString('he-IL')}
                  </Text>
                )}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useColors>, insets: { top: number; bottom: number }) {
  const topPad = Platform.OS === 'web' ? 67 : insets.top + 16;
  const bottomPad = Platform.OS === 'web' ? 34 + 84 : insets.bottom + 84;
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row-reverse',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      paddingHorizontal: 16,
      paddingTop: topPad,
      paddingBottom: 12,
    },
    title: { fontSize: 26, fontWeight: '700' as const, color: colors.foreground, fontFamily: 'Cairo_700Bold' },
    count: { fontSize: 13, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular' },
    summaryCard: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 16,
      marginHorizontal: 16,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: colors.border,
    },
    trendCard: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 16,
      marginHorizontal: 16,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: colors.border,
    },
    trendMessage: {
      color: colors.mutedForeground,
      fontSize: 13,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'right',
      paddingVertical: 18,
    },
    chartRow: {
      height: 142,
      flexDirection: 'row-reverse',
      alignItems: 'flex-end',
      justifyContent: 'space-around',
      gap: 8,
    },
    chartColumn: { flex: 1, height: 132, alignItems: 'center', justifyContent: 'flex-end' },
    chartValue: { color: colors.mutedForeground, fontSize: 11, fontFamily: 'Cairo_600SemiBold', marginBottom: 3 },
    chartTrack: {
      height: 96,
      width: 24,
      justifyContent: 'flex-end',
      backgroundColor: colors.secondary,
      borderRadius: 8,
      overflow: 'hidden',
    },
    chartBar: { width: '100%', borderRadius: 8 },
    chartDate: { color: colors.mutedForeground, fontSize: 10, fontFamily: 'Cairo_400Regular', marginTop: 6 },
    summaryTitle: {
      fontSize: 15,
      fontWeight: '700' as const,
      color: colors.foreground,
      fontFamily: 'Cairo_700Bold',
      textAlign: 'right',
      marginBottom: 12,
    },
    progressBarWrapper: {
      height: 8,
      backgroundColor: colors.border,
      borderRadius: 4,
      marginBottom: 6,
      overflow: 'hidden',
    },
    progressBar: { height: 8, backgroundColor: '#34c78a', borderRadius: 4 },
    progressLabel: {
      fontSize: 13,
      color: colors.mutedForeground,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'right',
      marginBottom: 12,
    },
    statRow: { flexDirection: 'row-reverse', gap: 16 },
    statItem: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
    statDot: { width: 8, height: 8, borderRadius: 4 },
    statText: { fontSize: 12, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular' },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    listContent: { paddingHorizontal: 16, paddingBottom: bottomPad },
    goalCard: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 16,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardPressed: { opacity: 0.7 },
    goalHeader: {
      flexDirection: 'row-reverse',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: 10,
      marginBottom: 8,
    },
    goalTitle: {
      flex: 1,
      fontSize: 15,
      fontWeight: '600' as const,
      color: colors.foreground,
      fontFamily: 'Cairo_600SemiBold',
      textAlign: 'right',
    },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 12,
      gap: 4,
    },
    statusDot: { width: 6, height: 6, borderRadius: 3 },
    statusText: { fontSize: 11, fontFamily: 'Cairo_600SemiBold' },
    patientChip: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: 4,
      marginBottom: 6,
    },
    patientChipText: { fontSize: 12, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular' },
    goalDescription: {
      fontSize: 13,
      color: colors.mutedForeground,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'right',
      marginBottom: 6,
    },
    targetDate: { fontSize: 11, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', textAlign: 'right' },
    emptyContainer: { flex: 1, alignItems: 'center', paddingTop: 80, gap: 10 },
    emptyTitle: { fontSize: 17, fontWeight: '600' as const, color: colors.foreground, fontFamily: 'Cairo_600SemiBold' },
    emptySubtitle: { fontSize: 14, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', textAlign: 'center' },
  });
}
