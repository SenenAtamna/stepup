export const AUTISM_DIAGNOSIS_DISPLAY_LABEL = "עם הרצף האוטיסטי";

export type DiagnosisStatus = "confirmed" | "in_evaluation" | "none";

export const DIAGNOSIS_STATUS_LABELS: Record<DiagnosisStatus, string> = {
  confirmed: "אבחנה רשמית",
  in_evaluation: "בתהליך בירור",
  none: "ללא אבחנה",
};

export const COMMON_DIAGNOSIS_TAGS = [
  "ASD / תקשורת",
  "ADHD / קשב וריכוז",
  "עיכוב שפתי או התפתחותי",
  "אפרקסיה",
  "DCD / סרבול מוטורי",
  "ויסות חושי",
  "לקות למידה",
] as const;

const STRUCTURED_DIAGNOSIS_PREFIX =
  /^(אבחנה רשמית|בבירור אבחוני):\s*/;

export function parseStructuredDiagnosis(
  value: unknown,
  statusOverride?: DiagnosisStatus,
): { status: DiagnosisStatus; details: string; isLegacy: boolean } {
  const raw = String(value ?? "").trim();
  const prefix = raw.match(STRUCTURED_DIAGNOSIS_PREFIX);
  if (prefix) {
    return {
      status: statusOverride ?? (prefix[1] === "אבחנה רשמית" ? "confirmed" : "in_evaluation"),
      details: raw.slice(prefix[0].length).trim(),
      isLegacy: false,
    };
  }

  if (statusOverride) {
    return { status: statusOverride, details: raw, isLegacy: false };
  }

  if (/^(ללא אבחנה רשמית|אין אבחנה|ללא אבחנה)$/i.test(raw)) {
    return { status: "none", details: "", isLegacy: true };
  }

  // Legacy free text is retained verbatim but never treated as formal confirmation.
  return {
    status: raw ? "in_evaluation" : "none",
    details: raw,
    isLegacy: Boolean(raw),
  };
}

export function serializeStructuredDiagnosis(
  status: DiagnosisStatus,
  details: string,
): string {
  const cleanedDetails = details.trim();
  if (status === "none") return "ללא אבחנה רשמית";
  return `${status === "confirmed" ? "אבחנה רשמית" : "בבירור אבחוני"}: ${cleanedDetails}`;
}

export function isConfirmedAutismDiagnosis(
  diagnosis: unknown,
  statusOverride?: DiagnosisStatus,
): boolean {
  const parsed = parseStructuredDiagnosis(diagnosis, statusOverride);
  if (parsed.status !== "confirmed" || !parsed.details) return false;
  if (/(?:חשד|נשלל|שלילה|ללא|אין|לא\s+אובחן|לא\s+מאובחן|בבירור|בהערכה|ייתכן|יתכן|אפשרות|נשללה)/i.test(parsed.details)) {
    return false;
  }
  return /(?:\bASD\b|autism(?:\s+spectrum\s+disorder)?|אוטיז|אוטיסט|רצף.{0,12}אוטיסט|ספקטרום.{0,12}אוטיסט)/i.test(parsed.details);
}

export function getDiagnosisRelatedDomainIds(
  diagnosis: unknown,
  statusOverride: DiagnosisStatus | undefined,
  domains: readonly {
    id: string;
    label?: string;
    questions?: readonly { text: string }[];
  }[],
): string[] {
  const parsed = parseStructuredDiagnosis(diagnosis, statusOverride);
  if (parsed.status === "none" || !parsed.details.trim()) return [];

  const diagnosisMappings = [
    {
      diagnosis: /(?:\bASD\b|autism|אוטיז|אוטיסט|רצף.{0,12}אוטיסט|ספקטרום.{0,12}אוטיסט)/i,
      domain: /תקשור|חבר|שפה|הבעה|social|communication|language/i,
    },
    {
      diagnosis: /(?:\bADHD\b|קשב|ריכוז|היפראקטיב|attention|executive)/i,
      domain: /קשב|ריכוז|תכנון|ארגון|ניהול|קוגניט|ויסות|attention|executive|self.?regulation/i,
    },
    {
      diagnosis: /(?:DCD|סרבול מוטורי|אפרקסיה|מוטור)/i,
      domain: /מוטור|תיאום|קואורדינציה|גרפו|ניידות|יציבה|motor|coordination/i,
    },
    {
      diagnosis: /(?:ויסות חושי|עיבוד חושי|sensory)/i,
      domain: /חוש|תחוש|ויסות|sensory/i,
    },
    {
      diagnosis: /(?:עיכוב שפתי|עיכוב התפתחותי|לקות למידה|שפה|דיבור|אפראקסיה|learning)/i,
      domain: /שפה|דיבור|תקשור|הבעה|הבנה|קוגניט|למידה|לימוד|language|communication|learning/i,
    },
  ];

  const matchedMappings = diagnosisMappings.filter((mapping) =>
    mapping.diagnosis.test(parsed.details),
  );
  if (!matchedMappings.length) return [];

  return domains
    .filter((domain) => {
      const domainText = [
        domain.id,
        domain.label || "",
        ...(domain.questions || []).map((question) => question.text),
      ].join(" ");
      return matchedMappings.some((mapping) => mapping.domain.test(domainText));
    })
    .map((domain) => domain.id);
}

function autismTermPattern(): RegExp {
  return /(?:\bASD\b|autism(?:\s+spectrum\s+disorder)?|(?:עם|על)?\s*ה?רצף\s+ה?אוטיסט(?:יות|ים|ית|י)?|ה?ספקטרום\s+ה?אוטיסט(?:יות|ים|ית|י)?|אוטיזם|אוטיסט(?:יות|ים|ית|י)?)/gi;
}

/**
 * Keeps the stored diagnosis untouched while using the requested,
 * respectful wording anywhere the diagnosis is shown to a therapist or in
 * an exported document.
 */
export function normalizeDiagnosisForDisplay(value: unknown): string {
  const diagnosis = String(value ?? "").trim();
  if (!diagnosis) return "";

  return diagnosis
    .replace(autismTermPattern(), AUTISM_DIAGNOSIS_DISPLAY_LABEL)
    .replace(/עם\s+עם הרצף האוטיסטי/g, "עם הרצף האוטיסטי")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Normalize legacy/generated report text without changing its JSON shape. */
export function normalizeAutismWording<T>(value: T): T {
  if (typeof value === "string") {
    return normalizeDiagnosisForDisplay(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeAutismWording(item)) as T;
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        normalizeAutismWording(item),
      ]),
    ) as T;
  }
  return value;
}