// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invokeApi, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

import { EmailMarketingPreferencesCard } from "@/components/EmailMarketingPreferencesCard";

describe("EmailMarketingPreferencesCard", () => {
  beforeEach(() => {
    invokeApi.mockImplementation(
      async (_route: string, body: Record<string, unknown>, options: { method?: string; cache?: RequestCache }) => {
        if (options?.method === "PUT") {
          return { data: { subscribed: body.subscribed, preferenceSet: true }, error: null };
        }
        return { data: { subscribed: false, preferenceSet: false }, error: null };
      },
    );
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("keeps opt-in off until the user checks and saves it", async () => {
    render(
      <MemoryRouter>
        <EmailMarketingPreferencesCard />
      </MemoryRouter>,
    );
    const checkbox = await screen.findByRole("checkbox", {
      name: "אני מסכים/ה לקבל עדכונים במייל על חידושים ויכולות ב-STEPUP",
    });
    expect((checkbox as HTMLButtonElement).getAttribute("data-state")).toBe("unchecked");
    expect(invokeApi).toHaveBeenCalledWith(
      "email-marketing-preferences",
      {},
      { method: "GET", cache: "no-store" },
    );

    fireEvent.click(checkbox);

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith(
        "email-marketing-preferences",
        { subscribed: true },
        { method: "PUT" },
      );
    });
    expect(showSuccess).toHaveBeenCalledWith(
      "נרשמת לקבלת עדכונים במייל. אפשר לבטל זאת בכל עת.",
    );
    expect(screen.getByText("הרשמה פעילה")).toBeTruthy();
    expect(screen.getByText(/נפרדת מהודעות שירות ב-WhatsApp או ב-SMS/)).toBeTruthy();
  });

  it("shows the saved resubscription again after the settings card is reloaded", async () => {
    let persistedPreference = false;
    invokeApi.mockImplementation(
      async (_route: string, body: Record<string, unknown>, options: { method?: string; cache?: RequestCache }) => {
        if (options?.method === "PUT") {
          persistedPreference = body.subscribed === true;
          return { data: { subscribed: persistedPreference, preferenceSet: true }, error: null };
        }
        return {
          data: { subscribed: persistedPreference, preferenceSet: persistedPreference },
          error: null,
        };
      },
    );

    const firstRender = render(
      <MemoryRouter>
        <EmailMarketingPreferencesCard />
      </MemoryRouter>,
    );
    const checkbox = await screen.findByRole("checkbox", {
      name: "אני מסכים/ה לקבל עדכונים במייל על חידושים ויכולות ב-STEPUP",
    });
    fireEvent.click(checkbox);
    await waitFor(() => expect(persistedPreference).toBe(true));
    expect(invokeApi).toHaveBeenCalledWith(
      "email-marketing-preferences",
      {},
      { method: "GET", cache: "no-store" },
    );
    expect(screen.getByText("הרשמה פעילה")).toBeTruthy();
    await waitFor(() => expect(showSuccess).toHaveBeenCalledWith(
      "נרשמת לקבלת עדכונים במייל. אפשר לבטל זאת בכל עת.",
    ));
    firstRender.unmount();

    render(
      <MemoryRouter>
        <EmailMarketingPreferencesCard />
      </MemoryRouter>,
    );
    expect(
      (await screen.findByRole("checkbox", {
        name: "אני מסכים/ה לקבל עדכונים במייל על חידושים ויכולות ב-STEPUP",
      })).getAttribute("data-state"),
    ).toBe("checked");
    expect(screen.getByText("הרשמה פעילה")).toBeTruthy();
    expect(invokeApi).toHaveBeenCalledTimes(3);
  });

  it("shows a clear Hebrew error when the server rejects resubscription", async () => {
    invokeApi.mockImplementation(
      async (_route: string, _body: Record<string, unknown>, options: { method?: string }) => {
        if (options?.method === "PUT") {
          return {
            data: null,
            error: Object.assign(new Error("לא ניתן לשמור את העדפת הדיוור כרגע"), { status: 503 }),
          };
        }
        return { data: { subscribed: false, preferenceSet: true }, error: null };
      },
    );
    render(
      <MemoryRouter>
        <EmailMarketingPreferencesCard />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("checkbox", {
      name: "אני מסכים/ה לקבל עדכונים במייל על חידושים ויכולות ב-STEPUP",
    }));

    expect((await screen.findByRole("alert")).textContent).toContain(
      "לא ניתן לשמור את העדפת הדיוור כרגע",
    );
    expect(screen.getByText("השינוי עדיין לא נשמר")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "נסה לשמור שוב" }));
    await waitFor(() => expect(invokeApi).toHaveBeenCalledTimes(3));
    expect(showError).toHaveBeenCalledWith("לא ניתן לשמור את העדפת הדיוור כרגע");
    expect(showSuccess).not.toHaveBeenCalled();
  });

  it("asks visitors to sign in instead of exposing a preference control", async () => {
    invokeApi.mockResolvedValue({
      data: null,
      error: Object.assign(new Error("Unauthorized"), { status: 401 }),
    });
    render(
      <MemoryRouter>
        <EmailMarketingPreferencesCard />
      </MemoryRouter>,
    );

    expect(await screen.findByText("יש להתחבר כדי לנהל את העדפת הדיוור.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "התחברות" })).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
