import { buildFeatureAnnouncementEmail } from "../lib/feature-announcement-email.ts";
import { sendEmailViaProvider } from "../lib/email-delivery.ts";

const TEST_RECIPIENT = "senenatamnii@gmail.com";
const CONFIRM_FLAG = "--confirm-send";
const IDEMPOTENCY_KEY = "stepup-feature-announcement-test-owner-v1";

async function main() {
  if (!process.argv.includes(CONFIRM_FLAG)) {
    throw new Error(`Pass ${CONFIRM_FLAG} to send the single owner-only test email.`);
  }
  if (!process.env.MAIL_FROM) throw new Error("MAIL_FROM is required to send the test email.");
  if (process.env.EMAIL_DELIVERY_DISABLED === "1") {
    throw new Error("Email delivery is disabled in this environment.");
  }
  if (process.env.NODE_ENV === "test" || process.env.EMAIL_DELIVERY_TEST_MODE === "1") {
    throw new Error("The test sender refuses to run in a mocked email environment.");
  }

  const response = await sendEmailViaProvider({
    method: "POST",
    headers: { "Idempotency-Key": IDEMPOTENCY_KEY },
    body: {
      from: process.env.MAIL_FROM,
      to: [TEST_RECIPIENT],
      ...buildFeatureAnnouncementEmail(),
    },
  });
  const providerResult = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`The email provider rejected the test send (status ${response.status}).`);
  }

  const messageId = providerResult && typeof providerResult.id === "string"
    ? providerResult.id
    : undefined;
  console.log(JSON.stringify({
    sent: true,
    recipient: TEST_RECIPIENT,
    ...(messageId ? { providerMessageId: messageId } : {}),
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "The test email was not sent.");
  process.exitCode = 1;
});
