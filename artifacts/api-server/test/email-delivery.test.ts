import { afterEach, describe, expect, it } from "vitest";
import { sendEmailViaProvider } from "../src/lib/email-delivery";

describe("email provider test guard", () => {
  afterEach(() => {
    delete (globalThis as typeof globalThis & {
      __stepupEmailProviderMocked?: boolean;
    }).__stepupEmailProviderMocked;
  });

  it("fails before the connector when a test has not installed an explicit mock", () => {
    expect(() =>
      sendEmailViaProvider({
        method: "POST",
        headers: {},
        body: {},
      }),
    ).toThrow(/explicitly mock the email provider/i);
  });
});