// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi: mocks.invokeApi }));
vi.mock("@/utils/toast", () => ({
  showError: mocks.showError,
  showSuccess: mocks.showSuccess,
}));

import { OrganizationParentConversationDialog } from "./OrganizationParentConversationDialog";

describe("OrganizationParentConversationDialog", () => {
  beforeEach(() => {
    mocks.invokeApi.mockReset();
    mocks.showError.mockReset();
    mocks.showSuccess.mockReset();
    mocks.invokeApi.mockImplementation(async (_path: string, _body: unknown, options: { method?: string }) => {
      if (options.method === "GET") {
        return {
          data: {
            conversations: [{
              id: "conversation-old",
              conversationDate: "2026-09-20",
              method: "phone",
              notes: "המשפחה דיווחה על שיפור בהתארגנות.",
              authorName: "מטפלת א",
              createdAt: "2026-09-20T10:00:00.000Z",
            }],
          },
          error: null,
        };
      }
      return {
        data: {
          conversation: {
            id: "conversation-new",
            conversationDate: null,
            method: null,
            notes: "סוכם להמשיך בתרגול.",
            authorName: "מטפלת א",
            createdAt: "2026-09-24T10:00:00.000Z",
          },
        },
        error: null,
      };
    });
  });

  afterEach(() => cleanup());

  it("shows prior history and appends a new conversation instead of replacing it", async () => {
    const onSaved = vi.fn();
    render(
      <OrganizationParentConversationDialog
        childId="child-1"
        childName="ילד בדיקה"
        organizationId="org-1"
        canEdit
        trigger={<button>פתיחת שיחת הורים</button>}
        onSaved={onSaved}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "פתיחת שיחת הורים" }));
    expect(await screen.findByText("המשפחה דיווחה על שיפור בהתארגנות.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("סיכום ותוכן השיחה"), {
      target: { value: "סוכם להמשיך בתרגול." },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמירת שיחה חדשה" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(mocks.invokeApi).toHaveBeenCalledWith(
      "school-clinic/children/child-1/parent-conversation",
      { conversationDate: null, method: null, notes: "סוכם להמשיך בתרגול." },
      { method: "POST", organizationId: "org-1" },
    );
    expect(mocks.showSuccess).toHaveBeenCalledWith("השיחה נשמרה כהערך חדש בהיסטוריית התיק הארגוני");
  });
});