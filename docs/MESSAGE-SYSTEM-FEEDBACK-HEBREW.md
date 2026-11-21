# ניתוח מערכת ההודעות הפנימית 💬

**תאריך הבדיקה:** 21 בנובמבר 2026
**נושא:** מערכת הודעות מנהל → מטפלים (הודעות פנימיות באפליקציה)
**היקף:** סקירת קוד סטטית של רכיבי הממשק וה-hooks שנמצאו בפרויקט.

> **חשוב:** זהו מסמך ממצאים והצעות בלבד. לא בוצעו בו שינויי קוד, מסד נתונים או בדיקות בסביבת הייצור. קטעי הקוד וה-SQL במסמך הם להמחשה בלבד ואינם מאושרים להרצה או להטמעה. יש לאמת סכימה, הרשאות, בידוד ארגוני ו-RLS לפני תכנון מימוש.

---

## 🎯 **סקירה כללית**

בסקירת הקוד נמצאו **שני מסלולי תקשורת** באפליקציה:

### **1. הודעות מערכת (System Messages)** 📢
```
כיוון: מנהל → מטפלים
מיקום: AdminMessages.tsx
טבלה: system_messages + message_reads
```

### **2. הודעות תמיכה (Support Messages)** 🆘
```
כיוון: מטפלים → מנהל
מיקום: SupportInboxDialog.tsx
טבלה: admin_support_messages + admin_support_message_replies
```

---

## 📊 **הודעות מערכת (מנהל → מטפלים)**

### **איך זה עובד היום:**

**מנהל שולח הודעה:**
```typescript
// SendMessageDialog.tsx
{
  title: "נושא ההודעה",
  content: "תוכן ההודעה",
  target_type: "all" | "clinic" | "school" | "organization_id",
  target_id: "uuid של ארגון ספציפי",
  is_urgent: true/false
}
```

**סוגי קהל יעד:**
- ✅ כל המטפלים
- ✅ כל הקליניקות
- ✅ כל בתי הספר
- ✅ ארגון ספציפי

**מעקב קריאה:**
```text
-- טבלת message_reads
message_id + user_id + read_at
```

**תצוגה של המנהל:**
```
✅ רשימת הודעות
✅ נושא
✅ יעד
✅ דחיפות (Badge)
✅ כמה קראו (read_count)
✅ תאריך שליחה
✅ הרחבה לצפייה בתוכן
```

---

## ⚠️ **פערים שנמצאו בסקירת הקוד**

### **פער 1: לא נמצא מסך הודעות מערכת למטפלים** 🚨

בסקירת הקוד הנוכחית:
```
❌ לא נמצא דף או רכיב שמציג למטפלים את הודעות המערכת.
❌ לא נמצאו פעמון, מונה הודעות שלא נקראו או התראות ייעודיות להודעות אלה.
```

**מה נמצא בקוד:**
```typescript
// AdminMessages.tsx מציג את מסך ניהול הודעות המערכת.
// useSystemMessages נמצא בשימוש במסך הניהול הזה בלבד.
// SendMessageDialog מאפשר למנהל ליצור הודעה.
```

המשמעות היא שלא נמצא מסלול תצוגה למטפלים בקוד שנבדק; אין בכך הוכחה שכל הודעה שנשלחה לא הגיעה בדרך אחרת.

**רכיבים שיידרשו אם יוחלט לממש תצוגה למטפלים:**
```typescript
// 1. TherapistNotifications.tsx - דף הודעות למטפל
// 2. NotificationBell.tsx - פעמון עם badge
// 3. UnreadMessagesCount - מונה הודעות שלא נקראו
// 4. useTherapistMessages - hook לטעינת הודעות
```

---

### **בעיה 2: אין פילטור למטפלים** 🎯

**היום:**
```typescript
target_type: "all" | "clinic" | "school" | "organization_id"
```

**בעיה:**
```
❌ לא יכול לשלוח למקצוע ספציפי
❌ לא יכול לשלוח למנויים בתשלום
❌ לא יכול לשלוח לפי עיר
❌ לא יכול לשלוח לפעילים בלבד
```

**דוגמאות שחסרות:**
```
"שלח רק למרפאים בעיסוק"
"שלח רק למטפלים שלא התחברו שבוע"
"שלח רק למנויים חינמיים (לשדרוג)"
"שלח רק למטפלים בתל אביב"
```

---

### **בעיה 3: אין אפשרות תגובה** 💬

**היום:**
```
מנהל → שולח הודעה → מטפל
מטפל → ??? איך עונה? → צריך לפתוח Support Message

זה לא הגיוני!
```

**צריך:**
```
מנהל → הודעה → מטפל
מטפל → לחצן "תגובה" → תשובה ישירה
מנהל → רואה תשובה באותה הודעה
```

---

### **בעיה 4: אין התראות** 🔔

**היום:**
```
❌ אין push notifications
❌ אין התראה בדפדפן
❌ אין badge אדום על האיקון
❌ אין התראה באימייל (אופציונלי)
❌ אין התראה בווטסאפ (לדחוף)
```

**מה שקורה:**
```
מנהל שולח: "המערכת תהיה במצב תחזוקה מחר!"
מטפל: לא רואה, ממשיך לעבוד
מטפל: "למה המערכת לא עובדת???"
```

---

### **בעיה 5: אין היסטוריה למטפל** 📚

**היום:**
```
✅ מנהל רואה היסטוריה של כל ההודעות
❌ מטפל לא יכול לראות הודעות ישנות
❌ אין ארכיון
❌ אין חיפוש
```

---

## 🆘 **הודעות תמיכה (מטפלים → מנהל)**

### **איך זה עובד:**

בסקירת הקוד נמצאו במסלול התמיכה רכיבים לפנייה, לתשובות ולמעקב אחר מצב הטיפול. לא הורצו בדיקות תהליך מלא או בדיקות הרשאות.

```typescript
// SupportInboxDialog.tsx
מטפל:
- שולח שאלה
- רואה סטטוס (חדש/בטיפול/טופל)
- רואה תשובות מהמנהל
- מונה תשובות חדשות (badge)

מנהל:
- רואה כל הפניות
- יכול לשנות סטטוס
- יכול לענות
- רואה שם + אימייל של השולח
```

בסקירה זו זוהו רכיבים קיימים למסלול התמיכה; קיומם אינו אישור שעברו בדיקות מקצה לקצה.

---

## ✅ **יכולות קיימות שנמצאו בקוד**

### **יכולות שנמצאו במסלול התמיכה**

```
✅ ממשק נקי וברור
✅ badge עם מספר תשובות חדשות
✅ סטטוסים (חדש/בטיפול/טופל)
✅ רכיבי תשובות קיימים
✅ אינדיקציה חזותית (צבע primary)
✅ רענון ידני
✅ loading states
✅ טיפול בשגיאות
```

### **יכולות שנמצאו במסך ניהול הודעות המערכת**

```
✅ ממשק שליחה פשוט
✅ אפשרויות סינון יעד (כל/קליניקה/בי״ס/ארגון)
✅ סימון דחיפות
✅ מעקב קריאה (כמה קראו)
✅ אינדיקציה ויזואלית לדחוף
✅ audit log
```

---

## 🚀 **אפשרויות מימוש — טרם יושמו**

### **חלק 1: תצוגת הודעות למטפל** (קריטי! ⭐⭐⭐)

**קובץ חדש: `TherapistNotifications.tsx`**

```typescript
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";
import { useEffect, useState } from "react";
import { Bell, AlertTriangle } from "lucide-react";

interface SystemMessage {
  id: string;
  title: string;
  content: string;
  is_urgent: boolean;
  created_at: string;
  is_read: boolean;
  admin_name?: string;
}

export function TherapistNotifications() {
  const { user, profile } = useAuth();
  const [messages, setMessages] = useState<SystemMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user || profile?.is_admin) return;
    
    loadMessages();
  }, [user, profile]);

  const loadMessages = async () => {
    setLoading(true);
    try {
      // טען הודעות שמיועדות למטפל
      const { data: allMessages, error: messagesError } = await supabase
        .from("system_messages")
        .select("*")
        .or(`target_type.eq.all,and(target_type.eq.organization_id,target_id.eq.${profile?.organization_id})`)
        .order("created_at", { ascending: false })
        .limit(50);

      if (messagesError) throw messagesError;

      // בדוק אילו הודעות נקראו
      const messageIds = allMessages.map(m => m.id);
      const { data: reads } = await supabase
        .from("message_reads")
        .select("message_id")
        .eq("user_id", user!.id)
        .in("message_id", messageIds);

      const readIds = new Set(reads?.map(r => r.message_id) || []);
      
      const enriched = allMessages.map(m => ({
        ...m,
        is_read: readIds.has(m.id)
      }));

      setMessages(enriched);
      setUnreadCount(enriched.filter(m => !m.is_read).length);
    } catch (error) {
      console.error("Error loading messages:", error);
    } finally {
      setLoading(false);
    }
  };

  const markAsRead = async (messageId: string) => {
    await supabase
      .from("message_reads")
      .insert({
        message_id: messageId,
        user_id: user!.id
      })
      .onConflict("message_id,user_id")
      .ignore();
    
    loadMessages();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold">
          הודעות מהמערכת
          {unreadCount > 0 && (
            <span className="mr-2 inline-flex items-center justify-center w-6 h-6 text-xs font-bold text-white bg-red-500 rounded-full">
              {unreadCount}
            </span>
          )}
        </h2>
        <Button variant="outline" onClick={loadMessages}>
          רענון
        </Button>
      </div>

      {loading ? (
        <div className="text-center py-8">
          <Loader2 className="w-6 h-6 animate-spin mx-auto" />
        </div>
      ) : messages.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12 text-slate-400">
            אין הודעות חדשות
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {messages.map((message) => (
            <Card
              key={message.id}
              className={`
                ${!message.is_read ? "border-primary bg-primary/5" : ""}
                ${message.is_urgent ? "border-red-500 bg-red-50" : ""}
              `}
              onClick={() => markAsRead(message.id)}
            >
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  {message.is_urgent && (
                    <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-1" />
                  )}
                  {!message.is_read && (
                    <div className="w-2 h-2 bg-primary rounded-full shrink-0 mt-2" />
                  )}
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-slate-900">
                      {message.title}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {new Date(message.created_at).toLocaleString("he-IL")}
                    </p>
                    <p className="text-sm text-slate-700 mt-3 whitespace-pre-wrap">
                      {message.content}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
```

---

### **חלק 2: פעמון התראות בניווט** (קריטי! ⭐⭐⭐)

**קובץ חדש: `NotificationBell.tsx`**

```typescript
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";

interface NotificationBellProps {
  unreadCount: number;
}

export function NotificationBell({ unreadCount }: NotificationBellProps) {
  const navigate = useNavigate();

  return (
    <Button
      variant="ghost"
      size="icon"
      className="relative"
      onClick={() => navigate("/notifications")}
      aria-label={`הודעות - ${unreadCount} חדשות`}
    >
      <Bell className="w-5 h-5" />
      {unreadCount > 0 && (
        <>
          {/* Badge אדום */}
          <span className="absolute -top-1 -right-1 flex items-center justify-center w-5 h-5 text-xs font-bold text-white bg-red-500 rounded-full">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
          
          {/* אנימציה של פעמון */}
          <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 rounded-full animate-ping opacity-75" />
        </>
      )}
    </Button>
  );
}
```

**שילוב בניווט:**
```typescript
// AppLayout.tsx או NavBar.tsx
import { NotificationBell } from "@/components/NotificationBell";
import { useUnreadSystemMessages } from "@/hooks/use-unread-system-messages";

function NavBar() {
  const { unreadCount } = useUnreadSystemMessages();
  
  return (
    <nav>
      {/* ... תפריטים אחרים */}
      {!profile?.is_admin && (
        <NotificationBell unreadCount={unreadCount} />
      )}
    </nav>
  );
}
```

---

### **חלק 3: Hook לטעינת הודעות** (קריטי! ⭐⭐⭐)

**קובץ חדש: `use-therapist-system-messages.ts`**

```typescript
import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/AuthProvider";

interface SystemMessage {
  id: string;
  title: string;
  content: string;
  is_urgent: boolean;
  created_at: string;
  is_read: boolean;
  admin_name?: string;
}

export function useTherapistSystemMessages() {
  const { user, profile } = useAuth();
  const [messages, setMessages] = useState<SystemMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMessages = useCallback(async () => {
    if (!user || profile?.is_admin) return;
    
    setLoading(true);
    setError(null);
    
    try {
      // 1. טען הודעות מתאימות
      let query = supabase
        .from("system_messages")
        .select("*")
        .order("created_at", { ascending: false });

      // פילטור לפי target_type
      if (profile?.organization_id) {
        query = query.or(
          `target_type.eq.all,` +
          `and(target_type.eq.organization_id,target_id.eq.${profile.organization_id}),` +
          `target_type.eq.clinic,` +
          `target_type.eq.school`
        );
      } else {
        query = query.eq("target_type", "all");
      }

      const { data: messagesData, error: messagesError } = await query;
      if (messagesError) throw messagesError;

      // 2. טען קריאות
      const messageIds = messagesData.map(m => m.id);
      const { data: readsData } = await supabase
        .from("message_reads")
        .select("message_id")
        .eq("user_id", user.id)
        .in("message_id", messageIds);

      const readIds = new Set(readsData?.map(r => r.message_id) || []);

      // 3. שלב
      const enriched = messagesData.map(m => ({
        ...m,
        is_read: readIds.has(m.id)
      }));

      setMessages(enriched);
      setUnreadCount(enriched.filter(m => !m.is_read).length);
    } catch (err) {
      setError(err instanceof Error ? err.message : "שגיאה בטעינת הודעות");
    } finally {
      setLoading(false);
    }
  }, [user, profile]);

  useEffect(() => {
    fetchMessages();
    
    // Real-time subscription
    const channel = supabase
      .channel("system_messages")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "system_messages"
        },
        () => {
          fetchMessages();
        }
      )
      .subscribe();

    return () => {
      channel.unsubscribe();
    };
  }, [fetchMessages]);

  const markAsRead = useCallback(async (messageId: string) => {
    if (!user) return;
    
    await supabase
      .from("message_reads")
      .upsert({
        message_id: messageId,
        user_id: user.id,
        read_at: new Date().toISOString()
      });
    
    await fetchMessages();
  }, [user, fetchMessages]);

  const markAllAsRead = useCallback(async () => {
    if (!user) return;
    
    const unreadMessages = messages.filter(m => !m.is_read);
    
    await supabase
      .from("message_reads")
      .upsert(
        unreadMessages.map(m => ({
          message_id: m.id,
          user_id: user.id,
          read_at: new Date().toISOString()
        }))
      );
    
    await fetchMessages();
  }, [user, messages, fetchMessages]);

  return {
    messages,
    unreadCount,
    loading,
    error,
    refetch: fetchMessages,
    markAsRead,
    markAllAsRead
  };
}
```

---

### **חלק 4: שדרוג סינון במנהל** (חשוב! ⭐⭐)

**שדרוג `SendMessageDialog.tsx`:**

```typescript
// הוסף אפשרויות סינון חדשות:

<Select value={targetType} onValueChange={setTargetType}>
  <SelectContent>
    <SelectItem value="all">כל המטפלים</SelectItem>
    <SelectItem value="clinic">כל הקליניקות</SelectItem>
    <SelectItem value="school">כל בתי הספר</SelectItem>
    <SelectItem value="organization_id">ארגון ספציפי</SelectItem>
    
    {/* חדש! */}
    <SelectItem value="profession">מקצוע ספציפי</SelectItem>
    <SelectItem value="subscription">סוג מנוי</SelectItem>
    <SelectItem value="inactive">לא פעילים (30 יום)</SelectItem>
    <SelectItem value="free_users">משתמשים חינמיים</SelectItem>
  </SelectContent>
</Select>

{/* תפריטים נוספים לפי הבחירה */}
{targetType === "profession" && (
  <Select value={targetProfession} onValueChange={setTargetProfession}>
    <SelectContent>
      <SelectItem value="occupational_therapist">ריפוי בעיסוק</SelectItem>
      <SelectItem value="speech_therapist">קלינאות תקשורת</SelectItem>
      <SelectItem value="psychologist">פסיכולוג</SelectItem>
      {/* ... */}
    </SelectContent>
  </Select>
)}
```

---

### **חלק 5: התראות Push** (רצוי ⭐)

**קובץ חדש: `notification-service.ts`**

```typescript
// Service Worker לפוש נוטיפיקיישן
export async function requestNotificationPermission() {
  if (!("Notification" in window)) {
    return false;
  }

  const permission = await Notification.requestPermission();
  return permission === "granted";
}

export async function showNotification(title: string, options: {
  body: string;
  icon?: string;
  badge?: string;
  tag?: string;
  data?: any;
}) {
  if (Notification.permission !== "granted") {
    return;
  }

  const registration = await navigator.serviceWorker.ready;
  await registration.showNotification(title, {
    ...options,
    icon: options.icon || "/logo.png",
    badge: options.badge || "/badge.png",
  });
}

// טריגר כשמגיעה הודעה חדשה
export function notifyNewSystemMessage(message: {
  title: string;
  content: string;
  is_urgent: boolean;
}) {
  showNotification(
    message.is_urgent ? `🚨 דחוף: ${message.title}` : message.title,
    {
      body: message.content.slice(0, 120),
      tag: "system-message",
      data: { messageId: message.id }
    }
  );
}
```

---

## 📋 **תכנית מוצעת ליישום — לא בוצעה**

הסעיפים להלן הם הצעות בלבד. סימון הריבוע מציין משימה מוצעת, לא עבודה שהושלמה.

### **שלב 1: קריטי (1-2 ימים)** 🚨

1. [ ] **יצירת דף הודעות למטפל**
   - `TherapistNotifications.tsx`
   - Route: `/notifications`
   - זמן: 3 שעות

2. [ ] **Hook לטעינת הודעות**
   - `use-therapist-system-messages.ts`
   - כולל real-time
   - זמן: 2 שעות

3. [ ] **פעמון בניווט**
   - `NotificationBell.tsx`
   - Badge עם מספר
   - זמן: 1 שעה

4. [ ] **תיקון פילטור מנהל**
   - הוסף profession, subscription, activity
   - זמן: 2 שעות

**סה"כ שלב 1:** 8 שעות (1 יום עבודה)

---

### **שלב 2: חשוב (2-3 ימים)** ⭐

5. [ ] **מערכת תגובות להודעות מערכת**
   - טבלה: `system_message_replies`
   - UI למטפל
   - UI למנהל
   - זמן: 1 יום

6. [ ] **התראות בדפדפן**
   - Service Worker
   - Push notifications
   - זמן: 4 שעות

7. [ ] **שדרוג ממשק מנהל**
   - צפייה בתגובות
   - סינון מתקדם
   - סטטיסטיקות
   - זמן: 4 שעות

**סה"כ שלב 2:** 2 ימים

---

### **שלב 3: רצוי (1 שבוע)** 💡

8. [ ] **סגמנטציה מתקדמת**
   - מיקום
   - פעילות
   - מנוי
   - זמן: 2 ימים

9. [ ] **אנליטיקס**
   - כמה קראו
   - מי קרא
   - זמן ממוצע לקריאה
   - זמן: 1 יום

10. [ ] **שליחה מתוזמנת**
    - תזמון הודעות
    - הודעות חוזרות
    - זמן: 2 ימים

**סה"כ שלב 3:** 5 ימים

---

## 🎯 **הערכת מצב איכותנית**

ההערכות בסעיף זה הן התרשמות ראשונית מקריאת הקוד, לא ציון שנמדד בבדיקות שימושיות או בבדיקת ייצור.

### **מצב שנמצא בסקירת הקוד**

- **תמיכה (מטפל → מנהל):** נמצאו מסך פנייה, תשובות, מצבי טיפול וחיווי תשובות.
- **הודעות מערכת (מנהל → מטפל):** נמצאו יצירה וניהול מצד מנהל, אך לא נמצא מסך תצוגה למטפלים או חיווי ייעודי.
- אלה ממצאי קריאת קוד בלבד; לא בוצעה בדיקת דפדפן או בדיקת הרשאות בייצור.

---

### **תוצאה צפויה אם שלב 1 ייושם וייבדק:**

**מה ישתפר:**
```
- הצגת הודעות מתאימות למטפל.
- פעמון וחיווי הודעות שלא נקראו.
- סימון קריאה ועדכון בזמן אמת, בכפוף להרשאות.
- סינון בסיסי בהתאם לקהל היעד.
```

---

### **תוצאה אפשרית לאחר מימוש שלבים 1–3 ובדיקתם:**

**מה ישתפר:**
```
- יכולות של שלב 1, אם יאושרו וייבדקו.
- התראות, תגובות, סינון מתקדם, מדדים ותזמון, רק לאחר תכנון ואימות אבטחה.
```

---

## 💡 **המלצות נוספות**

### **1. הודעות קבועות (Pinned Messages)**

```typescript
// הודעה שתמיד תהיה בראש
is_pinned: boolean;
pinned_until?: timestamp;

// למשל:
"המערכת תהיה במצב תחזוקה ב-25/11"
- pinned: true
- pinned_until: "2026-11-25"
```

---

### **2. קטגוריות הודעות**

```typescript
message_category: "maintenance" | "feature" | "bug" | "announcement"

// צבעים שונים
maintenance: כתום
feature: כחול
bug: אדום
announcement: ירוק
```

---

### **3. תבניות הודעות**

```typescript
// מנהל יכול לשמור תבניות
message_templates: [
  {
    name: "הודעת תחזוקה",
    title: "תחזוקה מתוכננת",
    content: "המערכת תהיה במצב תחזוקה ב-{{date}} בין השעות {{start}}-{{end}}..."
  }
]
```

---

### **4. שליחה מותנית**

```typescript
// שלח רק למי שעומד בתנאי
conditions: {
  last_login_before: "2026-11-01",
  child_count_less_than: 3,
  subscription_tier: "free"
}

// דוגמה:
"שלח הצעת שדרוג רק למי שלא התחבר בשבוע האחרון ויש לו פחות מ-3 ילדים"
```

---

### **5. א/ב טסטינג**

```typescript
// שלח 2 וריאציות ובדוק מה עובד יותר טוב
ab_test: {
  variant_a: { title: "...", content: "..." },
  variant_b: { title: "...", content: "..." },
  test_percentage: 20
}
```

---

## 🔧 **בדיקות נדרשות לפני תכנון מיגרציה עתידית**

**אין להריץ SQL מתוך המסמך הזה.** הדוגמה הקודמת הוסרה משום שלא כללה הגנות והרשאות מספקות, ולא נבדקה מול הסכימה בפועל.

לפני כל מימוש עתידי יש:
- לאמת את הטבלאות והעמודות הקיימות מול סכימת סביבת הבדיקה.
- לתכנן מיגרציה חוזרת-בטוחה, כולל `CREATE INDEX IF NOT EXISTS` ואילוצים מתאימים.
- להפעיל RLS ולהגדיר מדיניות מפורשת למנהל, לנמען ולהקשר הארגוני; אין להסתמך על סינון בצד הדפדפן.
- לבדוק הרשאות `GRANT`, מחיקה, כפילויות וגישה בין ארגונים.
- להריץ בדיקות מיגרציה ואינטגרציה בסביבת בדיקה מבודדת לפני בקשת אישור לפריסה.

---

## **סיכום הממצאים וההצעות**

### **הפער המרכזי שנמצא בסקירה:**
```
לא נמצא מסך למטפלים להצגת הודעות המערכת שנוצרות במסך המנהל.
```

### **אפשרויות להמשך, בכפוף לאישור:**
```
1. דף הודעות למטפל (TherapistNotifications)
2. פעמון עם badge (NotificationBell)
3. Hook לטעינה (useTherapistSystemMessages)
4. שדרוג סינון מנהל
```

### **אומדן ראשוני בלבד:**
```
שלב 1 (קריטי): 1 יום
שלב 2 (חשוב): 2 ימים
שלב 3 (רצוי): 5 ימים

הסכומים הם הערכות גסות בלבד, לא התחייבות ללוח זמנים.
```

---

## 🎉 **סיכום**

**מערכת התמיכה (מטפל → מנהל):** נמצאו ממשק פנייה, תשובות וסטטוסים; ההערכה חיובית אך לא נמדדה בבדיקת שימושיות.

**מערכת ההודעות (מנהל → מטפל):** לא נמצא מסך תצוגה למטפלים בסקירת הקוד. מומלץ לאמת את הפער מול דרישות המוצר לפני תכנון מימוש.

**הצעות המימוש במסמך אינן מיושמות ואינן מהוות התחייבות לתוצאה או ללוח זמנים.**

---

**הערכות הזמנים במסמך הן אומדנים ראשוניים בלבד, לפני תכנון, בדיקות אבטחה ואישור.**
