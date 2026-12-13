const AUTH_HASH_KEYS = [
  "access_token",
  "refresh_token",
  "expires_in",
  "expires_at",
  "token_type",
  "type",
  "error",
  "error_code",
  "error_description",
  "error_reason",
  "error_status",
  "token_hash",
  "verify_token",
];

const AUTH_QUERY_KEYS = [
  "code",
  "token_hash",
  "verify_token",
  "otp_type",
  "error",
  "error_code",
  "error_description",
  "error_reason",
  "error_status",
];

function hasAnyKey(params: URLSearchParams, keys: string[]) {
  return keys.some((key) => params.has(key));
}

export function getAuthCallbackHashParams(hash: string) {
  return new URLSearchParams(hash.replace(/^#/, ""));
}

export function hasAuthCallbackHash(hash: string) {
  return hasAnyKey(getAuthCallbackHashParams(hash), AUTH_HASH_KEYS);
}

/**
 * Removes Supabase callback credentials and one-time error/code parameters
 * from the address bar without reloading the current page.
 *
 * Public callback context such as `type=recovery`, `type=invite`, and
 * `returnTo` is intentionally preserved because Auth.tsx uses it to decide
 * which screen to render and where to redirect after login.
 */
export function sanitizeAuthCallbackUrl(urlString: string) {
  const url = new URL(urlString);
  const hashParams = getAuthCallbackHashParams(url.hash);
  const hasSensitiveHash = hasAnyKey(hashParams, AUTH_HASH_KEYS);
  const hasSensitiveQuery = hasAnyKey(url.searchParams, AUTH_QUERY_KEYS);

  if (!hasSensitiveHash && !hasSensitiveQuery) {
    return url.toString();
  }

  for (const key of AUTH_QUERY_KEYS) {
    url.searchParams.delete(key);
  }
  if (hasSensitiveHash) {
    url.hash = "";
  }

  return url.toString();
}

export function clearAuthCallbackUrl() {
  if (typeof window === "undefined") return;

  const currentUrl = window.location.href;
  const sanitizedUrl = sanitizeAuthCallbackUrl(currentUrl);
  if (sanitizedUrl === currentUrl) return;

  const nextUrl = new URL(sanitizedUrl);
  const relativeUrl = `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;
  window.history.replaceState(null, document.title, relativeUrl);
}