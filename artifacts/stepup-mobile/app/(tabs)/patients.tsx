import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase, Child } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';
import { fetchOrganizationContext, OrganizationSummary } from '@/lib/mobile-api';
import PatientEditorModal from '@/components/PatientEditorModal';

export default function PatientsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);

  const { data: children = [], refetch, isLoading, isError } = useQuery({
    queryKey: ['children', user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from('children')
        .select('*')
        .order('name', { ascending: true });
      if (error) throw error;
      return (data ?? []) as Child[];
    },
    enabled: !!user,
  });
  const { data: organizationContext } = useQuery({
    queryKey: ['organization-context', user?.id],
    queryFn: () => fetchOrganizationContext(),
    enabled: !!user,
  });

  const filtered = children.filter((c) =>
    c.name?.toLowerCase().includes(search.toLowerCase())
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  };

  const s = makeStyles(colors, insets);

  return (
    <View style={s.container}>
      <View style={s.header}>
        <View style={s.headerCopy}>
          <Text style={s.title}>מטופלים</Text>
          <Text style={s.count}>{children.length} מטופלים</Text>
        </View>
        <Pressable
          style={s.addButton}
          onPress={() => setEditorOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="הוספת מטופל"
          testID="add-patient"
        >
          <Ionicons name="add" size={22} color={colors.primaryForeground} />
        </Pressable>
      </View>

      <View style={s.searchWrapper}>
        <Ionicons name="search-outline" size={18} color={colors.mutedForeground} />
        <TextInput
          style={s.searchInput}
          placeholder="חיפוש מטופל..."
          placeholderTextColor={colors.mutedForeground}
          value={search}
          onChangeText={setSearch}
          testID="search-input"
        />
        {search.length > 0 && (
          <Pressable onPress={() => setSearch('')}>
            <Ionicons name="close-circle" size={18} color={colors.mutedForeground} />
          </Pressable>
        )}
      </View>

      {isError ? (
        <View style={s.errorContainer}>
          <Ionicons name="cloud-offline-outline" size={40} color={colors.destructive} />
          <Text style={s.errorTitle}>לא ניתן לטעון את המטופלים</Text>
          <Text style={s.errorSubtitle}>בדוק את החיבור ונסה שוב.</Text>
          <Pressable style={s.retryButton} onPress={onRefresh} disabled={refreshing}>
            {refreshing ? (
              <ActivityIndicator color={colors.primaryForeground} />
            ) : (
              <Text style={s.retryButtonText}>ניסיון נוסף</Text>
            )}
          </Pressable>
        </View>
      ) : isLoading ? (
        <View style={s.loadingContainer}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
          scrollEnabled={!!filtered.length}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
          ListEmptyComponent={
            <View style={s.emptyContainer}>
              <Ionicons name="person-outline" size={48} color={colors.mutedForeground} />
              <Text style={s.emptyTitle}>
                {search ? 'לא נמצאו מטופלים' : 'אין מטופלים עדיין'}
              </Text>
              <Text style={s.emptySubtitle}>
                {search ? 'נסה לחפש שם אחר' : 'הוסף מטופל חדש כדי להתחיל'}
              </Text>
              {!search && (
                <Pressable style={s.emptyAddButton} onPress={() => setEditorOpen(true)}>
                  <Ionicons name="person-add-outline" size={18} color={colors.primaryForeground} />
                  <Text style={s.retryButtonText}>הוספת מטופל</Text>
                </Pressable>
              )}
            </View>
          }
          renderItem={({ item: child }) => {
            const initials = child.name?.split(' ').map((n: string) => n[0]).join('').slice(0, 2) ?? '?';
            return (
              <Pressable
                style={({ pressed }) => [s.patientCard, pressed && s.cardPressed]}
                onPress={() => router.push(`/patient/${child.id}` as any)}
                testID={`patient-${child.id}`}
              >
                <View style={s.avatar}>
                  <Text style={s.initials}>{initials}</Text>
                </View>
                <View style={s.patientInfo}>
                  <Text style={s.patientName}>{child.name}</Text>
                  {child.diagnosis && <Text style={s.patientDiagnosis}>{child.diagnosis}</Text>}
                  <Text style={s.patientDate}>
                    נוסף: {new Date(child.created_at).toLocaleDateString('he-IL')}
                  </Text>
                </View>
                <Ionicons name="chevron-back" size={16} color={colors.mutedForeground} />
              </Pressable>
            );
          }}
        />
      )}
      <PatientEditorModal
        visible={editorOpen}
        organization={(organizationContext?.organization ?? null) as OrganizationSummary | null}
        onClose={() => setEditorOpen(false)}
        onSaved={(childId) => {
          void queryClient.invalidateQueries({ queryKey: ['children', user?.id] });
          if (childId) router.push(`/patient/${childId}` as any);
        }}
      />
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
    headerCopy: { alignItems: 'flex-end' },
    addButton: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    title: { fontSize: 26, fontWeight: '700' as const, color: colors.foreground, fontFamily: 'Cairo_700Bold' },
    count: { fontSize: 13, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular' },
    searchWrapper: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      marginHorizontal: 16,
      marginBottom: 12,
      paddingHorizontal: 12,
      gap: 8,
      borderWidth: 1,
      borderColor: colors.border,
    },
    searchInput: {
      flex: 1,
      height: 44,
      color: colors.foreground,
      fontFamily: 'Cairo_400Regular',
      fontSize: 15,
      textAlign: 'right',
    },
    listContent: { paddingHorizontal: 16, paddingBottom: bottomPad },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    errorContainer: { flex: 1, alignItems: 'center', paddingTop: 80, paddingHorizontal: 24 },
    errorTitle: {
      fontSize: 18,
      fontWeight: '700' as const,
      color: colors.foreground,
      fontFamily: 'Cairo_700Bold',
      marginTop: 14,
      textAlign: 'center',
    },
    errorSubtitle: {
      fontSize: 14,
      color: colors.mutedForeground,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'center',
      marginTop: 6,
    },
    retryButton: {
      backgroundColor: colors.primary,
      borderRadius: colors.radius - 4,
      minWidth: 150,
      height: 46,
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: 18,
    },
    retryButtonText: {
      color: colors.primaryForeground,
      fontSize: 15,
      fontFamily: 'Cairo_700Bold',
    },
    patientCard: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 14,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardPressed: { opacity: 0.7 },
    avatar: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: colors.primary + '25',
      justifyContent: 'center',
      alignItems: 'center',
      marginLeft: 12,
    },
    initials: { fontSize: 16, fontWeight: '700' as const, color: colors.primary, fontFamily: 'Cairo_700Bold' },
    patientInfo: { flex: 1, alignItems: 'flex-end' },
    patientName: { fontSize: 16, fontWeight: '600' as const, color: colors.foreground, fontFamily: 'Cairo_600SemiBold' },
    patientDiagnosis: { fontSize: 13, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', marginTop: 2 },
    patientDate: { fontSize: 11, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', marginTop: 3 },
    emptyContainer: { flex: 1, alignItems: 'center', paddingTop: 80, gap: 10 },
    emptyTitle: { fontSize: 17, fontWeight: '600' as const, color: colors.foreground, fontFamily: 'Cairo_600SemiBold' },
    emptySubtitle: { fontSize: 14, color: colors.mutedForeground, fontFamily: 'Cairo_400Regular', textAlign: 'center' },
    emptyAddButton: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: 7,
      backgroundColor: colors.primary,
      borderRadius: colors.radius,
      paddingHorizontal: 16,
      paddingVertical: 10,
      marginTop: 5,
    },
  });
}
