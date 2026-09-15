import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { useColors } from "@/hooks/useColors";
import {
  createChild,
  getMobileApiError,
  OrganizationSummary,
  updateChild,
} from "@/lib/mobile-api";
import { Child } from "@/lib/supabase";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface PatientEditorModalProps {
  visible: boolean;
  child?: Child | null;
  organization: OrganizationSummary | null;
  onClose: () => void;
  onSaved: (childId?: string) => void;
}

export default function PatientEditorModal({
  visible,
  child,
  organization,
  onClose,
  onSaved,
}: PatientEditorModalProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const editing = Boolean(child);
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [gender, setGender] = useState("זכר");
  const [organizationId, setOrganizationId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!visible) return;
    setName(child?.name ?? "");
    setAge(child?.age ? String(child.age) : "");
    setGender(child?.gender ?? "זכר");
    setOrganizationId(child?.organization_id ?? "");
    setError("");
  }, [visible, child]);

  const save = async () => {
    const trimmedName = name.trim();
    const parsedAge = Number(age);
    if (!trimmedName) {
      setError("יש להזין שם מטופל");
      return;
    }
    if (!Number.isInteger(parsedAge) || parsedAge <= 0 || parsedAge > 150) {
      setError("נא להזין גיל תקין");
      return;
    }
    if (organizationId && organizationId !== organization?.id) {
      setError("אפשר לשייך מטופל רק לארגון המאושר שמחובר לחשבון");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const input = {
        name: trimmedName,
        age: parsedAge,
        gender,
        organization_id: organizationId || null,
      };
      const result = child
        ? await updateChild(child.id, input)
        : await createChild(input);
      onSaved(result.child?.id);
      onClose();
    } catch (saveError) {
      setError(getMobileApiError(saveError));
    } finally {
      setSaving(false);
    }
  };

  const s = makeStyles(colors, insets.bottom);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={s.container}>
        <View style={s.header}>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="סגירה"
            disabled={saving}
          >
            <Ionicons name="close" size={26} color={colors.foreground} />
          </Pressable>
          <Text style={s.title}>{editing ? "עריכת מטופל" : "מטופל חדש"}</Text>
          <View style={{ width: 26 }} />
        </View>

        <KeyboardAwareScrollViewCompat
          contentContainerStyle={s.content}
          bottomOffset={80}
          keyboardShouldPersistTaps="handled"
        >
          <View style={s.introCard}>
            <Ionicons
              name={editing ? "person-circle-outline" : "person-add-outline"}
              size={25}
              color={colors.primary}
            />
            <Text style={s.introTitle}>
              {editing ? "פרטי המטופל" : "הוספת מטופל למעקב"}
            </Text>
            <Text style={s.introText}>
              אפשר להשתמש בשם בדוי או בראשי תיבות. השיוך קובע אם התיק יופיע בעבודה
              הפרטית או בהקשר של הארגון המאושר.
            </Text>
          </View>

          <Text style={s.label}>שם המטופל</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="שם או שם בדוי"
            placeholderTextColor={colors.mutedForeground}
            style={s.input}
            textAlign="right"
            maxLength={200}
            editable={!saving}
            testID="patient-name-input"
          />

          <View style={s.row}>
            <View style={s.rowField}>
              <Text style={s.label}>גיל</Text>
              <TextInput
                value={age}
                onChangeText={setAge}
                placeholder="גיל"
                placeholderTextColor={colors.mutedForeground}
                style={s.input}
                keyboardType="number-pad"
                textAlign="right"
                editable={!saving}
                testID="patient-age-input"
              />
            </View>
            <View style={s.rowField}>
              <Text style={s.label}>מגדר</Text>
              <View style={s.choiceRow}>
                {["זכר", "נקבה"].map((value) => (
                  <Pressable
                    key={value}
                    style={[s.choice, gender === value && s.choiceSelected]}
                    onPress={() => setGender(value)}
                    disabled={saving}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: gender === value }}
                  >
                    <Text
                      style={[
                        s.choiceText,
                        gender === value && s.choiceTextSelected,
                      ]}
                    >
                      {value}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>

          <Text style={s.label}>מסגרת טיפול</Text>
          <View style={s.assignmentCard}>
            <Pressable
              style={[s.assignmentOption, !organizationId && s.assignmentSelected]}
              onPress={() => setOrganizationId("")}
              disabled={saving}
              accessibilityRole="radio"
              accessibilityState={{ selected: !organizationId }}
            >
              <View style={s.assignmentCopy}>
                <Text style={s.assignmentTitle}>עבודה פרטית</Text>
                <Text style={s.assignmentSubtitle}>נשאר בתיק הפרטי שלך</Text>
              </View>
              <Ionicons
                name={!organizationId ? "radio-button-on" : "radio-button-off"}
                size={22}
                color={!organizationId ? colors.primary : colors.mutedForeground}
              />
            </Pressable>
            {organization ? (
              <Pressable
                style={[
                  s.assignmentOption,
                  organizationId === organization.id && s.assignmentSelected,
                ]}
                onPress={() => setOrganizationId(organization.id)}
                disabled={saving}
                accessibilityRole="radio"
                accessibilityState={{ selected: organizationId === organization.id }}
              >
                <View style={s.assignmentCopy}>
                  <Text style={s.assignmentTitle}>הארגון המחובר</Text>
                  <Text style={s.assignmentSubtitle}>{organization.name}</Text>
                </View>
                <Ionicons
                  name={
                    organizationId === organization.id
                      ? "radio-button-on"
                      : "radio-button-off"
                  }
                  size={22}
                  color={
                    organizationId === organization.id
                      ? colors.primary
                      : colors.mutedForeground
                  }
                />
              </Pressable>
            ) : (
              <Text style={s.helper}>
                כדי לשייך מטופל לארגון, קודם יש לקבל אישור להצטרפות אליו.
              </Text>
            )}
          </View>

          {error ? <Text style={s.error}>{error}</Text> : null}
          <Pressable
            testID="save-patient"
            style={[s.saveButton, saving && s.disabled]}
            onPress={() => void save()}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color={colors.primaryForeground} />
            ) : (
              <>
                <Ionicons name="save-outline" size={19} color={colors.primaryForeground} />
                <Text style={s.saveText}>{editing ? "שמירת שינויים" : "שמירת מטופל"}</Text>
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

function makeStyles(colors: ReturnType<typeof useColors>, bottomInset: number) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: "row-reverse",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingTop: Platform.OS === "web" ? 67 : 16,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    title: {
      fontSize: 18,
      fontWeight: "700" as const,
      color: colors.foreground,
      fontFamily: "Cairo_700Bold",
    },
    content: {
      padding: 16,
      paddingBottom: Platform.OS === "web" ? 34 : bottomInset + 24,
      gap: 11,
    },
    introCard: {
      alignItems: "flex-end",
      gap: 6,
      padding: 16,
      backgroundColor: colors.primary + "18",
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.primary + "30",
      marginBottom: 5,
    },
    introTitle: {
      fontSize: 17,
      fontWeight: "700" as const,
      color: colors.foreground,
      fontFamily: "Cairo_700Bold",
      textAlign: "right",
    },
    introText: {
      fontSize: 13,
      color: colors.mutedForeground,
      fontFamily: "Cairo_400Regular",
      lineHeight: 21,
      textAlign: "right",
    },
    label: {
      fontSize: 14,
      fontWeight: "700" as const,
      color: colors.foreground,
      fontFamily: "Cairo_700Bold",
      textAlign: "right",
      marginTop: 4,
    },
    input: {
      height: 48,
      paddingHorizontal: 13,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: colors.radius,
      backgroundColor: colors.card,
      color: colors.foreground,
      fontSize: 16,
      fontFamily: "Cairo_400Regular",
    },
    row: { flexDirection: "row-reverse", gap: 10 },
    rowField: { flex: 1, gap: 8 },
    choiceRow: { flexDirection: "row-reverse", gap: 6 },
    choice: {
      flex: 1,
      height: 48,
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: colors.radius,
    },
    choiceSelected: { borderColor: colors.primary, backgroundColor: colors.primary + "18" },
    choiceText: { color: colors.mutedForeground, fontFamily: "Cairo_600SemiBold" },
    choiceTextSelected: { color: colors.primary },
    assignmentCard: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: "hidden",
    },
    assignmentOption: {
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: 10,
      padding: 13,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    assignmentSelected: { backgroundColor: colors.primary + "12" },
    assignmentCopy: { flex: 1, alignItems: "flex-end" },
    assignmentTitle: {
      color: colors.foreground,
      fontSize: 14,
      fontFamily: "Cairo_700Bold",
    },
    assignmentSubtitle: {
      color: colors.mutedForeground,
      fontSize: 12,
      fontFamily: "Cairo_400Regular",
      marginTop: 2,
      textAlign: "right",
    },
    helper: {
      padding: 13,
      color: colors.mutedForeground,
      fontSize: 12,
      lineHeight: 19,
      textAlign: "right",
      fontFamily: "Cairo_400Regular",
    },
    error: {
      color: colors.destructive,
      fontSize: 14,
      textAlign: "right",
      fontFamily: "Cairo_600SemiBold",
      marginTop: 3,
    },
    saveButton: {
      minHeight: 50,
      flexDirection: "row-reverse",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      marginTop: 9,
      borderRadius: colors.radius,
      backgroundColor: colors.primary,
    },
    disabled: { opacity: 0.7 },
    saveText: {
      color: colors.primaryForeground,
      fontSize: 16,
      fontFamily: "Cairo_700Bold",
    },
    cancelButton: { alignItems: "center", paddingVertical: 10 },
    cancelText: {
      color: colors.mutedForeground,
      fontSize: 15,
      fontFamily: "Cairo_600SemiBold",
    },
  });
}