export type QaActionStatus = "confirmed" | "failed";

export type QaActionRecord = {
  module: string;
  action: string;
  status: QaActionStatus;
  durationMs: number;
  confirmation: string;
  error?: string;
  fileVerified?: boolean;
  recordedAt: string;
};

export type QaStorageBucket = "child-documents" | "school-clinic-documents";

export type QaStorageObject = {
  bucket: QaStorageBucket;
  path: string;
};

export type QaDatabaseRow = {
  table: string;
  id: string;
};

export type QaRunJournal = {
  version: 1;
  runId: string;
  runTag: string;
  startedAt: string;
  updatedAt: string;
  authUserIds: string[];
  profileIds: string[];
  privateChildIds: string[];
  organizationIds: string[];
  organizationChildIds: string[];
  databaseRows: QaDatabaseRow[];
  storageObjects: QaStorageObject[];
  actions: QaActionRecord[];
  cleanup: {
    status: "pending" | "confirmed" | "failed";
    storage: "pending" | "confirmed" | "failed";
    database: "pending" | "confirmed" | "failed";
    auth: "pending" | "confirmed" | "failed";
    errors: string[];
  };
};

export type QaAgentSummary = {
  runId: string;
  startedAt: string;
  finishedAt: string;
  actions: QaActionRecord[];
  cleanup: QaRunJournal["cleanup"];
};

export type QaJournalStore = {
  persist(journal: QaRunJournal): Promise<void>;
  remove(): Promise<void>;
};
