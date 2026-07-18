// תל"א periods (מועדים): a plan may be generated at most 3 times per school
// year — once per period. Mirrors the server-side enforcement in the
// smart-content route (which returns 409 for a duplicate year+period).

export type IepPeriod = 'beginning' | 'mid' | 'end';

export const IEP_PERIOD_LABELS: Record<IepPeriod, string> = {
  beginning: 'תחילת שנה',
  mid: 'אמצע שנה',
  end: 'סוף שנה',
};

export const IEP_PERIOD_ORDER: IepPeriod[] = ['beginning', 'mid', 'end'];

/** Default period by calendar month (same inference the server uses). */
export function inferIepPeriod(d = new Date()): IepPeriod {
  const m = d.getMonth(); // 0=Jan
  if (m >= 7 && m <= 10) return 'beginning'; // Aug-Nov
  if (m >= 11 || m <= 2) return 'mid'; // Dec-Mar
  return 'end'; // Apr-Jul
}
