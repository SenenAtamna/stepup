import { describe, expect, it } from "vitest";
import {
  parseDraftCliArgs,
  validateDraftContent,
} from "../src/scripts/create-email-draft";

describe("email draft CLI safeguards", () => {
  it("requires an exact database target and explicit write acknowledgement", () => {
    expect(() =>
      parseDraftCliArgs([
        "--admin-id",
        "11111111-1111-4111-8111-111111111111",
        "--target-ref",
        "ysvotyqqtyxjlmsoxutd",
        "--subject",
        "עדכון STEPUP",
        "--body-file",
        "update.txt",
      ]),
    ).toThrow("--confirm-write");

    expect(() =>
      parseDraftCliArgs([
        "--admin-id",
        "11111111-1111-4111-8111-111111111111",
        "--target-ref",
        "mdyoupycutjoxxcvyvnd",
        "--subject",
        "עדכון STEPUP",
        "--body-file",
        "update.txt",
        "--confirm-write",
      ]),
    ).toThrow("--allow-live-write");
  });

  it("accepts a specifically confirmed non-live target", () => {
    const options = parseDraftCliArgs([
      "--",
      "--admin-id",
      "11111111-1111-4111-8111-111111111111",
      "--target-ref",
      "ysvotyqqtyxjlmsoxutd",
      "--subject",
      "עדכון STEPUP",
      "--body-file",
      "update.txt",
      "--confirm-write",
    ]);
    expect(options).toMatchObject({
      adminId: "11111111-1111-4111-8111-111111111111",
      targetRef: "ysvotyqqtyxjlmsoxutd",
      confirmWrite: true,
      allowLiveWrite: false,
    });
  });

  it("accepts Hebrew plain text with the uppercase brand and rejects HTML or mixed brand casing", () => {
    expect(() =>
      validateDraftContent(
        "עדכון STEPUP",
        "שלום רב,\n\nעדכון חדש ב-STEPUP. https://stepupapp.co",
      ),
    ).not.toThrow();
    expect(() =>
      validateDraftContent("עדכון StepUp", "שלום רב,\n\nעדכון חדש ב-STEPUP."),
    ).toThrow("uppercase");
    expect(() =>
      validateDraftContent("עדכון STEPUP", "<p>שלום רב, עדכון חדש ב-STEPUP.</p>"),
    ).toThrow("plain text");
  });
});
