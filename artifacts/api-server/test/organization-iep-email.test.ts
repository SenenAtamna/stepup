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
    expect(email.text).toContain("https://stepup.example/organization\n");
    expect(email.subject).not.toMatch(/child|patient|iep-child-id/i);
    expect(email.text).not.toMatch(/child_id|organization_id|child\/|iep-child-id/i);
    expect(email.html).toContain('dir="rtl" lang="he"');
    expect(email.html).toContain('href="https://stepup.example/organization"');
    expect(email.html).not.toMatch(/child_id|organization_id|child\/|iep-child-id/i);
  });
});
