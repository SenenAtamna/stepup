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
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase, Session } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';
import { PRIVATE_CHILD_RELATION_SELECT, restrictToPrivateChildren } from '@/lib/private-child-queries';

const FILTERS = ['הכל', 'היום', 'השבוע', 'החודש'] as const;
type Filter = typeof FILTERS[number];

export default function SessionsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>('הכל');
  const [refreshing, setRefreshing] = useState(false);

  const { data: sessions = [], refetch, isLoading } = useQuery({
    queryKey: ['sessions', user?.id, filter],
    queryFn: async () => {
      if (!user) return [];
      let query = restrictToPrivateChildren(
        supabase.from('sessions').select(`*, ${PRIVATE_CHILD_RELATION_SELECT}`).order('date', { ascending: false }),
      );

      const now = new Date();
      if (filter === 'היום') {
        const today = now.toISOString().split('T')[0];
        query = query.gte('date', today).lte('date', today + 'T23:59:59');
      } else if (filter === 'השבוע') {
        const weekAgo = new Date();
        weekAgo.setDate(weekAgo.getDate() - 7);
        query = query.gte('date', weekAgo.toISOString());
      } else if (filter === 'החודש') {
        const monthAgo = new Date();
        monthAgo.setMonth(monthAgo.getMonth() - 1);
        query = query.gte('date', monthAgo.toISOString());
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as Session[];
    },
    enabled: !!user,
  });

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const s = makeStyles(colors, insets);

  return (
    <View style={s.container}>
      <View style={s.header}>
        <Text style={s.title}>פגישות</Text>
        <Text style={s.count}>{sessions.length} פגישות</Text>
      </View>

      <View style={s.filterRow}>
        {FILTERS.map((f) => (
          <Pressable
            key={f}
            style={[s.filterChip, filter === f && s.filterChipActive]}
            onPress={() => setFilter(f)}
          >
            <Text style={[s.filterText, filter === f && s.filterTextActive]}>{f}</Text>
          </Pressable>
        ))}
      </View>

      {isLoading ? (
        <View style={s.loadingContainer}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : (
        <FlatList
          data={sessions}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
          scrollEnabled={!!sessions.length}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
          ListEmptyComponent={
            <View style={s.emptyContainer}>
              <Ionicons name="calendar-clear-outline" size={48} color={colors.mutedForeground} />
              <Text style={s.emptyTitle}>אין פגישות</Text>
              <Text style={s.emptySubtitle}>לא נמצאו פגישות בפרק הזמן הנבחר</Text>
            </View>
          }
          renderItem={({ item: session }) => {
            const dateStr = new Date(session.date).toLocaleDateString('he-IL', {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
            });
            const timeStr = new Date(session.date).toLocaleTimeString('he-IL', {
              hour: '2-digit',
              minute: '2-digit',
            });
            const initials = session.children?.name
              ?.split(' ')
              .map((n: string) => n[0])
              .join('')
              .slice(0, 2) ?? '?';
            return (
              <Pressable
                style={({ pressed }) => [s.sessionCard, pressed && s.cardPressed]}
                onPress={() => router.push(`/patient/${session.child_id}` as any)}
              >
                <View style={s.sessionLeft}>
                  <View style={s.avatar}>
                    <Text style={s.initials}>{initials}</Text>
                  </View>
                  <View style={s.sessionInfo}>
                    <Text style={s.patientName}>{session.children?.name ?? 'מטופל'}</Text>
                    {(session.observations || session.notes) && (
                      <Text style={s.sessionNotes} numberOfLines={1}>
                        {session.observations || session.notes}
                      </Text>
                    )}
                  </View>
                </View>
                <View style={s.sessionRight}>
                  <Text style={s.dateText}>{dateStr}</Text>
                  <Text style={s.timeText}>{timeStr}</Text>
                  {session.duration && (
                    <View style={s.durationBadge}>
                      <Text style={s.durationText}>{session.duration} דק'</Text>
                    </View>
                  )}
                </View>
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
    filterRow: {
      flexDirection: 'row-reverse',
      paddingHorizontal: 16,
      gap: 8,
      marginBottom: 14,
    },
    filterChip: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 20,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
    },
    filterChipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    filterText: { fontSize: 13, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular' },
    filterTextActive: { color: colors.primaryForeground, fontFamily: 'Cairo_600SemiBold' },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    listContent: { paddingHorizontal: 16, paddingBottom: bottomPad },
    sessionCard: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 14,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardPressed: { opacity: 0.7 },
    sessionLeft: { flexDirection: 'row-reverse', alignItems: 'center', flex: 1 },
    avatar: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: colors.primary + '25',
      justifyContent: 'center',
      alignItems: 'center',
      marginLeft: 10,
    },
    initials: { fontSize: 14, fontWeight: '700' as const, color: colors.primary, fontFamily: 'Cairo_700Bold' },
    sessionInfo: { flex: 1, alignItems: 'flex-end' },
    patientName: { fontSize: 15, fontWeight: '600' as const, color: colors.foreground, fontFamily: 'Cairo_600SemiBold' },
    sessionNotes: { fontSize: 12, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', marginTop: 2 },
    sessionRight: { alignItems: 'flex-start', minWidth: 70 },
    dateText: { fontSize: 12, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular' },
    timeText: { fontSize: 13, fontWeight: '600' as const, color: colors.foreground, fontFamily: 'Cairo_600SemiBold', marginTop: 2 },
    durationBadge: {
      backgroundColor: colors.accent,
      borderRadius: 8,
      paddingHorizontal: 6,
      paddingVertical: 2,
      marginTop: 4,
    },
    durationText: { fontSize: 11, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular' },
    emptyContainer: { flex: 1, alignItems: 'center', paddingTop: 80, gap: 10 },
    emptyTitle: { fontSize: 17, fontWeight: '600' as const, color: colors.foreground, fontFamily: 'Cairo_600SemiBold' },
    emptySubtitle: { fontSize: 14, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', textAlign: 'center' },
  });
}
