// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { invokeApi, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

import AdminLegacyTrialCleanup, {
  buildLegacyTrialCleanupResultCsv,
  buildLegacyTrialReviewCsv,
} from "@/pages/admin/AdminLegacyTrialCleanup";

const previewProfiles = [
  {
    id: "profile-a",
    subscription_status: "trial",
    subscription_expires_at: "2026-09-01T00:00:00.000Z",
    payment_method: "bit",
    payment_status: "pending",
    payment_notes: "בדיקה",
  },
  {
    id: "profile-b",
    subscription_status: "trial",
    subscription_expires_at: null,
    payment_method: null,
    payment_status: "unpaid",
    payment_notes: null,
  },
];

let currentPreviewProfiles = previewProfiles;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((promiseResolve) => {
    resolve = promiseResolve;
  });
  return { promise, resolve };
}

beforeEach(() => {
  cleanup();
  invokeApi.mockReset();
  showError.mockReset();
  showSuccess.mockReset();
  currentPreviewProfiles = previewProfiles;
  invokeApi.mockImplementation(async (_route: string, body: { action: string; page?: number; page_size?: number; profile_ids?: string[]; profile_id_search?: string; payment_status?: string; payment_method?: string; expiration_filter?: string }) => {
    if (body.action === "preview") {
      const scopedProfiles = body.profile_ids
        ? currentPreviewProfiles.filter((profile) => body.profile_ids?.includes(profile.id))
        : currentPreviewProfiles;
      const filtered = scopedProfiles.filter((profile) => {
        const search = body.profile_id_search?.trim().toLocaleLowerCase() ?? "";
        const paymentStatus = body.payment_status ?? "all";
        const paymentMethod = body.payment_method ?? "all";
        const expirationFilter = body.expiration_filter ?? "all";
        const expiry = profile.subscription_expires_at ? Date.parse(profile.subscription_expires_at) : null;
        return (
          profile.id.toLocaleLowerCase().includes(search) &&
          (paymentStatus === "all" ||
            (paymentStatus === "__none__" ? !profile.payment_status : profile.payment_status === paymentStatus)) &&
          (paymentMethod === "all" ||
            (paymentMethod === "__none__" ? !profile.payment_method : profile.payment_method === paymentMethod)) &&
          (expirationFilter === "all" ||
            (expirationFilter === "none" ? expiry === null : expirationFilter === "expired" ? expiry !== null && expiry <= Date.now() : expiry !== null && expiry > Date.now()))
        );
      });
      const page = body.page ?? 1;
      const pageSize = body.page_size ?? 50;
      const pageProfiles = filtered.slice((page - 1) * pageSize, page * pageSize);
      return {
        data: {
          action: "preview",
          profiles: pageProfiles,
          profile_ids: pageProfiles.map((profile) => profile.id),
          count: filtered.length,
          total_count: filtered.length,
          scope_count: scopedProfiles.length,
          page,
          page_size: pageSize,
        },
        error: null,
      };
    }
    if (body.action === "history") {
      return {
        data: {
          action: "history",
          runs: [
            {
              id: "audit-1",
              profile_ids: ["profile-a", "profile-b"],
              changed_profile_ids: ["profile-a"],
              changed_count: 1,
              executed_at: "2026-09-18T10:00:00.000Z",
            },
          ],
        },
        error: null,
      };
    }
    return {
      data: {
        action: "execute",
        profile_ids: ["profile-a"],
        changed_profile_ids: ["profile-a"],
        changed_count: 1,
        executed_at: "2026-09-19T10:20:30.000Z",
      },
      error: null,
    };
  });
});



describe("AdminLegacyTrialCleanup", () => {
  it("exports review entitlement fields with CSV-safe values", () => {
    const csv = buildLegacyTrialReviewCsv([
      {
        ...previewProfiles[0],
        id: "=profile-a",
        payment_notes: 'note, "quoted"',
      },
    ]);

    expect(csv).toContain('"\'=profile-a"');
    expect(csv).toContain('"note, ""quoted"""');
    expect(csv).toContain("סטטוס מנוי");
    expect(csv).not.toContain("access_token");
  });

  it("builds a cleanup result export with submitted IDs, changed IDs, count, and execution time", () => {
    const csv = buildLegacyTrialCleanupResultCsv({
      profileIds: ["profile-a", "profile-b"],
      changedProfileIds: ["profile-a"],
      changedCount: 1,
      executedAt: "2026-09-19T10:20:30.000Z",
    });

    expect(csv).toContain('"מזהים שנשלחו לביצוע","profile-a, profile-b"');
    expect(csv).toContain('"מזהים ששונו","profile-a"');
    expect(csv).toContain('"מספר שינויים","1"');
    expect(csv).toContain('"זמן ביצוע","2026-09-19T10:20:30.000Z"');
  });

  it("confirms and executes only the selected profile IDs, then shows the API result", async () => {
    let exportedBlob: Blob | undefined;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const createObjectURL = vi.fn((blob: Blob) => {
      exportedBlob = blob;
      return "blob:legacy-trial-cleanup-result";
    });
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={["/admin/legacy-trial-cleanup"]}>
        <AdminLegacyTrialCleanup />
      </MemoryRouter>,
    );

    await waitFor(() => {
      const previewTable = screen.getByRole("table");
      expect(within(previewTable).getByText("profile-a")).toBeTruthy();
      expect(within(previewTable).getByText("profile-b")).toBeTruthy();
    });
    expect(
      (screen.getByRole("button", { name: "המשך לניקוי (0)" }) as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(screen.getByRole("checkbox", { name: "בחר פרופיל profile-a" }));
    fireEvent.click(screen.getByRole("button", { name: "המשך לניקוי (1)" }));

    expect(screen.getByRole("heading", { name: "אישור ניקוי חשבונות ניסיון" })).toBeTruthy();
    expect(screen.getByText("profile-a", { selector: "code" })).toBeTruthy();
    expect(screen.queryByText("profile-b", { selector: "code" })).toBeNull();
    expect(invokeApi).toHaveBeenCalledWith(
      "admin/legacy-trial-migration",
      expect.objectContaining({
        action: "preview",
        page: 1,
        page_size: 50,
        payment_status: "all",
        payment_method: "all",
        expiration_filter: "all",
      }),
    );
    expect(invokeApi).toHaveBeenCalledWith("admin/legacy-trial-migration", { action: "history" });

    fireEvent.click(screen.getByRole("button", { name: "אשר ובצע ניקוי" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("admin/legacy-trial-migration", {
        action: "execute",
        profile_ids: ["profile-a"],
      });
    });
    expect(showSuccess).toHaveBeenCalledWith("הניקוי הושלם עבור 1 חשבונות");
    expect(screen.getByRole("heading", { name: "תוצאת הניקוי" })).toBeTruthy();
    expect(document.body.textContent).toContain("1 פרופילים ששונו מתוך 1 מזהים שנשלחו לביצוע.");
    expect(document.body.textContent).toContain("זמן ביצוע");
    expect(document.body.textContent).toContain("19 בספט׳ 2026, 13:20");
    expect(screen.getAllByText("profile-a").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "ייצוא תוצאת הניקוי" }));

    expect(anchorClick).toHaveBeenCalledOnce();
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:legacy-trial-cleanup-result");
    expect(exportedBlob).toBeDefined();
    expect(await exportedBlob!.text()).toContain('"זמן ביצוע","2026-09-19T10:20:30.000Z"');

    anchorClick.mockRestore();
    if (originalCreateObjectURL) {
      Object.defineProperty(URL, "createObjectURL", {
        configurable: true,
        value: originalCreateObjectURL,
      });
    } else {
      Reflect.deleteProperty(URL, "createObjectURL");
    }
    if (originalRevokeObjectURL) {
      Object.defineProperty(URL, "revokeObjectURL", {
        configurable: true,
        value: originalRevokeObjectURL,
      });
    } else {
      Reflect.deleteProperty(URL, "revokeObjectURL");
    }
    expect(showError).not.toHaveBeenCalled();
  });

  it("shows prior cleanup runs with submitted and changed IDs", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/legacy-trial-cleanup"]}>
        <AdminLegacyTrialCleanup />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("היסטוריית ביצועי הניקוי")).toBeTruthy());
    expect(screen.getByText("ריצה 1")).toBeTruthy();
    expect(screen.getAllByText("profile-a").length).toBeGreaterThan(0);
    expect(screen.getAllByText("profile-b").length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain("1 שינויים מתוך 2 מזהים");
  });

  it("filters the local preview while preserving hidden selections in the confirmation scope", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/legacy-trial-cleanup"]}>
        <AdminLegacyTrialCleanup />
      </MemoryRouter>,
    );

    await waitFor(() => expect(within(screen.getByRole("table")).getByText("profile-a")).toBeTruthy());
    fireEvent.change(screen.getByRole("combobox", { name: "סינון לפי סטטוס תשלום" }), {
      target: { value: "unpaid" },
    });
    await waitFor(() => {
      const table = screen.getByRole("table");
      expect(within(table).queryByText("profile-a")).toBeNull();
      expect(within(table).getByText("profile-b")).toBeTruthy();
    });

    fireEvent.change(screen.getByRole("combobox", { name: "סינון לפי סטטוס תשלום" }), {
      target: { value: "all" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "סינון לפי אמצעי תשלום" }), {
      target: { value: "bit" },
    });
    await waitFor(() => {
      const table = screen.getByRole("table");
      expect(within(table).getByText("profile-a")).toBeTruthy();
      expect(within(table).queryByText("profile-b")).toBeNull();
    });

    fireEvent.change(screen.getByRole("combobox", { name: "סינון לפי אמצעי תשלום" }), {
      target: { value: "all" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "סינון לפי תוקף" }), {
      target: { value: "expired" },
    });
    await waitFor(() => {
      const table = screen.getByRole("table");
      expect(within(table).getByText("profile-a")).toBeTruthy();
      expect(within(table).queryByText("profile-b")).toBeNull();
    });

    fireEvent.click(screen.getByRole("checkbox", { name: "בחר פרופיל profile-a" }));
    fireEvent.change(screen.getByRole("combobox", { name: "סינון לפי תוקף" }), {
      target: { value: "none" },
    });
    await waitFor(() => {
      const table = screen.getByRole("table");
      expect(within(table).queryByText("profile-a")).toBeNull();
      expect(within(table).getByText("profile-b")).toBeTruthy();
    });
    expect(screen.getByRole("button", { name: "המשך לניקוי (1)" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "המשך לניקוי (1)" }));
    expect(screen.getByText("profile-a", { selector: "code" })).toBeTruthy();
    expect(screen.queryByText("profile-b", { selector: "code" })).toBeNull();
    expect(invokeApi).toHaveBeenCalledWith("admin/legacy-trial-migration", {
      action: "history",
    });
  });

  it("searches profile IDs locally, combines with filters, and preserves selections", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/legacy-trial-cleanup"]}>
        <AdminLegacyTrialCleanup />
      </MemoryRouter>,
    );

    await waitFor(() => expect(within(screen.getByRole("table")).getByText("profile-a")).toBeTruthy());
    const search = screen.getByRole("searchbox", { name: "חיפוש לפי מזהה פרופיל" });
    fireEvent.change(search, { target: { value: "PROFILE-A" } });
    await waitFor(() => {
      const table = screen.getByRole("table");
      expect(within(table).getByText("profile-a")).toBeTruthy();
      expect(within(table).queryByText("profile-b")).toBeNull();
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "בחר פרופיל profile-a" }));

    fireEvent.change(screen.getByRole("combobox", { name: "סינון לפי סטטוס תשלום" }), {
      target: { value: "unpaid" },
    });
    await waitFor(() => expect(screen.getByText("אין פרופילים התואמים לחיפוש ולמסננים שנבחרו.")).toBeTruthy());
    expect(screen.getByRole("button", { name: "המשך לניקוי (1)" })).toBeTruthy();

    fireEvent.change(screen.getByRole("combobox", { name: "סינון לפי סטטוס תשלום" }), {
      target: { value: "all" },
    });
    fireEvent.change(search, { target: { value: "profile-b" } });
    await waitFor(() => {
      expect(within(screen.getByRole("table")).getByText("profile-b")).toBeTruthy();
      expect(within(screen.getByRole("table")).queryByText("profile-a")).toBeNull();
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "בחר פרופיל profile-b" }));

    fireEvent.change(search, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "המשך לניקוי (2)" }));
    expect(screen.getByText("profile-a", { selector: "code" })).toBeTruthy();
    expect(screen.getByText("profile-b", { selector: "code" })).toBeTruthy();
    expect(invokeApi).toHaveBeenCalledWith("admin/legacy-trial-migration", {
      action: "history",
    });
  });

  it("retains selections after refresh and requires review of changed and removed profiles", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/legacy-trial-cleanup"]}>
        <AdminLegacyTrialCleanup />
      </MemoryRouter>,
    );

    await waitFor(() => expect(within(screen.getByRole("table")).getByText("profile-a")).toBeTruthy());
    fireEvent.click(screen.getByRole("checkbox", { name: "בחר פרופיל profile-a" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "בחר פרופיל profile-b" }));

    currentPreviewProfiles = [
      {
        ...previewProfiles[0],
        subscription_status: "active",
        subscription_expires_at: "2026-10-01T00:00:00.000Z",
        payment_method: "bank_transfer",
        payment_status: "paid",
        payment_notes: "עודכן",
      },
    ];
    fireEvent.click(screen.getByRole("button", { name: "רענן תצוגה" }));

    await waitFor(() => {
      expect(screen.getByText("הבחירה נשמרה, אבל חלק מהפרופילים השתנו מאז הבחירה")).toBeTruthy();
      expect(screen.getByRole("button", { name: "המשך לניקוי (2)" })).toBeTruthy();
    });
    expect(screen.getByText("profile-a", { selector: "span" })).toBeTruthy();
    expect(screen.getByText("profile-b", { selector: "span" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "המשך לניקוי (2)" }));
    const confirmationDialog = screen.getByRole("alertdialog");
    expect(within(confirmationDialog).getByText("פרופילים שהשתנו מאז הבחירה:")).toBeTruthy();
    expect(within(confirmationDialog).getByText("פרופילים שלא נמצאו לאחר הרענון:")).toBeTruthy();
    const changedValuesTable = within(confirmationDialog).getByRole("table");
    expect(within(changedValuesTable).getByText("סטטוס מנוי")).toBeTruthy();
    expect(within(changedValuesTable).getByText("תקופת ניסיון")).toBeTruthy();
    expect(within(changedValuesTable).getByText("פעיל")).toBeTruthy();
    expect(within(changedValuesTable).getByText("תוקף עד")).toBeTruthy();
    expect(within(changedValuesTable).getByText("1 בספט׳ 2026")).toBeTruthy();
    expect(within(changedValuesTable).getByText("1 באוק׳ 2026")).toBeTruthy();
    expect(within(changedValuesTable).getByText("אמצעי תשלום")).toBeTruthy();
    expect(within(changedValuesTable).getByText("bit")).toBeTruthy();
    expect(within(changedValuesTable).getByText("bank_transfer")).toBeTruthy();
    expect(within(changedValuesTable).getByText("סטטוס תשלום")).toBeTruthy();
    expect(within(changedValuesTable).getByText("ממתין")).toBeTruthy();
    expect(within(changedValuesTable).getByText("שולם")).toBeTruthy();
    expect(within(changedValuesTable).getByText("הערות תשלום")).toBeTruthy();
    expect(within(changedValuesTable).getByText("בדיקה")).toBeTruthy();
    expect(within(changedValuesTable).getByText("עודכן")).toBeTruthy();

    const executeButton = screen.getByRole("button", { name: "אשר ובצע ניקוי" }) as HTMLButtonElement;
    expect(executeButton.disabled).toBe(true);
    expect(invokeApi).not.toHaveBeenCalledWith("admin/legacy-trial-migration", {
      action: "execute",
      profile_ids: ["profile-a", "profile-b"],
    });

    fireEvent.click(screen.getByRole("checkbox", { name: "אישור בדיקת פרופילים שהשתנו" }));
    expect(executeButton.disabled).toBe(false);
    fireEvent.click(executeButton);

    await waitFor(() =>
      expect(invokeApi).toHaveBeenCalledWith("admin/legacy-trial-migration", {
        action: "execute",
        profile_ids: ["profile-a", "profile-b"],
      }),
    );
  });

  it("limits large previews to one page while preserving the complete selection scope", async () => {
    const largeProfiles = Array.from({ length: 105 }, (_, index) => ({
      ...previewProfiles[0],
      id: `profile-${index + 1}`,
    }));
    invokeApi.mockImplementation(async (_route: string, body: { action: string; page?: number; page_size?: number; profile_id_search?: string }) => {
      if (body.action === "preview") {
        const page = body.page ?? 1;
        const pageSize = body.page_size ?? 50;
        const search = body.profile_id_search?.trim().toLocaleLowerCase() ?? "";
        const filteredProfiles = largeProfiles.filter((profile) =>
          profile.id.toLocaleLowerCase().includes(search),
        );
        const pageProfiles = filteredProfiles.slice((page - 1) * pageSize, page * pageSize);
        return {
          data: {
            action: "preview",
            profiles: pageProfiles,
            profile_ids: pageProfiles.map((profile) => profile.id),
            count: filteredProfiles.length,
            total_count: filteredProfiles.length,
            scope_count: 105,
            page,
            page_size: pageSize,
          },
          error: null,
        };
      }
      if (body.action === "history") {
        return { data: { action: "history", runs: [] }, error: null };
      }
      return { data: null, error: null };
    });

    render(
      <MemoryRouter initialEntries={["/admin/legacy-trial-cleanup"]}>
        <AdminLegacyTrialCleanup />
      </MemoryRouter>,
    );

    await waitFor(() => expect(within(screen.getByRole("table")).getByText("profile-1")).toBeTruthy());
    const previewTable = screen.getByRole("table");
    expect(within(previewTable).getByText("profile-50")).toBeTruthy();
    expect(within(previewTable).queryByText("profile-51")).toBeNull();
    expect(screen.getByText("עמוד 1 מתוך 3")).toBeTruthy();

    fireEvent.click(screen.getByRole("checkbox", { name: "בחר פרופיל profile-1" }));
    fireEvent.click(screen.getByRole("button", { name: "לעמוד הבא" }));
    await waitFor(() => {
      expect(within(screen.getByRole("table")).getByText("profile-51")).toBeTruthy();
      expect(within(screen.getByRole("table")).queryByText("profile-1")).toBeNull();
    });

    fireEvent.click(screen.getByRole("checkbox", { name: "בחר את כל הפרופילים בעמוד הנוכחי" }));
    expect(screen.getByRole("button", { name: "המשך לניקוי (51)" })).toBeTruthy();

    fireEvent.change(screen.getByRole("searchbox", { name: "חיפוש לפי מזהה פרופיל" }), {
      target: { value: "profile-105" },
    });
    await waitFor(() => expect(within(screen.getByRole("table")).getByText("profile-105")).toBeTruthy());
    expect(screen.getByRole("button", { name: "המשך לניקוי (51)" })).toBeTruthy();

    fireEvent.change(screen.getByRole("searchbox", { name: "חיפוש לפי מזהה פרופיל" }), {
      target: { value: "" },
    });
    await waitFor(() => expect(within(screen.getByRole("table")).getByText("profile-1")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "לעמוד הבא" }));
    await waitFor(() => expect(within(screen.getByRole("table")).getByText("profile-51")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "המשך לניקוי (51)" }));

    expect(screen.getByText("profile-1", { selector: "code" })).toBeTruthy();
    expect(screen.getByText("profile-51", { selector: "code" })).toBeTruthy();
    expect(screen.getByText("profile-100", { selector: "code" })).toBeTruthy();
    expect(screen.queryByText("profile-2", { selector: "code" })).toBeNull();
  });

  it("reconciles selections beyond the 500-profile refresh batch and executes every selected ID", async () => {
    const largeProfiles = Array.from({ length: 505 }, (_, index) => ({
      ...previewProfiles[0],
      id: `profile-${index + 1}`,
    }));
    invokeApi.mockImplementation(async (_route: string, body: { action: string; page?: number; page_size?: number; profile_ids?: string[]; profile_id_search?: string }) => {
      if (body.action === "preview") {
        const scopedProfiles = body.profile_ids
          ? largeProfiles.filter((profile) => body.profile_ids?.includes(profile.id))
          : largeProfiles;
        const page = body.page ?? 1;
        const pageSize = body.page_size ?? 50;
        const search = body.profile_id_search?.trim().toLocaleLowerCase() ?? "";
        const filteredProfiles = scopedProfiles.filter((profile) => profile.id.toLocaleLowerCase().includes(search));
        const pageProfiles = filteredProfiles.slice((page - 1) * pageSize, page * pageSize);
        return {
          data: {
            action: "preview",
            profiles: pageProfiles,
            profile_ids: pageProfiles.map((profile) => profile.id),
            count: filteredProfiles.length,
            total_count: filteredProfiles.length,
            scope_count: largeProfiles.length,
            page,
            page_size: pageSize,
          },
          error: null,
        };
      }
      if (body.action === "history") {
        return { data: { action: "history", runs: [] }, error: null };
      }
      return {
        data: {
          action: "execute",
          profile_ids: body.profile_ids,
          changed_profile_ids: body.profile_ids,
          changed_count: body.profile_ids?.length ?? 0,
          executed_at: "2026-09-19T10:20:30.000Z",
        },
        error: null,
      };
    });

    render(
      <MemoryRouter initialEntries={["/admin/legacy-trial-cleanup"]}>
        <AdminLegacyTrialCleanup />
      </MemoryRouter>,
    );

    await waitFor(() => expect(within(screen.getByRole("table")).getByText("profile-1")).toBeTruthy());
    const pageCount = Math.ceil(largeProfiles.length / 50);
    for (let page = 1; page <= pageCount; page += 1) {
      if (page > 1) {
        fireEvent.click(screen.getByRole("button", { name: "לעמוד הבא" }));
        await waitFor(() =>
          expect(within(screen.getByRole("table")).getByText(`profile-${(page - 1) * 50 + 1}`)).toBeTruthy(),
        );
      }
      fireEvent.click(screen.getByRole("checkbox", { name: "בחר את כל הפרופילים בעמוד הנוכחי" }));
    }

    const selectedIds = largeProfiles.map((profile) => profile.id);
    expect(screen.getByRole("button", { name: "המשך לניקוי (505)" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "רענן תצוגה" }));
    await waitFor(() =>
      expect(
        invokeApi.mock.calls.some(([, body]) => {
          return (
            body.action === "preview" &&
            body.profile_ids?.length === 505 &&
            body.page === 2 &&
            body.page_size === 500
          );
        }),
      ).toBe(true),
    );

    fireEvent.click(screen.getByRole("button", { name: "המשך לניקוי (505)" }));
    expect(screen.getByText("505 מזהים יישלחו לביצוע:")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "אשר ובצע ניקוי" }));

    await waitFor(() =>
      expect(invokeApi).toHaveBeenCalledWith("admin/legacy-trial-migration", {
        action: "execute",
        profile_ids: selectedIds,
      }),
    );
  });

  it("ignores a late older refresh so newer discrepancy warnings and selections remain authoritative", async () => {
    const originalProfileA = previewProfiles[0];
    const originalProfileB = previewProfiles[1];
    const changedProfileA = {
      ...originalProfileA,
      subscription_status: "active",
      subscription_expires_at: "2026-10-01T00:00:00.000Z",
    };
    const oldRefreshMain = deferred<{ data: unknown; error: null }>();
    const newRefreshMain = deferred<{ data: unknown; error: null }>();
    const oldRefreshSelected = deferred<{ data: unknown; error: null }>();
    const newRefreshSelected = deferred<{ data: unknown; error: null }>();
    let initialPreview = true;
    let mainRefreshIndex = 0;
    let selectedRefreshIndex = 0;
    const previewResponse = (
      profiles: Array<{
        id: string;
        subscription_status: string | null;
        subscription_expires_at: string | null;
        payment_method: string | null;
        payment_status: string | null;
        payment_notes: string | null;
      }>,
    ) => ({
      data: {
        action: "preview",
        profiles,
        profile_ids: profiles.map((profile) => profile.id),
        count: profiles.length,
        total_count: profiles.length,
        scope_count: profiles.length,
        page: 1,
        page_size: 50,
      },
      error: null as null,
    });

    invokeApi.mockImplementation((_route: string, body: { action: string; profile_ids?: string[] }) => {
      if (body.action === "history") {
        return Promise.resolve({ data: { action: "history", runs: [] }, error: null });
      }
      if (body.action === "preview" && body.profile_ids) {
        const response = [oldRefreshSelected, newRefreshSelected][selectedRefreshIndex];
        selectedRefreshIndex += 1;
        return response?.promise ?? Promise.resolve(previewResponse([changedProfileA, originalProfileB]));
      }
      if (body.action === "preview") {
        if (initialPreview) {
          initialPreview = false;
          return Promise.resolve(previewResponse(previewProfiles));
        }
        const response = [oldRefreshMain, newRefreshMain][mainRefreshIndex];
        mainRefreshIndex += 1;
        return response?.promise ?? Promise.resolve(previewResponse([changedProfileA, originalProfileB]));
      }
      if (body.action === "execute") {
        return Promise.resolve({
          data: {
            action: "execute",
            profile_ids: body.profile_ids,
            changed_profile_ids: body.profile_ids,
            changed_count: body.profile_ids?.length ?? 0,
            executed_at: "2026-09-19T10:20:30.000Z",
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    render(
      <MemoryRouter initialEntries={["/admin/legacy-trial-cleanup"]}>
        <AdminLegacyTrialCleanup />
      </MemoryRouter>,
    );

    await waitFor(() => expect(within(screen.getByRole("table")).getByText("profile-a")).toBeTruthy());
    fireEvent.click(screen.getByRole("checkbox", { name: "בחר פרופיל profile-a" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "בחר פרופיל profile-b" }));

    fireEvent.change(screen.getByRole("combobox", { name: "סינון לפי סטטוס תשלום" }), {
      target: { value: "paid" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "סינון לפי סטטוס תשלום" }), {
      target: { value: "all" },
    });
    await waitFor(() => {
      expect(mainRefreshIndex).toBe(2);
      expect(selectedRefreshIndex).toBe(2);
    });

    newRefreshSelected.resolve(previewResponse([changedProfileA, originalProfileB]));
    newRefreshMain.resolve(previewResponse([changedProfileA, originalProfileB]));
    await waitFor(() => {
      const discrepancyAlert = screen.getByRole("alert");
      expect(within(discrepancyAlert).getByText("profile-a")).toBeTruthy();
      expect(within(discrepancyAlert).queryByText("profile-b")).toBeNull();
      expect(screen.getByRole("button", { name: "המשך לניקוי (2)" })).toBeTruthy();
    });

    oldRefreshSelected.resolve(previewResponse([originalProfileA]));
    oldRefreshMain.resolve(previewResponse([originalProfileA]));
    await waitFor(() => {
      const discrepancyAlert = screen.getByRole("alert");
      expect(within(discrepancyAlert).getByText("profile-a")).toBeTruthy();
      expect(within(discrepancyAlert).queryByText("profile-b")).toBeNull();
    });

    fireEvent.click(screen.getByRole("button", { name: "המשך לניקוי (2)" }));
    const confirmationDialog = screen.getByRole("alertdialog");
    expect(within(confirmationDialog).getByText("פרופילים שהשתנו מאז הבחירה:")).toBeTruthy();
    expect(within(confirmationDialog).queryByText("פרופילים שלא נמצאו לאחר הרענון:")).toBeNull();
    fireEvent.click(within(confirmationDialog).getByRole("checkbox", { name: "אישור בדיקת פרופילים שהשתנו" }));
    fireEvent.click(within(confirmationDialog).getByRole("button", { name: "אשר ובצע ניקוי" }));

    await waitFor(() =>
      expect(invokeApi).toHaveBeenCalledWith("admin/legacy-trial-migration", {
        action: "execute",
        profile_ids: ["profile-a", "profile-b"],
      }),
    );
  });
});