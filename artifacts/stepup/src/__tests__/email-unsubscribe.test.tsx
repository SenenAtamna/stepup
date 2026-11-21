// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const { invokeApi } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));

import EmailUnsubscribe from "@/pages/EmailUnsubscribe";

describe("EmailUnsubscribe", () => {
  afterEach(() => {
    cleanup();
    window.history.replaceState(null, "", "/");
    vi.clearAllMocks();
  });

  it("waits for an explicit click so link scanners cannot unsubscribe a recipient", async () => {
    const token = "A".repeat(43);
    window.history.replaceState(null, "", `/email-unsubscribe#token=${token}`);
    invokeApi.mockResolvedValue({ data: { success: true }, error: null });

    render(
      <MemoryRouter initialEntries={["/email-unsubscribe"]}>
        <EmailUnsubscribe />
      </MemoryRouter>,
    );

    const button = await screen.findByRole("button", { name: "הסרה מעדכונים" });
    expect(invokeApi).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith(
        "email-marketing-unsubscribe",
        { token },
        { allowAnon: true },
      );
    });
    expect(await screen.findByText("הוסרת מרשימת העדכונים")).toBeTruthy();
  });

  it("does not submit a malformed unsubscribe token", async () => {
    window.history.replaceState(null, "", "/email-unsubscribe#token=bad");
    render(
      <MemoryRouter initialEntries={["/email-unsubscribe"]}>
        <EmailUnsubscribe />
      </MemoryRouter>,
    );
    expect(await screen.findByText("קישור ההסרה חסר או אינו תקין. אפשר לנהל את ההעדפה מתוך הגדרות החשבון.")).toBeTruthy();
    expect(invokeApi).not.toHaveBeenCalled();
  });
});
