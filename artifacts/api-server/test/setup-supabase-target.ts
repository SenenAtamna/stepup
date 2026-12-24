function projectRefFromUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Supabase test URL must be a valid URL");
  }

  const match = url.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
  if (!match) {
    throw new Error("Supabase test URL must be a hosted Supabase project URL");
  }
  return match[1];
}

function firstNonEmptyEnvironmentValue(
  ...values: Array<string | undefined>
): string {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return "";
}

const testUrl = process.env.SUPABASE_TEST_URL ?? "";
const testAnonKey = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const testServiceRoleKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const designatedTestRef = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const applicationUrl = firstNonEmptyEnvironmentValue(
  process.env.SUPABASE_PRODUCTION_URL,
  process.env.VITE_SUPABASE_URL,
);
const anyTestConfig = Boolean(
  testUrl || testAnonKey || testServiceRoleKey || designatedTestRef,
);
const completeTestConfig = Boolean(
  testUrl && testAnonKey && testServiceRoleKey && designatedTestRef,
);

if (anyTestConfig && !completeTestConfig) {
  throw new Error(
    "Incomplete isolated Supabase test configuration. Set SUPABASE_TEST_URL, SUPABASE_TEST_ANON_KEY, SUPABASE_TEST_SERVICE_ROLE_KEY, and SUPABASE_TEST_PROJECT_REF together.",
  );
}

if (completeTestConfig) {
  if (!applicationUrl) {
    throw new Error(
      "The StepUp application Supabase URL is required to validate test-project isolation.",
    );
  }

  const testRef = projectRefFromUrl(testUrl);
  const applicationRef = projectRefFromUrl(applicationUrl);
  if (testRef !== designatedTestRef) {
    throw new Error(
      "SUPABASE_TEST_URL does not match SUPABASE_TEST_PROJECT_REF.",
    );
  }
  if (testRef === applicationRef) {
    throw new Error(
      "Refusing API integration tests: the designated test Supabase project is the same as the StepUp application project.",
    );
  }

  // Preserve the original application target before redirecting ordinary
  // Supabase clients in integration tests to the isolated project.
  process.env.SUPABASE_PRODUCTION_URL = applicationUrl;
  process.env.VITE_SUPABASE_URL = testUrl;
  process.env.VITE_SUPABASE_ANON_KEY = testAnonKey;
  process.env.SUPABASE_SERVICE_ROLE_KEY = testServiceRoleKey;
} else {
  // Without an isolated test project, integration tests must be skipped rather
  // than falling back to the application's live Supabase credentials.
  process.env.VITE_SUPABASE_URL = "";
  process.env.VITE_SUPABASE_ANON_KEY = "";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "";
}
