/**
 * Live integration tests must never consume the shared email provider quota.
 * Production keeps email delivery enabled unless this explicit test flag is set.
 */
export function isEmailDeliveryDisabled(): boolean {
  return process.env.EMAIL_DELIVERY_DISABLED === "1";
}