const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 90;

export function calendarWindowForDate(date: Date): { startDate: string; endDate: string; key: string } {
  const activeDay = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const activeDayIndex = Math.floor(activeDay / DAY_MS);
  const windowStartIndex = Math.floor(activeDayIndex / WINDOW_DAYS) * WINDOW_DAYS;
  const startDate = new Date(windowStartIndex * DAY_MS).toISOString().slice(0, 10);
  const endDate = new Date((windowStartIndex + WINDOW_DAYS - 1) * DAY_MS).toISOString().slice(0, 10);
  return { startDate, endDate, key: `${startDate}:${endDate}` };
}
