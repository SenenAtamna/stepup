import { supabase } from "@/integrations/supabase/client";

const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as
  | string
  | undefined;

/**
 * Generic helper for calling the StepUp API Server, which hosts logic that used
 * to live in Supabase Edge Functions. Mirrors the shape of
 * `supabase.functions.invoke(...)` (returns `{ data, error }`) so existing call
 * sites keep working.
 *
 * The current user's Supabase session token is forwarded as a Bearer token so
 * the server can enforce RLS / identify the caller. When `allowAnon` is set and
 * there is no active session (e.g. public self-signup), the Supabase anon key is
 * sent instead — the server resolves no user from it and applies safe defaults.
 */
export async function invokeApi(
  route: string,
  body: Record<string, unknown>,
  options: { allowAnon?: boolean } = {},
): Promise<{ data: any; error: any }> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    let token = sessionData.session?.access_token;

    if (!token) {
      if (options.allowAnon && SUPABASE_ANON_KEY) {
        token = SUPABASE_ANON_KEY;
      } else {
        return {
          data: null,
          error: new Error("חיבור פג תוקף, אנא התחבר מחדש"),
        };
      }
    }

    const response = await fetch(`${import.meta.env.BASE_URL}api/${route}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });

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
