import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";

/**
 * Verifies that a real Supabase recovery action link lands on StepUp's password
 * recovery route and yields a session that can change the disposable user's
 * password. This suite is skipped unless a distinct isolated Supabase project
 * is configured; it never falls back to the application's Supabase project.
 */
const TEST_URL = process.env.SUPABASE_TEST_URL ?? "";
const ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const TEST_PROJECT_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const APPLICATION_URL =
  process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";
// The isolated Supabase test project allows its local app origin by default.
// The production redirect origin is verified by the route unit test; this
// integration check verifies Supabase's generated callback path and session.
const RECOVERY_URL = "http://localhost:3000/auth?type=recovery";
const RUN_TAG = `whatsapp_recovery_${randomUUID()}`;

function projectRefFromUrl(value: string): string | null {
  try {
    return new URL(value).hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i)?.[1] ?? null;
  } catch {
    return null;
  }
}

const testProjectRef = projectRefFromUrl(TEST_URL);
const applicationProjectRef = projectRefFromUrl(APPLICATION_URL);
const hasIsolatedConfiguration = Boolean(
  TEST_URL &&
    ANON_KEY &&
    SERVICE_KEY &&
    TEST_PROJECT_REF &&
    testProjectRef === TEST_PROJECT_REF &&
    applicationProjectRef &&
    applicationProjectRef !== testProjectRef,
);
const describeWithIsolatedProject = hasIsolatedConfiguration ? describe : describe.skip;

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};
const anonHeaders = {
  apikey: ANON_KEY,
  "Content-Type": "application/json",
};

describeWithIsolatedProject("WhatsApp password recovery link (Supabase integration)", () => {
  const email = `${RUN_TAG}@stepupapp.co`;
  const initialPassword = `Initial_${randomUUID()}!`;
  const replacementPassword = `Changed_${randomUUID()}!`;
  let userId: string | undefined;

  afterAll(async () => {
    if (!userId) return;
    const response = await fetch(`${TEST_URL}/auth/v1/admin/users/${userId}`, {
      method: "DELETE",
      headers: serviceHeaders,
    });
    if (!response.ok && response.status !== 404) {
      throw new Error(`Could not remove disposable recovery test user (${response.status})`);
    }
  });

  it("redirects to the recovery screen and consumes the one-time link", async () => {
    // Recheck isolation immediately before the first write. Never create or
    // delete a fixture when the target cannot be proven to be the test project.
    const liveTestRef = projectRefFromUrl(TEST_URL);
    const liveApplicationRef = projectRefFromUrl(APPLICATION_URL);
    if (
      !liveTestRef ||
      liveTestRef !== TEST_PROJECT_REF ||
      !liveApplicationRef ||
      liveTestRef === liveApplicationRef
    ) {
      throw new Error("Refusing recovery integration test without a distinct isolated Supabase project");
    }

    const createdResponse = await fetch(`${TEST_URL}/auth/v1/admin/users`, {
      method: "POST",
      headers: serviceHeaders,
      body: JSON.stringify({
        email,
        password: initialPassword,
        email_confirm: true,
      }),
    });
    if (!createdResponse.ok) {
      throw new Error(`Could not create disposable recovery test user (${createdResponse.status})`);
    }
    const created = (await createdResponse.json()) as { id?: string };
    if (!created.id) {
      throw new Error("Disposable recovery test user was created without an id");
    }
    userId = created.id;

    const generateLinkUrl = new URL(`${TEST_URL}/auth/v1/admin/generate_link`);
    generateLinkUrl.searchParams.set("redirect_to", RECOVERY_URL);
    const generatedResponse = await fetch(generateLinkUrl, {
      method: "POST",
      headers: serviceHeaders,
      body: JSON.stringify({ type: "recovery", email }),
    });
    if (!generatedResponse.ok) {
      throw new Error(`Could not generate isolated recovery action link (${generatedResponse.status})`);
    }
    const generated = (await generatedResponse.json()) as {
      action_link?: string;
    };
    if (!generated.action_link) {
      throw new Error("Supabase did not return a recovery action link");
    }

    const actionLink = new URL(generated.action_link);
    // Do not follow a link that would send this test to any other auth project.
    expect(actionLink.origin).toBe(new URL(TEST_URL).origin);
    expect(actionLink.pathname).toBe("/auth/v1/verify");
    expect(actionLink.searchParams.get("redirect_to")).toBe(RECOVERY_URL);

    // Consume the one-time action link once, as a browser opening it would.
    const actionResponse = await fetch(actionLink, { redirect: "manual" });
    expect(actionResponse.status).toBeGreaterThanOrEqual(300);
    expect(actionResponse.status).toBeLessThan(400);
    const location = actionResponse.headers.get("location");
    expect(location).toBeTruthy();
    if (!location) throw new Error("Supabase recovery link did not redirect to the app");

    const recoveryDestination = new URL(location, actionLink);
    expect(recoveryDestination.origin).toBe(new URL(RECOVERY_URL).origin);
    expect(recoveryDestination.pathname).toBe("/auth");
    expect(recoveryDestination.searchParams.get("type")).toBe("recovery");

    // Supabase's generated recovery link establishes an implicit-flow session
    // in the redirect fragment. The web Auth route consumes this session before
    // allowing updateUser(), then sanitizes the callback URL.
    const callbackParams = new URLSearchParams(recoveryDestination.hash.slice(1));
    const accessToken = callbackParams.get("access_token");
    expect(accessToken).toBeTruthy();
    expect(callbackParams.get("refresh_token")).toBeTruthy();
    expect(callbackParams.get("type")).toBe("recovery");
    if (!accessToken) throw new Error("Recovery redirect did not include a session token");

    const updateResponse = await fetch(`${TEST_URL}/auth/v1/user`, {
      method: "PUT",
      headers: {
        ...anonHeaders,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ password: replacementPassword }),
    });
    expect(updateResponse.ok).toBe(true);

    const signInResponse = await fetch(`${TEST_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: anonHeaders,
      body: JSON.stringify({ email, password: replacementPassword }),
    });
    expect(signInResponse.ok).toBe(true);
    const signedIn = (await signInResponse.json()) as { access_token?: string };
    expect(signedIn.access_token).toBeTruthy();
  });
});
