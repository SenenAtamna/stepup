// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const {
  mockChildrenUpdate,
  mockFrom,
  mockSessionInsert,
  mockSavedSession,
  mockInvokeSmartContent,
  mockShowError,
  mockShowSuccess,
  mockOnSuccess,
} = vi.hoisted(() => ({
  mockChildrenUpdate: vi.fn(),
  mockFrom: vi.fn(),
  mockSessionInsert: vi.fn(),
  mockSavedSession: { current: null as any },
  mockInvokeSmartContent: vi.fn(),
  mockShowError: vi.fn(),
  mockShowSuccess: vi.fn(),
  mockOnSuccess: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: mockFrom,
  },
}));

vi.mock("@/lib/smartContent", () => ({
  invokeSmartContent: mockInvokeSmartContent,
  getPendingJob: vi.fn(() => null),
  resumePendingJob: vi.fn(async () => ({ data: null, error: null })),
  startBackgroundGeneration: vi.fn(),
}));

vi.mock("@/utils/toast", () => ({
  showError: mockShowError,
  showSuccess: mockShowSuccess,
}));

import SessionDialog from "@/components/SessionDialog";
import type { AgreedGoal } from "@/lib/agreed-goals";
import { saveTemplateRow } from "@/utils/template-save";

const CHILD_ID = "save-regression-child";
const GOAL = { id: "goal-1", description: "להשתתף בפעילות משותפת", status: "not_started" as const };

function makeSessionTable() {
  return {
    insert: mockSessionInsert,
    select: vi.fn(() => ({
      eq: vi.fn(async () => ({ count: 0, error: null })),
    })),
  };
}

function makeChildrenTable() {
  return {
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        single: vi.fn(async () => ({
          data: { yearly_goals: [GOAL] },
          error: null,
        })),
      })),
    })),
    update: mockChildrenUpdate,
  };
}

function renderSession(
  agreedGoals?: readonly AgreedGoal[],
  profession?: string,
) {
  return render(
    <SessionDialog
      childId={CHILD_ID}
      childName="ילד בדיקה"
      defaultDate="2025-01-15"
      defaultTime="10:30"
      onSuccess={mockOnSuccess}
      trigger={<button type="button">פתח תיעוד בדיקה</button>}
      agreedGoals={agreedGoals}
      profession={profession}
    />,
  );
}

async function submitSession() {
  fireEvent.click(screen.getByRole("button", { name: "פתח תיעוד בדיקה" }));
  const notes = await screen.findByPlaceholderText("ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד...");
  fireEvent.change(notes, { target: { value: "תיאור שנשאר בטופס במקרה של כשל" } });
  for (const metric of ["cooperation", "focus", "progress"]) {
    fireEvent.click(screen.getByTestId(`button-session-metric-${metric}-3`));
  }
  fireEvent.click(screen.getByRole("button", { name: "שמור תיעוד מפגש" }));
  await waitFor(() => expect(mockSessionInsert).toHaveBeenCalledTimes(1));
}

describe("session and template save error boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSavedSession.current = null;
    mockSessionInsert.mockResolvedValue({ data: null, error: null });
    mockInvokeSmartContent.mockResolvedValue({
      data: { data: { note: "תיעוד מקצועי מסודר" } },
      error: null,
    });
    mockChildrenUpdate.mockReturnValue({
      eq: vi.fn(async () => ({ error: null })),
    });
    mockFrom.mockImplementation((table: string) => {
      if (table === "sessions") return makeSessionTable();
      if (table === "children") return makeChildrenTable();
      throw new Error(`unexpected table: ${table}`);
    });
  });

  it("shows an unknown saved chart value and lets the therapist replace it", async () => {
    render(
      <SessionDialog
        childId={CHILD_ID}
        childName="ילד בדיקה"
        session={{
          id: "session-with-unknown-metric",
          date: "2025-01-15T10:30:00.000Z",
          observations: [
            "**שיתוף פעולה:** נוסח ישן",
            "**מהלך המפגש והערות נוספות:**",
            "תיאור מפגש קיים",
          ].join("\n"),
        }}
        open
        agreedGoals={[]}
        onSuccess={mockOnSuccess}
      />,
    );

    expect(await screen.findByTestId("unknown-session-metric-cooperation")).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-session-metric-cooperation-3"));
    expect(screen.queryByTestId("unknown-session-metric-cooperation")).toBeNull();
    expect(screen.getByTestId("button-session-metric-cooperation-3").getAttribute("aria-pressed")).toBe("true");
  });

  it("sends structured professional goals without notes and updates the form", async () => {
    renderSession([GOAL], "ריפוי בעיסוק");
    fireEvent.click(screen.getByRole("button", { name: "פתח תיעוד בדיקה" }));

    expect(screen.getByTestId("button-session-mode-free-text").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByTestId("button-session-mode-structured"));
    expect(screen.getByTestId("button-session-mode-structured").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(
      await screen.findByRole("button", { name: `סמן: ${GOAL.description}` }),
    );
    const composeButton = screen.getByRole("button", { name: "סדר דיווח מקצועי" });
    expect((composeButton as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(composeButton);

    await waitFor(() => expect(mockInvokeSmartContent).toHaveBeenCalledTimes(1));
    const request = mockInvokeSmartContent.mock.calls[0][0];
    expect(request.sessionDraft.notes).toBe("");
    expect(request.sessionDraft.goals).toEqual([GOAL.description]);
    expect(request.sessionDraft.sessionFields).toMatchObject({
      "מטרות תל״א / תח״י שנעבדו במפגש": [GOAL.description],
    });
    const generatedNote = await screen.findByPlaceholderText(
      "תארי בקצרה: מה הילד ביצע, אילו אתגרים עלו בביצוע המטלה, כיצד הגיב לתיווך ולהתאמות, ומה נצפה בסיום...",
    );
    expect((generatedNote as HTMLTextAreaElement).value).toBe("תיעוד מקצועי מסודר");
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it.each(["PGRST116", "Success. No rows returned"])(
    "keeps input and skips goals/callback when the session insert returns %s",
    async (message) => {
      mockSessionInsert.mockResolvedValue({
        data: null,
        error: { message },
      });

      renderSession();
      await submitSession();

      await waitFor(() => {
        expect(mockShowError).toHaveBeenCalled();
      });
      expect(mockOnSuccess).not.toHaveBeenCalled();
      expect(mockChildrenUpdate).not.toHaveBeenCalled();
      expect(
        (screen.getByPlaceholderText("ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד...") as HTMLTextAreaElement)
          .value,
      ).toBe("תיאור שנשאר בטופס במקרה של כשל");
      expect(screen.getByRole("dialog")).toBeTruthy();
      expect(screen.queryByText("התיעוד נשמר.")).toBeNull();
      expect(mockShowError.mock.calls.at(-1)?.[0]).not.toMatch(/השמירה בוצעה/);
    },
  );

  it("keeps a failed save and its form values when approved goals finish loading", async () => {
    mockSessionInsert.mockResolvedValue({
      data: null,
      error: { message: "temporary session write failure" },
    });
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <SessionDialog
        childId={CHILD_ID}
        childName="ילד בדיקה"
        defaultDate="2025-01-15"
        defaultTime="10:30"
        onSuccess={mockOnSuccess}
        open
        onOpenChange={onOpenChange}
        agreedGoals={[]}
      />,
    );

    const notes = await screen.findByPlaceholderText(
      "ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד...",
    );
    fireEvent.change(notes, { target: { value: "תיאור שנשמר בזמן טעינת המטרות" } });
    for (const metric of ["cooperation", "focus", "progress"]) {
      fireEvent.click(screen.getByTestId(`button-session-metric-${metric}-3`));
    }
    fireEvent.click(screen.getByRole("button", { name: "שמור תיעוד מפגש" }));

    expect(await screen.findByTestId("dashboard-documentation-save-error")).toBeTruthy();
    rerender(
      <SessionDialog
        childId={CHILD_ID}
        childName="ילד בדיקה"
        defaultDate="2025-01-15"
        defaultTime="10:30"
        onSuccess={mockOnSuccess}
        open
        onOpenChange={onOpenChange}
        agreedGoals={[GOAL]}
      />,
    );

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByTestId("dashboard-documentation-save-error")).toBeTruthy();
    expect(
      (screen.getByPlaceholderText("ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד...") as HTMLTextAreaElement)
        .value,
    ).toBe("תיאור שנשמר בזמן טעינת המטרות");
  });

  it("preselects a goal and shows the prior recorded status in a quick session", async () => {
    const goal = { id: "goal-quick", description: "יבקש עזרה בזמן פעילות" };
    render(
      <SessionDialog
        childId={CHILD_ID}
        childName="ילד בדיקה"
        onSuccess={mockOnSuccess}
        open
        onOpenChange={vi.fn()}
        agreedGoals={[goal]}
        initialSelectedGoalId="goal-quick"
        initialGoalStatus="in_progress"
        lastSessionContext={{
          goalDescription: "יבקש עזרה בזמן פעילות",
          status: "achieved",
          date: "2026-11-15",
        }}
      />,
    );

    expect(await screen.findByRole("button", { name: /הסר סימון: יבקש עזרה בזמן פעילות/ })).toBeTruthy();
    expect(screen.getByTestId("last-session-context-hint").textContent).toContain("הושג");
  });

  it("adds a clinical note with one tap in a private session", async () => {
    renderSession();
    fireEvent.click(screen.getByRole("button", { name: "פתח תיעוד בדיקה" }));
    const notes = await screen.findByPlaceholderText("ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד...");

    fireEvent.click(screen.getByTestId("button-clinical-quick-tag-2"));

    expect((notes as HTMLTextAreaElement).value).toBe("נדרש תיווך להשלמת המשימה");
  });

  it("saves a private free-text session in one click without AI", async () => {
    renderSession();
    fireEvent.click(screen.getByRole("button", { name: "פתח תיעוד בדיקה" }));
    const notes = await screen.findByPlaceholderText(
      "ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד...",
    );
    fireEvent.change(notes, { target: { value: "תועד תיאור חופשי של המפגש." } });
    fireEvent.click(screen.getByRole("button", { name: "שמור תיעוד מפגש" }));

    await waitFor(() => expect(mockSessionInsert).toHaveBeenCalledTimes(1));
    const inserted = mockSessionInsert.mock.calls[0][0][0];
    expect(inserted.observations).toContain("תועד תיאור חופשי של המפגש.");
    expect(mockInvokeSmartContent).not.toHaveBeenCalled();
    expect(inserted.observations).not.toContain("שיתוף פעולה:");
    expect(inserted.observations).not.toContain("מיקוד וריכוז:");
    expect(inserted.observations).not.toContain("התקדמות במפגש:");
    expect(mockChildrenUpdate).not.toHaveBeenCalled();
  });

  it("defaults recognized-profession sessions to free text and keeps notes across mode changes", async () => {
    renderSession([], "ריפוי בעיסוק");
    fireEvent.click(screen.getByRole("button", { name: "פתח תיעוד בדיקה" }));

    expect(screen.getByTestId("button-session-mode-free-text").getAttribute("aria-pressed")).toBe("true");
    const freeText = await screen.findByPlaceholderText(
      "ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד...",
    );
    fireEvent.change(freeText, { target: { value: "הערה שנשמרת במעבר בין המצבים." } });
    fireEvent.click(screen.getByTestId("button-session-mode-structured"));
    expect(
      (await screen.findByPlaceholderText(
        "תארי בקצרה: מה הילד ביצע, אילו אתגרים עלו בביצוע המטלה, כיצד הגיב לתיווך ולהתאמות, ומה נצפה בסיום...",
      ) as HTMLTextAreaElement).value,
    ).toBe("הערה שנשמרת במעבר בין המצבים.");
    fireEvent.change(
      screen.getByPlaceholderText(
        "תארי בקצרה: מה הילד ביצע, אילו אתגרים עלו בביצוע המטלה, כיצד הגיב לתיווך ולהתאמות, ומה נצפה בסיום...",
      ),
      { target: { value: "עדכון שנכתב בטופס המקצועי." } },
    );

    fireEvent.click(screen.getByTestId("button-session-mode-free-text"));
    expect(
      (screen.getByPlaceholderText(
        "ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד...",
      ) as HTMLTextAreaElement).value,
    ).toBe("עדכון שנכתב בטופס המקצועי.");
  });

  it("saves a structured profession note directly without invoking AI", async () => {
    renderSession([], "גננת");
    fireEvent.click(screen.getByRole("button", { name: "פתח תיעוד בדיקה" }));
    fireEvent.click(await screen.findByTestId("button-session-mode-structured"));
    const notes = await screen.findByPlaceholderText(
      "אפשר לתאר את הפעילות, השתתפות הילד/ה ומה נצפה בפועל.",
    );
    fireEvent.change(notes, { target: { value: "תיעוד מקצועי ללא סידור AI." } });
    fireEvent.click(screen.getByRole("button", { name: "שמור תיעוד מפגש" }));

    await waitFor(() => expect(mockSessionInsert).toHaveBeenCalledTimes(1));
    expect(mockSessionInsert.mock.calls[0][0][0].observations).toContain(
      "**מה התרחש במפגש?:** תיעוד מקצועי ללא סידור AI.",
    );
    expect(mockInvokeSmartContent).not.toHaveBeenCalled();
  });

  it("still saves therapist text after the optional AI helper fails", async () => {
    mockInvokeSmartContent.mockResolvedValue({
      data: null,
      error: { message: "AI unavailable" },
    });
    renderSession([], "ריפוי בעיסוק");
    fireEvent.click(screen.getByRole("button", { name: "פתח תיעוד בדיקה" }));
    const notes = await screen.findByPlaceholderText(
      "ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד...",
    );
    fireEvent.change(notes, { target: { value: "תיעוד ידני אחרי כשל AI." } });
    fireEvent.click(screen.getByTestId("button-session-compose-free-text"));
    await waitFor(() => expect(mockShowError).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: "שמור תיעוד מפגש" }));
    await waitFor(() => expect(mockSessionInsert).toHaveBeenCalledTimes(1));
    expect(mockSessionInsert.mock.calls[0][0][0].observations).toContain(
      "תיעוד ידני אחרי כשל AI.",
    );
  });

  it("opens an existing structured session in structured mode and restores its fields", async () => {
    render(
      <SessionDialog
        childId={CHILD_ID}
        childName="ילד בדיקה"
        profession="ריפוי בעיסוק"
        session={{
          id: "existing-structured-session",
          date: "2025-01-15T10:30:00.000Z",
          observations: [
            "**סביבת הפעילות:** חדר טיפולים בריפוי בעיסוק",
            "**תיאור מהלך המפגש וההתערבות (כתיבה חופשית):** תיעוד קודם שנשמר",
          ].join("\n"),
        }}
        open
        agreedGoals={[]}
        onSuccess={mockOnSuccess}
      />,
    );

    await waitFor(() =>
      expect(screen.getByTestId("button-session-mode-structured").getAttribute("aria-pressed"))
        .toBe("true"),
    );
    expect(screen.getAllByText("חדר טיפולים בריפוי בעיסוק").length).toBeGreaterThan(0);
    expect(
      (screen.getByPlaceholderText(
        "תארי בקצרה: מה הילד ביצע, אילו אתגרים עלו בביצוע המטלה, כיצד הגיב לתיווך ולהתאמות, ומה נצפה בסיום...",
      ) as HTMLTextAreaElement).value,
    ).toBe("תיעוד קודם שנשמר");
  });

  it("sends a selected goal as context for note improvement", async () => {
    renderSession([GOAL]);
    fireEvent.click(screen.getByRole("button", { name: "פתח תיעוד בדיקה" }));
    const notes = await screen.findByPlaceholderText(
      "ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד...",
    );
    fireEvent.change(notes, { target: { value: "הערה קצרה לשיפור." } });
    await screen.findByRole("button", { name: /סמן: להשתתף בפעילות משותפת/ });
    fireEvent.click(screen.getByRole("button", { name: /סמן: להשתתף בפעילות משותפת/ }));
    fireEvent.click(screen.getByTestId("button-session-compose-free-text"));

    await waitFor(() => expect(mockInvokeSmartContent).toHaveBeenCalledTimes(1));
    expect(mockInvokeSmartContent.mock.calls[0][0].sessionDraft).toMatchObject({
      notes: "הערה קצרה לשיפור.",
      goals: [GOAL.description],
    });
  });

  it("accepts a successful minimal session insert with null data and null error", async () => {
    mockSessionInsert.mockResolvedValue({ data: null, error: null });

    renderSession();
    await submitSession();

    await waitFor(() => {
      expect(mockOnSuccess).toHaveBeenCalledTimes(1);
      expect(mockChildrenUpdate).not.toHaveBeenCalled();
    });
    expect(screen.getByText("התיעוד נשמר.")).toBeTruthy();
    expect(mockShowSuccess).toHaveBeenCalledWith("המפגש תועד בהצלחה");
  });

  it("reopens a saved session with its selected local time across the spring DST change", async () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    mockSessionInsert.mockImplementation(async ([session]: [{ id: string; date: string; observations: string }]) => {
      mockSavedSession.current = { ...session };
      return { data: null, error: null };
    });

    const firstRender = render(
      <SessionDialog
        childId={CHILD_ID}
        childName="ילד בדיקה"
        defaultDate="2026-03-08"
        defaultTime="03:30"
        agreedGoals={[]}
        onSuccess={mockOnSuccess}
        trigger={<button type="button">פתח תיעוד בדיקה</button>}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "פתח תיעוד בדיקה" }));
    const notes = await screen.findByPlaceholderText(
      "ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד...",
    );
    fireEvent.change(notes, { target: { value: "מפגש שנבחר לאחר המעבר לשעון קיץ." } });
    fireEvent.click(screen.getByTestId("button-session-compose-free-text"));
    await waitFor(() => expect(mockInvokeSmartContent).toHaveBeenCalledTimes(1));
    fireEvent.change(notes, { target: { value: "מפגש שנבחר לאחר המעבר לשעון קיץ." } });
    for (const metric of ["cooperation", "focus", "progress"]) {
      fireEvent.click(screen.getByTestId(`button-session-metric-${metric}-3`));
    }
    fireEvent.click(await screen.findByRole("button", { name: "שמור תיעוד מפגש" }));

    await waitFor(() => expect(mockSessionInsert).toHaveBeenCalledTimes(1));
    expect(mockSavedSession.current).not.toBeNull();
    expect(mockSavedSession.current.date).toBe("2026-03-08T10:30:00.000Z");
    firstRender.unmount();

    render(
      <SessionDialog
        childId={CHILD_ID}
        childName="ילד בדיקה"
        session={mockSavedSession.current}
        agreedGoals={[]}
        onSuccess={mockOnSuccess}
        open
        onOpenChange={vi.fn()}
      />,
    );

    const reopenedDialog = await screen.findByRole("dialog");
    expect((reopenedDialog.querySelector("#session-date") as HTMLInputElement).value)
      .toBe("2026-03-08");
    expect((reopenedDialog.querySelector("#session-time") as HTMLInputElement).value)
      .toBe("03:30");
  });

  it("sends the free-text note to AI before saving and allows review", async () => {
    renderSession();
    fireEvent.click(screen.getByRole("button", { name: "פתח תיעוד בדיקה" }));
    const notes = await screen.findByPlaceholderText(
      "ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד...",
    );
    fireEvent.change(notes, { target: { value: "שיחקנו במשחק התאמה והיא ביקשה עוד סיבוב" } });
    fireEvent.click(screen.getByTestId("button-session-compose-free-text"));

    await waitFor(() => {
      expect(mockInvokeSmartContent).toHaveBeenCalledWith({
        type: "session_note_improvement",
        childId: CHILD_ID,
        sessionDraft: {
          notes: "שיחקנו במשחק התאמה והיא ביקשה עוד סיבוב",
          goals: [],
        },
      });
    });
    await waitFor(() => {
      expect((screen.getByLabelText("תיאור חופשי של המפגש") as HTMLTextAreaElement).value)
        .toBe("תיעוד מקצועי מסודר");
    });
    expect(screen.getByRole("button", { name: "שחזר את הטקסט המקורי" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "שמור תיעוד מפגש" })).toBeTruthy();
    expect(mockSessionInsert).not.toHaveBeenCalled();
  });

  it("stores selected agreed goal IDs and readable labels with the session", async () => {
    render(
      <SessionDialog
        childId={CHILD_ID}
        childName="ילד בדיקה"
        agreedGoals={[{
          id: "goal-agreed-1",
          description: "יבקש עזרה בזמן פעילות",
          profession: "קלינאית תקשורת",
          environment: "משחק חופשי",
        }]}
        onSuccess={mockOnSuccess}
        trigger={<button type="button">פתח תיעוד בדיקה</button>}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "פתח תיעוד בדיקה" }));
    fireEvent.click(await screen.findByRole("button", { name: /סמן: יבקש עזרה בזמן פעילות/ }));
    fireEvent.change(
      screen.getByPlaceholderText("ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד..."),
      { target: { value: "תרגלנו בקשת עזרה במשחק." } },
    );
    fireEvent.click(screen.getByTestId("button-session-compose-free-text"));
    await waitFor(() => expect(mockInvokeSmartContent).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByRole("button", { name: "שמור תיעוד מפגש" }));

    await waitFor(() => expect(mockSessionInsert).toHaveBeenCalledTimes(1));
    const observations = mockSessionInsert.mock.calls[0][0][0].observations as string;
    expect(observations).toContain("**מטרות שנעבדו:** goal-agreed-1");
    expect(observations).toContain("**מטרות מוסכמות:** יבקש עזרה בזמן פעילות");
    expect(observations).not.toContain("לא ניתן");
  });

  it("uses the dated occurrence as an idempotency key when creating a calendar note", async () => {
    render(
      <SessionDialog
        childId={CHILD_ID}
        childName="ילד בדיקה"
        defaultDate="2025-01-15"
        defaultTime="10:30"
        calendarOccurrenceId="occurrence-1"
        onSuccess={mockOnSuccess}
        trigger={<button type="button">פתח תיעוד בדיקה</button>}
      />,
    );
    await submitSession();
    const insertedRow = mockSessionInsert.mock.calls[0][0][0];
    expect(insertedRow).toMatchObject({
      id: "occurrence-1",
      calendar_occurrence_id: "occurrence-1",
      child_id: CHILD_ID,
    });
  });

  it.each(["PGRST116", "Success. No rows returned"])(
    "does not resolve a template save for %s",
    async (message) => {
      const client = {
        from: vi.fn(() => ({
          insert: vi.fn(async () => ({
            data: null,
            error: { message },
          })),
        })),
      };

      await expect(
        saveTemplateRow(client, { id: "template-1", name: "בדיקה" }),
      ).rejects.toMatchObject({ message });
    },
  );

  it("accepts a successful minimal template insert with null data and null error", async () => {
    const insert = vi.fn(async () => ({ data: null, error: null }));
    const client = {
      from: vi.fn(() => ({ insert })),
    };

    await expect(
      saveTemplateRow(client, { id: "template-1", name: "בדיקה" }),
    ).resolves.toBeUndefined();
    expect(insert).toHaveBeenCalledWith([{ id: "template-1", name: "בדיקה" }]);
  });
});