export type QaAgentEnvironment = {
  SUPABASE_TEST_URL?: string;
  SUPABASE_TEST_ANON_KEY?: string;
  SUPABASE_TEST_SERVICE_ROLE_KEY?: string;
  SUPABASE_TEST_PROJECT_REF?: string;
  SUPABASE_PRODUCTION_URL?: string;
  VITE_SUPABASE_URL?: string;
};

function projectRefFromUrl(value: string, label: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label} חייב להיות URL תקין של פרויקט Supabase`);
  }

  const match = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
  if (!match) {
    throw new Error(`${label} חייב לזהות פרויקט Supabase מבודד`);
  }
  return match[1];
}

export function assertIsolatedQaEnvironment(
  environment: QaAgentEnvironment = process.env,
): { projectRef: string; url: string; anonKey: string; serviceRoleKey: string } {
  const url = environment.SUPABASE_TEST_URL?.trim();
  const anonKey = environment.SUPABASE_TEST_ANON_KEY?.trim();
  const serviceRoleKey = environment.SUPABASE_TEST_SERVICE_ROLE_KEY?.trim();
  const designatedRef = environment.SUPABASE_TEST_PROJECT_REF?.trim();

  const missing = [
    ["SUPABASE_TEST_URL", url],
    ["SUPABASE_TEST_ANON_KEY", anonKey],
    ["SUPABASE_TEST_SERVICE_ROLE_KEY", serviceRoleKey],
    ["SUPABASE_TEST_PROJECT_REF", designatedRef],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length) {
    throw new Error(`חסרים משתני בידוד לסוכן ה-QA: ${missing.join(", ")}`);
  }

  const productionUrl = [
    environment.SUPABASE_PRODUCTION_URL,
    environment.VITE_SUPABASE_URL,
  ]
    .map((value) => value?.trim())
    .find((value) => Boolean(value));
  if (!productionUrl) {
    throw new Error("נדרש URL של פרויקט הייצור כדי לאמת בידוד לפני הרצת QA");
  }

  const testRef = projectRefFromUrl(url!, "SUPABASE_TEST_URL");
  const productionRef = projectRefFromUrl(productionUrl, "כתובת פרויקט הייצור");
  if (testRef !== designatedRef) {
    throw new Error("SUPABASE_TEST_URL אינו תואם ל-SUPABASE_TEST_PROJECT_REF");
  }
  if (testRef === productionRef) {
    throw new Error("נחסמה הרצת QA: פרויקט הבדיקה זהה לפרויקט הייצור");
  }

  return { projectRef: testRef, url: url!, anonKey: anonKey!, serviceRoleKey: serviceRoleKey! };
}
