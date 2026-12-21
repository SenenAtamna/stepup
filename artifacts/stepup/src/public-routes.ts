import { signupPlanDescription } from "@/components/public/SignupPlanCopy";

// This list drives both browser metadata and build-time public HTML.
export const publicRoutes = [
  {
    path: "/",
    title: "StepUp - תל״א משותפת, תח״י ותוכניות תחומיות",
    description: "תכנון חינוכי־טיפולי לצוותים: תל״א אקולוגית משותפת, תח״י ותוכנית תחומית עצמאית, עם יעדים, תיעוד מפגשים ומסמכי Word בעברית.",
  },
  {
    path: "/join",
    title: "הצטרפות ל-StepUp | חשבון חינמי לצוות פרא-רפואי",
    description: signupPlanDescription,
  },
  {
    path: "/install",
    title: "התקנת StepUp במסך הבית",
    description: "מדריך להתקנת StepUp במסך הבית באייפון וב-Android, עם קישור ישיר לפתיחת המדריך.",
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
