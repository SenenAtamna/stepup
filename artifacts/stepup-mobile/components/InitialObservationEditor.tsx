import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useColors } from '@/hooks/useColors';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface InitialObservationEditorProps {
  childId: string;
  childName: string;
  initialObservation?: string | null;
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export default function InitialObservationEditor({
  childId,
  childName,
  initialObservation,
  visible,
  onClose,
  onSaved,
}: InitialObservationEditorProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [observation, setObservation] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setObservation(initialObservation ?? '');
    setError('');
  }, [visible, initialObservation]);

  const save = async () => {
    setError('');
    setSaving(true);
    try {
      const trimmedObservation = observation.trim();
      const { error: saveError } = await supabase
        .from('children')
        .update({ initial_observation: trimmedObservation || null })
        .eq('id', childId);
      if (saveError) throw saveError;
      onSaved();
      onClose();
    } catch (saveError) {
      console.error('[InitialObservationEditor] save failed', saveError);
      setError('שמירת התצפית נכשלה. בדוק את החיבור ונסה שוב.');
    } finally {
      setSaving(false);
    }
  };

  const s = makeStyles(colors, insets.bottom);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={s.container}>
        <View style={s.header}>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="סגירה">
            <Ionicons name="close" size={26} color={colors.foreground} />
          </Pressable>
          <Text style={s.title}>תצפית ראשונית</Text>
          <View style={{ width: 26 }} />
        </View>

        <KeyboardAwareScrollViewCompat
          contentContainerStyle={s.content}
          bottomOffset={72}
          keyboardShouldPersistTaps="handled"
        >
          <View style={s.introCard}>
            <Ionicons name="clipboard-outline" size={24} color={colors.primary} />
            <Text style={s.introTitle}>תצפית ראשונית — {childName}</Text>
            <Text style={s.introText}>
              תיעוד קצר של מה שנצפה בתחילת העבודה. השדה אינו חובה, והוא יצורף לטופס הפרופיל בעת בניית התל״א.
            </Text>
          </View>

          <Text style={s.label}>
            תיאור התצפית
            <Text style={s.optional}> (לא חובה)</Text>
          </Text>
          <TextInput
            value={observation}
            onChangeText={setObservation}
            multiline
            maxLength={5000}
            textAlign="right"
            textAlignVertical="top"
            placeholder="לדוגמה: בתחילת המפגש הילד בחר בפעילות מוכרת, יצר קשר עין לפרקי זמן קצרים והגיב היטב להדגמה..."
            placeholderTextColor={colors.mutedForeground}
            style={s.textArea}
          />
          <Text style={s.helper}>
            מומלץ לכתוב עובדות שנצפו בפועל, חוזקות, יוזמות ותנאים שעזרו להשתתפות.
          </Text>

          {error ? <Text style={s.error}>{error}</Text> : null}
          <Pressable
            testID="save-initial-observation"
            style={[s.saveButton, saving && s.disabled]}
            onPress={() => void save()}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color={colors.primaryForeground} />
            ) : (
              <>
                <Ionicons name="save-outline" size={19} color={colors.primaryForeground} />
                <Text style={s.saveText}>שמירת תצפית</Text>
              </>
            )}
          </Pressable>
          <Pressable onPress={onClose} style={s.cancelButton} disabled={saving}>
            <Text style={s.cancelText}>ביטול</Text>
          </Pressable>
        </KeyboardAwareScrollViewCompat>
      </View>
    </Modal>
  );
}

function makeStyles(
  colors: ReturnType<typeof useColors>,
  bottomInset: number,
) {
  const bottomPadding = Platform.OS === 'web' ? 34 : bottomInset + 20;
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: Platform.OS === 'web' ? 67 : 16,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    title: {
      fontSize: 18,
      fontWeight: '700' as const,
      color: colors.foreground,
      fontFamily: 'Cairo_700Bold',
    },
    content: { padding: 16, paddingBottom: bottomPadding, gap: 12 },
    introCard: {
      alignItems: 'flex-end',
      gap: 6,
      padding: 16,
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.border,
    },
    introTitle: {
      fontSize: 17,
      fontWeight: '700' as const,
      color: colors.foreground,
      fontFamily: 'Cairo_700Bold',
      textAlign: 'right',
    },
    introText: {
      fontSize: 14,
      color: colors.mutedForeground,
      fontFamily: 'Cairo_400Regular',
      lineHeight: 22,
      textAlign: 'right',
    },
    label: {
      fontSize: 15,
      fontWeight: '700' as const,
      color: colors.foreground,
      fontFamily: 'Cairo_700Bold',
      textAlign: 'right',
      marginTop: 4,
    },
    optional: {
      fontSize: 12,
      fontWeight: '400' as const,
      color: colors.mutedForeground,
      fontFamily: 'Cairo_400Regular',
    },
    textArea: {
      minHeight: 190,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: colors.radius,
      backgroundColor: colors.card,
      color: colors.foreground,
      fontSize: 16,
      fontFamily: 'Cairo_400Regular',
      lineHeight: 25,
    },
    helper: {
      fontSize: 12,
      color: colors.mutedForeground,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'right',
      lineHeight: 18,
    },
    error: {
      fontSize: 14,
      color: colors.destructive,
      fontFamily: 'Cairo_600SemiBold',
      textAlign: 'right',
    },
    saveButton: {
      minHeight: 50,
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      marginTop: 8,
      borderRadius: colors.radius,
      backgroundColor: colors.primary,
    },
    disabled: { opacity: 0.7 },
    saveText: {
      color: colors.primaryForeground,
      fontSize: 16,
      fontFamily: 'Cairo_700Bold',
    },
    cancelButton: { alignItems: 'center', paddingVertical: 10 },
    cancelText: {
      color: colors.mutedForeground,
      fontSize: 15,
      fontFamily: 'Cairo_600SemiBold',
    },
  });
}