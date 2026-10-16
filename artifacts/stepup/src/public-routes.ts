import { signupPlanDescription } from "@/components/public/SignupPlanCopy";

// This list drives both browser metadata and build-time public HTML.
export const publicRoutes = [
  {
    path: "/",
    title: "StepUp - פלטפורמה לצוות פרא-רפואי",
    description: "ניהול טיפולים, מעקב התקדמות והפקת תל״א חכמה לצוות פרא-רפואי",
  },
  {
    path: "/join",
    title: "הצטרפות ל-StepUp | חשבון חינמי לצוות פרא-רפואי",
    description: signupPlanDescription,
  },
  {
    path: "/privacy",
    title: "פרטיות ואבטחת מידע | StepUp",
    description: "מידע על פרטיות, אבטחת מידע, זכויות משתמשים ואופן הטיפול במידע במערכת StepUp לצוותים פרא-רפואיים.",
  },
  {
    path: "/pricing",
    title: "מסלולים ומחירים | StepUp",
    description: "מידע על החשבון החינמי של StepUp ועל הרחבה למסלול חודשי או שנתי בתיאום מול מנהל המערכת, ללא חיוב אוטומטי באתר.",
  },
];
