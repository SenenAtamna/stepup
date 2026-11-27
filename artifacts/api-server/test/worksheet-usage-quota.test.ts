import { describe, expect, it } from "vitest";
import {
  createWorksheetQuotaService,
  startOfWorksheetQuotaDay,
  WorksheetQuotaExceededError,
  type WorksheetQuotaStore,
} from "../src/lib/worksheet-usage-quota";

interface UsageRecord {
  id: string;
  therapistId: string;
  childId: string;
  createdAt: string;
  taskType: "visual_worksheet" | "annual_work_plan_quota";
}

function memoryStore(records: UsageRecord[] = []) {
  const store: WorksheetQuotaStore = {
    async countSince({ childId, since, taskTypes }) {
      return records.filter((record) =>
        record.childId === childId &&
        record.createdAt >= since &&
        taskTypes.includes(record.taskType),
      ).length;
    },
    async reserve({ reservationId, therapistId, childId, createdAt, taskType }) {
      records.push({ id: reservationId, therapistId, childId, createdAt, taskType });
    },
    async release({ reservationId }) {
      const index = records.findIndex((record) => record.id === reservationId);
      if (index >= 0) records.splice(index, 1);
    },
  };
  return { store, records };
}

describe("visual worksheet daily quota", () => {
  it("limits each child to five generated documents and rolls over at Israel midnight", async () => {
    let now = new Date("2026-06-01T20:59:00.000Z"); // 23:59 in Israel during DST
    const { store, records } = memoryStore();
    const quota = createWorksheetQuotaService(store, () => now);

    for (let index = 0; index < 5; index += 1) {
      await quota.reserve("therapist-1", "child-1");
    }
    await expect(quota.reserve("therapist-2", "child-1"))
      .rejects.toBeInstanceOf(WorksheetQuotaExceededError);
    expect(records).toHaveLength(5);

    await quota.reserve("therapist-1", "child-2");
    now = new Date("2026-06-01T21:00:00.000Z"); // midnight in Israel
    await quota.reserve("therapist-1", "child-1");
    expect(records.filter((record) => record.childId === "child-1")).toHaveLength(6);
  });

  it("uses Israel's daylight-saving offset when calculating the daily boundary", () => {
    expect(startOfWorksheetQuotaDay(new Date("2026-06-01T12:00:00.000Z")).toISOString())
      .toBe("2026-05-31T21:00:00.000Z");
    expect(startOfWorksheetQuotaDay(new Date("2026-01-01T12:00:00.000Z")).toISOString())
      .toBe("2025-12-31T22:00:00.000Z");
  });

  it("releases a reservation when generation fails so the quota remains available", async () => {
    const { store, records } = memoryStore();
    const quota = createWorksheetQuotaService(store, () => new Date("2026-06-01T12:00:00.000Z"));
    const reservation = await quota.reserve("therapist-1", "child-1");
    await quota.release("therapist-1", "child-1", reservation);
    expect(records).toHaveLength(0);
    expect((await quota.reserve("therapist-1", "child-1")).remaining).toBe(4);
  });

  it("never grants more than five reservations across independent server instances", async () => {
    const { store, records } = memoryStore();
    const now = () => new Date("2026-06-01T12:00:00.000Z");
    const replicas = [
      createWorksheetQuotaService(store, now),
      createWorksheetQuotaService(store, now),
    ];
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, (_, index) =>
        replicas[index % replicas.length].reserve("therapist-1", "child-1"),
      ),
    );

    expect(results.filter((result) => result.status === "fulfilled").length).toBeLessThanOrEqual(5);
    expect(records.length).toBeLessThanOrEqual(5);
  });

  it("shares the same daily cap between worksheet and annual-plan generations", async () => {
    const { store, records } = memoryStore();
    const quota = createWorksheetQuotaService(store, () => new Date("2026-06-01T12:00:00.000Z"));
    for (let index = 0; index < 4; index += 1) {
      await quota.reserve("therapist-1", "child-1");
    }
    const planReservation = await quota.reserve(
      "therapist-1",
      "child-1",
      "annual_work_plan_quota",
    );
    expect(planReservation.used).toBe(5);
    await expect(quota.reserve("therapist-1", "child-1"))
      .rejects.toBeInstanceOf(WorksheetQuotaExceededError);
    expect(records.map((record) => record.taskType).filter((type) => type === "annual_work_plan_quota"))
      .toHaveLength(1);
  });
});
