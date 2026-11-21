// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ClinicalWorkDisclaimer } from "@/components/ClinicalWorkDisclaimer";
import { StudentDataPrivacyNotice } from "@/components/StudentDataPrivacyNotice";

afterEach(cleanup);

describe("legal and privacy notices", () => {
  it("shows the exact student-identification minimization guidance in RTL", () => {
    render(<StudentDataPrivacyNotice />);
    const notice = screen.getByTestId("student-data-privacy-notice");
    expect(notice.getAttribute("dir")).toBe("rtl");
    expect(notice.textContent).toBe(
      "לשמירה על פרטיות התלמיד בהתאם לחוק הגנת הפרטיות, מומלץ להזין ראשי תיבות או קוד מזהה בלבד (ללא שם מלא או מספר תעודת זהות).",
    );
  });

  it("shows the exact AI transparency and professional responsibility statement in RTL", () => {
    render(<ClinicalWorkDisclaimer />);
    const notice = screen.getByTestId("ai-transparency-disclaimer");
    expect(notice.getAttribute("dir")).toBe("rtl");
    expect(notice.textContent).toBe(
      "התוכן המופק באמצעות כלי ה-AI של STEPUP נועד לשמש ככלי עזר מקצועי בלבד ואינו מחליף שיקול דעת פדגוגי או טיפולי של איש המקצוע. האחריות לבדיקת התוכן ואישורו הסופי חלה על המשתמש. הנתונים מעובדים לצורך הפקת המסמך בלבד ואינם משמשים לאימון מודלי בינה מלאכותית ציבוריים.",
    );
  });
});
