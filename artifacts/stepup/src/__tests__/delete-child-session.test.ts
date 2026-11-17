import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockMaybeSingle, mockFrom } = vi.hoisted(() => {
  const query: any = {
    eq: vi.fn(() => query),
    select: vi.fn(() => query),
    maybeSingle: vi.fn(),
  };
  const from = vi.fn(() => ({ delete: vi.fn(() => query) }));
  return { mockMaybeSingle: query.maybeSingle, mockFrom: from };
});

vi.mock("@/lib/supabase", () => ({
  supabase: { from: mockFrom },
}));

import { deleteUnlockedChildSession } from "@/utils/delete-child-session";

describe("deleteUnlockedChildSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("confirms deletion only when the database returns the deleted row", async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(deleteUnlockedChildSession("child-1", "session-1")).resolves.toEqual({
      deleted: false,
      error: null,
    });
  });

  it("returns success after a matching unlocked session is deleted", async () => {
    mockMaybeSingle.mockResolvedValue({ data: { id: "session-1" }, error: null });

    await expect(deleteUnlockedChildSession("child-1", "session-1")).resolves.toEqual({
      deleted: true,
      error: null,
    });
    expect(mockFrom).toHaveBeenCalledWith("sessions");
  });

  it("does not report success when the delete query returns an error", async () => {
    const error = new Error("delete failed");
    mockMaybeSingle.mockResolvedValue({ data: { id: "session-1" }, error });

    await expect(deleteUnlockedChildSession("child-1", "session-1")).resolves.toEqual({
      deleted: false,
      error,
    });
  });
});
