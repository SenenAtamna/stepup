import { afterEach, describe, expect, it } from "vitest";
import { buildOrganizationIepSavedEmail } from "../src/lib/organization-iep-email";

const previousAppUrl = process.env.APP_PUBLIC_URL;

afterEach(() => {
  if (previousAppUrl === undefined) delete process.env.APP_PUBLIC_URL;
  else process.env.APP_PUBLIC_URL = previousAppUrl;
});

describe("organization IEP saved email", () => {
  it("links to the authenticated organization workspace without including clinical details", () => {
    process.env.APP_PUBLIC_URL = "https://stepup.example";

    const email = buildOrganizationIepSavedEmail();

    expect(email.text).toContain("https://stepup.example/organization");
    expect(email.subject).not.toContain("child-id");
    expect(email.text).not.toContain("child-id");
    expect(email.html).toContain('dir="rtl" lang="he"');
    expect(email.html).not.toContain("child-id");
  });
});
