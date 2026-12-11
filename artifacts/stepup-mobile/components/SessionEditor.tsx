import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase, Session, YearlyGoal } from '@/lib/supabase';
import {
  formatGoalProgressLines,
  isGoalStatus,
  normalizeApprovedGoals,
  parseGoalProgress,
  parseWorkedGoalIds,
  type GoalStatus,
} from '@/lib/goal-progress';
import {
  getChartMetricValueDetails,
  replaceSessionChartMetricValue,
  SESSION_CHART_METRICS,
} from '@/lib/clinical-metrics';
import { useColors } from '@/hooks/useColors';

interface SessionEditorProps {
  childId: string;
  goals: YearlyGoal[];
  session?: Session | null;
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export default function SessionEditor({
  childId,
  goals,
  session,
  visible,
  onClose,
  onSaved,
}: SessionEditorProps) {
  const colors = useColors();
  const [observations, setObservations] = useState('');
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [goalStatuses, setGoalStatuses] = useState<Record<string, GoalStatus>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const approvedGoals = useMemo(
    () => normalizeApprovedGoals(goals.map((goal) => ({
      id: goal.id,
      description: goal.title || goal.description || '',
      status: goal.status === 'completed' ? 'achieved' : goal.status,
    }))),
    [goals],
  );

  useEffect(() => {
    if (!visible) return;
    const existing = session?.observations || session?.notes || '';
    setObservations(
      existing.replace(/\n?\*\*(?:מטרות שנעבדו|התקדמות מטרות):\*\*[^\n]*/g, '').trim(),
    );
    setSelectedGoals(parseWorkedGoalIds(existing));
    setGoalStatuses(parseGoalProgress(existing));
    setError('');
  }, [visible, session]);

  const toggleGoal = (goalId: string) => {
    setSelectedGoals((current) => {
      if (current.includes(goalId)) return current.filter((id) => id !== goalId);
      return [...current, goalId];
    });
    setGoalStatuses((current) => ({
      ...current,
      [goalId]: current[goalId] || 'in_progress',
    }));
  };

  const save = async () => {
    setError('');
    if (session?.is_locked) {
      setError('המפגש נעול ולא ניתן לערוך אותו.');
      return;
    }
    const allowedIds = new Set(approvedGoals.map((goal) => goal.id));
    if (selectedGoals.some((goalId) => !allowedIds.has(goalId))) {
      setError('אחת מהמטרות שנבחרו אינה שייכת למטופל הזה.');
      return;
    }
    const updates = selectedGoals.map((goalId) => {
      const status = goalStatuses[goalId] || 'in_progress';
      return { goalId, status };
    });
    if (updates.some((update) => !isGoalStatus(update.status))) {
      setError('סטטוס מטרה אינו תקין.');
      return;
    }

    setSaving(true);
    try {
      const progressLines = formatGoalProgressLines(updates);
      const formattedObservations = [observations.trim(), progressLines]
        .filter(Boolean)
        .join('\n');
      if (session?.id) {
        const { data: updatedSession, error: updateError } = await supabase
          .from('sessions')
          .update({
            observations: formattedObservations,
            date: session.date,
          })
          .eq('id', session.id)
          .eq('child_id', childId)
          .eq('is_locked', false)
          .select('id')
          .maybeSingle();
        if (updateError) throw updateError;
        if (!updatedSession) throw new Error('Session was locked or no longer belongs to this child');
      } else {
        const { error: insertError } = await supabase
          .from('sessions')
          .insert({
            id: crypto.randomUUID(),
            child_id: childId,
            observations: formattedObservations,
            date: new Date().toISOString(),
            is_locked: false,
          });
        if (insertError) throw insertError;
      }
      onSaved();
      onClose();
    } catch (saveError) {
      console.error('[SessionEditor] save failed', saveError);
      setError('שמירת המפגש נכשלה. בדוק את החיבור ונסה שוב.');
    } finally {
      setSaving(false);
    }
  };

  const s = makeStyles(colors);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={s.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={s.header}>
          <Pressable onPress={onClose} hitSlop={12}>
            <Ionicons name="close" size={26} color={colors.foreground} />
          </Pressable>
          <Text style={s.title}>{session ? 'עריכת מפגש' : 'תיעוד מפגש'}</Text>
          <View style={{ width: 26 }} />
        </View>
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          <Text style={s.label}>מהלך המפגש והערות</Text>
          <TextInput
            value={observations}
            onChangeText={setObservations}
            multiline
            textAlign="right"
            placeholder="תעד/י תצפיות, הצלחות ומה כדאי להמשיך..."
            placeholderTextColor={colors.mutedForeground}
            style={s.textArea}
          />

          {session?.id && (
            <View style={s.chartMetricsSection} testID="session-chart-metric-editor">
              <Text style={s.label}>ערכי מדדים לגרף</Text>
              <Text style={s.metricHelper}>
                בחירה בערך מעדכנת את הרישום ושומרת את שאר ההערות.
              </Text>
              {SESSION_CHART_METRICS.map((metric) => {
                const details = getChartMetricValueDetails(observations, metric);
                return (
                  <View key={metric.id} style={s.metricCard}>
                    <View style={s.metricHeading}>
                      <Text style={s.metricLabel}>{metric.label}</Text>
                      {details.status === 'unknown' && (
                        <Text style={s.unknownMetricValue}>
                          הערך השמור: {details.savedValue}
                        </Text>
                      )}
                      {details.status === 'valid' && (
                        <Text style={s.currentMetricValue}>נבחר: {details.savedValue}</Text>
                      )}
                    </View>
                    <View style={s.metricOptions}>
                      {metric.options.map((option) => {
                        const selected = details.status === 'valid' && details.savedValue === option.label;
                        return (
                          <Pressable
                            key={option.label}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            testID={`session-metric-${metric.id}-${option.score}`}
                            onPress={() => setObservations((current) =>
                              replaceSessionChartMetricValue(current, metric.label, option.label),
                            )}
                            style={[s.metricOption, selected && s.metricOptionSelected]}
                          >
                            <Text style={[s.metricOptionText, selected && s.metricOptionTextSelected]}>
                              {option.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          <Text style={s.label}>מטרות שנעבדו במפגש</Text>
          {approvedGoals.length === 0 ? (
            <Text style={s.helper}>אין מטרות מאושרות זמינות לבחירה.</Text>
          ) : (
            approvedGoals.map((goal) => {
              const selected = selectedGoals.includes(goal.id);
              const status = goalStatuses[goal.id] || 'in_progress';
              return (
                <View key={goal.id} style={[s.goalRow, selected && s.goalRowSelected]}>
                  <Pressable onPress={() => toggleGoal(goal.id)} style={s.goalMain}>
                    <Ionicons
                      name={selected ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={selected ? colors.primary : colors.mutedForeground}
                    />
                    <Text style={s.goalText}>{goal.description}</Text>
                  </Pressable>
                  {selected && (
                    <View style={s.statusRow}>
                      {([
                        ['not_started', 'טרם התחיל'],
                        ['in_progress', 'בתהליך'],
                        ['achieved', 'הושג'],
                      ] as const).map(([value, label]) => (
                        <Pressable
                          key={value}
                          onPress={() => setGoalStatuses((current) => ({ ...current, [goal.id]: value }))}
                          style={[s.statusChip, status === value && s.statusChipActive]}
                        >
                          <Text style={[s.statusText, status === value && s.statusTextActive]}>{label}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </View>
              );
            })
          )}

          {error ? <Text style={s.error}>{error}</Text> : null}
          <Pressable style={[s.saveButton, saving && s.disabled]} onPress={() => void save()} disabled={saving}>
            {saving ? (
              <ActivityIndicator color={colors.primaryForeground} />
            ) : (
              <Text style={s.saveText}>שמירת תיעוד</Text>
            )}
          </Pressable>
          <Pressable onPress={onClose} style={s.cancelButton} disabled={saving}>
            <Text style={s.cancelText}>ביטול</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function makeStyles(colors: ReturnType<typeof useColors>) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingTop: Platform.OS === 'web' ? 20 : 54,
      paddingBottom: 14,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    title: { fontSize: 19, color: colors.foreground, fontFamily: 'Cairo_700Bold' },
    content: { padding: 18, paddingBottom: 40 },
    label: {
      fontSize: 15,
      color: colors.foreground,
      fontFamily: 'Cairo_700Bold',
      textAlign: 'right',
      marginBottom: 8,
      marginTop: 8,
    },
    textArea: {
      minHeight: 150,
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 14,
      padding: 14,
      color: colors.foreground,
      fontSize: 15,
      fontFamily: 'Cairo_400Regular',
      textAlignVertical: 'top',
    },
    chartMetricsSection: { marginTop: 12, gap: 8 },
    metricHelper: {
      color: colors.mutedForeground,
      fontSize: 12,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'right',
      marginBottom: 2,
    },
    metricCard: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
      padding: 12,
      gap: 10,
    },
    metricHeading: { alignItems: 'flex-end', gap: 3 },
    metricLabel: { color: colors.foreground, fontSize: 14, fontFamily: 'Cairo_700Bold' },
    unknownMetricValue: {
      color: colors.destructive,
      fontSize: 12,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'right',
    },
    currentMetricValue: {
      color: colors.primary,
      fontSize: 12,
      fontFamily: 'Cairo_600SemiBold',
      textAlign: 'right',
    },
    metricOptions: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
    metricOption: {
      minWidth: '46%',
      flexGrow: 1,
      alignItems: 'center',
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 8,
      paddingVertical: 8,
    },
    metricOptionSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
    metricOptionText: { color: colors.foreground, fontSize: 12, fontFamily: 'Cairo_600SemiBold' },
    metricOptionTextSelected: { color: colors.primaryForeground },
    helper: { color: colors.mutedForeground, textAlign: 'right', fontFamily: 'Cairo_400Regular' },
    goalRow: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
      padding: 10,
      marginBottom: 8,
    },
    goalRowSelected: { borderColor: colors.primary },
    goalMain: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
    goalText: { flex: 1, color: colors.foreground, fontSize: 14, textAlign: 'right', fontFamily: 'Cairo_400Regular' },
    statusRow: { flexDirection: 'row-reverse', gap: 6, marginTop: 10, justifyContent: 'flex-start' },
    statusChip: { borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 8, paddingVertical: 5 },
    statusChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    statusText: { color: colors.mutedForeground, fontSize: 11, fontFamily: 'Cairo_400Regular' },
    statusTextActive: { color: colors.primaryForeground, fontFamily: 'Cairo_600SemiBold' },
    error: { color: colors.destructive, textAlign: 'right', marginTop: 14, fontFamily: 'Cairo_400Regular' },
    saveButton: {
      height: 50,
      borderRadius: 14,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 24,
    },
    saveText: { color: colors.primaryForeground, fontSize: 16, fontFamily: 'Cairo_700Bold' },
    cancelButton: { alignItems: 'center', paddingVertical: 14 },
    cancelText: { color: colors.mutedForeground, fontSize: 15, fontFamily: 'Cairo_400Regular' },
    disabled: { opacity: 0.65 },
  });
}