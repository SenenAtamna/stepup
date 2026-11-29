import { supabase } from "@/lib/supabase";
import { startAIGenerationJob } from "@/lib/smartContent";
import { buildExportFilename } from "@/lib/export-filename";
import type {
  SessionPreparationTemplateFallbackInput,
  SessionPreparationTemplateFallbackResponse,
} from "@workspace/api-client-react";
import type { VisualWorksheetData } from "@/lib/visual-worksheets";

export interface SessionPreparation {
  id: string;
  therapist_id: string;
  child_id: string;
  session_id?: string | null;
  session_date: string;
  status: "generating" | "ready" | "failed" | "stale" | string;
  therapist_instruction: string;
  therapist_plan: {
    focus?: string;
    session_structure?: { duration?: string; activity: string; purpose?: string }[];
    therapist_notes?: string;
  };
  activities: {
    name: string;
    rationale?: string;
    goal?: string;
    knowledge_domain_id?: string;
    evidence?: string[];
    steps?: string[];
    materials?: string[];
    age_adaptation?: string;
    environmental_adaptations?: string[];
    scaffolding?: { if_too_hard?: string; if_too_easy?: string };
    goal_links?: string[];
  }[];
  materials: string[];
  goal_links: { id?: string; description: string }[];
  worksheet: {
    title?: string;
    child_message?: string;
    instructions?: string;
    prompts?: string[];
    visual?: VisualWorksheetData | null;
  };
  generation_metadata?: SessionPreparationGenerationMetadata;
  created_at: string;
  updated_at: string;
}

export interface SessionPreparationGenerationMetadata extends Record<string, unknown> {
  source?: "ai" | "stepup_template" | string;
  fallback_source?: string;
  automatic?: boolean;
  instructions_only?: boolean;
}

export function sessionPreparationSourceLabel(
  preparation: Pick<SessionPreparation, "generation_metadata">,
) {
  const metadata = preparation.generation_metadata;
  return metadata?.source === "stepup_template" ||
    metadata?.fallback_source === "stepup_visual_worksheet_library"
    ? "תבנית StepUp"
    : "נוצרה ב-AI";
}

async function getAccessToken() {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

async function request(url: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("חיבור פג תוקף, אנא התחבר מחדש");
  const response = await fetch(`${import.meta.env.BASE_URL}api${url}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init.headers,
      Authorization: `Bearer ${token}`,
    },
  });
  let json: any = null;
  try {
    json = await response.json();
  } catch {
    // handled by the consistent error below
  }
  if (!response.ok) throw new Error(json?.message || json?.error || "לא ניתן להשלים את הפעולה כרגע");
  return json;
}

export async function listSessionPreparations(childId: string): Promise<SessionPreparation[]> {
  const json = await request(`/session-preparations?childId=${encodeURIComponent(childId)}`);
  return Array.isArray(json?.preparations) ? json.preparations : [];
}

export async function getSessionPreparation(id: string): Promise<SessionPreparation> {
  const json = await request(`/session-preparations/${encodeURIComponent(id)}`);
  return json.preparation;
}

export async function getSessionPreparationWorksheet(id: string): Promise<Pick<SessionPreparation, "id" | "child_id" | "session_date" | "status" | "worksheet" | "created_at" | "updated_at">> {
  const json = await request(`/session-preparations/${encodeURIComponent(id)}/worksheet`);
  return json.preparation;
}

export async function updateSessionPreparation(
  id: string,
  patch: Partial<Pick<SessionPreparation, "therapist_instruction" | "therapist_plan" | "activities" | "materials" | "goal_links" | "worksheet">>,
): Promise<SessionPreparation> {
  const json = await request(`/session-preparations/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  return json.preparation;
}

export async function createSessionPreparationTemplateFallback(
  input: SessionPreparationTemplateFallbackInput,
): Promise<SessionPreparation> {
  const json = await request("/session-preparations/template-fallback", {
    method: "POST",
    body: JSON.stringify(input),
  }) as SessionPreparationTemplateFallbackResponse;
  return json.preparation as unknown as SessionPreparation;
}

async function authenticatedDocxRequest(url: string): Promise<Blob> {
  const token = await getAccessToken();
  if (!token) throw new Error("חיבור פג תוקף, אנא התחבר מחדש");
  const response = await fetch(`${import.meta.env.BASE_URL}api${url}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    let message = "";
    try {
      const json = await response.json();
      message = typeof json?.error === "string" ? json.error : "";
    } catch {
      // Use a clear fallback for non-JSON proxy errors.
    }
    throw new Error(message || "לא ניתן להפיק כרגע את קובץ ההכנה");
  }
  return response.blob();
}

export async function downloadAdaptiveSessionBundle(input: {
  cycleId: string;
  stepId: string;
  organizationId?: string;
}): Promise<{ blob: Blob; worksheetIncluded: boolean }> {
  const token = await getAccessToken();
  if (!token) throw new Error("חיבור פג תוקף, אנא התחבר מחדש");
  const response = await fetch(
    `${import.meta.env.BASE_URL}api/adaptive-session-cycles/${encodeURIComponent(input.cycleId)}/steps/${encodeURIComponent(input.stepId)}/docx`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(input.organizationId ? { "x-organization-id": input.organizationId } : {}),
      },
    },
  );
  if (!response.ok) {
    let message = "";
    try {
      const json = await response.json();
      message = typeof json?.error === "string" ? json.error : "";
    } catch {
      // Use a safe fallback for non-JSON proxy errors.
    }
    throw new Error(message || "לא ניתן להפיק כרגע את קובץ המפגש");
  }
  return {
    blob: await response.blob(),
    worksheetIncluded: response.headers.get("x-stepup-worksheet-included") === "true",
  };
}

export async function downloadSessionPreparationDocx(
  preparationId: string,
  childName?: string | null,
): Promise<void> {
  const blob = await authenticatedDocxRequest(
    `/session-preparations/${encodeURIComponent(preparationId)}/docx`,
  );
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = buildExportFilename("הכנת מפגש", childName, "docx");
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function emailSessionPreparationDocx(preparationId: string): Promise<void> {
  await request(`/session-preparations/${encodeURIComponent(preparationId)}/docx/email`, {
    method: "POST",
    body: "{}",
  });
}

export async function generateSessionPreparation(input: {
  childId: string;
  sessionDate: string;
  profession?: string;
  therapistInstruction?: string;
  targetGoalId?: string;
  noGoalSelected?: boolean;
  quickThemeInterest?: string;
  difficultyScaffoldingLevel?: string;
  automatic?: boolean;
  force?: boolean;
}): Promise<{ data: any; error: any }> {
  const result = await startAIGenerationJob({
    operation: "smart_content",
    childId: input.childId,
    input: {
      type: "session_preparation",
      profession: input.profession,
      sessionDate: input.sessionDate,
      ...(input.therapistInstruction ? { therapistInstruction: input.therapistInstruction } : {}),
      ...(input.targetGoalId ? { targetGoalId: input.targetGoalId } : {}),
      ...(input.quickThemeInterest ? { quickThemeInterest: input.quickThemeInterest } : {}),
      ...(input.difficultyScaffoldingLevel ? { difficultyScaffoldingLevel: input.difficultyScaffoldingLevel } : {}),
      automatic: input.automatic === true,
      force: input.force === true,
    },
  });
  return result.ok
    ? { data: { jobId: result.jobId, accepted: true, reused: result.reused }, error: null }
    : { data: null, error: new Error(result.error || "לא ניתן להתחיל את ההכנה ברקע.") };
}