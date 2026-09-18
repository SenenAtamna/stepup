// Live test runs must never consume the shared email provider quota.
process.env.EMAIL_DELIVERY_TEST_MODE = "1";
process.env.EMAIL_DELIVERY_DISABLED ??= "1";