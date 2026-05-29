import { Child } from "@/lib/models";

/**
 * מחליף את השם האמיתי בכינוי גנרי לפי מגדר כדי לשמור על פרטיות מול ה-AI
 */
export const anonymizeChildData = (child: Child, data: any) => {
  const placeholder = child.gender === 'נקבה' ? 'המטופלת' : 'המטופל';
  
  // יצירת עותק עמוק של הנתונים
  const anonymized = JSON.parse(JSON.stringify(data));
  
  // החלפת השם בנתונים
  if (anonymized.childName) {
    anonymized.childName = placeholder;
  }

  // החלפת מופעים של השם בטקסט חופשי (אם קיימים)
  const nameRegex = new RegExp(child.name, 'g');
  
  const processObject = (obj: any) => {
    for (const key in obj) {
      if (typeof obj[key] === 'string') {
        obj[key] = obj[key].replace(nameRegex, placeholder);
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        processObject(obj[key]);
      }
    }
  };

  processObject(anonymized);
  
  return anonymized;
};