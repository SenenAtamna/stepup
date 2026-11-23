import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';

export default function LoginScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const s = makeStyles(colors, insets);

  async function handleLogin() {
    if (!email.trim() || !password.trim()) {
      setError('נא למלא את כל השדות');
      return;
    }
    setLoading(true);
    setError(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await signIn(email.trim(), password);
    } catch {
      setError('פרטי ההתחברות שגויים או שלא ניתן להתחבר כרגע. בדוק את החיבור ונסה שוב.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAwareScrollViewCompat
      style={s.flex}
      contentContainerStyle={s.container}
      bottomOffset={20}
      showsVerticalScrollIndicator={false}
    >
        <View style={s.topSection}>
          <View style={s.logoContainer}>
            <Image
              source={require('../assets/images/icon.png')}
              accessibilityLabel="לוגו STEPUP"
              style={s.logoImage}
            />
          </View>
          <Text style={s.title}>StepUp</Text>
          <Text style={s.subtitle}>פלטפורמת ניהול טיפולים</Text>
        </View>

        <View style={s.card}>
          <Text style={s.cardTitle}>כניסה למערכת</Text>
          <Text style={s.cardSubtitle}>התחבר עם אישורי המטפל שלך</Text>

          <View style={s.inputGroup}>
            <Text style={s.label}>דוא"ל</Text>
            <View style={s.inputWrapper}>
              <Ionicons name="mail-outline" size={18} color={colors.mutedForeground} style={s.inputIcon} />
              <TextInput
                style={s.input}
                placeholder="therapist@example.com"
                placeholderTextColor={colors.mutedForeground}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!loading}
                testID="email-input"
              />
            </View>
          </View>

          <View style={s.inputGroup}>
            <Text style={s.label}>סיסמה</Text>
            <View style={s.inputWrapper}>
              <Ionicons name="lock-closed-outline" size={18} color={colors.mutedForeground} style={s.inputIcon} />
              <TextInput
                style={[s.input, s.passwordInput]}
                placeholder="••••••••"
                placeholderTextColor={colors.mutedForeground}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                editable={!loading}
                testID="password-input"
              />
              <Pressable
                onPress={() => setShowPassword(!showPassword)}
                style={s.eyeButton}
                disabled={loading}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={18}
                  color={colors.mutedForeground}
                />
              </Pressable>
            </View>
          </View>

          {error ? (
            <Text
              accessibilityRole="alert"
              style={s.error}
              testID="login-error"
            >
              {error}
            </Text>
          ) : null}

          <Pressable
            style={({ pressed }) => [s.loginButton, pressed && s.loginButtonPressed, loading && s.loginButtonDisabled]}
            onPress={handleLogin}
            disabled={loading}
            testID="login-button"
          >
            {loading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={s.loginButtonText}>כניסה</Text>
            )}
          </Pressable>
        </View>

        <Text style={s.footer}>StepUp © 2025 · ניהול טיפולים מקצועי</Text>
        <Pressable onPress={() => router.push('/privacy' as any)} style={s.privacyLink}>
          <Text style={s.privacyLinkText}>מרכז הפרטיות</Text>
        </Pressable>
    </KeyboardAwareScrollViewCompat>
  );
}

function makeStyles(colors: ReturnType<typeof useColors>, insets: { top: number; bottom: number }) {
  return StyleSheet.create({
    flex: { flex: 1, backgroundColor: colors.background },
    container: {
      flexGrow: 1,
      paddingHorizontal: 24,
      paddingTop: insets.top + (Platform.OS === 'web' ? 67 : 20),
      paddingBottom: insets.bottom + (Platform.OS === 'web' ? 34 : 20),
      justifyContent: 'center',
    },
    topSection: { alignItems: 'center', marginBottom: 40 },
    logoContainer: {
      width: 72,
      height: 72,
      borderRadius: 18,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 16,
    },
    logoImage: {
      width: '100%',
      height: '100%',
      borderRadius: 18,
    },
    title: {
      fontSize: 32,
      fontWeight: '700' as const,
      color: colors.foreground,
      fontFamily: 'Cairo_700Bold',
      marginBottom: 4,
    },
    subtitle: {
      fontSize: 15,
      color: colors.mutedForeground,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'right',
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 24,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardTitle: {
      fontSize: 20,
      fontWeight: '700' as const,
      color: colors.foreground,
      fontFamily: 'Cairo_700Bold',
      textAlign: 'right',
      marginBottom: 4,
    },
    cardSubtitle: {
      fontSize: 14,
      color: colors.mutedForeground,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'right',
      marginBottom: 24,
    },
    inputGroup: { marginBottom: 16 },
    label: {
      fontSize: 13,
      fontWeight: '600' as const,
      color: colors.foreground,
      fontFamily: 'Cairo_600SemiBold',
      textAlign: 'right',
      marginBottom: 8,
    },
    inputWrapper: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.background,
      borderRadius: colors.radius - 4,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
    },
    inputIcon: { marginRight: 10 },
    input: {
      flex: 1,
      height: 48,
      color: colors.foreground,
      fontFamily: 'Cairo_400Regular',
      fontSize: 15,
      textAlign: 'right',
    },
    passwordInput: { paddingRight: 8 },
    eyeButton: { padding: 4 },
    loginButton: {
      backgroundColor: colors.primary,
      borderRadius: colors.radius - 4,
      height: 52,
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: 8,
    },
    loginButtonPressed: { opacity: 0.85 },
    loginButtonDisabled: { opacity: 0.6 },
    loginButtonText: {
      color: colors.primaryForeground,
      fontSize: 16,
      fontWeight: '700' as const,
      fontFamily: 'Cairo_700Bold',
    },
    error: {
      color: colors.destructive,
      fontSize: 13,
      lineHeight: 20,
      fontFamily: 'Cairo_400Regular',
      textAlign: 'right',
      marginTop: 4,
      marginBottom: 4,
    },
    footer: {
      textAlign: 'center',
      color: colors.mutedForeground,
      fontSize: 12,
      fontFamily: 'Cairo_400Regular',
      marginTop: 32,
    },
    privacyLink: { alignSelf: 'center', marginTop: 10, padding: 6 },
    privacyLinkText: { color: colors.primary, fontSize: 13, fontFamily: 'Cairo_600SemiBold' },
  });
}
