import { performance } from "node:perf_hooks";
import type { QaActionRecord, QaActionStatus } from "./types";

function safeTechnicalText(value: string): string {
  return value
    .replace(/https?:\/\/\S+/gi, "[כתובת הוסרה]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[כתובת הוסרה]")
    .replace(/(?:eyJ[a-zA-Z0-9_-]{20,}\.?){1,3}/g, "[ערך רגיש הוסר]")
    .slice(0, 500);
}

export class QaRunRecorder {
  constructor(
    private readonly records: QaActionRecord[],
    private readonly now: () => Date = () => new Date(),
  ) {}

  record(input: {
    module: string;
    action: string;
    status: QaActionStatus;
    durationMs: number;
    confirmation: string;
    error?: string;
    fileVerified?: boolean;
  }): QaActionRecord {
    const record: QaActionRecord = {
      ...input,
      module: safeTechnicalText(input.module),
      action: safeTechnicalText(input.action),
      confirmation: safeTechnicalText(input.confirmation),
      ...(input.error ? { error: safeTechnicalText(input.error) } : {}),
      recordedAt: this.now().toISOString(),
      durationMs: Math.max(0, Math.round(input.durationMs)),
    };
    this.records.push(record);
    return record;
  }

  async run<T>(
    input: {
      module: string;
      action: string;
      confirmation: (result: T) => string;
      fileVerified?: (result: T) => boolean;
    },
    operation: () => Promise<T>,
  ): Promise<T> {
    const started = performance.now();
    try {
      const result = await operation();
      this.record({
        module: input.module,
        action: input.action,
        status: "confirmed",
        durationMs: performance.now() - started,
        confirmation: input.confirmation(result),
        fileVerified: input.fileVerified?.(result),
      });
      return result;
    } catch (error) {
      this.record({
        module: input.module,
        action: input.action,
        status: "failed",
        durationMs: performance.now() - started,
        confirmation: "הפעולה לא קיבלה אישור טכני",
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
}
