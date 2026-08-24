import { describe, expect, it } from "vitest";
import {
  buildDocumentDeliveryEmail,
  hashDeliveryToken,
  newDeliveryToken,
} from "../src/lib/document-delivery-security";

describe("document delivery security helpers", () => {
  it("creates an opaque 32-byte token and only deterministic hashes", () => {
    const token = newDeliveryToken();
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect(hashDeliveryToken(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashDeliveryToken(token)).toBe(hashDeliveryToken(token));
    expect(hashDeliveryToken(`${token}x`)).not.toBe(hashDeliveryToken(token));
  });

  it("uses generic Hebrew email copy without clinical details or attachment", () => {
    const message = buildDocumentDeliveryEmail("test-token");
    expect(message.subject).toBe("מסמך חדש מוכן להורדה");
    expect(message.text).toContain("מסמך חדש מוכן");
    expect(message.text).not.toMatch(/ילד|אבחון|טיפול|attachment/i);
    expect(message.html).toContain("document-download?token=test-token");
  });
});