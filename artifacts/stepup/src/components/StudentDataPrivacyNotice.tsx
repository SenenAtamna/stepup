import React from "react";

const NOTICE =
  "לשמירה על פרטיות התלמיד בהתאם לחוק הגנת הפרטיות, מומלץ להזין ראשי תיבות או קוד מזהה בלבד (ללא שם מלא או מספר תעודת זהות).";

export function StudentDataPrivacyNotice({ className = "" }: { className?: string }) {
  return (
    <aside
      role="note"
      aria-label="הנחיית פרטיות לתלמידים"
      data-testid="student-data-privacy-notice"
      dir="rtl"
      className={`rounded-lg border border-sky-100 bg-sky-50/70 px-3 py-2 text-sm leading-6 text-sky-900 ${className}`}
    >
      {NOTICE}
    </aside>
  );
}

export const STUDENT_DATA_PRIVACY_NOTICE = NOTICE;
