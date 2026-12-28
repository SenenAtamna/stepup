import { describe, expect, it } from "vitest";
import {
  assertToastGeometry,
  runBrowserUiQaFlows,
  type QaDialogInput,
  type QaDialogResult,
  type QaToastGeometry,
  type QaUiBrowserDriver,
} from "../src/lib/qa-agent/browser-ui-flows";
import { QaRunRecorder } from "../src/lib/qa-agent/recorder";
import type { QaActionRecord } from "../src/lib/qa-agent/types";

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height });

const GOOD: QaToastGeometry = {
  viewportWidth: 390,
  viewportHeight: 844,
  direction: "rtl",
  lineCount: 3,
  toast: rect(16, 80, 358, 112),
  closeButton: rect(321, 89, 44, 44),
  icon: rect(300, 128, 16, 16),
};

type Faults = { falseCheckmark?: boolean; summaryMarksDomain?: boolean; zeroAge?: boolean };

function harness(faults: Faults = {}) {
  const records: QaActionRecord[] = [];
  const professions: unknown[] = [];
  const children = new Map<string, Record<string, unknown>>();
  const session = {
    journal: { actions: records },
    recorder: new QaRunRecorder(records),
    recordChild: async () => {},
  };
  const ui: QaUiBrowserDriver = {
    measureToastGeometry: async () => GOOD,
    driveEditChildDialog: async (input: QaDialogInput): Promise<QaDialogResult> => {
      const answered = input.domains.some((domain) => domain.answer);
      if (input.ageToEnter !== undefined) children.get(input.childId)!.age = input.ageToEnter;
      return {
        initialAge: input.ageToEnter === undefined ? "99" : faults.zeroAge ? "0" : "",
        ageMessage: "חסר גיל תקין",
        ageEditable: true,
        blockedWithoutAge: true,
        domainMarks: Object.fromEntries(input.domains.map((domain) =>
          [domain.id, domain.answer || Boolean(faults.summaryMarksDomain)])),
        saveEnabled: answered,
        gate: answered
          ? faults.falseCheckmark
            ? { status: 400, body: { code: "selected_profile_domains_incomplete" } }
            : { status: 200, body: { reason: "insufficient_bank" } }
          : null,
      };
    },
  };
  const driver = {
    request: async ({ path, body }: { path: string; body?: unknown }) => {
      if (path === "/api/profile") {
        professions.push((body as { profession: unknown }).profession);
        return { status: 200, json: {} };
      }
      if (path === "/api/children") {
        const id = `child-${children.size}`;
        children.set(id, {});
        return { status: 200, json: { child: { id } } };
      }
      const notes = String(children.get((body as { childId: string }).childId)?.sensory_notes);
      return { status: 400, json: { missingAge: false, missingDomainIds: notes.split(" ")[1].split(",") } };
    },
    seedChildColumns: async (id: string, columns: Record<string, unknown>) => {
      Object.assign(children.get(id)!, columns);
    },
    readChild: async (id: string) => children.get(id) ?? null,
  };
  const run = () => runBrowserUiQaFlows({
    session: session as never,
    ui,
    driver: driver as never,
    fixtures: { therapistProfile: { profession: "מקור" }, child: {} } as never,
  });
  return { run, records, professions };
}

describe("browser UI QA flows", () => {
  it("records five Hebrew steps and restores the profession", async () => {
    const { run, records, professions } = harness();
    await expect(run()).resolves.toEqual({ recordedSteps: 5 });
    expect(records.every((record) => record.status === "confirmed")).toBe(true);
    expect(records[0].confirmation).toContain("44x44");
    expect(professions.at(-1)).toBe("מקור");
  });

  it.each([
    [{ falseCheckmark: true }, /השרת השיב HTTP 400/],
    [{ summaryMarksDomain: true }, /שדות הסיכום/],
    [{ zeroAge: true }, /הוצג כ-0/],
  ])("fails on %o and restores the profession", async (faults, message) => {
    const { run, professions } = harness(faults);
    await expect(run()).rejects.toThrow(message);
    expect(professions.at(-1)).toBe("מקור");
  });

  it.each([
    ["small close target", { closeButton: rect(321, 89, 24, 24) }, /קטן מדי/],
    ["corner overflow", { closeButton: rect(340, 72, 44, 44) }, /חורג/],
    ["icon overlap", { icon: rect(330, 100, 16, 16) }, /חופף/],
  ])("rejects a toast with %s", (_name, change, message) => {
    expect(() => assertToastGeometry({ ...GOOD, ...change })).toThrow(message);
  });
});
