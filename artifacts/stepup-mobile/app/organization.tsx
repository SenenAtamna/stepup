import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { useAuth } from "@/contexts/AuthContext";
import { useColors } from "@/hooks/useColors";
import {
  decideManagerJoinRequest,
  fetchManagerJoinRequests,
  fetchOrganizationContext,
  getMobileApiError,
  leaveOrganization,
  submitOrganizationJoinRequest,
} from "@/lib/mobile-api";

export default function OrganizationScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [joinCode, setJoinCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const contextQuery = useQuery({
    queryKey: ["organization-context", user?.id],
    queryFn: () => fetchOrganizationContext(),
    enabled: Boolean(user),
  });
  const context = contextQuery.data;
  const organization = context?.organization ?? null;
  const isManager = context?.organization_role === "manager";
  const requestsQuery = useQuery({
    queryKey: ["organization-manager-requests", user?.id],
    queryFn: fetchManagerJoinRequests,
    enabled: Boolean(user && isManager),
  });

  const refresh = useCallback(async () => {
    await Promise.all([
      contextQuery.refetch(),
      isManager ? requestsQuery.refetch() : Promise.resolve(),
    ]);
  }, [contextQuery, isManager, requestsQuery]);

  const joinMutation = useMutation({
    mutationFn: () => submitOrganizationJoinRequest(joinCode.trim().toUpperCase()),
    onSuccess: async () => {
      setJoinCode("");
      setError("");
      setNotice("בקשת ההצטרפות נשלחה למנהל/ת הארגון");
      await queryClient.invalidateQueries({ queryKey: ["organization-context", user?.id] });
    },
    onError: (mutationError) => {
      setNotice("");
      setError(getMobileApiError(mutationError));
    },
  });

  const decisionMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "approve" | "reject" }) =>
      decideManagerJoinRequest(id, action, context?.active_organization_id || undefined),
    onSuccess: async (_result, variables) => {
      setError("");
      setNotice(variables.action === "approve" ? "המטפל/ת אושר/ה לארגון" : "הבקשה נדחתה");
      await refresh();
    },
    onError: (mutationError) => {
      setNotice("");
      setError(getMobileApiError(mutationError));
    },
  });

  const organizationSwitchMutation = useMutation({
    mutationFn: (organizationId: string) => fetchOrganizationContext(organizationId),
    onSuccess: async () => {
      setError("");
      setNotice("הארגון הפעיל עודכן");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["organization-context", user?.id] }),
        queryClient.invalidateQueries({ queryKey: ["children"] }),
        queryClient.invalidateQueries({ queryKey: ["sessions-today"] }),
        queryClient.invalidateQueries({ queryKey: ["sessions-week"] }),
      ]);
    },
    onError: (mutationError) => {
      setNotice("");
      setError(getMobileApiError(mutationError));
    },
  });

  const organizationLeaveMutation = useMutation({
    mutationFn: (organizationId: string) => leaveOrganization(organizationId),
    onSuccess: async () => {
      setError("");
      setNotice("התנתקת מהארגון. הארגון הנותר נשאר פעיל.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["organization-context", user?.id] }),
        queryClient.invalidateQueries({ queryKey: ["children"] }),
        queryClient.invalidateQueries({ queryKey: ["sessions-today"] }),
        queryClient.invalidateQueries({ queryKey: ["sessions-week"] }),
      ]);
    },
    onError: (mutationError) => {
      setNotice("");
      setError(getMobileApiError(mutationError));
    },
  });

  const requestLeave = () => {
    const organizationId = context?.active_organization_id;
    if (!organizationId || organizationLeaveMutation.isPending) return;
    Alert.alert(
      "התנתקות מהארגון",
      "השיוכים הפעילים שלך לארגון יוסרו. החשבון והמטופלים הפרטיים שלך יישארו ללא שינוי.",
      [
        { text: "ביטול", style: "cancel" },
        {
          text: "התנתקות",
          style: "destructive",
          onPress: () => organizationLeaveMutation.mutate(organizationId),
        },
      ],
    );
  };

  const loading = contextQuery.isLoading;
  const submitting =
    joinMutation.isPending ||
    decisionMutation.isPending ||
    organizationSwitchMutation.isPending ||
    organizationLeaveMutation.isPending;
  const s = makeStyles(colors, insets);

  return (
    <View style={s.container}>
      <View style={s.header}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="חזרה"
        >
          <Ionicons name="arrow-forward" size={24} color={colors.foreground} />
        </Pressable>
        <Text style={s.title}>חיבור לארגון</Text>
        <Ionicons name="business-outline" size={24} color={colors.primary} />
      </View>

      <KeyboardAwareScrollViewCompat
        contentContainerStyle={s.content}
        bottomOffset={40}
        keyboardShouldPersistTaps="handled"
      >
        {loading ? (
          <ActivityIndicator color={colors.primary} size="large" style={s.loader} />
        ) : contextQuery.isError ? (
          <StatusCard
            icon="cloud-offline-outline"
            title="לא ניתן לטעון את פרטי הארגון"
            message="בדוק את החיבור ונסה שוב."
            colors={colors}
            action={
              <Pressable style={s.primaryButton} onPress={() => void contextQuery.refetch()}>
                <Text style={s.primaryButtonText}>ניסיון נוסף</Text>
              </Pressable>
            }
          />
        ) : (
          <>
            {context && context.organizations.length > 1 ? (
              <View style={s.card}>
                <View style={s.cardHeading}>
                  <Ionicons name="swap-horizontal-outline" size={23} color={colors.primary} />
                  <Text style={s.cardTitle}>הארגון הפעיל</Text>
                </View>
                <Text style={s.cardText}>החלפת הארגון משנה את המטופלים, ההרשאות והנתונים שיוצגו באפליקציה.</Text>
                <View style={{ gap: 8 }}>
                  {context.organizations.map((item) => {
                    const active = item.id === context.active_organization_id;
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => organizationSwitchMutation.mutate(item.id)}
                        disabled={submitting || active}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        testID={`organization-option-${item.id}`}
                        style={[
                          s.organizationOption,
                          active && { borderColor: colors.primary, backgroundColor: colors.primary + "12" },
                        ]}
                      >
                        <Text style={[s.organizationOptionText, active && { color: colors.primary }]}>
                          {item.name}
                        </Text>
                        {active ? <Ionicons name="checkmark-circle" size={20} color={colors.primary} /> : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
            {organization ? (
              <OrganizationPatientsCard
                organizationName={organization.name}
                patients={context?.organization_patients ?? []}
                colors={colors}
              />
            ) : null}
            {isManager ? (
          <>
            <ManagerPanel
              organization={organization}
              requests={requestsQuery.data?.requests ?? []}
              loading={requestsQuery.isLoading}
              requestError={requestsQuery.isError}
              submitting={submitting}
              onDecision={(id, action) => decisionMutation.mutate({ id, action })}
              colors={colors}
            />
            <JoinOrganizationCard
              joinCode={joinCode}
              setJoinCode={setJoinCode}
              submitting={submitting}
              onSubmit={() => joinMutation.mutate()}
              colors={colors}
            />
          </>
            ) : organization ? (
          <>
            <StatusCard
              icon="checkmark-circle-outline"
              title="החשבון מחובר לארגון"
              message={`${organization.name} · אפשר להמשיך גם בעבודה פרטית`}
              colors={colors}
            />
            <JoinOrganizationCard
              joinCode={joinCode}
              setJoinCode={setJoinCode}
              submitting={submitting}
              onSubmit={() => joinMutation.mutate()}
              colors={colors}
            />
            <Pressable
              testID="leave-organization"
              style={[s.secondaryDangerButton, submitting && s.disabled]}
              onPress={requestLeave}
              disabled={submitting}
              accessibilityRole="button"
            >
              {organizationLeaveMutation.isPending ? (
                <ActivityIndicator color={colors.destructive} />
              ) : (
                <>
                  <Ionicons name="log-out-outline" size={18} color={colors.destructive} />
                  <Text style={s.secondaryDangerButtonText}>התנתקות מהארגון</Text>
                </>
              )}
            </Pressable>
          </>
            ) : context?.pending_request ? (
          <StatusCard
            icon="time-outline"
            title="בקשת ההצטרפות ממתינה לאישור"
            message={`${context.pending_request.institution || "הארגון"} · לאחר האישור אפשר יהיה לשייך מטופלים לארגון.`}
            colors={colors}
          />
            ) : (
          <View style={s.card}>
            <View style={s.cardIcon}>
              <Ionicons name="business-outline" size={26} color={colors.primary} />
            </View>
            <Text style={s.cardTitle}>חיבור לבית ספר או קליניקה</Text>
            <Text style={s.cardText}>
              הזן את קוד החיבור שקיבלת מהארגון. הבקשה תופיע למנהל/ת לאישור, ועד
              האישור המטופלים יישארו בעבודה הפרטית שלך.
            </Text>
            <Text style={s.label}>קוד חיבור</Text>
            <TextInput
              value={joinCode}
              onChangeText={(value) => setJoinCode(value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
              placeholder="לדוגמה: A1B2C3D4"
              placeholderTextColor={colors.mutedForeground}
              maxLength={16}
              autoCapitalize="characters"
              autoCorrect={false}
              style={s.codeInput}
              textAlign="center"
              testID="organization-join-code"
              editable={!submitting}
            />
            <Pressable
              testID="submit-organization-join"
              style={[s.primaryButton, (!joinCode.trim() || submitting) && s.disabled]}
              onPress={() => joinMutation.mutate()}
              disabled={!joinCode.trim() || submitting}
            >
              {submitting ? (
                <ActivityIndicator color={colors.primaryForeground} />
              ) : (
                <>
                  <Ionicons name="send-outline" size={18} color={colors.primaryForeground} />
                  <Text style={s.primaryButtonText}>שליחת בקשת הצטרפות</Text>
                </>
              )}
            </Pressable>
          </View>
            )}
          </>
        )}

        {notice ? <Text style={s.notice}>{notice}</Text> : null}
        {error ? <Text style={s.error}>{error}</Text> : null}
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

function OrganizationPatientsCard({
  organizationName,
  patients,
  colors,
}: {
  organizationName: string;
  patients: Array<{
    id: string;
    name: string;
    age?: number | null;
    class_name?: string | null;
    status?: string | null;
  }>;
  colors: ReturnType<typeof useColors>;
}) {
  const s = makeStyles(colors, 0);
  return (
    <View style={s.card} testID="organization-patients">
      <View style={s.cardHeading}>
        <Ionicons name="people-outline" size={23} color={colors.primary} />
        <Text style={s.cardTitle}>המטופלים שלך ב{organizationName}</Text>
      </View>
      {patients.length === 0 ? (
        <Text style={s.cardText}>אין כרגע מטופלים שהוקצו לך בארגון הזה.</Text>
      ) : (
        patients.map((patient) => (
          <View key={patient.id} style={s.organizationPatientRow} testID={`organization-patient-${patient.id}`}>
            <View style={s.organizationPatientCopy}>
              <Text style={s.organizationPatientName}>{patient.name}</Text>
              <Text style={s.organizationPatientMeta}>
                {[patient.class_name, patient.age ? `${patient.age} גיל` : null, patient.status]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </View>
            <Ionicons name="person-circle-outline" size={24} color={colors.primary} />
          </View>
        ))
      )}
    </View>
  );
}

function StatusCard({
  icon,
  title,
  message,
  colors,
  action,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message: string;
  colors: ReturnType<typeof useColors>;
  action?: React.ReactNode;
}) {
  const s = makeStyles(colors, 0);
  return (
    <View style={s.statusCard}>
      <View style={s.statusIcon}>
        <Ionicons name={icon} size={28} color={colors.primary} />
      </View>
      <Text style={s.cardTitle}>{title}</Text>
      <Text style={s.cardText}>{message}</Text>
      {action}
    </View>
  );
}

function JoinOrganizationCard({
  joinCode,
  setJoinCode,
  submitting,
  onSubmit,
  colors,
}: {
  joinCode: string;
  setJoinCode: (value: string) => void;
  submitting: boolean;
  onSubmit: () => void;
  colors: ReturnType<typeof useColors>;
}) {
  const s = makeStyles(colors, 0);
  return (
    <View style={s.card}>
      <View style={s.cardIcon}>
        <Ionicons name="business-outline" size={26} color={colors.primary} />
      </View>
      <Text style={s.cardTitle}>הצטרפות לארגון נוסף</Text>
      <Text style={s.cardText}>
        אפשר לשלוח בקשת הצטרפות לארגון נוסף. עד האישור המטופלים נשארים בעבודה הפרטית שלך.
      </Text>
      <Text style={s.label}>קוד חיבור</Text>
      <TextInput
        value={joinCode}
        onChangeText={(value) => setJoinCode(value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
        placeholder="לדוגמה: A1B2C3D4"
        placeholderTextColor={colors.mutedForeground}
        maxLength={16}
        autoCapitalize="characters"
        autoCorrect={false}
        style={s.codeInput}
        textAlign="center"
        testID="organization-join-code-secondary"
        editable={!submitting}
      />
      <Pressable
        testID="submit-secondary-organization-join"
        style={[s.primaryButton, (!joinCode.trim() || submitting) && s.disabled]}
        onPress={onSubmit}
        disabled={!joinCode.trim() || submitting}
      >
        {submitting ? (
          <ActivityIndicator color={colors.primaryForeground} />
        ) : (
          <>
            <Ionicons name="send-outline" size={18} color={colors.primaryForeground} />
            <Text style={s.primaryButtonText}>שליחת בקשת הצטרפות</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

function ManagerPanel({
  organization,
  requests,
  loading,
  requestError,
  submitting,
  onDecision,
  colors,
}: {
  organization: { name: string; join_code?: string | null } | null;
  requests: Array<{
    id: string;
    full_name: string;
    email: string;
    profession?: string | null;
    created_at: string;
  }>;
  loading: boolean;
  requestError: boolean;
  submitting: boolean;
  onDecision: (id: string, action: "approve" | "reject") => void;
  colors: ReturnType<typeof useColors>;
}) {
  const s = makeStyles(colors, 0);
  return (
    <View style={{ gap: 12 }}>
      <View style={s.card}>
        <View style={s.cardHeading}>
          <Ionicons name="people-outline" size={23} color={colors.primary} />
          <Text style={s.cardTitle}>ניהול צוות הארגון</Text>
        </View>
        <Text style={s.organizationName}>{organization?.name || "הארגון שלך"}</Text>
        <Text style={s.cardText}>קוד החיבור למטפלים:</Text>
        <View style={s.joinCodeCard}>
          <Text style={s.joinCode}>{organization?.join_code || "טוען..."}</Text>
        </View>
      </View>
      <View style={s.card}>
        <View style={s.cardHeading}>
          <Ionicons name="person-add-outline" size={23} color={colors.primary} />
          <Text style={s.cardTitle}>בקשות ממתינות</Text>
        </View>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : requestError ? (
          <Text style={s.error}>לא ניתן לטעון בקשות. חזור למסך וחזור שוב כדי לנסות.</Text>
        ) : requests.length === 0 ? (
          <Text style={s.cardText}>אין בקשות הצטרפות ממתינות.</Text>
        ) : (
          requests.map((request) => (
            <View key={request.id} style={s.requestCard}>
              <View style={s.requestCopy}>
                <Text style={s.requestName}>{request.full_name}</Text>
                <Text style={s.requestMeta}>
                  {request.email} · {request.profession || "מטפל/ת"}
                </Text>
              </View>
              <View style={s.requestActions}>
                <Pressable
                  testID={`approve-join-${request.id}`}
                  style={s.approveButton}
                  onPress={() => onDecision(request.id, "approve")}
                  disabled={submitting}
                  accessibilityLabel={`אישור ${request.full_name}`}
                >
                  <Ionicons name="checkmark" size={20} color={colors.primaryForeground} />
                </Pressable>
                <Pressable
                  testID={`reject-join-${request.id}`}
                  style={s.rejectButton}
                  onPress={() => onDecision(request.id, "reject")}
                  disabled={submitting}
                  accessibilityLabel={`דחיית ${request.full_name}`}
                >
                  <Ionicons name="close" size={20} color={colors.destructive} />
                </Pressable>
              </View>
            </View>
          ))
        )}
      </View>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useColors>, insets: { top: number; bottom: number } | number) {
  const bottom = typeof insets === "number" ? insets : insets.bottom;
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: "row-reverse",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingTop: Platform.OS === "web" ? 67 : typeof insets === "number" ? 16 : insets.top + 12,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    title: {
      color: colors.foreground,
      fontSize: 19,
      fontFamily: "Cairo_700Bold",
    },
    content: {
      padding: 16,
      paddingBottom: Platform.OS === "web" ? 34 : bottom + 24,
      gap: 12,
    },
    loader: { paddingVertical: 60 },
    card: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 17,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 9,
    },
    statusCard: {
      alignItems: "center",
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 24,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 8,
    },
    statusIcon: {
      width: 58,
      height: 58,
      borderRadius: 29,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary + "18",
      marginBottom: 4,
    },
    cardIcon: {
      alignSelf: "flex-end",
      width: 52,
      height: 52,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary + "18",
    },
    cardHeading: {
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: 8,
    },
    cardTitle: {
      color: colors.foreground,
      fontSize: 18,
      fontFamily: "Cairo_700Bold",
      textAlign: "right",
    },
    cardText: {
      color: colors.mutedForeground,
      fontSize: 13,
      lineHeight: 21,
      fontFamily: "Cairo_400Regular",
      textAlign: "right",
    },
    organizationOption: {
      minHeight: 46,
      paddingHorizontal: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      flexDirection: "row-reverse",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: colors.card,
    },
    organizationOptionText: {
      color: colors.foreground,
      fontSize: 14,
      fontFamily: "Cairo_600SemiBold",
    },
    organizationName: {
      color: colors.foreground,
      fontSize: 16,
      fontFamily: "Cairo_700Bold",
      textAlign: "right",
    },
    label: {
      color: colors.foreground,
      fontSize: 14,
      fontFamily: "Cairo_700Bold",
      textAlign: "right",
      marginTop: 7,
    },
    codeInput: {
      height: 52,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      borderRadius: colors.radius,
      color: colors.foreground,
      fontSize: 20,
      letterSpacing: 2,
      fontFamily: "Cairo_700Bold",
    },
    primaryButton: {
      minHeight: 48,
      borderRadius: colors.radius,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row-reverse",
      gap: 8,
      paddingHorizontal: 16,
      marginTop: 8,
    },
    primaryButtonText: {
      color: colors.primaryForeground,
      fontSize: 15,
      fontFamily: "Cairo_700Bold",
    },
    disabled: { opacity: 0.65 },
    secondaryDangerButton: {
      minHeight: 46,
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.destructive + "55",
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row-reverse",
      gap: 8,
      paddingHorizontal: 16,
    },
    secondaryDangerButtonText: {
      color: colors.destructive,
      fontSize: 14,
      fontFamily: "Cairo_700Bold",
    },
    notice: {
      color: "#34c78a",
      fontFamily: "Cairo_600SemiBold",
      textAlign: "right",
      fontSize: 14,
    },
    error: {
      color: colors.destructive,
      fontFamily: "Cairo_600SemiBold",
      textAlign: "right",
      fontSize: 14,
    },
    joinCodeCard: {
      alignItems: "center",
      backgroundColor: colors.primary + "18",
      borderRadius: colors.radius,
      paddingVertical: 12,
    },
    joinCode: {
      color: colors.primary,
      fontSize: 23,
      letterSpacing: 3,
      fontFamily: "Cairo_700Bold",
    },
    requestCard: {
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: 10,
      paddingTop: 12,
      marginTop: 2,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    requestCopy: { flex: 1, alignItems: "flex-end" },
    requestName: {
      color: colors.foreground,
      fontSize: 15,
      fontFamily: "Cairo_700Bold",
      textAlign: "right",
    },
    requestMeta: {
      color: colors.mutedForeground,
      fontSize: 11,
      fontFamily: "Cairo_400Regular",
      textAlign: "right",
      marginTop: 2,
    },
    requestActions: { flexDirection: "row", gap: 6 },
    organizationPatientRow: {
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: 10,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    organizationPatientCopy: { flex: 1, alignItems: "flex-end" },
    organizationPatientName: {
      color: colors.foreground,
      fontSize: 15,
      fontFamily: "Cairo_700Bold",
      textAlign: "right",
    },
    organizationPatientMeta: {
      color: colors.mutedForeground,
      fontSize: 12,
      fontFamily: "Cairo_400Regular",
      textAlign: "right",
      marginTop: 2,
    },
    approveButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: "#34c78a",
      alignItems: "center",
      justifyContent: "center",
    },
    rejectButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.destructive + "15",
      alignItems: "center",
      justifyContent: "center",
    },
  });
}