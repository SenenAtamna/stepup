import { supabase } from "@/integrations/supabase/client";
import { isConnectionError, DB_WAKING_UP_MSG } from "@/utils/db-error";

const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as
  | string
  | undefined;

export type ApiClientError = Error & {
  status?: number;
  code?: string;
  retryAfterSeconds?: number;
};

function createApiClientError(
  message: string,
  metadata: {
    status?: number;
    code?: string;
    retryAfterSeconds?: number;
  } = {},
): ApiClientError {
  const error = new Error(message) as ApiClientError;
  Object.assign(error, metadata);
  return error;
}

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
 *
 * Connection failures (DB paused, network down) are mapped to a consistent
 * Hebrew "service is waking up" error so every call-site shows the same message.
 */
export async function invokeApi(
  route: string,
  body: Record<string, unknown>,
  options: {
    allowAnon?: boolean;
    method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
    cache?: RequestCache;
    query?: Record<string, string | undefined>;
    organizationId?: string;
  } = {},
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

    const method = options.method ?? "POST";
    const query = new URLSearchParams(
      Object.entries(options.query ?? {}).filter((entry): entry is [string, string] => Boolean(entry[1])),
    ).toString();
    const response = await fetch(
      `${import.meta.env.BASE_URL}api/${route}${query ? `?${query}` : ""}`,
      {
      method,
      ...(options.cache ? { cache: options.cache } : {}),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(options.organizationId ? { "x-organization-id": options.organizationId } : {}),
      },
      ...(method === "GET" ? {} : { body: JSON.stringify(body) }),
      },
    );

    let json: any = null;
    try {
      json = await response.json();
    } catch {
      // non-JSON response (e.g. proxy error page)
    }

    if (!response.ok) {
      // 503 means the API server detected a DB / Supabase connection failure.
      if (response.status === 503) {
        return {
          data: null,
          error: createApiClientError(json?.error || DB_WAKING_UP_MSG, {
            status: response.status,
            code: json?.code,
            retryAfterSeconds: json?.retryAfterSeconds,
          }),
        };
      }
      return {
        data: null,
        error: createApiClientError(
          json?.error || `HTTP ${response.status}`,
          {
            status: response.status,
            code: json?.code,
            retryAfterSeconds: json?.retryAfterSeconds,
          },
        ),
      };
    }

    return { data: json, error: null };
  } catch (err: any) {
    // Network-level failures (fetch throws) — treat as service unavailable.
    if (isConnectionError(err)) {
      return { data: null, error: createApiClientError(DB_WAKING_UP_MSG) };
    }
    return { data: null, error: err };
  }
}

/**
 * Downloads an authenticated binary from the StepUp API. The URL is always
 * resolved through the configured Vite base URL; no API host is embedded in
 * the client bundle.
 */
export async function downloadApiBlob(
  route: string,
  options: {
    method?: "GET";
    query?: Record<string, string | undefined>;
    organizationId?: string;
  } = {},
): Promise<{ blob: Blob | null; fileName?: string; error: ApiClientError | Error | null }> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      return { blob: null, error: new Error("חיבור פג תוקף, אנא התחבר מחדש") };
    }

    const query = new URLSearchParams(
      Object.entries(options.query ?? {}).filter(
        (entry): entry is [string, string] => Boolean(entry[1]),
      ),
    ).toString();
    const response = await fetch(
      `${import.meta.env.BASE_URL}api/${route}${query ? `?${query}` : ""}`,
      {
        method: options.method ?? "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          ...(options.organizationId
            ? { "x-organization-id": options.organizationId }
            : {}),
        },
      },
    );

    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        const json = await response.json();
        message = json?.error || message;
      } catch {
        // Keep the status message for a non-JSON proxy response.
      }
      return { blob: null, error: createApiClientError(message, { status: response.status }) };
    }

    const contentDisposition = response.headers.get("content-disposition") || "";
    const fileName = contentDisposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i)?.[1];
    return {
      blob: await response.blob(),
      fileName: fileName ? decodeURIComponent(fileName.replace(/"/g, "")) : undefined,
      error: null,
    };
  } catch (err: any) {
    return {
      blob: null,
      error: isConnectionError(err) ? createApiClientError(DB_WAKING_UP_MSG) : err,
    };
  }
}
