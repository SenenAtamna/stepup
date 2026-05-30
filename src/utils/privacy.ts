import { Child } from "@/lib/models";

/**
 * מזהה ייחודי להחלפת השם בתהליך העיבוד
 */
export const NAME_TOKEN = "[PATIENT_NAME]";

/**
 * מחליף את השם האמיתי בטוקן ייחודי כדי לשמור על פרטיות מול המערכת החכמה
 */
export const anonymizeChildData = (child: Child, data: any) => {
  // יצירת עותק עמוק של הנתונים
  const anonymized = JSON.parse(JSON.stringify(data));
  
  // החלפת השם בנתונים המובנים
  if (anonymized.childName) {
    anonymized.childName = NAME_TOKEN;
  }

  // החלפת מופעים של השם בטקסט חופשי (אם קיימים)
  const nameRegex = new RegExp(child.name, 'g');
  
  const processObject = (obj: any) => {
    for (const key in obj) {
      if (typeof obj[key] === 'string') {
        obj[key] = obj[key].replace(nameRegex, NAME_TOKEN);
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        processObject(obj[key]);
      }
    }
  };

  processObject(anonymized);
  
  return anonymized;
};

/**
 * מחזיר את השם האמיתי לתוך הטקסט שהתקבל מהמערכת
 */
export const restoreRealName = (htmlContent: string, realName: string) => {
  if (!htmlContent) return htmlContent;
  // החלפת הטוקן בשם האמיתי
  return htmlContent.split(NAME_TOKEN).join(realName);
};