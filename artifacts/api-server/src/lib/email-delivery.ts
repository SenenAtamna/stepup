import { ReplitConnectors } from "@replit/connectors-sdk";

/**
 * Live integration tests must never consume the shared email provider quota.
 * Production keeps email delivery enabled unless this explicit test flag is set.
 */
export function isEmailDeliveryDisabled(): boolean {
  return process.env.EMAIL_DELIVERY_DISABLED === "1";
}

const EMAIL_PROVIDER_MOCKED_FLAG = "__stepupEmailProviderMocked";

type EmailProviderTestState = typeof globalThis & {
  [EMAIL_PROVIDER_MOCKED_FLAG]?: boolean;
};

type EmailProviderRequest = {
  method: "POST";
  headers: Record<string, string>;
  body: Record<string, unknown>;
};

/**
 * Test-only opt-in for a test that replaces the connector with a local mock.
 * Keeping this separate from EMAIL_DELIVERY_DISABLED makes accidentally
 * re-enabling delivery fail instead of reaching the real provider.
 */
export function markEmailProviderMockedForTests(): void {
  if (process.env.EMAIL_DELIVERY_TEST_MODE !== "1") {
    throw new Error("Email provider mocks can only be enabled during API tests");
  }
  (globalThis as EmailProviderTestState)[EMAIL_PROVIDER_MOCKED_FLAG] = true;
}

function assertEmailProviderMockedForTests(): void {
  if (
    process.env.EMAIL_DELIVERY_TEST_MODE === "1" &&
    !(globalThis as EmailProviderTestState)[EMAIL_PROVIDER_MOCKED_FLAG]
  ) {
    throw new Error(
      "Outbound email provider calls are blocked in API tests; explicitly mock the email provider first",
    );
  }
}

/**
 * The only production email-provider boundary. API tests must opt into a
 * connector mock before this can make a provider call.
 */
export function sendEmailViaProvider(request: EmailProviderRequest) {
  assertEmailProviderMockedForTests();
  return new ReplitConnectors().proxy("resend", "/emails", request);
}