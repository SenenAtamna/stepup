import { Child } from "@/lib/models";

/**
 * מזהה ייחודי להחלפת השם בתהליך העיבוד
 */
export const NAME_TOKEN = "[PATIENT_NAME]";
export const ID_TOKEN = "[PATIENT_ID]";

/**
 * מחליף פרטים מזהים בטוקנים ייחודיים כדי לשמור על פרטיות מול המערכת החכמה
 */
export const anonymizeChildData = (child: Child, data: any) => {
  // יצירת עותק עמוק של הנתונים
  const anonymized = JSON.parse(JSON.stringify(data));
  
  // החלפת השם בנתונים המובנים
  if (anonymized.childName) {
    anonymized.childName = NAME_TOKEN;
  }

  // יצירת רגקסים לזיהוי השם ומספר הזהות (אם קיים)
  const nameRegex = new RegExp(child.name, 'gi');
  
  const processObject = (obj: any) => {
    for (const key in obj) {
      if (typeof obj[key] === 'string') {
        // החלפת השם
        let processed = obj[key].replace(nameRegex, NAME_TOKEN);
        
        // זיהוי והחלפת מספרי זהות פוטנציאליים (9 ספרות)
        processed = processed.replace(/\b\d{9}\b/g, ID_TOKEN);
        
        obj[key] = processed;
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