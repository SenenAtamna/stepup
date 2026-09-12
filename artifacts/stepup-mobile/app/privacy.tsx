import { Ionicons } from '@expo/vector-icons';
import { Href, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/contexts/AuthContext';
import { useColors } from '@/hooks/useColors';

const sections = [
  {
    title: 'מי יכול לראות את המידע?',
    icon: 'lock-closed-outline' as const,
    body: 'המידע נגיש למטפל/ת, למשתמשים ששיתפו איתם באופן מפורש, או למי שקיבל קישור שיתוף זמני שנשלח על ידך. מדיניות הגישה מגבילה מטפל/ת לרשומות שבבעלות החשבון ולרשומות ששיתפו איתו באופן מפורש. פעולות מערכת מסוימות עוברות דרך שרת StepUp בעל הרשאות פנימיות כדי לבצע את הפעולה שביקשת.',
  },
  {
    title: 'שם בדוי',
    icon: 'shield-checkmark-outline' as const,
    body: 'אפשר להזין למטופל/ת שם בדוי, ראשי תיבות או מזהה פנימי. זו בחירה שלך ולא הגנה שהמערכת אוכפת. שמרו את הקישור לזהות האמיתית במקום מאובטח.',
  },
  {
    title: 'שיתוף',
    icon: 'share-social-outline' as const,
    body: 'שיתוף מתחיל בהזמנה מפורשת של בעל/ת התיק. הזמנות ניתנות לביטול או לשלילה, וקישורי שיתוף זמניים פוקעים. לפני שליחה ודאו שהנמען/ת מורשה/ית לקבל את המידע.',
  },
  {
    title: 'הורדה וייצוא',
    icon: 'download-outline' as const,
    body: 'אפשר להפיק את הדוח או התל״א שנבחרו בפורמט שהמסך מציע, כולל PDF או Word לפי סוג המסמך. אין כרגע ייצוא מלא של כל נתוני החשבון. עותקים שהורדו נמצאים באחריותך.',
  },
  {
    title: 'מחיקה',
    icon: 'trash-outline' as const,
    body: 'אפשר למחוק רשומות וקבצים במקומות שבהם מוצגת פעולת מחיקה. מפגש שננעל אינו ניתן למחיקה או לעריכה רגילה. אין כפתור למחיקת חשבון מלא מתוך StepUp; לבקשה כזו פנו למנהל/ת המערכת.',
  },
  {
    title: 'גיבויים ושחזור',
    icon: 'server-outline' as const,
    body: 'StepUp לא מציגה מסך גיבוי או שחזור, ולא מבטיחה כאן תדירות או תקופת שמירה של גיבויי תשתית. אל תסתמכו על המערכת כעותק גיבוי יחיד למסמכים שהורדתם.',
  },
  {
    title: 'מה המערכת החכמה עושה עם המידע?',
    icon: 'sparkles-outline' as const,
    body: 'פעולות חכמות עוברות דרך שרת StepUp. לפני שליחה לשירות חיצוני השרת מצמצם ומחליף פרטים מזהים של המטופל/ת, כולל שם ופרטים מזהים נפוצים, גם בהנחיות וגם בנתוני הקלט. בדקו כל תוצאה לפני שימוש או שיתוף.',
  },
];

export default function PrivacyCenterScreen() {
  const colors = useColors();
  const router = useRouter();
  const { session } = useAuth();
  const insets = useSafeAreaInsets();
  const s = makeStyles(colors, insets);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace((session ? '/(tabs)' : '/login') as Href);
  };

  return (
    <ScrollView style={s.container} contentContainerStyle={s.content}>
      <View style={s.header}>
        <Pressable onPress={handleBack} style={s.backButton} accessibilityLabel="חזרה">
          <Ionicons name="arrow-forward" size={22} color={colors.foreground} />
        </Pressable>
        <View style={s.headerText}>
          <Text style={s.eyebrow}>StepUp</Text>
          <Text style={s.title}>מרכז פרטיות</Text>
        </View>
        <Ionicons name="shield-checkmark-outline" size={28} color={colors.primary} />
      </View>

      <View style={s.intro}>
        <Text style={s.introTitle}>מידע ברור לפני שמתחילים</Text>
        <Text style={s.introText}>
          הסבר קצר על גישה, שיתוף, הורדה, מחיקה, גיבויים וכלים חכמים — לפי ההתנהגות
          הקיימת במערכת.
        </Text>
      </View>

      {sections.map((section) => (
        <View key={section.title} style={s.card}>
          <View style={s.cardHeading}>
            <Ionicons name={section.icon} size={21} color={colors.primary} />
            <Text style={s.cardTitle}>{section.title}</Text>
          </View>
          <Text style={s.body}>{section.body}</Text>
        </View>
      ))}

      <View style={s.note}>
        <Ionicons name="heart-outline" size={20} color={colors.primary} />
        <Text style={s.noteText}>
          השתמשו בשם בדוי כשאפשר, שתפו רק עם מי שצריך, ובדקו כל מסמך לפני שליחה.
        </Text>
      </View>
    </ScrollView>
  );
}

function makeStyles(colors: ReturnType<typeof useColors>, insets: { top: number; bottom: number }) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingHorizontal: 18, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28, gap: 12 },
    header: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, marginBottom: 8 },
    backButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
    headerText: { flex: 1, alignItems: 'flex-end' },
    eyebrow: { color: colors.primary, fontSize: 12, fontFamily: 'Cairo_600SemiBold' },
    title: { color: colors.foreground, fontSize: 24, fontFamily: 'Cairo_700Bold' },
    intro: { backgroundColor: colors.primary + '18', borderRadius: colors.radius, padding: 18, borderWidth: 1, borderColor: colors.primary + '30' },
    introTitle: { color: colors.foreground, fontSize: 18, fontFamily: 'Cairo_700Bold', textAlign: 'right', marginBottom: 5 },
    introText: { color: colors.mutedForeground, fontSize: 13, lineHeight: 22, fontFamily: 'Cairo_400Regular', textAlign: 'right' },
    card: { backgroundColor: colors.card, borderRadius: colors.radius, padding: 16, borderWidth: 1, borderColor: colors.border },
    cardHeading: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginBottom: 8 },
    cardTitle: { color: colors.foreground, fontSize: 16, fontFamily: 'Cairo_700Bold', textAlign: 'right' },
    body: { color: colors.mutedForeground, fontSize: 13, lineHeight: 23, fontFamily: 'Cairo_400Regular', textAlign: 'right' },
    note: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 8, backgroundColor: colors.card, borderRadius: colors.radius, padding: 15, borderWidth: 1, borderColor: colors.border },
    noteText: { flex: 1, color: colors.foreground, fontSize: 13, lineHeight: 22, fontFamily: 'Cairo_600SemiBold', textAlign: 'right' },
  });
}