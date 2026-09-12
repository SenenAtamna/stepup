// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import InitialObservationDialog from "@/components/InitialObservationDialog";
import { Child } from "@/lib/models";

const { fromMock, updateMock, eqMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  updateMock: vi.fn(),
  eqMock: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: fromMock,
  },
}));

vi.mock("@/utils/toast", () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

const child = new Child({
  id: "initial-observation-child",
  name: "מטופל בדיקה",
  age: 7,
  therapist_id: "initial-observation-therapist",
  created_at: "2026-01-01T00:00:00.000Z",
  initial_observation: "תצפית 1:\nהילד בחר בפעילות מוכרת.",
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  fromMock.mockReturnValue({ update: updateMock });
  updateMock.mockReturnValue({ eq: eqMock });
  eqMock.mockResolvedValue({ error: null });
});

describe("initial observation dialog", () => {
  it("adds numbered observations and saves them together", async () => {
    fromMock.mockReturnValue({ update: updateMock });
    updateMock.mockReturnValue({ eq: eqMock });
    eqMock.mockResolvedValue({ error: null });

    render(<InitialObservationDialog child={child} onSuccess={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "תצפית ראשונית" }));

    expect(screen.getByLabelText("תצפית 1")).toHaveProperty(
      "value",
      "הילד בחר בפעילות מוכרת.",
    );

    fireEvent.click(screen.getByRole("button", { name: "הוספת תצפית" }));
    expect(screen.getByLabelText("תצפית 2")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("תצפית 2"), {
      target: { value: "הילד הגיב היטב להדגמה." },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמירת תצפית" }));

    await waitFor(() => expect(eqMock).toHaveBeenCalledWith("id", child.id));
    expect(updateMock).toHaveBeenCalledWith({
      initial_observation:
        "תצפית 1:\nהילד בחר בפעילות מוכרת.\n\nתצפית 2:\nהילד הגיב היטב להדגמה.",
    });
  });
});