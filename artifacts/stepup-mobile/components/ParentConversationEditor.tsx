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
import {
  buildParentConversationUpdate,
  ParentConversationMethod,
  readParentConversation,
} from '@/lib/parent-conversation';

interface ParentConversationEditorProps {
  childId: string;
  childName: string;
  conversationDate?: string | null;
  conversationMethod?: ParentConversationMethod | null;
  conversationNotes?: string | null;
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export default function ParentConversationEditor({
  childId,
  childName,
  conversationDate,
  conversationMethod,
  conversationNotes,
  visible,
  onClose,
  onSaved,
}: ParentConversationEditorProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [date, setDate] = useState('');
  const [method, setMethod] = useState<ParentConversationMethod | null>(null);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    const values = readParentConversation({
      parent_conversation_date: conversationDate,
      parent_conversation_method: conversationMethod,
      parent_conversation_notes: conversationNotes,
    });
    setDate(values.date);
    setMethod(values.method);
    setNotes(values.notes);
    setError('');
  }, [visible, conversationDate, conversationMethod, conversationNotes]);

  const save = async (clear = false) => {
    setError('');
    setSaving(true);
    try {
      const { error: saveError } = await supabase
        .from('children')
        .update(buildParentConversationUpdate({ date, method, notes }, clear))
        .eq('id', childId);
      if (saveError) throw saveError;
      onSaved();
      onClose();
    } catch (saveError) {
      console.error('[ParentConversationEditor] save failed', saveError);
      setError('שמירת שיחת ההורים נכשלה. בדוק את החיבור ונסה שוב.');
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
          <Text style={s.title}>שיחת הורים</Text>
          <View style={{ width: 26 }} />
        </View>

        <KeyboardAwareScrollViewCompat
          contentContainerStyle={s.content}
          bottomOffset={72}
          keyboardShouldPersistTaps="handled"
        >
          <View style={s.introCard}>
            <Ionicons name="chatbubbles-outline" size={24} color={colors.primary} />
            <Text style={s.introTitle}>שיחת הורים — {childName}</Text>
            <Text style={s.introText}>
              תיעוד נפרד מתצפית ראשונית ומתיעוד המפגשים. אפשר לעדכן או לנקות בכל עת.
            </Text>
          </View>

          <Text style={s.label}>תאריך שיחה</Text>
          <TextInput
            testID="parent-conversation-date"
            value={date}
            onChangeText={setDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.mutedForeground}
            keyboardType="numbers-and-punctuation"
            textAlign="right"
            style={s.input}
          />

          <Text style={s.label}>אופן השיחה</Text>
          <View style={s.methodRow}>
            {([
              ['in_person', 'פרונטלי'],
              ['phone', 'טלפוני'],
            ] as const).map(([value, label]) => (
              <Pressable
                key={value}
                testID={`parent-conversation-method-${value}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: method === value }}
                onPress={() => setMethod(value)}
                style={[s.methodOption, method === value && s.methodOptionSelected]}
              >
                <Ionicons
                  name={method === value ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={method === value ? colors.primary : colors.mutedForeground}
                />
                <Text style={[s.methodText, method === value && s.methodTextSelected]}>{label}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={s.label}>תוכן השיחה</Text>
          <TextInput
            testID="parent-conversation-notes"
            value={notes}
            onChangeText={setNotes}
            multiline
            maxLength={5000}
            textAlign="right"
            textAlignVertical="top"
            placeholder="כתבו את עיקרי השיחה, מידע שנמסר והסכמות להמשך..."
            placeholderTextColor={colors.mutedForeground}
            style={s.textArea}
          />

          {error ? <Text style={s.error}>{error}</Text> : null}
          <Pressable
            testID="save-parent-conversation"
            style={[s.saveButton, saving && s.disabled]}
            onPress={() => void save()}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color={colors.primaryForeground} />
            ) : (
              <>
                <Ionicons name="save-outline" size={19} color={colors.primaryForeground} />
                <Text style={s.saveText}>שמירת שיחה</Text>
              </>
            )}
          </Pressable>
          <Pressable
            testID="clear-parent-conversation"
            onPress={() => void save(true)}
            style={s.clearButton}
            disabled={saving}
          >
            <Ionicons name="trash-outline" size={18} color={colors.destructive} />
            <Text style={s.clearText}>ניקוי תיעוד</Text>
          </Pressable>
          <Pressable onPress={onClose} style={s.cancelButton} disabled={saving}>
            <Text style={s.cancelText}>ביטול</Text>
          </Pressable>
        </KeyboardAwareScrollViewCompat>
      </View>
    </Modal>
  );
}

function makeStyles(colors: ReturnType<typeof useColors>, bottomInset: number) {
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
    title: { fontSize: 18, fontWeight: '700' as const, color: colors.foreground, fontFamily: 'Cairo_700Bold' },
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
    introTitle: { fontSize: 17, fontWeight: '700' as const, color: colors.foreground, fontFamily: 'Cairo_700Bold', textAlign: 'right' },
    introText: { fontSize: 14, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', lineHeight: 22, textAlign: 'right' },
    label: { fontSize: 15, fontWeight: '700' as const, color: colors.foreground, fontFamily: 'Cairo_700Bold', textAlign: 'right', marginTop: 4 },
    input: {
      minHeight: 48,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: colors.radius,
      backgroundColor: colors.card,
      color: colors.foreground,
      fontSize: 16,
      fontFamily: 'Cairo_400Regular',
    },
    methodRow: { flexDirection: 'row-reverse', gap: 8 },
    methodOption: {
      flex: 1,
      minHeight: 48,
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: colors.radius,
      backgroundColor: colors.card,
    },
    methodOptionSelected: { borderColor: colors.primary, backgroundColor: colors.primary + '18' },
    methodText: { fontSize: 14, color: colors.mutedForeground, fontFamily: 'Cairo_600SemiBold' },
    methodTextSelected: { color: colors.primary },
    textArea: {
      minHeight: 180,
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
    error: { fontSize: 14, color: colors.destructive, fontFamily: 'Cairo_600SemiBold', textAlign: 'right' },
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
    saveText: { color: colors.primaryForeground, fontSize: 16, fontFamily: 'Cairo_700Bold' },
    clearButton: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10 },
    clearText: { color: colors.destructive, fontSize: 15, fontFamily: 'Cairo_600SemiBold' },
    cancelButton: { alignItems: 'center', paddingVertical: 10 },
    cancelText: { color: colors.mutedForeground, fontSize: 15, fontFamily: 'Cairo_600SemiBold' },
  });
}