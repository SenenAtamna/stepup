export const AUTISM_DIAGNOSIS_DISPLAY_LABEL = "עם הרצף האוטיסטי";

export type DiagnosisStatus = "confirmed" | "in_evaluation" | "none";
export type AgeBand = "early_childhood" | "school_age" | "adolescent";
export type DiagnosisCluster =
  | "asd_communication"
  | "adhd_executive"
  | "dcd_apraxia"
  | "speech_apraxia_cas"
  | "language_developmental_delay"
  | "sensory_modulation"
  | "cp_neuromotor"
  | "learning_disability"
  | "emotional_behavioral";

export const FUNCTIONAL_DIAGNOSIS_FOCUSES = [
  { label: "תכנון תנועה ומוטוריקה", cluster: "dcd_apraxia" },
  { label: "שפה, דיבור ותת״ח", cluster: "language_developmental_delay" },
  { label: "קשב ותפקוד ניהולי", cluster: "adhd_executive" },
  { label: "ויסות חושי", cluster: "sensory_modulation" },
  { label: "ויסות רגשי והתנהגות", cluster: "emotional_behavioral" },
  { label: "טונוס, סיבולת ובטיחות", cluster: "cp_neuromotor" },
] as const satisfies readonly { label: string; cluster: DiagnosisCluster }[];

export type FunctionalDiagnosisFocus =
  (typeof FUNCTIONAL_DIAGNOSIS_FOCUSES)[number]["label"];

export function resolveAgeBand(
  ageYears: number | null | undefined,
): AgeBand | null {
  if (ageYears == null || !Number.isFinite(ageYears) || ageYears < 0 || ageYears > 18) {
    return null;
  }
  if (ageYears <= 5) return "early_childhood";
  if (ageYears <= 12) return "school_age";
  return "adolescent";
}

export function resolveMatchingAgeBands(
  ageYears: number | null | undefined,
): AgeBand[] {
  if (ageYears === 6) return ["early_childhood", "school_age"];
  const ageBand = resolveAgeBand(ageYears);
  return ageBand ? [ageBand] : [];
}

export const DIAGNOSIS_STATUS_LABELS: Record<DiagnosisStatus, string> = {
  confirmed: "אבחנה רשמית",
  in_evaluation: "בתהליך בירור",
  none: "ללא אבחנה",
};

export const COMMON_DIAGNOSIS_TAGS = [
  "ASD / אוטיזם ותקשורת",
  "ADHD / קשב וריכוז",
  "עיכוב שפתי או התפתחותי",
  "אפרקסיה / דיספרקסיה ו-DCD",
  "אפרקסיה של הדיבור (CAS)",
  "ויסות חושי",
  "לקות למידה",
  "מש״ה",
  "לקות שמיעה / ראייה",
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

function removeFunctionalFocusSuffix(value: string): string {
  return value.replace(/\s*\(מוקדים תפקודיים:\s*[^)]*\)\s*$/u, "").trim();
}

export function parseFunctionalDiagnosisFocuses(value: string): {
  diagnosis: string;
  focuses: FunctionalDiagnosisFocus[];
} {
  const suffix = value.match(/\(מוקדים תפקודיים:\s*([^)]*)\)\s*$/u)?.[1] ?? "";
  return {
    diagnosis: removeFunctionalFocusSuffix(value),
    focuses: FUNCTIONAL_DIAGNOSIS_FOCUSES
      .filter(({ label }) => suffix.includes(label))
      .map(({ label }) => label),
  };
}

export function serializeDiagnosisWithFunctionalFocuses(
  diagnosis: string,
  focuses: readonly FunctionalDiagnosisFocus[],
): string {
  const cleanDiagnosis = removeFunctionalFocusSuffix(diagnosis);
  const selected = FUNCTIONAL_DIAGNOSIS_FOCUSES
    .filter(({ label }) => focuses.includes(label))
    .map(({ label }) => label);
  return selected.length
    ? `${cleanDiagnosis} (מוקדים תפקודיים: ${selected.join(", ")})`
    : cleanDiagnosis;
}

export function normalizeDiagnosisTextForMatching(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\u0591-\u05C7]/gu, "")
    .toLocaleLowerCase("he")
    .replace(/אפרקצי(?:ה|יה)?/gu, "אפרקסיה")
    .replace(/אפרקסיי?ה/gu, "אפרקסיה")
    .replace(/דיספרקצי(?:ה|יה)?/gu, "דיספרקסיה")
    .replace(/דיספרקסיי?ה/gu, "דיספרקסיה")
    .replace(/אפראקסיה/gu, "אפרקסיה")
    .replace(/\s+/gu, " ")
    .trim();
}

function containsSpeechApraxia(text: string): boolean {
  return /(?:\bCAS\b|apraxia of speech|verbal dyspraxia|speech dyspraxia|אפרקסיה\s+(?:של\s+)?הדיבור|דיספרקסיה\s+(?:ורבלית|שפתית)|אפרקסיה\s+ורבלית)/iu.test(text);
}

function containsGenericApraxia(text: string): boolean {
  return /(?:\bapraxia\b|\bdyspraxia\b|אפרקסיה|דיספרקסיה|פרקסיס)/iu.test(text);
}

function isSpeechProfession(profession?: string): boolean {
  return /(?:speech|language|patholog|קלינאות\s+תקשורת|קלינאי(?:ת)?\s+תקשורת)/iu.test(profession ?? "");
}

export function detectDiagnosisClusters(
  rawDiagnosis: unknown,
  status?: DiagnosisStatus,
  profession?: string,
): DiagnosisCluster[] {
  const parsed = parseStructuredDiagnosis(rawDiagnosis, status);
  if (parsed.status === "none" || !parsed.details.trim()) return [];

  const { diagnosis, focuses } = parseFunctionalDiagnosisFocuses(parsed.details);
  const text = normalizeDiagnosisTextForMatching(diagnosis);
  const clusters = new Set<DiagnosisCluster>();
  for (const focus of focuses) {
    const selectedFocus = FUNCTIONAL_DIAGNOSIS_FOCUSES.find(({ label }) => label === focus);
    if (selectedFocus) clusters.add(selectedFocus.cluster);
  }
  const hasConfirmedCommunicationDiagnosis =
    parsed.status === "confirmed" &&
    !/(?:חשד|נשלל|שלילה|ללא|אין|לא\s+אובחן|לא\s+מאובחן|בבירור|בהערכה|ייתכן|יתכן|אפשרות|נשללה)/iu.test(text) &&
    /(?:\bASD\b|autism|אוטיז|אוטיסט|רצף|ספקטרום|תקשור(?:ת|תי|תית|תיים)?|communication)/iu.test(text);
  if (isConfirmedAutismDiagnosis(rawDiagnosis, status) || hasConfirmedCommunicationDiagnosis) {
    clusters.add("asd_communication");
  }
  if (/(?:\bADHD\b|\bADD\b|קשב(?:ת)?|ריכוז|תפקוד\s+ניהולי|executive\s+function|attention)/iu.test(text)) {
    clusters.add("adhd_executive");
  }
  if (/(?:\bDCD\b|developmental coordination disorder|סרבול\s+מוטורי|אפרקסיה\s+מוטורית|דיספרקסיה\s+מוטורית|motor\s+planning|פרקסיס)/iu.test(text)) {
    clusters.add("dcd_apraxia");
  }
  if (containsSpeechApraxia(text)) {
    clusters.add("speech_apraxia_cas");
  }
  if (/(?:\bDLD\b|developmental language delay|עיכוב\s+שפתי|עיכוב\s+התפתחותי|לקות\s+שפה|לקות\s+שמיעה|hearing\s+impairment|אילמות\s+סלקטיבית|selective\s+mutism)/iu.test(text)) {
    clusters.add("language_developmental_delay");
  }
  if (/(?:\bSPD\b|sensory\s+(?:processing|modulation)|ויסות\s+חושי|עיבוד\s+חושי|רגישות\s+חושית|לקות\s+ראייה|לקות\s+ראיה|visual\s+impairment)/iu.test(text)) {
    clusters.add("sensory_modulation");
  }
  if (/(?:\bCP\b|cerebral\s+palsy|שיתוק\s+מוחין|היפוטוניה|טונוס\s+נמוך|נוירולוגי|תסמונת\s+דאון|down\s+syndrome)/iu.test(text)) {
    clusters.add("cp_neuromotor");
  }
  if (/(?:learning\s+disabilit|dyslexia|dysgraphia|dyscalculia|לקות\s+למידה|דיסלקציה|דיסגרפיה|דיסקלקוליה|מש[״״']?ה|מוגבלות\s+שכלית|intellectual\s+disabilit)/iu.test(text)) {
    clusters.add("learning_disability");
  }
  if (/(?:anxiety|חרדה|קושי\s+רגשי|ויסות\s+התנהגותי|התנהגות\s+מאתגרת|\bODD\b|oppositional\s+defiant)/iu.test(text)) {
    clusters.add("emotional_behavioral");
  }

  if (containsGenericApraxia(text) &&
      !containsSpeechApraxia(text) &&
      !/(?:אפרקסיה\s+מוטורית|דיספרקסיה\s+מוטורית|motor\s+apraxia)/iu.test(text)) {
    if (profession == null || !profession.trim()) {
      clusters.add("dcd_apraxia");
      clusters.add("speech_apraxia_cas");
    } else if (isSpeechProfession(profession)) {
      clusters.add("speech_apraxia_cas");
    } else {
      clusters.add("dcd_apraxia");
    }
  }

  return [...clusters];
}

export function hasUnmappedCustomDiagnosis(
  rawDiagnosis: unknown,
  status?: DiagnosisStatus,
  profession?: string,
): boolean {
  const parsed = parseStructuredDiagnosis(rawDiagnosis, status);
  const diagnosis = removeFunctionalFocusSuffix(parsed.details);
  return parsed.status !== "none" &&
    Boolean(diagnosis.trim()) &&
    detectDiagnosisClusters(diagnosis, parsed.status, profession).length === 0;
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