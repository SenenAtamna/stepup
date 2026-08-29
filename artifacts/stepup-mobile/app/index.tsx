import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';

export default function Index() {
  const { authRestoreError, retrySessionRestore } = useAuth();
  const colors = useColors();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {authRestoreError ? (
        <>
          <Text style={[styles.title, { color: colors.foreground }]}>לא ניתן לשחזר את ההתחברות</Text>
          <Text style={[styles.message, { color: colors.mutedForeground }]}>{authRestoreError}</Text>
          <Pressable
            onPress={() => void retrySessionRestore()}
            style={[styles.button, { backgroundColor: colors.primary }]}
            testID="retry-session-restore"
          >
            <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>ניסיון נוסף</Text>
          </Pressable>
        </>
      ) : (
        <>
          <ActivityIndicator color={colors.primary} size="large" />
          <Text style={[styles.message, { color: colors.mutedForeground }]}>טוען את החשבון…</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center', marginBottom: 8 },
  message: { fontSize: 15, textAlign: 'center', marginTop: 12, marginBottom: 20 },
  button: { minWidth: 180, minHeight: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  buttonText: { fontSize: 16, fontWeight: '700' },
});
