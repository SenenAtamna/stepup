import { getCurrentSchoolYear } from "@/lib/utils";
import { inferIepPeriod, type IepPeriod } from "@/utils/iep-period";

export const HEBREW_WEEKDAYS = [
  "ראשון",
  "שני",
  "שלישי",
  "רביעי",
  "חמישי",
  "שישי",
  "שבת",
] as const;

export type DashboardFilter = "all" | "unlocked" | "no_iep" | "iep_due";

export type NoteStatus = "missing" | "draft" | "locked";

export type IepBadge = "none" | "current" | "due";

export interface ScheduleLike {
  day: string;
  startTime?: string;
  endTime?: string;
  occurrence_id?: string;
}

export interface CalendarEventLike {
  title?: string;
  date: string;
}

export interface ScheduleConflict {
  childId: string;
  childName: string;
  scheduleIndex: number;
  slot: ScheduleLike;
  reason: "recurring" | "event";
  eventTitle?: string;
}

export const DEFAULT_SESSION_DURATION_MINUTES = 45;

/** Convert a local HH:mm value to minutes since midnight. */
export function timeToMinutes(value?: string): number | null {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return null;
  const [hours, minutes] = value.split(":").map(Number);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function minutesToTime(totalMinutes: number): string {
  const normalized = Math.max(0, Math.min(totalMinutes, 23 * 60 + 59));
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`;
}

export function scheduleRange(slot: ScheduleLike): { start: number; end: number } | null {
  const start = timeToMinutes(slot.startTime);
  const parsedEnd = timeToMinutes(slot.endTime);
  if (start === null) return null;
  const end = parsedEnd ?? start + DEFAULT_SESSION_DURATION_MINUTES;
  return end <= 24 * 60 && end > start ? { start, end } : null;
}

export function isValidScheduleSlot(slot: ScheduleLike): boolean {
  return HEBREW_WEEKDAYS.includes(slot.day as (typeof HEBREW_WEEKDAYS)[number]) &&
    scheduleRange(slot) !== null;
}

export function schedulesOverlap(first: ScheduleLike, second: ScheduleLike): boolean {
  if (first.day !== second.day) return false;
  const firstRange = scheduleRange(first);
  const secondRange = scheduleRange(second);
  if (!firstRange || !secondRange) return false;
  return firstRange.start < secondRange.end && secondRange.start < firstRange.end;
}

export function upsertScheduleSlot(
  schedule: ScheduleLike[] | undefined,
  slot: ScheduleLike,
  index?: number,
): ScheduleLike[] {
  const next = [...(schedule || [])];
  if (index === undefined) next.push(slot);
  else next[index] = slot;
  return next;
}

/** Keep a recurring slot's stable identity when editing; only new slots get new IDs. */
export function withStableScheduleOccurrenceId<T extends ScheduleLike>(
  slot: T,
  previous?: ScheduleLike,
  createId: () => string = () => crypto.randomUUID(),
): T & { occurrence_id: string } {
  return {
    ...slot,
    occurrence_id: previous?.occurrence_id || slot.occurrence_id || createId(),
  };
}

export function removeScheduleSlot(
  schedule: ScheduleLike[] | undefined,
  index: number,
): ScheduleLike[] {
  return (schedule || []).filter((_, itemIndex) => itemIndex !== index);
}

/**
 * Find the first overlap while preserving old schedule entries and allowing
 * one slot to be replaced during editing.
 */
export function findRecurringScheduleConflict(
  children: ChildWorkLike[],
  candidate: ScheduleLike,
  excluded?: { childId: string; scheduleIndex: number },
): ScheduleConflict | null {
  for (const child of children) {
    for (const [scheduleIndex, slot] of (child.schedule || []).entries()) {
      if (excluded?.childId === child.id && excluded.scheduleIndex === scheduleIndex) continue;
      if (schedulesOverlap(slot, candidate)) {
        return {
          childId: child.id,
          childName: child.name,
          scheduleIndex,
          slot,
          reason: "recurring",
        };
      }
    }
  }
  return null;
}

/** Match a recurring slot against an actual one-off event on the same weekday. */
export function findCalendarEventConflict(
  events: CalendarEventLike[],
  candidate: ScheduleLike,
): ScheduleConflict | null {
  const candidateRange = scheduleRange(candidate);
  if (!candidateRange) return null;

  for (const event of events) {
    const date = new Date(event.date);
    if (Number.isNaN(date.getTime()) || hebrewWeekday(date) !== candidate.day) continue;
    const eventStart = date.getHours() * 60 + date.getMinutes();
    const eventSlot: ScheduleLike = {
      day: candidate.day,
      startTime: minutesToTime(eventStart),
      endTime: minutesToTime(eventStart + DEFAULT_SESSION_DURATION_MINUTES),
    };
    if (schedulesOverlap(eventSlot, candidate)) {
      return {
        childId: "",
        childName: "",
        scheduleIndex: -1,
        slot: eventSlot,
        reason: "event",
        eventTitle: event.title,
      };
    }
  }
  return null;
}

export interface ChildWorkLike {
  id: string;
  name: string;
  schedule?: ScheduleLike[];
}

export interface SessionWorkLike {
  id: string;
  child_id: string;
  date: string;
  is_locked: boolean;
  observations?: string | null;
  children?: { name?: string } | null;
}

export interface IepWorkLike {
  child_id: string;
  type?: string;
  created_at?: string;
  school_year?: string | null;
  content?: unknown;
}

export interface TodayQueueItem {
  childId: string;
  childName: string;
  time?: string;
  scheduled: boolean;
  todaySession?: SessionWorkLike;
  lastSession?: SessionWorkLike;
  noteStatus: NoteStatus;
  isLastOfDay: boolean;
}

export function hebrewWeekday(date: Date = new Date()): string {
  return HEBREW_WEEKDAYS[date.getDay()];
}

export function localDateInput(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function localTimeInput(date: Date = new Date()): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function isSameLocalDay(iso: string | Date, day: Date = new Date()): boolean {
  const d = iso instanceof Date ? iso : new Date(iso);
  if (isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === day.getFullYear() &&
    d.getMonth() === day.getMonth() &&
    d.getDate() === day.getDate()
  );
}

export function latestSession(
  sessions: SessionWorkLike[],
  childId: string,
): SessionWorkLike | undefined {
  return sessions
    .filter((s) => s.child_id === childId)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
}

export function todaySession(
  sessions: SessionWorkLike[],
  childId: string,
  day: Date = new Date(),
): SessionWorkLike | undefined {
  return sessions
    .filter((s) => s.child_id === childId && isSameLocalDay(s.date, day))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
}

export function noteStatusFor(session?: SessionWorkLike): NoteStatus {
  if (!session) return "missing";
  return session.is_locked ? "locked" : "draft";
}

export function iepSchoolYear(report: IepWorkLike): string {
  return report.school_year || iepContentString(report.content, "school_year");
}

export function iepPeriodOf(report: IepWorkLike): string {
  return iepContentString(report.content, "period");
}

function iepContentString(content: unknown, key: "school_year" | "period"): string {
  if (typeof content !== "object" || content === null) return "";
  const value = (content as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}

export function activeIepForChild(
  reports: IepWorkLike[],
  childId: string,
): IepWorkLike | undefined {
  return reports
    .filter((r) => r.child_id === childId && (r.type === "iep" || !r.type))
    .sort(
      (a, b) =>
        new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime(),
    )[0];
}

export function iepBadgeForChild(
  reports: IepWorkLike[],
  childId: string,
  now: Date = new Date(),
): IepBadge {
  const active = activeIepForChild(reports, childId);
  if (!active) return "none";
  const year = iepSchoolYear(active);
  const period = iepPeriodOf(active);
  const currentYear = getCurrentSchoolYear(now);
  const currentPeriod = inferIepPeriod(now);
  if (year && year !== currentYear) return "due";
  if (period && period !== currentPeriod) return "due";
  if (!year && !period) {
    const created = active.created_at ? new Date(active.created_at) : null;
    if (created && !isNaN(created.getTime())) {
      const sixMonthsAgo = new Date(now);
      sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
      if (created < sixMonthsAgo) return "due";
    }
  }
  return "current";
}

export function childHasUnlockedNote(
  sessions: SessionWorkLike[],
  childId: string,
): boolean {
  return sessions.some((s) => s.child_id === childId && !s.is_locked);
}

export function nextScheduleOccurrence(
  schedule: ScheduleLike[] | undefined,
  now: Date = new Date(),
): { day: string; startTime?: string; isToday: boolean } | null {
  if (!schedule?.length) return null;
  const todayName = hebrewWeekday(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const todaySlot = schedule
    .filter((s) => s.day === todayName)
    .sort((a, b) => (timeToMinutes(a.startTime) ?? 0) - (timeToMinutes(b.startTime) ?? 0))
    .find((slot) => {
      const range = scheduleRange(slot);
      return range ? range.end > nowMinutes : false;
    });
  if (todaySlot) {
    return { day: todayName, startTime: todaySlot.startTime, isToday: true };
  }
  for (let offset = 1; offset <= 7; offset += 1) {
    const d = new Date(now);
    d.setDate(now.getDate() + offset);
    const name = hebrewWeekday(d);
    const slot = schedule
      .filter((item) => item.day === name)
      .sort((a, b) => (timeToMinutes(a.startTime) ?? 0) - (timeToMinutes(b.startTime) ?? 0))[0];
    if (slot) {
      return { day: name, startTime: slot.startTime, isToday: false };
    }
  }
  return null;
}

export interface NextScheduledSession {
  date: string;
  time?: string;
  isToday: boolean;
}

/** Resolve a weekly slot to a real calendar date without creating a session row. */
export function nextScheduledSession(
  schedule: ScheduleLike[] | undefined,
  now: Date = new Date(),
): NextScheduledSession | null {
  if (!schedule?.length) return null;
  for (let offset = 0; offset <= 7; offset += 1) {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(now.getDate() + offset);
    const slots = schedule
      .filter((item) => item.day === hebrewWeekday(date))
      .sort((a, b) => (timeToMinutes(a.startTime) ?? 0) - (timeToMinutes(b.startTime) ?? 0));
    const slot = slots.find((item) => {
      if (offset !== 0) return true;
      const range = scheduleRange(item);
      return range ? range.end > now.getHours() * 60 + now.getMinutes() : false;
    });
    if (!slot) continue;
    return { date: localDateInput(date), time: slot.startTime, isToday: offset === 0 };
  }
  return null;
}

export function nextMeetingLabel(
  schedule: ScheduleLike[] | undefined,
  now: Date = new Date(),
): string | null {
  const next = nextScheduleOccurrence(schedule, now);
  if (!next) return null;
  const time = next.startTime ? ` ${next.startTime}` : "";
  if (next.isToday) return `היום${time}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (next.day === hebrewWeekday(tomorrow)) return `מחר${time}`;
  return `יום ${next.day}${time}`;
}

export function buildTodayQueue(
  children: ChildWorkLike[],
  sessions: SessionWorkLike[],
  now: Date = new Date(),
): TodayQueueItem[] {
  const todayName = hebrewWeekday(now);
  const byId = new Map<string, TodayQueueItem>();

  const upsert = (
    childId: string,
    childName: string,
    extras: Partial<TodayQueueItem>,
  ) => {
    const last = latestSession(sessions, childId);
    const documented = todaySession(sessions, childId, now);
    const existing = byId.get(childId);
    const computed: TodayQueueItem = {
      childId,
      childName,
      scheduled: false,
      todaySession: documented,
      lastSession: last,
      noteStatus: noteStatusFor(documented),
      isLastOfDay: false,
    };

    // Merge precedence is deliberately left-to-right:
    // computed defaults < the aggregate already in the queue < this caller's extras.
    const item: TodayQueueItem = {
      ...computed,
      ...existing,
      ...extras,
    };
    // noteStatus describes todaySession, so an explicit session replacement must
    // also replace a status inherited from an earlier aggregate.
    if (Object.prototype.hasOwnProperty.call(extras, "todaySession")) {
      item.noteStatus = noteStatusFor(item.todaySession);
    }
    byId.set(childId, item);
  };

  for (const child of children) {
    const slot = child.schedule?.find((s) => s.day === todayName);
    if (slot) {
      upsert(child.id, child.name, {
        time: slot.startTime,
        scheduled: true,
      });
    }
  }

  const documentedChildIds = new Set(
    sessions.filter((session) => isSameLocalDay(session.date, now)).map((session) => session.child_id),
  );
  for (const childId of documentedChildIds) {
    const documented = todaySession(sessions, childId, now);
    if (!documented) continue;
    const name =
      documented.children?.name ||
      children.find((c) => c.id === childId)?.name ||
      "מטופל";
    const existing = byId.get(childId);
    const sessionTime = localTimeInput(new Date(documented.date));
    upsert(childId, name, {
      time: existing?.time || sessionTime,
      scheduled: existing?.scheduled ?? false,
      todaySession: documented,
    });
  }

  const items = [...byId.values()].sort((a, b) =>
    (a.time || "99:99").localeCompare(b.time || "99:99"),
  );
  if (items.length > 0) items[items.length - 1].isLastOfDay = true;
  return items;
}

export function filterChildrenForDashboard<T extends ChildWorkLike>(
  children: T[],
  sessions: SessionWorkLike[],
  reports: IepWorkLike[],
  filter: DashboardFilter,
  searchTerm: string,
  now: Date = new Date(),
): T[] {
  const q = searchTerm.trim();
  return children.filter((child) => {
    if (q && !child.name.includes(q)) return false;
    if (filter === "unlocked") return childHasUnlockedNote(sessions, child.id);
    if (filter === "no_iep") return iepBadgeForChild(reports, child.id, now) === "none";
    if (filter === "iep_due") {
      const badge = iepBadgeForChild(reports, child.id, now);
      return badge === "none" || badge === "due";
    }
    return true;
  });
}

export function unlockedSessionCount(sessions: SessionWorkLike[]): number {
  return sessions.filter((s) => !s.is_locked).length;
}

export function iepDueCount(
  children: ChildWorkLike[],
  reports: IepWorkLike[],
  now: Date = new Date(),
): number {
  return children.filter((c) => {
    const badge = iepBadgeForChild(reports, c.id, now);
    return badge === "none" || badge === "due";
  }).length;
}

export const NOTE_STATUS_LABEL: Record<NoteStatus, string> = {
  missing: "לא תועד",
  draft: "טיוטה",
  locked: "נעול",
};

export const IEP_BADGE_LABEL: Record<IepBadge, string> = {
  none: 'אין תל"א',
  current: 'תל"א פעיל',
  due: 'דורש עדכון',
};
