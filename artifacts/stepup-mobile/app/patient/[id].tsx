import React, { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase, Child, Session, YearlyGoal } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';
import SessionEditor from '@/components/SessionEditor';
import InitialObservationEditor from '@/components/InitialObservationEditor';
import ParentConversationEditor from '@/components/ParentConversationEditor';
import PatientEditorModal from '@/components/PatientEditorModal';
import { getUnknownSessionChartMetrics } from '@/lib/clinical-metrics';

export default function PatientDetailScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [activeTab, setActiveTab] = useState<'sessions' | 'goals'>('sessions');
  const [editorOpen, setEditorOpen] = useState(false);
  const [observationEditorOpen, setObservationEditorOpen] = useState(false);
  const [parentConversationEditorOpen, setParentConversationEditorOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<Session | null>(null);
  const [patientEditorOpen, setPatientEditorOpen] = useState(false);
  const queryClient = useQueryClient();

  const { user, subscriptionCheck } = useAuth();
  // FAIL CLOSED (defense in depth): this screen and its queries require a
  // positively verified entitlement.
  const entitled = subscriptionCheck === 'allowed';
  const {
    data: child,
    isLoading: loadingChild,
    isError: childError,
    refetch: refetchChild,
  } = useQuery({
    queryKey: ['child', id, user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data, error } = await supabase
        .from('children')
        .select('*')
        .eq('id', id)
        .is('organization_id', null)
        .single();
      if (error) throw error;
      return data as Child;
    },
    enabled: !!id && !!user && entitled,
  });

  const { data: sessions = [], isLoading: loadingSessions, isError: sessionsError } = useQuery({
    queryKey: ['sessions', id, user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from('sessions')
        .select('*')
        .eq('child_id', id)
        .order('date', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Session[];
    },
    enabled: !!id && !!user && entitled,
  });

  const { data: goals = [], isLoading: loadingGoals, isError: goalsError } = useQuery({
    queryKey: ['goals', id, user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from('yearly_goals')
        .select('*')
        .eq('child_id', id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as YearlyGoal[];
    },
    enabled: !!id && !!user && entitled,
  });

  const s = makeStyles(colors, insets);
  const unknownChartMetrics = getUnknownSessionChartMetrics(sessions);

  const loading = loadingChild;
  const initials = child?.name?.split(' ').map((n) => n[0]).join('').slice(0, 2) ?? '?';

  if (loading) {
    return (
      <View style={[s.container, s.centered]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  if (childError) {
    return (
      <View style={[s.container, s.centered]}>
        <Ionicons name="cloud-offline-outline" size={48} color={colors.destructive} />
        <Text style={s.errorText}>לא ניתן לטעון את פרטי המטופל</Text>
        <Pressable onPress={() => void refetchChild()} style={s.backBtn}>
          <Text style={s.backBtnText}>ניסיון נוסף</Text>
        </Pressable>
      </View>
    );
  }

  if (!child) {
    return (
      <View style={[s.container, s.centered]}>
        <Ionicons name="alert-circle-outline" size={48} color={colors.mutedForeground} />
        <Text style={s.errorText}>לא נמצא מטופל</Text>
        <Pressable onPress={() => router.back()} style={s.backBtn}>
          <Text style={s.backBtnText}>חזרה</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={s.container}>
        <View style={s.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="chevron-forward" size={24} color={colors.foreground} />
        </Pressable>
        <Text style={s.topBarTitle}>פרטי מטופל</Text>
        <Pressable
          onPress={() => setPatientEditorOpen(true)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="עריכת פרטי מטופל"
          testID="edit-patient"
        >
          <Ionicons name="create-outline" size={22} color={colors.primary} />
        </Pressable>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scrollContent}>
        <View style={s.profileCard}>
          <View style={s.avatar}>
            <Text style={s.initials}>{initials}</Text>
          </View>
          <Text style={s.patientName}>{child.name}</Text>
          {child.diagnosis && <Text style={s.patientDiagnosis}>{child.diagnosis}</Text>}

          <View style={s.infoGrid}>
            {child.age && (
              <InfoChip icon="person-outline" label="גיל" value={`${child.age} שנים`} colors={colors} />
            )}
            <InfoChip
              icon="calendar-outline"
              label="נוסף"
              value={new Date(child.created_at).toLocaleDateString('he-IL')}
              colors={colors}
            />
            <InfoChip
              icon="document-text-outline"
              label="פגישות"
              value={String(sessions.length)}
              colors={colors}
            />
            <InfoChip
              icon="flag-outline"
              label="מטרות"
              value={String(goals.length)}
              colors={colors}
            />
          </View>
        </View>

        <Pressable
          testID="edit-initial-observation"
          accessibilityRole="button"
          accessibilityLabel="תצפית ראשונית"
          style={s.observationButton}
          onPress={() => setObservationEditorOpen(true)}
        >
          <View style={s.observationIcon}>
            <Ionicons name="clipboard-outline" size={21} color={colors.primary} />
          </View>
          <View style={s.observationCopy}>
            <Text style={s.observationTitle}>תצפית ראשונית</Text>
            <Text style={s.observationStatus}>
              {child.initial_observation?.trim() ? 'התצפית נשמרה — לחצו לצפייה או לעריכה' : 'תיעוד פתיחה לתל״א (לא חובה)'}
            </Text>
          </View>
          <Ionicons name="chevron-back" size={20} color={colors.mutedForeground} />
        </Pressable>

        <Pressable
          testID="edit-parent-conversation"
          accessibilityRole="button"
          accessibilityLabel="שיחת הורים"
          style={s.observationButton}
          onPress={() => setParentConversationEditorOpen(true)}
        >
          <View style={s.observationIcon}>
            <Ionicons name="chatbubbles-outline" size={21} color={colors.primary} />
          </View>
          <View style={s.observationCopy}>
            <Text style={s.observationTitle}>שיחת הורים</Text>
            <Text style={s.observationStatus}>
              {child.parent_conversation_notes?.trim() || child.parent_conversation_date
                ? 'השיחה נשמרה — לחצו לצפייה או לעריכה'
                : 'תיעוד שיחת הורים (לא חובה)'}
            </Text>
          </View>
          <Ionicons name="chevron-back" size={20} color={colors.mutedForeground} />
        </Pressable>

        {child.notes && (
          <View style={s.notesCard}>
            <Text style={s.notesLabel}>הערות</Text>
            <Text style={s.notesText}>{child.notes}</Text>
          </View>
        )}

        <View style={s.tabRow}>
          <Pressable
            style={[s.tab, activeTab === 'sessions' && s.tabActive]}
            onPress={() => setActiveTab('sessions')}
          >
            <Text style={[s.tabText, activeTab === 'sessions' && s.tabTextActive]}>
              פגישות ({sessions.length})
            </Text>
          </Pressable>
          <Pressable
            style={[s.tab, activeTab === 'goals' && s.tabActive]}
            onPress={() => setActiveTab('goals')}
          >
            <Text style={[s.tabText, activeTab === 'goals' && s.tabTextActive]}>
              מטרות ({goals.length})
            </Text>
          </Pressable>
        </View>

        {activeTab === 'sessions' && (
          <View style={s.listSection}>
            <Pressable
              style={s.addSessionButton}
              onPress={() => {
                setEditingSession(null);
                setEditorOpen(true);
              }}
            >
              <Ionicons name="add-circle-outline" size={20} color={colors.primaryForeground} />
              <Text style={s.addSessionText}>תיעוד מפגש חדש</Text>
            </Pressable>
            {sessionsError ? (
              <Text style={s.inlineErrorText}>לא ניתן לטעון את הפגישות. נסה שוב מאוחר יותר.</Text>
            ) : loadingSessions ? (
              <ActivityIndicator color={colors.primary} />
            ) : sessions.length === 0 ? (
              <View style={s.emptyState}>
                <Ionicons name="calendar-clear-outline" size={36} color={colors.mutedForeground} />
                <Text style={s.emptyText}>אין פגישות עדיין</Text>
              </View>
            ) : (
              <>
                {unknownChartMetrics.length > 0 && (
                  <View style={s.unknownMetricsCard} testID="unknown-session-chart-metrics">
                    <View style={s.unknownMetricsHeading}>
                      <Ionicons name="alert-circle-outline" size={18} color={colors.destructive} />
                      <Text style={s.unknownMetricsTitle}>ערכים לא מזוהים בגרף</Text>
                    </View>
                    <Text style={s.unknownMetricsDescription}>
                      ערכים אלה אינם נכללים בציוני המדדים. אפשר לפתוח מפגש לא נעול ולבחור ערך מוכר.
                    </Text>
                    {unknownChartMetrics.map((entry, index) => {
                      const displayDate = new Date(entry.date).toLocaleDateString('he-IL', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      });
                      const targetSession = sessions.find((session) => session.id === entry.sessionId);
                      return (
                        <View
                          key={`${entry.sessionId}-${entry.metricLabel}-${index}`}
                          style={s.unknownMetricRow}
                          testID={`unknown-session-metric-${entry.metricLabel}-${index}`}
                        >
                          <View style={s.unknownMetricCopy}>
                            <Text style={s.unknownMetricText}>
                              {entry.metricLabel}: „{entry.value}”
                            </Text>
                            <Text style={s.unknownMetricDate}>{displayDate}</Text>
                          </View>
                          {entry.isLocked ? (
                            <Text style={s.lockedMetricText}>המפגש נעול</Text>
                          ) : targetSession ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`פתיחת מפגש ${entry.metricLabel} מתאריך ${displayDate} לתיקון`}
                              testID={`edit-unknown-session-metric-${entry.metricLabel}-${index}`}
                              onPress={() => {
                                setEditingSession(targetSession);
                                setEditorOpen(true);
                              }}
                              style={s.correctMetricButton}
                            >
                              <Ionicons name="create-outline" size={16} color={colors.primary} />
                              <Text style={s.correctMetricText}>תיקון</Text>
                            </Pressable>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                )}
                {sessions.map((session) => (
                  <View key={session.id} style={s.sessionItem}>
                    <View style={s.sessionDot} />
                    <View style={s.sessionItemContent}>
                      <Text style={s.sessionDate}>
                        {new Date(session.date).toLocaleDateString('he-IL', {
                          weekday: 'long',
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })}
                      </Text>
                      {(session.observations || session.notes) && (
                        <Text style={s.sessionNotes} numberOfLines={3}>{session.observations || session.notes}</Text>
                      )}
                      {session.duration && (
                        <Text style={s.sessionDuration}>{session.duration} דקות</Text>
                      )}
                      {!session.is_locked && (
                        <Pressable
                          onPress={() => {
                            setEditingSession(session);
                            setEditorOpen(true);
                          }}
                          style={s.editSessionButton}
                        >
                          <Ionicons name="create-outline" size={16} color={colors.primary} />
                          <Text style={s.editSessionText}>עריכה</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                ))}
              </>
            )}
          </View>
        )}

        {activeTab === 'goals' && (
          <View style={s.listSection}>
            {goalsError ? (
              <Text style={s.inlineErrorText}>לא ניתן לטעון את המטרות. נסה שוב מאוחר יותר.</Text>
            ) : loadingGoals ? (
              <ActivityIndicator color={colors.primary} />
            ) : goals.length === 0 ? (
              <View style={s.emptyState}>
                <Ionicons name="flag-outline" size={36} color={colors.mutedForeground} />
                <Text style={s.emptyText}>אין מטרות עדיין</Text>
              </View>
            ) : (
              goals.map((goal) => {
                const statusColors: Record<string, string> = {
                  completed: '#34c78a',
                  in_progress: '#f5a623',
                  not_started: '#8a9bb0',
                };
                const statusLabels: Record<string, string> = {
                  completed: 'הושלם',
                  in_progress: 'בתהליך',
                  not_started: 'טרם התחיל',
                };
                const sc = statusColors[goal.status ?? 'not_started'] ?? '#8a9bb0';
                const sl = statusLabels[goal.status ?? 'not_started'] ?? 'לא ידוע';
                return (
                  <View key={goal.id} style={s.goalItem}>
                    <View style={s.goalItemHeader}>
                      <Text style={s.goalTitle} numberOfLines={2}>{goal.title}</Text>
                      <View style={[s.goalBadge, { backgroundColor: sc + '20' }]}>
                        <Text style={[s.goalBadgeText, { color: sc }]}>{sl}</Text>
                      </View>
                    </View>
                    {goal.description && (
                      <Text style={s.goalDesc} numberOfLines={3}>{goal.description}</Text>
                    )}
                  </View>
                );
              })
            )}
          </View>
        )}
      </ScrollView>
      <SessionEditor
        childId={child.id}
        goals={goals}
        session={editingSession}
        visible={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ['sessions', id, user?.id] });
          void queryClient.invalidateQueries({ queryKey: ['sessions'] });
          void queryClient.invalidateQueries({ queryKey: ['progress-sessions', user?.id] });
          void queryClient.invalidateQueries({ queryKey: ['goals', id, user?.id] });
        }}
      />
      <InitialObservationEditor
        childId={child.id}
        childName={child.name}
        initialObservation={child.initial_observation}
        visible={observationEditorOpen}
        onClose={() => setObservationEditorOpen(false)}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ['child', id, user?.id] });
          void queryClient.invalidateQueries({ queryKey: ['children', user?.id] });
          void queryClient.invalidateQueries({ queryKey: ['children'] });
        }}
      />
      <ParentConversationEditor
        childId={child.id}
        childName={child.name}
        conversationDate={child.parent_conversation_date}
        conversationMethod={child.parent_conversation_method}
        conversationNotes={child.parent_conversation_notes}
        visible={parentConversationEditorOpen}
        onClose={() => setParentConversationEditorOpen(false)}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ['child', id, user?.id] });
          void queryClient.invalidateQueries({ queryKey: ['children', user?.id] });
          void queryClient.invalidateQueries({ queryKey: ['children'] });
        }}
      />
      <PatientEditorModal
        visible={patientEditorOpen}
        child={child}
        onClose={() => setPatientEditorOpen(false)}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ['child', id, user?.id] });
          void queryClient.invalidateQueries({ queryKey: ['children', user?.id] });
          void queryClient.invalidateQueries({ queryKey: ['children'] });
        }}
      />
    </View>
  );
}

function InfoChip({
  icon,
  label,
  value,
  colors,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <View style={{
      backgroundColor: colors.secondary,
      borderRadius: 10,
      padding: 10,
      alignItems: 'center',
      minWidth: 80,
      flex: 1,
    }}>
      <Ionicons name={icon} size={16} color={colors.mutedForeground} />
      <Text style={{ fontSize: 16, fontWeight: '700' as const, color: colors.foreground, fontFamily: 'Cairo_700Bold', marginTop: 4 }}>{value}</Text>
      <Text style={{ fontSize: 11, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular' }}>{label}</Text>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useColors>, insets: { top: number; bottom: number }) {
  const topPad = Platform.OS === 'web' ? 67 : insets.top + 12;
  const bottomPad = Platform.OS === 'web' ? 34 : insets.bottom + 20;
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    centered: { justifyContent: 'center', alignItems: 'center' },
    topBar: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: topPad,
      paddingBottom: 12,
      backgroundColor: colors.background,
    },
    topBarTitle: { fontSize: 17, fontWeight: '700' as const, color: colors.foreground, fontFamily: 'Cairo_700Bold' },
    scrollContent: { paddingBottom: bottomPad, paddingHorizontal: 16 },
    profileCard: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 20,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 12,
    },
    observationButton: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: 10,
      padding: 14,
      marginBottom: 12,
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.border,
    },
    observationIcon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 20,
      backgroundColor: colors.primary + '18',
    },
    observationCopy: { flex: 1, alignItems: 'flex-end' },
    observationTitle: {
      fontSize: 15,
      fontWeight: '700' as const,
      color: colors.foreground,
      fontFamily: 'Cairo_700Bold',
    },
    observationStatus: {
      marginTop: 2,
      fontSize: 12,
      color: colors.mutedForeground,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'right',
    },
    avatar: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: colors.primary + '25',
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 12,
    },
    initials: { fontSize: 26, fontWeight: '700' as const, color: colors.primary, fontFamily: 'Cairo_700Bold' },
    patientName: { fontSize: 22, fontWeight: '700' as const, color: colors.foreground, fontFamily: 'Cairo_700Bold', marginBottom: 4 },
    patientDiagnosis: { fontSize: 14, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', marginBottom: 16 },
    infoGrid: { flexDirection: 'row-reverse', gap: 8, flexWrap: 'wrap', width: '100%' },
    notesCard: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 12,
    },
    notesLabel: { fontSize: 13, fontWeight: '700' as const, color: colors.mutedForeground, fontFamily: 'Cairo_700Bold', textAlign: 'right', marginBottom: 8 },
    notesText: { fontSize: 14, color: colors.foreground, fontFamily: 'Cairo_400Regular', textAlign: 'right', lineHeight: 22 },
    tabRow: {
      flexDirection: 'row-reverse',
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 4,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 12,
    },
    tab: {
      flex: 1,
      paddingVertical: 8,
      alignItems: 'center',
      borderRadius: colors.radius - 4,
    },
    tabActive: { backgroundColor: colors.primary },
    tabText: { fontSize: 14, color: colors.mutedForeground, fontFamily: 'Cairo_600SemiBold' },
    tabTextActive: { color: colors.primaryForeground },
    listSection: { gap: 10 },
    unknownMetricsCard: {
      backgroundColor: colors.secondary,
      borderRadius: colors.radius,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 9,
      marginBottom: 2,
    },
    unknownMetricsHeading: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
    unknownMetricsTitle: {
      color: colors.foreground,
      fontSize: 14,
      fontFamily: 'Cairo_700Bold',
      textAlign: 'right',
    },
    unknownMetricsDescription: {
      color: colors.mutedForeground,
      fontSize: 12,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'right',
      lineHeight: 19,
    },
    unknownMetricRow: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    unknownMetricCopy: { flex: 1, alignItems: 'flex-end', gap: 2 },
    unknownMetricText: {
      color: colors.foreground,
      fontSize: 13,
      fontFamily: 'Cairo_600SemiBold',
      textAlign: 'right',
    },
    unknownMetricDate: {
      color: colors.mutedForeground,
      fontSize: 11,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'right',
    },
    correctMetricButton: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: colors.primary + '12',
    },
    correctMetricText: { color: colors.primary, fontSize: 12, fontFamily: 'Cairo_700Bold' },
    lockedMetricText: {
      color: colors.mutedForeground,
      fontSize: 11,
      fontFamily: 'Cairo_400Regular',
    },
    addSessionButton: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.primary,
      borderRadius: colors.radius,
      paddingVertical: 12,
      marginBottom: 2,
    },
    addSessionText: { color: colors.primaryForeground, fontSize: 15, fontFamily: 'Cairo_700Bold' },
    sessionItem: {
      flexDirection: 'row-reverse',
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    sessionDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.primary,
      marginTop: 5,
      marginLeft: 12,
    },
    sessionItemContent: { flex: 1, alignItems: 'flex-end' },
    sessionDate: { fontSize: 14, fontWeight: '600' as const, color: colors.foreground, fontFamily: 'Cairo_600SemiBold' },
    sessionNotes: { fontSize: 13, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', marginTop: 4, textAlign: 'right' },
    sessionDuration: { fontSize: 12, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', marginTop: 4 },
    editSessionButton: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: 4,
      marginTop: 8,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: colors.primary + '12',
    },
    editSessionText: { color: colors.primary, fontSize: 12, fontFamily: 'Cairo_600SemiBold' },
    goalItem: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    goalItemHeader: { flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
    goalTitle: { flex: 1, fontSize: 14, fontWeight: '600' as const, color: colors.foreground, fontFamily: 'Cairo_600SemiBold', textAlign: 'right' },
    goalBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
    goalBadgeText: { fontSize: 11, fontFamily: 'Cairo_600SemiBold' },
    goalDesc: { fontSize: 13, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', textAlign: 'right' },
    emptyState: { alignItems: 'center', paddingVertical: 40, gap: 10 },
    emptyText: { fontSize: 15, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular' },
    errorText: { fontSize: 17, color: colors.foreground, fontFamily: 'Cairo_600SemiBold', marginTop: 16 },
    inlineErrorText: {
      fontSize: 14,
      color: colors.mutedForeground,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'center',
      paddingVertical: 24,
    },
    backBtn: { marginTop: 16, paddingHorizontal: 24, paddingVertical: 10, backgroundColor: colors.primary, borderRadius: colors.radius },
    backBtnText: { color: colors.primaryForeground, fontFamily: 'Cairo_600SemiBold', fontSize: 15 },
  });
}
