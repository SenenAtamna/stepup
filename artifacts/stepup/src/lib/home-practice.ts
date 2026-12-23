import { supabase } from "@/lib/supabase";
import { reportClientAiRequestTimeout } from "@/lib/ai-timeout-telemetry";

export type HomePracticeExerciseDraft = {
  title: string;
  instructions: string;
};

export type HomePracticeParentExercise = HomePracticeExerciseDraft & {
  position: number;
  isCompleted: boolean;
  completedAt: string | null;
  parentEmoji: string | null;
  parentNote: string | null;
};

export type HomePracticeSummary = {
  completedThisWeek: number;
  feedback: Array<{
    title: string;
    completedAt: string;
    emoji: string | null;
    note: string | null;
  }>;
  activeAssignment: { id: string; expiresAt: string } | null;
};

async function accessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("החיבור פג. יש להתחבר מחדש.");
  return token;
}

async function therapistRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await accessToken();
  const response = await fetch(`${import.meta.env.BASE_URL}api${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init.headers,
      Authorization: `Bearer ${token}`,
    },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error || "לא ניתן להשלים את הפעולה כרגע.");
  return payload as T;
}

export async function getHomePracticeSuggestions(childId: string): Promise<{
  exercises: HomePracticeExerciseDraft[];
}> {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 60_000);
  try {
    return await therapistRequest(`/home-practice/children/${encodeURIComponent(childId)}/suggestions`, {
      method: "POST",
      signal: controller.signal,
      body: JSON.stringify({}),
    });
  } catch (error) {
    if (timedOut) {
      reportClientAiRequestTimeout("/api/home-practice/children/:childId/suggestions");
      throw new Error("בקשת ה-AI ארכה זמן רב מדי. אפשר לנסות שוב.");
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export function createHomePracticeAssignment(input: {
  childId: string;
  sessionId: string;
  exercises: HomePracticeExerciseDraft[];
}): Promise<{ url: string; expiresAt: string }> {
  return therapistRequest(`/home-practice/children/${encodeURIComponent(input.childId)}/assignments`, {
    method: "POST",
    body: JSON.stringify({ sessionId: input.sessionId, exercises: input.exercises }),
  });
}

export function getHomePracticeSummary(childId: string): Promise<HomePracticeSummary> {
  return therapistRequest(`/home-practice/children/${encodeURIComponent(childId)}`);
}

export function revokeHomePracticeAssignment(childId: string, assignmentId: string): Promise<{ revoked: boolean }> {
  return therapistRequest(
    `/home-practice/children/${encodeURIComponent(childId)}/assignments/${encodeURIComponent(assignmentId)}`,
    { method: "DELETE" },
  );
}

async function parentRequest<T>(token: string, suffix = "", init?: RequestInit): Promise<T> {
  const response = await fetch(
    `${import.meta.env.BASE_URL}api/home-practice/${encodeURIComponent(token)}${suffix}`,
    init,
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error || "הקישור אינו זמין. ייתכן שפג תוקפו או שבוטל.");
  return payload as T;
}

export function getParentHomePractice(token: string): Promise<{
  childFirstName: string;
  exercises: HomePracticeParentExercise[];
}> {
  return parentRequest(token);
}

export function completeParentHomePracticeExercise(
  token: string,
  position: number,
  input: { emoji: string | null; note: string },
): Promise<{ exercise: HomePracticeParentExercise }> {
  return parentRequest(token, `/exercises/${position}/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}
