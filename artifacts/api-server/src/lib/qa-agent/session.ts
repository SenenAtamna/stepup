import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { assertIsolatedQaEnvironment, type QaAgentEnvironment } from "./environment";
import type {
  QaJournalStore,
  QaRunJournal,
  QaStorageBucket,
  QaStorageObject,
} from "./types";
import { QaRunRecorder } from "./recorder";

const ORGANIZATION_DELETE_ORDER = [
  "school_clinic_document_deliveries",
  "school_clinic_reports",
  "school_clinic_parent_conversations",
  "school_clinic_child_profiles",
  "school_clinic_iep_ai_drafts",
  "school_clinic_child_assignments",
  "school_clinic_goals",
  "school_clinic_sessions",
  "school_clinic_notes",
  "school_clinic_observations",
  "school_clinic_ieps",
  "school_clinic_child_educational_settings",
  "organization_plan_documents",
  "organization_classes",
  "organization_ecological_document_deliveries",
  "organization_ecological_progress",
  "organization_ecological_contributions",
  "organization_ecological_plans",
  "organization_ecological_templates",
  "organization_ecological_teacher_permissions",
  "organization_ecological_audit",
  "school_clinic_children",
  "school_clinic_audit_log",
] as const;
const PRIVATE_CHILD_DEPENDENCIES = ["sessions", "ai_reports", "child_files"] as const;
const STORAGE_BUCKETS: QaStorageBucket[] = ["child-documents", "school-clinic-documents"];
const STORAGE_PAGE_SIZE = 1000;
const STORAGE_REMOVE_BATCH_SIZE = 100;

type StorageListingEntry = { name?: unknown; id?: string | null };

type QaCleanupDriver = {
  collectStorageObjects(journal: QaRunJournal): Promise<QaStorageObject[]>;
  removeStorageObjects(objects: QaStorageObject[]): Promise<void>;
  findRemainingStorageObjects(journal: QaRunJournal): Promise<QaStorageObject[]>;
  deleteDatabaseResources(journal: QaRunJournal): Promise<void>;
  findRemainingDatabaseResources(journal: QaRunJournal): Promise<string[]>;
  deleteAuthUsers(userIds: string[]): Promise<void>;
  findRemainingAuthUsers(userIds: string[]): Promise<string[]>;
};

export type QaAgentSession = {
  journal: QaRunJournal;
  admin: SupabaseClient;
  recorder: QaRunRecorder;
  therapist: { userId: string; accessToken: string; refreshToken: string } | null;
  provisionAnonymousQaTherapist(): Promise<{ userId: string; accessToken: string; refreshToken: string }>;
  recordChild(childId: string, organization?: boolean): Promise<void>;
  recordOrganization(organizationId: string): Promise<void>;
  recordOrganizationTeamMember(userId: string, profileId?: string): Promise<void>;
  recordDatabaseRow(table: string, id: string): Promise<void>;
  recordStorageObject(bucket: QaStorageBucket, path: string): Promise<void>;
  cleanup(): Promise<void>;
};

function uniquePush<T>(items: T[], value: T): void {
  if (!items.includes(value)) items.push(value);
}

function validIdentifier(value: string): boolean {
  return /^[a-z][a-z0-9_]{0,62}$/i.test(value);
}

function safeStoragePath(path: string, rootId: string): boolean {
  if (!path.startsWith(`${rootId}/`)) return false;
  return path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

function journalPathFor(runId: string, directory: string): string {
  if (!/^[a-f0-9-]{36}$/i.test(runId)) throw new Error("מזהה ריצת QA אינו תקין");
  return join(directory, `qa-agent-${runId}.json`);
}

export function createQaJournalStore(
  runId: string,
  directory = join(tmpdir(), "stepup-qa-agent"),
): QaJournalStore {
  const path = journalPathFor(runId, directory);
  return {
    async persist(journal) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const temporaryPath = `${path}.${process.pid}.tmp`;
      await writeFile(temporaryPath, JSON.stringify(journal, null, 2), { mode: 0o600 });
      await rename(temporaryPath, path);
    },
    async remove() {
      await rm(path, { force: true });
    },
  };
}

export async function readQaRecoveryJournals(
  directory = join(tmpdir(), "stepup-qa-agent"),
): Promise<QaRunJournal[]> {
  let entries: string[];
  try {
    const { readdir } = await import("node:fs/promises");
    entries = await readdir(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const journals: QaRunJournal[] = [];
  for (const entry of entries.filter((name) => /^qa-agent-[a-f0-9-]{36}\.json$/i.test(name))) {
    const contents = await readFile(join(directory, entry), "utf8");
    const journal: unknown = JSON.parse(contents);
    if (
      typeof journal === "object" &&
      journal !== null &&
      "version" in journal &&
      journal.version === 1 &&
      "runId" in journal &&
      typeof journal.runId === "string"
    ) {
      journals.push(journal as QaRunJournal);
    }
  }
  return journals;
}

function newJournal(runId: string, now: Date): QaRunJournal {
  return {
    version: 1,
    runId,
    runTag: `qa_agent_${runId}`,
    startedAt: now.toISOString(),
    updatedAt: now.toISOString(),
    authUserIds: [],
    profileIds: [],
    privateChildIds: [],
    organizationIds: [],
    organizationChildIds: [],
    databaseRows: [],
    storageObjects: [],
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

async function listFolderRecursively(
  client: SupabaseClient,
  bucket: QaStorageBucket,
  folder: string,
  objects: Set<string>,
): Promise<void> {
  const storage = client.storage.from(bucket);
  for (let offset = 0; ; offset += STORAGE_PAGE_SIZE) {
    const { data, error } = await storage.list(folder, {
      limit: STORAGE_PAGE_SIZE,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`לא ניתן לסרוק את דלי ${bucket}: ${error.message}`);
    const entries = (data ?? []) as StorageListingEntry[];
    for (const entry of entries) {
      if (typeof entry.name !== "string" || !entry.name || entry.name.includes("/")) continue;
      const childPath = `${folder}/${entry.name}`;
      if (entry.id === null) {
        await listFolderRecursively(client, bucket, childPath, objects);
      } else {
        objects.add(childPath);
      }
    }
    if (entries.length < STORAGE_PAGE_SIZE) return;
  }
}

function createSupabaseCleanupDriver(client: SupabaseClient): QaCleanupDriver {
  async function collectMetadataPaths(journal: QaRunJournal, paths: Set<string>) {
    for (const childId of journal.privateChildIds) {
      const { data, error } = await client
        .from("child_files")
        .select("storage_path, file_url")
        .eq("child_id", childId);
      if (error) throw new Error(`לא ניתן לקרוא נתיבי קובצי ילד לניקוי: ${error.message}`);
      for (const row of data ?? []) {
        const path = typeof row.storage_path === "string"
          ? row.storage_path.replace(/^\/+/, "")
          : typeof row.file_url === "string"
            ? `${childId}/${row.file_url.split("/").pop()}`
            : "";
        if (safeStoragePath(path, childId)) paths.add(`child-documents|${path}`);
      }
    }
    for (const organizationId of journal.organizationIds) {
      const [reports, deliveries] = await Promise.all([
        client
          .from("school_clinic_reports")
          .select("document_storage_path")
          .eq("organization_id", organizationId),
        client
          .from("school_clinic_document_deliveries")
          .select("storage_path")
          .eq("organization_id", organizationId),
      ]);
      if (reports.error) throw new Error(`לא ניתן לקרוא נתיבי מסמכי ארגון: ${reports.error.message}`);
      if (deliveries.error) throw new Error(`לא ניתן לקרוא נתיבי מסירות ארגון: ${deliveries.error.message}`);
      for (const row of reports.data ?? []) {
        if (typeof row.document_storage_path === "string" && safeStoragePath(row.document_storage_path, organizationId)) {
          paths.add(`school-clinic-documents|${row.document_storage_path}`);
        }
      }
      for (const row of deliveries.data ?? []) {
        if (typeof row.storage_path === "string" && safeStoragePath(row.storage_path, organizationId)) {
          paths.add(`school-clinic-documents|${row.storage_path}`);
        }
      }
    }
  }

  async function listForJournal(journal: QaRunJournal): Promise<QaStorageObject[]> {
    const objects = new Set<string>();
    for (const saved of journal.storageObjects) {
      const rootId = saved.bucket === "child-documents"
        ? journal.privateChildIds.find((id) => safeStoragePath(saved.path, id))
        : journal.organizationIds.find((id) => safeStoragePath(saved.path, id));
      if (rootId) objects.add(`${saved.bucket}|${saved.path}`);
    }
    await collectMetadataPaths(journal, objects);
    const roots: Array<{ bucket: QaStorageBucket; id: string }> = [
      ...journal.privateChildIds.map((id) => ({ bucket: "child-documents" as const, id })),
      ...journal.organizationIds.map((id) => ({ bucket: "school-clinic-documents" as const, id })),
    ];
    for (const { bucket, id } of roots) {
      const underRoot = new Set<string>();
      await listFolderRecursively(client, bucket, id, underRoot);
      for (const path of underRoot) objects.add(`${bucket}|${path}`);
    }
    return [...objects].map((entry) => {
      const separator = entry.indexOf("|");
      return {
        bucket: entry.slice(0, separator) as QaStorageBucket,
        path: entry.slice(separator + 1),
      };
    });
  }

  async function deleteRows(table: string, column: string, id: string) {
    const { error } = await client.from(table).delete().eq(column, id);
    if (error) throw new Error(`${table}: ${error.message}`);
  }

  async function runAll(label: string, work: Array<() => Promise<void>>) {
    const failures: string[] = [];
    for (const operation of work) {
      try {
        await operation();
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error));
      }
    }
    if (failures.length) throw new Error(`${label}: ${failures.join("; ")}`);
  }

  return {
    async collectStorageObjects(journal) {
      return listForJournal(journal);
    },
    async removeStorageObjects(objects) {
      for (const bucket of STORAGE_BUCKETS) {
        const paths = [...new Set(objects.filter((item) => item.bucket === bucket).map((item) => item.path))];
        const storage = client.storage.from(bucket);
        for (let offset = 0; offset < paths.length; offset += STORAGE_REMOVE_BATCH_SIZE) {
          const { error } = await storage.remove(paths.slice(offset, offset + STORAGE_REMOVE_BATCH_SIZE));
          if (error) throw new Error(`מחיקת אובייקטים מדלי ${bucket} נכשלה: ${error.message}`);
        }
      }
    },
    async findRemainingStorageObjects(journal) {
      const found: QaStorageObject[] = [];
      for (const bucket of STORAGE_BUCKETS) {
        const roots = bucket === "child-documents" ? journal.privateChildIds : journal.organizationIds;
        for (const root of roots) {
          const paths = new Set<string>();
          await listFolderRecursively(client, bucket, root, paths);
          for (const path of paths) found.push({ bucket, path });
        }
      }
      return found;
    },
    async deleteDatabaseResources(journal) {
      const operations: Array<() => Promise<void>> = [];
      for (const row of journal.databaseRows) {
        if (!validIdentifier(row.table)) throw new Error("נרשם שם טבלה לא תקין ביומן QA");
        operations.push(() => deleteRows(row.table, "id", row.id));
      }
      for (const childId of journal.privateChildIds) {
        for (const table of PRIVATE_CHILD_DEPENDENCIES) {
          operations.push(() => deleteRows(table, "child_id", childId));
        }
      }
      for (const organizationId of journal.organizationIds) {
        operations.push(async () => {
          const { error } = await client
            .from("profiles")
            .update({ organization_id: null, organization_role: null })
            .eq("organization_id", organizationId);
          if (error) throw new Error(`ניתוק פרופילי ארגון נכשל: ${error.message}`);
        });
        for (const table of ORGANIZATION_DELETE_ORDER) {
          if (table === "school_clinic_children") {
            for (const childId of journal.organizationChildIds) {
              operations.push(() => deleteRows(table, "id", childId));
            }
          }
          operations.push(() => deleteRows(table, "organization_id", organizationId));
        }
        operations.push(() => deleteRows("organization_memberships", "organization_id", organizationId));
        operations.push(() => deleteRows("join_requests", "organization_id", organizationId));
      }
      for (const childId of journal.privateChildIds) {
        operations.push(() => deleteRows("children", "id", childId));
      }
      for (const organizationId of journal.organizationIds) {
        operations.push(() => deleteRows("organizations", "id", organizationId));
      }
      for (const profileId of journal.profileIds) {
        operations.push(() => deleteRows("profiles", "id", profileId));
      }
      await runAll("מחיקת רשומות הבדיקה נכשלה", operations);
    },
    async findRemainingDatabaseResources(journal) {
      const remnants: string[] = [];
      for (const row of journal.databaseRows) {
        const { data, error } = await client.from(row.table).select("id").eq("id", row.id).limit(1);
        if (error) throw new Error(`בדיקת שאריות ${row.table} נכשלה: ${error.message}`);
        if (data?.length) remnants.push(`${row.table}:${row.id}`);
      }
      const checks: Array<{ table: string; column: string; ids: string[] }> = [
        { table: "children", column: "id", ids: journal.privateChildIds },
        { table: "school_clinic_children", column: "id", ids: journal.organizationChildIds },
        { table: "organizations", column: "id", ids: journal.organizationIds },
        { table: "profiles", column: "id", ids: journal.profileIds },
      ];
      for (const childId of journal.privateChildIds) {
        for (const table of PRIVATE_CHILD_DEPENDENCIES) {
          checks.push({ table, column: "child_id", ids: [childId] });
        }
      }
      for (const organizationId of journal.organizationIds) {
        for (const table of ORGANIZATION_DELETE_ORDER) {
          checks.push({ table, column: "organization_id", ids: [organizationId] });
        }
        checks.push(
          { table: "organization_memberships", column: "organization_id", ids: [organizationId] },
          { table: "join_requests", column: "organization_id", ids: [organizationId] },
        );
      }
      for (const check of checks) {
        for (const id of check.ids) {
          const { data, error } = await client
            .from(check.table)
            .select(check.column)
            .eq(check.column, id)
            .limit(1);
          if (error) throw new Error(`בדיקת שאריות ${check.table} נכשלה: ${error.message}`);
          if (data?.length) remnants.push(`${check.table}:${id}`);
        }
      }
      return remnants;
    },
    async deleteAuthUsers(userIds) {
      await runAll("מחיקת משתמשי Auth נכשלה", userIds.map((id) => async () => {
        const { error } = await client.auth.admin.deleteUser(id);
        if (error && !/not found|does not exist/i.test(error.message)) {
          throw new Error(error.message);
        }
      }));
    },
    async findRemainingAuthUsers(userIds) {
      const remnants: string[] = [];
      for (const id of userIds) {
        const { data, error } = await client.auth.admin.getUserById(id);
        if (error && !/not found|does not exist/i.test(error.message)) {
          throw new Error(`בדיקת משתמש Auth נכשלה: ${error.message}`);
        }
        if (data.user) remnants.push(id);
      }
      return remnants;
    },
  };
}

export async function cleanupQaRunResources(
  journal: QaRunJournal,
  driver: QaCleanupDriver,
  store: QaJournalStore,
): Promise<void> {
  journal.cleanup = {
    status: "pending",
    storage: "pending",
    database: "pending",
    auth: "pending",
    errors: [],
  };
  const persist = async () => {
    journal.updatedAt = new Date().toISOString();
    await store.persist(journal);
  };

  try {
    const storageObjects = await driver.collectStorageObjects(journal);
    for (const object of storageObjects) {
      if (!journal.storageObjects.some((saved) => saved.bucket === object.bucket && saved.path === object.path)) {
        journal.storageObjects.push(object);
      }
    }
    await persist();
    await driver.removeStorageObjects(storageObjects);
    const storageRemnants = await driver.findRemainingStorageObjects(journal);
    if (storageRemnants.length) {
      throw new Error(`נותרו ${storageRemnants.length} אובייקטי Storage של ריצת הבדיקה`);
    }
    journal.cleanup.storage = "confirmed";
    await persist();
  } catch (error) {
    journal.cleanup.storage = "failed";
    journal.cleanup.errors.push(error instanceof Error ? error.message : String(error));
    journal.cleanup.status = "failed";
    await persist();
    throw new Error("ניקוי ה-Storage לא הושלם; נשמר יומן התאוששות ולא נמחקו רשומות DB או Auth");
  }

  try {
    await driver.deleteDatabaseResources(journal);
    const databaseRemnants = await driver.findRemainingDatabaseResources(journal);
    if (databaseRemnants.length) {
      throw new Error(`נותרו רשומות בדיקה: ${databaseRemnants.slice(0, 10).join(", ")}`);
    }
    journal.cleanup.database = "confirmed";
    await persist();
  } catch (error) {
    journal.cleanup.database = "failed";
    journal.cleanup.errors.push(error instanceof Error ? error.message : String(error));
    journal.cleanup.status = "failed";
    await persist();
    throw new Error("ניקוי ה-DB לא הושלם; נשמר יומן התאוששות ומשתמשי Auth נשארו לצורך התאוששות");
  }

  try {
    await driver.deleteAuthUsers(journal.authUserIds);
    const authRemnants = await driver.findRemainingAuthUsers(journal.authUserIds);
    if (authRemnants.length) throw new Error(`נותרו ${authRemnants.length} משתמשי Auth זמניים`);
    journal.cleanup.auth = "confirmed";
    journal.cleanup.status = "confirmed";
    await persist();
    await store.remove();
  } catch (error) {
    journal.cleanup.auth = "failed";
    journal.cleanup.status = "failed";
    journal.cleanup.errors.push(error instanceof Error ? error.message : String(error));
    await persist();
    throw new Error("מחיקת Auth לא הושלמה; נשמר יומן התאוששות");
  }
}

export async function createQaAgentSession(options: {
  environment?: QaAgentEnvironment;
  runId?: string;
  journalDirectory?: string;
  now?: () => Date;
  createSupabaseClient?: typeof createClient;
} = {}): Promise<QaAgentSession> {
  const isolated = assertIsolatedQaEnvironment(options.environment ?? process.env);
  const runId = options.runId ?? randomUUID();
  const now = options.now ?? (() => new Date());
  const store = createQaJournalStore(runId, options.journalDirectory);
  const journal = newJournal(runId, now());
  const clientFactory = options.createSupabaseClient ?? createClient;
  const admin = clientFactory(isolated.url, isolated.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  await store.persist(journal);
  const recorder = new QaRunRecorder(journal.actions, now);
  let therapist: { userId: string; accessToken: string; refreshToken: string } | null = null;

  return {
    journal,
    admin,
    recorder,
    get therapist() {
      return therapist;
    },
    async provisionAnonymousQaTherapist() {
      if (therapist) return therapist;
      const email = `qa-${runId}@example.test`;
      const password = randomBytes(32).toString("base64url");
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { qa_run_id: runId },
      });
      if (error) throw new Error(`יצירת משתמש QA זמני נכשלה: ${error.message}`);
      if (!data.user?.id) throw new Error("משתמש QA נוצר ללא מזהה");
      uniquePush(journal.authUserIds, data.user.id);
      uniquePush(journal.profileIds, data.user.id);
      journal.updatedAt = now().toISOString();
      await store.persist(journal);

      const { error: profileError } = await admin.from("profiles").upsert(
        {
          id: data.user.id,
          email,
          full_name: `מטפל/ת בדיקה זמני/ת ${runId.slice(0, 8)}`,
          profession: "occupational_therapist",
          organization_id: null,
          organization_role: null,
          is_admin: false,
          payment_exempt: false,
          subscription_status: "active",
        },
        { onConflict: "id" },
      );
      if (profileError) throw new Error(`יצירת פרופיל QA זמני נכשלה: ${profileError.message}`);

      const anon = clientFactory(isolated.url, isolated.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: signedIn, error: signInError } = await anon.auth.signInWithPassword({ email, password });
      if (signInError || !signedIn.session?.access_token || !signedIn.session.refresh_token) {
        throw new Error(`כניסת משתמש QA זמני נכשלה: ${signInError?.message ?? "לא התקבל אסימון גישה"}`);
      }
      therapist = {
        userId: data.user.id,
        accessToken: signedIn.session.access_token,
        refreshToken: signedIn.session.refresh_token,
      };
      return therapist;
    },
    async recordChild(childId, organization = false) {
      uniquePush(organization ? journal.organizationChildIds : journal.privateChildIds, childId);
      journal.updatedAt = now().toISOString();
      await store.persist(journal);
    },
    async recordOrganization(organizationId) {
      uniquePush(journal.organizationIds, organizationId);
      journal.updatedAt = now().toISOString();
      await store.persist(journal);
    },
    async recordOrganizationTeamMember(userId, profileId = userId) {
      if (!userId || !profileId) throw new Error("מזהה איש צוות QA אינו תקין");
      uniquePush(journal.authUserIds, userId);
      uniquePush(journal.profileIds, profileId);
      journal.updatedAt = now().toISOString();
      await store.persist(journal);
    },
    async recordDatabaseRow(table, id) {
      if (!validIdentifier(table) || !id) throw new Error("רשומת DB לא תקינה ביומן QA");
      if (!journal.databaseRows.some((row) => row.table === table && row.id === id)) {
        journal.databaseRows.push({ table, id });
      }
      journal.updatedAt = now().toISOString();
      await store.persist(journal);
    },
    async recordStorageObject(bucket, path) {
      const roots = bucket === "child-documents" ? journal.privateChildIds : journal.organizationIds;
      const root = roots.find((candidate) => safeStoragePath(path, candidate));
      if (!root) throw new Error("נחסם רישום אובייקט Storage מחוץ לתיק הבדיקה");
      if (!journal.storageObjects.some((item) => item.bucket === bucket && item.path === path)) {
        journal.storageObjects.push({ bucket, path });
      }
      journal.updatedAt = now().toISOString();
      await store.persist(journal);
    },
    async cleanup() {
      await cleanupQaRunResources(journal, createSupabaseCleanupDriver(admin), store);
    },
  };
}

export async function runQaAgentSession<T>(
  operation: (session: QaAgentSession) => Promise<T>,
  options: Parameters<typeof createQaAgentSession>[0] = {},
): Promise<{ result: T; journal: QaRunJournal }> {
  const session = await createQaAgentSession(options);
  let result: T | undefined;
  let operationError: unknown;
  try {
    await session.provisionAnonymousQaTherapist();
    result = await operation(session);
  } catch (error) {
    operationError = error;
  }

  let cleanupError: unknown;
  try {
    await session.cleanup();
  } catch (error) {
    cleanupError = error;
  }

  if (operationError && cleanupError) {
    throw new AggregateError([operationError, cleanupError], "ריצת QA והניקוי שלה נכשלו");
  }
  if (cleanupError) throw cleanupError;
  if (operationError) throw operationError;
  return { result: result as T, journal: session.journal };
}
