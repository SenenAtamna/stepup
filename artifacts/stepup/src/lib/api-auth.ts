import { setAuthTokenGetter } from "@workspace/api-client-react";

type SessionTokenClient = {
  auth: {
    getSession: () => Promise<{
      data: { session: { access_token: string } | null };
    }>;
  };
};

/**
 * Generated API requests use bearer auth on the web as well as on mobile.
 * Read the current session for each request so token refreshes are respected.
 */
export function configureWebApiAuth(client: SessionTokenClient): void {
  setAuthTokenGetter(async () => {
    const { data: { session } } = await client.auth.getSession();
    return session?.access_token ?? null;
  });
}
