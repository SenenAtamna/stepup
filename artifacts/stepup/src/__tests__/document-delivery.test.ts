import { describe, expect, it } from "vitest";
import {
  canRetryDocumentDelivery,
  deliveryStatusLabel,
  documentDownloadReturnPath,
} from "@/lib/document-delivery";

describe("document delivery presentation", () => {
  it("uses concise Hebrew delivery status labels", () => {
    expect(deliveryStatusLabel("pending")).toBe("המסמך בהכנה לשליחה");
    expect(deliveryStatusLabel("processing")).toBe("המסמך בהכנה לשליחה");
    expect(deliveryStatusLabel("sent")).toBe("המסמך נשלח");
    expect(deliveryStatusLabel("failed")).toBe("השליחה נכשלה");
    expect(deliveryStatusLabel("expired")).toBe("הקישור פג תוקף");
    expect(deliveryStatusLabel("revoked")).toBe("הקישור בוטל");
  });

  it("only allows a safe retry for terminal delivery failures", () => {
    expect(canRetryDocumentDelivery("failed")).toBe(true);
    expect(canRetryDocumentDelivery("expired")).toBe(true);
    expect(canRetryDocumentDelivery("revoked")).toBe(true);
    expect(canRetryDocumentDelivery("sent")).toBe(false);
    expect(canRetryDocumentDelivery("processing")).toBe(false);
    expect(documentDownloadReturnPath()).toBe("/document-download");
  });
});