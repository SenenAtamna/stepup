import { deflateRawSync } from "node:zlib";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertIsolatedQaEnvironment,
  buildQaAgentSummaryEmail,
  cleanupQaRunResources,
  createQaJournalStore,
  sendQaAgentSummaryEmail,
  verifyCsvText,
  verifyDocxBuffer,
} from "../src/lib/qa-agent";
import type { QaRunJournal } from "../src/lib/qa-agent";

function makeZip(entries: Array<{ name: string; text: string }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let localOffset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const plain = Buffer.from(entry.text, "utf8");
    const compressed = deflateRawSync(plain);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(plain.length, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(plain.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);
    localOffset += local.length + name.length + compressed.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

function createJournal(): QaRunJournal {
  const timestamp = "2026-12-25T10:00:00.000Z";
  return {
    version: 1,
    runId: "123e4567-e89b-42d3-a456-426614174000",
    runTag: "qa-agent-test",
    startedAt: timestamp,
    updatedAt: timestamp,
    authUserIds: ["user-1"],
    profileIds: ["user-1"],
    privateChildIds: ["child-1"],
    organizationIds: ["organization-1"],
    organizationChildIds: ["org-child-1"],
    databaseRows: [],
    storageObjects: [{ bucket: "child-documents", path: "child-1/report.docx" }],
    actions: [],
    cleanup: {
      status: "pending",
      storage: "pending",
      database: "pending",
      auth: "pending",
      errors: [],
    },
  };
}

const envNames = [
  "EMAIL_DELIVERY_DISABLED",
  "EMAIL_DELIVERY_TEST_MODE",
  "EMAIL_DELIVERY_CAPTURE_FILE",
  "MAIL_FROM",
  "QA_REPORT_EMAIL_TO",
  "ADMIN_NOTIFICATION_EMAIL",
] as const;
const originalEnvironment = new Map(envNames.map((name) => [name, process.env[name]]));

afterEach(() => {
  for (const name of envNames) {
    const original = originalEnvironment.get(name);
    if (original === undefined) delete process.env[name];
    else process.env[name] = original;
  }
});

describe("QA agent core", () => {
  it("fails closed for missing test settings and a test project matching production", () => {
    expect(() => assertIsolatedQaEnvironment({})).toThrow(/חסרים משתני בידוד/);
    const isolated = {
      SUPABASE_TEST_URL: "https://isolated-test.supabase.co",
      SUPABASE_TEST_ANON_KEY: "test-anon",
      SUPABASE_TEST_SERVICE_ROLE_KEY: "test-service-role",
      SUPABASE_TEST_PROJECT_REF: "isolated-test",
      SUPABASE_PRODUCTION_URL: "https://production-project.supabase.co",
    };
    expect(assertIsolatedQaEnvironment(isolated).projectRef).toBe("isolated-test");
    expect(() =>
      assertIsolatedQaEnvironment({
        ...isolated,
        SUPABASE_PRODUCTION_URL: "https://isolated-test.supabase.co",
      }),
    ).toThrow(/זהה לפרויקט הייצור/);
    expect(() =>
      assertIsolatedQaEnvironment({
        ...isolated,
        SUPABASE_TEST_PROJECT_REF: "another-project",
      }),
    ).toThrow(/אינו תואם/);
  });

  it("physically extracts and validates Hebrew DOCX XML", () => {
    const valid = makeZip([
      { name: "[Content_Types].xml", text: "<Types/>" },
      { name: "word/document.xml", text: "<w:document><w:t>מסמך בדיקה</w:t></w:document>" },
    ]);
    expect(verifyDocxBuffer(valid, { expectedStrings: ["מסמך בדיקה"] })).toMatchObject({
      ok: true,
      hebrewTextFound: true,
    });
    expect(() => verifyDocxBuffer(Buffer.alloc(0))).toThrow(/ריק/);
    expect(() => verifyDocxBuffer(Buffer.from("not a zip"))).toThrow(/חתימת ZIP/);
    expect(() => verifyDocxBuffer(makeZip([{ name: "word/styles.xml", text: "styles" }]))).toThrow(
      /אינו מכיל word\/document\.xml/,
    );
    expect(() =>
      verifyDocxBuffer(makeZip([{ name: "word/document.xml", text: "<w:t>טקסט undefined</w:t>" }])),
    ).toThrow(/תוכן פסול/);
  });

  it("validates CSV headers, data rows, and invalid values", () => {
    expect(verifyCsvText("שם,סטטוס\nילד,פעיל", ["שם", "סטטוס"])).toMatchObject({
      ok: true,
      rows: 1,
    });
    expect(() => verifyCsvText("שם,סטטוס\n,,", ["שם", "סטטוס"])).toThrow(/שורת נתונים/);
    expect(() => verifyCsvText("שם,סטטוס\nundefined,פעיל")).toThrow(/ערך לא תקין/);
    expect(() => verifyCsvText("שם,סטטוס\nילד,פעיל", ["שם", "תאריך"])).toThrow(/כותרות/);
  });

  it("deletes Storage before DB and Auth and removes the recovery journal only after verification", async () => {
    const sequence: string[] = [];
    const store = {
      async persist() {
        sequence.push("journal:persist");
      },
      async remove() {
        sequence.push("journal:remove");
      },
    };
    const driver = {
      async collectStorageObjects() {
        sequence.push("storage:collect");
        return [];
      },
      async removeStorageObjects() {
        sequence.push("storage:remove");
      },
      async findRemainingStorageObjects() {
        sequence.push("storage:verify");
        return [];
      },
      async deleteDatabaseResources() {
        sequence.push("database:delete");
      },
      async findRemainingDatabaseResources() {
        sequence.push("database:verify");
        return [];
      },
      async deleteAuthUsers() {
        sequence.push("auth:delete");
      },
      async findRemainingAuthUsers() {
        sequence.push("auth:verify");
        return [];
      },
    };

    await cleanupQaRunResources(createJournal(), driver, store);
    expect(sequence.indexOf("storage:remove")).toBeLessThan(sequence.indexOf("database:delete"));
    expect(sequence.indexOf("database:delete")).toBeLessThan(sequence.indexOf("auth:delete"));
    expect(sequence.at(-1)).toBe("journal:remove");
  });

  it("keeps a failed cleanup journal and does not proceed to DB or Auth after a Storage failure", async () => {
    const directory = await mkdtemp(join(tmpdir(), "qa-agent-cleanup-test-"));
    const journal = createJournal();
    const store = createQaJournalStore(journal.runId, directory);
    const driver = {
      async collectStorageObjects() {
        return journal.storageObjects;
      },
      async removeStorageObjects() {
        throw new Error("storage removal failed");
      },
      async findRemainingStorageObjects() {
        return journal.storageObjects;
      },
      async deleteDatabaseResources() {
        throw new Error("must not delete database");
      },
      async findRemainingDatabaseResources() {
        return [];
      },
      async deleteAuthUsers() {
        throw new Error("must not delete auth");
      },
      async findRemainingAuthUsers() {
        return [];
      },
    };
    try {
      await expect(cleanupQaRunResources(journal, driver, store)).rejects.toThrow(/Storage/);
      const saved = JSON.parse(await readFile(join(directory, `qa-agent-${journal.runId}.json`), "utf8")) as QaRunJournal;
      expect(saved.cleanup.status).toBe("failed");
      expect(saved.cleanup.storage).toBe("failed");
      expect(saved.cleanup.errors).toHaveLength(1);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("builds an RTL Hebrew email and captures its delivery without contacting a provider", async () => {
    const directory = await mkdtemp(join(tmpdir(), "qa-agent-mail-test-"));
    const capturePath = join(directory, "captured-email.json");
    process.env.EMAIL_DELIVERY_DISABLED = "0";
    process.env.EMAIL_DELIVERY_TEST_MODE = "1";
    process.env.EMAIL_DELIVERY_CAPTURE_FILE = capturePath;
    process.env.MAIL_FROM = "qa-sender@example.test";
    process.env.QA_REPORT_EMAIL_TO = "qa-recipient@example.test";
    const summary = {
      runId: "run-test",
      startedAt: "2026-12-25T10:00:00.000Z",
      finishedAt: "2026-12-25T10:00:01.000Z",
      actions: [{
        module: "ילדים",
        action: "יצירה",
        status: "confirmed" as const,
        durationMs: 12,
        confirmation: "HTTP 201 ואימות קריאה חוזרת",
        fileVerified: true,
        recordedAt: "2026-12-25T10:00:00.100Z",
      }],
      cleanup: {
        status: "confirmed" as const,
        storage: "confirmed" as const,
        database: "confirmed" as const,
        auth: "confirmed" as const,
        errors: [],
      },
    };
    try {
      const built = buildQaAgentSummaryEmail(summary);
      expect(built.html).toContain('dir="rtl"');
      expect(built.html).toContain("הפעולות אושרו");
      expect(built.text).toContain("ניקוי Storage ו-DB");
      const result = await sendQaAgentSummaryEmail(summary);
      expect(result.status).toBe("sent");
      const captured = JSON.parse(await readFile(capturePath, "utf8")) as {
        body: { html: string; text: string; to: string[] };
      };
      expect(captured.body.to).toEqual(["qa-recipient@example.test"]);
      expect(captured.body.html).toContain("dir=\"rtl\"");
      expect(captured.body.text).toContain("פעולות שאושרו: 1");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
