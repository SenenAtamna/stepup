import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Alert, Linking, Pressable, StyleSheet, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { ADMIN_WHATSAPP_DISPLAY, adminWhatsAppIssueUrl } from "@/lib/whatsapp-support";

interface WhatsAppIssueReportProps {
  screenName?: string;
}

export function WhatsAppIssueReport({ screenName }: WhatsAppIssueReportProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();

  async function handlePress() {
    try {
      await Linking.openURL(adminWhatsAppIssueUrl(screenName));
    } catch {
      Alert.alert(
        "לא ניתן לפתוח את וואטסאפ",
        `אפשר לפנות למנהל המערכת במספר ${ADMIN_WHATSAPP_DISPLAY}.`,
      );
    }
  }

  return (
    <Pressable
      onPress={() => void handlePress()}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          bottom: insets.bottom + 88,
        },
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel="דיווח על תקלה בוואטסאפ"
      testID="button-report-issue-whatsapp"
    >
      <Ionicons name="logo-whatsapp" size={18} color="#25D366" />
      <Text style={[styles.text, { color: colors.foreground }]}>דיווח על תקלה</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    left: 16,
    zIndex: 30,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    minHeight: 42,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: 22,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 4,
  },
  pressed: { opacity: 0.72 },
  text: {
    fontSize: 13,
    fontFamily: "Cairo_600SemiBold",
  },
});