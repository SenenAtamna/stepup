import { supabase } from "@/integrations/supabase/client";

/**
 * Calls the StepUp API Server's smart-content endpoint, which ports the logic
 * previously hosted in the Supabase `generate-smart-content` Edge Function.
 *
 * Mirrors the shape of `supabase.functions.invoke(...)` (returns `{ data, error }`)
 * so existing call sites keep working. The current user's Supabase session token
 * is forwarded as a Bearer token so the server can enforce RLS on the user's behalf.
 */
export async function invokeSmartContent(
  body: Record<string, unknown>,
): Promise<{ data: any; error: any }> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      return { data: null, error: new Error("חיבור פג תוקף, אנא התחבר מחדש") };
    }

    const response = await fetch(
      `${import.meta.env.BASE_URL}api/generate-smart-content`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      },
    );

    let json: any = null;
    try {
      json = await response.json();
    } catch {
      // non-JSON response (e.g. proxy error page)
    }

    if (!response.ok) {
      return {
        data: null,
        error: new Error(json?.error || `HTTP ${response.status}`),
      };
    }

    return { data: json, error: null };
  } catch (err: any) {
    return { data: null, error: err };
  }
}
