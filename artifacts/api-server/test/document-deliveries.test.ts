import { describe, expect, it } from "vitest";
import {
  buildDocumentDeliveryEmail,
  buildOrganizationDocumentDeliveryEmail,
  hashDeliveryToken,
  deriveDeliveryToken,
  deriveOrganizationDeliveryToken,
} from "../src/lib/document-delivery-security";
import { documentDeliveryAppOrigin, publicAppOrigin } from "../src/lib/public-app-url";

describe("document delivery security helpers", () => {
  it("creates an opaque 32-byte token and only deterministic hashes", () => {
    const token = deriveDeliveryToken("delivery-id", 1, "test-secret");
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect(deriveDeliveryToken("delivery-id", 1, "test-secret")).toBe(token);
    expect(deriveDeliveryToken("delivery-id", 2, "test-secret")).not.toBe(token);
    expect(hashDeliveryToken(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashDeliveryToken(token)).toBe(hashDeliveryToken(token));
    expect(hashDeliveryToken(`${token}x`)).not.toBe(hashDeliveryToken(token));
  });

  it("uses generic Hebrew email copy without clinical details or attachment", () => {
    process.env.APP_PUBLIC_URL = "https://app.example.com";
    const message = buildDocumentDeliveryEmail("test-token");
    expect(message.subject).toBe("מסמך חדש מוכן להורדה");
    expect(message.text).toContain("מסמך חדש מוכן");
    expect(message.text).not.toMatch(/ילד|אבחון|טיפול|attachment/i);
    expect(message.html).toContain("document-download?token=test-token");
    expect(message.html).toContain("https://app.example.com/favicon.png");
  });

  it("preserves the configured deployment path in document links", () => {
    const previous = process.env.APP_PUBLIC_URL;
    process.env.APP_PUBLIC_URL = "https://app.example.com/stepup/";
    expect(publicAppOrigin()).toBe("https://app.example.com/stepup");
    if (previous === undefined) {
      delete process.env.APP_PUBLIC_URL;
    } else {
      process.env.APP_PUBLIC_URL = previous;
    }
  });

  it("prefers the preview domain over shared production URL in development", () => {
    const previousPublicUrl = process.env.APP_PUBLIC_URL;
    const previousNodeEnv = process.env.NODE_ENV;
    const previousDevDomain = process.env.REPLIT_DEV_DOMAIN;
    process.env.APP_PUBLIC_URL = "https://stepupapp.co";
    process.env.NODE_ENV = "development";
    process.env.REPLIT_DEV_DOMAIN = "preview.example.replit.dev";

    expect(publicAppOrigin()).toBe("https://preview.example.replit.dev");

    if (previousPublicUrl === undefined) delete process.env.APP_PUBLIC_URL;
    else process.env.APP_PUBLIC_URL = previousPublicUrl;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousDevDomain === undefined) delete process.env.REPLIT_DEV_DOMAIN;
    else process.env.REPLIT_DEV_DOMAIN = previousDevDomain;
  });

  it("uses the configured StepUp origin for document delivery links", () => {
    const previousPublicUrl = process.env.APP_PUBLIC_URL;
    const previousNodeEnv = process.env.NODE_ENV;
    const previousDevDomain = process.env.REPLIT_DEV_DOMAIN;
    process.env.APP_PUBLIC_URL = "https://stepupapp.co";
    process.env.NODE_ENV = "development";
    process.env.REPLIT_DEV_DOMAIN = "preview.example.replit.dev";

    expect(documentDeliveryAppOrigin()).toBe("https://stepupapp.co");
    expect(buildDocumentDeliveryEmail("test-token").text).toContain(
      "https://stepupapp.co/document-download?token=test-token",
    );

    if (previousPublicUrl === undefined) delete process.env.APP_PUBLIC_URL;
    else process.env.APP_PUBLIC_URL = previousPublicUrl;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousDevDomain === undefined) delete process.env.REPLIT_DEV_DOMAIN;
    else process.env.REPLIT_DEV_DOMAIN = previousDevDomain;
  });

  it("uses organization-only tokens and generic links to the organization redemption page", () => {
    const previous = process.env.APP_PUBLIC_URL;
    process.env.APP_PUBLIC_URL = "https://stepup.example.org/stepup";
    try {
      const token = deriveOrganizationDeliveryToken("org-delivery", 1, "test-secret");
      expect(Buffer.from(token, "base64url")).toHaveLength(32);
      expect(token).not.toBe(deriveDeliveryToken("org-delivery", 1, "test-secret"));

      const message = buildOrganizationDocumentDeliveryEmail(token);
      expect(message.subject).toBe("מסמך ארגוני חדש מוכן להורדה");
      expect(message.text).toContain(
        `https://stepup.example.org/stepup/organization-document-download?token=${encodeURIComponent(token)}`,
      );
      expect(message.text).toContain("דורש התחברות לחשבון המטפל/ת");
      expect(message.text).not.toMatch(/ילד|אבחון|טיפול|שם מטופל|attachment/i);
      expect(message.html).not.toContain("/document-download?token=");
    } finally {
      if (previous === undefined) delete process.env.APP_PUBLIC_URL;
      else process.env.APP_PUBLIC_URL = previous;
    }
  });
});