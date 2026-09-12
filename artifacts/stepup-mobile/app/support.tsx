import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useCallback } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/contexts/AuthContext";
import { useColors } from "@/hooks/useColors";
import {
  chronologicalEntries,
  fetchSupportMessages,
  isLikelyOfflineError,
  sortSupportMessages,
  type SupportConversationEntry,
  type SupportMessage,
} from "@/lib/support-messages";

const statusLabels = {
  open: "חדש",
  in_progress: "בטיפול",
  resolved: "טופל",
} as const;

export default function SupportScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["support-messages", user?.id],
    queryFn: ({ signal }) => fetchSupportMessages(signal),
    enabled: Boolean(user),
    retry: false,
    refetchInterval: 15_000,
    refetchOnMount: "always",
  });
  const messages = sortSupportMessages(query.data?.messages ?? []);
  const styles = makeStyles(colors, insets);
  const refresh = useCallback(() => {
    void query.refetch();
  }, [query]);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={refresh}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel="חזרה"
          >
            <Ionicons name="arrow-forward" size={22} color={colors.foreground} />
          </Pressable>
          <View style={styles.headerText}>
            <Text style={styles.title}>פניות ותשובות מהמנהל</Text>
            <Text style={styles.subtitle}>
              כאן נשמרת ההיסטוריה של הפניות ששלחת למנהל המערכת.
            </Text>
          </View>
          <Ionicons name="chatbubbles-outline" size={28} color={colors.primary} />
        </View>

        {query.isLoading ? (
          <StateCard
            icon={<ActivityIndicator color={colors.primary} size="large" />}
            title="טוען את הפניות..."
            colors={colors}
            styles={styles}
          />
        ) : query.isError ? (
          <StateCard
            icon={
              <Ionicons
                name={
                  isLikelyOfflineError(query.error)
                    ? "cloud-offline-outline"
                    : "alert-circle-outline"
                }
                size={42}
                color={colors.destructive}
              />
            }
            title={
              isLikelyOfflineError(query.error)
                ? "אין חיבור לאינטרנט"
                : "לא ניתן לטעון את הפניות"
            }
            message={
              isLikelyOfflineError(query.error)
                ? "בדוק את החיבור ונסה שוב."
                : "אירעה שגיאה זמנית. אפשר לנסות שוב."
            }
            actionLabel="ניסיון נוסף"
            onAction={refresh}
            colors={colors}
            styles={styles}
          />
        ) : messages.length === 0 ? (
          <StateCard
            icon={
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={42}
                color={colors.mutedForeground}
              />
            }
            title="אין פניות עדיין"
            message="פניות שתשלח למנהל המערכת והתשובות להן יופיעו כאן."
            colors={colors}
            styles={styles}
          />
        ) : (
          messages.map((message) => (
            <SupportThread
              key={message.id}
              message={message}
              colors={colors}
              styles={styles}
            />
          ))
        )}
      </ScrollView>
    </View>
  );
}

function SupportThread({
  message,
  colors,
  styles,
}: {
  message: SupportMessage;
  colors: ReturnType<typeof useColors>;
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <View style={styles.thread}>
      <View style={styles.threadHeader}>
        <View style={styles.statusPill}>
          <Text style={styles.statusText}>{statusLabels[message.status]}</Text>
        </View>
        <View style={styles.threadHeading}>
          <Text style={styles.subject}>{message.subject}</Text>
          <Text style={styles.date}>{formatDate(message.created_at)}</Text>
        </View>
      </View>
      {chronologicalEntries(message).map((entry) => (
        <ConversationEntry
          key={entry.id}
          entry={entry}
          colors={colors}
          styles={styles}
        />
      ))}
    </View>
  );
}

function ConversationEntry({
  entry,
  colors,
  styles,
}: {
  entry: SupportConversationEntry;
  colors: ReturnType<typeof useColors>;
  styles: ReturnType<typeof makeStyles>;
}) {
  const isReply = entry.kind === "reply";
  const sender = isReply
    ? entry.admin?.full_name || "מנהל המערכת"
    : "הפנייה שלך";

  return (
    <View
      style={[
        styles.entry,
        isReply ? styles.replyEntry : styles.requestEntry,
      ]}
    >
      <View style={styles.entryMeta}>
        <Text style={styles.sender}>{sender}</Text>
        <Text style={styles.entryDate}>{formatDate(entry.created_at)}</Text>
      </View>
      <Text style={styles.entryContent}>{entry.content}</Text>
    </View>
  );
}

function StateCard({
  icon,
  title,
  message,
  actionLabel,
  onAction,
  colors,
  styles,
}: {
  icon: React.ReactNode;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  colors: ReturnType<typeof useColors>;
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <View style={styles.stateCard}>
      {icon}
      <Text style={styles.stateTitle}>{title}</Text>
      {message && <Text style={styles.stateMessage}>{message}</Text>}
      {actionLabel && onAction && (
        <Pressable
          onPress={onAction}
          style={({ pressed }) => [
            styles.retryButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.retryText}>{actionLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("he-IL", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function makeStyles(
  colors: ReturnType<typeof useColors>,
  insets: { top: number; bottom: number },
) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: {
      paddingTop: insets.top + 16,
      paddingBottom: insets.bottom + 150,
      paddingHorizontal: 16,
    },
    header: {
      flexDirection: "row-reverse",
      alignItems: "flex-start",
      gap: 12,
      marginBottom: 24,
    },
    headerText: { flex: 1, alignItems: "flex-end" },
    title: {
      color: colors.foreground,
      fontSize: 22,
      fontFamily: "Cairo_700Bold",
      textAlign: "right",
    },
    subtitle: {
      color: colors.mutedForeground,
      fontSize: 13,
      lineHeight: 20,
      fontFamily: "Cairo_400Regular",
      textAlign: "right",
      marginTop: 4,
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: "center",
      alignItems: "center",
    },
    thread: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: colors.radius,
      padding: 14,
      marginBottom: 14,
    },
    threadHeader: {
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: 10,
      marginBottom: 12,
    },
    threadHeading: { flex: 1, alignItems: "flex-end" },
    subject: {
      color: colors.foreground,
      fontSize: 16,
      fontFamily: "Cairo_700Bold",
      textAlign: "right",
    },
    date: {
      color: colors.mutedForeground,
      fontSize: 11,
      fontFamily: "Cairo_400Regular",
      marginTop: 2,
    },
    statusPill: {
      backgroundColor: colors.primary + "22",
      borderRadius: 14,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    statusText: {
      color: colors.primary,
      fontSize: 11,
      fontFamily: "Cairo_600SemiBold",
    },
    entry: {
      borderRadius: 12,
      padding: 12,
      marginTop: 8,
      borderWidth: 1,
    },
    requestEntry: {
      backgroundColor: colors.background,
      borderColor: colors.border,
    },
    replyEntry: {
      backgroundColor: colors.primary + "12",
      borderColor: colors.primary + "40",
    },
    entryMeta: {
      flexDirection: "row-reverse",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 5,
    },
    sender: {
      color: colors.foreground,
      fontSize: 12,
      fontFamily: "Cairo_600SemiBold",
    },
    entryDate: {
      color: colors.mutedForeground,
      fontSize: 10,
      fontFamily: "Cairo_400Regular",
    },
    entryContent: {
      color: colors.foreground,
      fontSize: 14,
      lineHeight: 23,
      fontFamily: "Cairo_400Regular",
      textAlign: "right",
    },
    stateCard: {
      alignItems: "center",
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: colors.radius,
      paddingHorizontal: 24,
      paddingVertical: 56,
    },
    stateTitle: {
      color: colors.foreground,
      fontSize: 17,
      fontFamily: "Cairo_700Bold",
      textAlign: "center",
      marginTop: 14,
    },
    stateMessage: {
      color: colors.mutedForeground,
      fontSize: 14,
      lineHeight: 22,
      fontFamily: "Cairo_400Regular",
      textAlign: "center",
      marginTop: 6,
    },
    retryButton: {
      backgroundColor: colors.primary,
      borderRadius: colors.radius - 4,
      minWidth: 140,
      height: 44,
      justifyContent: "center",
      alignItems: "center",
      marginTop: 18,
    },
    retryText: {
      color: colors.primaryForeground,
      fontSize: 14,
      fontFamily: "Cairo_700Bold",
    },
    pressed: { opacity: 0.72 },
  });
}