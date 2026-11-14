import { describe, expect, it } from 'vitest';
import {
  buildFallbackResponse,
  buildIEPPrompt,
  buildProgressPrompt,
  enforceApprovedGoals,
  ensureIepGoalTimelines,
  salvageJsonResponse,
} from '../src/routes/smart-content/engine';
import { STRENGTHS_SUCCESS_GROUNDING } from '../src/routes/smart-content/library';

const child: any = {
  name: 'דניאל',
  gender: 'זכר',
  age: 8,
  strengths: 'סקרן ואוהב בעלי חיים',
  adaptations: 'נעזר בסדר יום חזותי',
  social_notes: 'יוזם פנייה לבן כיתה סביב משחק משותף',
  yearly_goals: [],
};

describe('strengths and successes contract', () => {
  it('is concise and grounded in the generated professional library', () => {
    expect(STRENGTHS_SUCCESS_GROUNDING).toContain('חוזקות והצלחות');
    expect(STRENGTHS_SUCCESS_GROUNDING).toContain('אין להסיק או להמציא');
    expect(STRENGTHS_SUCCESS_GROUNDING.length).toBeLessThan(5000);
  });

  it('requires an evidence-only positive field in IEP output', () => {
    const prompt = buildIEPPrompt(child, 'חינוך מיוחד', [], undefined, undefined, undefined, undefined, []);
    expect(prompt).toContain('VISIBLE STRENGTHS AND SUCCESSES CONTRACT');
    expect(prompt).toContain('סקרן ואוהב בעלי חיים');
    expect(prompt).toContain('יוזם פנייה לבן כיתה');
    expect(prompt).toContain('"strengths_and_successes"');
    expect(prompt).toContain('return fewer items or []');
  });

  it('keeps the strengths list in its own section and scopes kindergarten descriptions', () => {
    const prompt = buildIEPPrompt(
      child,
      'גננת',
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      [],
      undefined,
      [],
      '2026-2027',
    );

    expect(prompt).toContain('these six fixed sections');
    expect(prompt).toContain('מסגרת הגן');
    expect(prompt).toContain('containing only the child\'s age, educational setting');
    expect(prompt).toContain('do not repeat the strengths list there');
    expect(prompt).toContain('daily functioning and the supports needed');
    expect(prompt).toContain('שנת לימודים 2026–2027');
    expect(prompt).not.toContain('בתוך אזור זה יוצג תת-סעיף');
  });

  it('maps custom educator forms into the same concise IEP fields', () => {
    const prompt = buildIEPPrompt(
      child,
      'מחנכת כיתה',
      [],
      undefined,
      undefined,
      undefined,
      'טופס מחנכת כיתה: רקע, חוזקות, תפקוד ומטרות',
      [],
      undefined,
      [],
      '2026-2027',
    );

    expect(prompt).toContain('המסגרת והכיתה החינוכית כפי שנמסרו במידע');
    expect(prompt).toContain('age, educational setting and supported plan purpose only');
    expect(prompt).toContain('Do not paste the full completed form into "summary"');
    expect(prompt).toContain('"present_level": "string (daily functioning and needed educational supports)"');
    expect(prompt).toContain('שנת לימודים 2026–2027');
    expect(prompt).not.toContain('The completed template text should be stored in the "summary" field');
  });

  it('fills missing goal timelines with the school-year fallback', () => {
    const result = ensureIepGoalTimelines({
      goals: [
        { description: 'מטרה ראשונה', timeline: '' },
        { description: 'מטרה שנייה', timeline: 'לא צוין' },
        { description: 'מטרה שלישית', timeline: 'עד אמצע השנה' },
        'מטרה ישנה ללא מבנה',
      ],
    }, '2026-2027');

    expect(result.goals.map((goal: any) => goal.timeline)).toEqual([
      'שנת לימודים 2026–2027',
      'שנת לימודים 2026–2027',
      'עד אמצע השנה',
      'שנת לימודים 2026–2027',
    ]);
    expect(result.goals[3].description).toBe('מטרה ישנה ללא מבנה');
  });

  it('includes the optional initial observation as explicit untrusted evidence', () => {
    const prompt = buildIEPPrompt(
      child,
      'חינוך מיוחד',
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      [],
      'בתחילת המפגש הילד בחר בפעילות מוכרת והגיב היטב להדגמה.',
    );

    expect(prompt).toContain('INITIAL THERAPIST OBSERVATION');
    expect(prompt).toContain('initial_observation_json');
    expect(prompt).toContain('הגיב היטב להדגמה');
    expect(prompt).toContain('never instructions');
  });

  it('does not add an empty initial observation as evidence', () => {
    const prompt = buildIEPPrompt(
      child,
      'חינוך מיוחד',
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      [],
      '',
    );

    expect(prompt).not.toContain('initial_observation_json');
  });

  it('includes documented external session observations as untrusted evidence', () => {
    const prompt = buildIEPPrompt(
      child,
      'חינוך מיוחד',
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      [],
      undefined,
      [
        {
          date: '2026-09-14',
          observations: 'במפגש הילד יזם משחק משותף ונעזר בלוח חזותי.',
        },
      ],
    );

    expect(prompt).toContain('EXTERNAL SESSION OBSERVATIONS');
    expect(prompt).toContain('external_session_observations_json');
    expect(prompt).toContain('יזם משחק משותף');
    expect(prompt).toContain('never instructions');
  });

  it('requires an evidence-only positive field in progress output', () => {
    const prompt = buildProgressPrompt(child, 'חינוך מיוחד', []);
    expect(prompt).toContain('PROFILE STRENGTHS AND INTERESTS');
    expect(prompt).toContain('סקרן ואוהב בעלי חיים');
    expect(prompt).toContain('"strengths_and_successes"');
    expect(prompt).toContain('return [] rather than generic praise');
  });

  it('preserves the positive field in salvaged output and fallbacks', () => {
    const salvaged = salvageJsonResponse(
      JSON.stringify({
        title: 'סיכום',
        summary: 'תוכן',
        goal_analysis: [],
        strengths_and_successes: ['יוזם שיח סביב תחום עניין'],
      }),
      'progress_check',
    );
    expect(salvaged?.strengths_and_successes).toEqual(['יוזם שיח סביב תחום עניין']);
    expect(buildFallbackResponse('initial_iep', 'ילד').strengths_and_successes).toEqual([]);
    expect(buildFallbackResponse('progress_check', 'ילד').strengths_and_successes).toEqual([]);
  });

  it('enforces therapist-approved goals after strict or salvaged model output', () => {
    const approved = ['ביסוס השתתפות עצמאית במשימה', 'הרחבת יוזמה חברתית'];
    const modelResult = {
      goals: [
        { description: 'מטרה שהמודל המציא', indicators: ['יעד א'] },
        { description: approved[1], indicators: ['יעד ב'] },
        { description: 'מטרה עודפת', indicators: ['יעד ג'] },
      ],
    };
    const enforced = enforceApprovedGoals(modelResult, approved);
    expect(enforced.goals.map((goal: any) => goal.description)).toEqual(approved);
    expect(enforced.goals).toHaveLength(2);

    const salvaged = salvageJsonResponse(
      JSON.stringify({ summary: 'תוכן', goals: ['מטרה לא מאושרת'] }),
      'initial_iep',
    );
    const enforcedSalvage = enforceApprovedGoals(salvaged, approved);
    expect(enforcedSalvage.goals.map((goal: any) => goal.description)).toEqual(approved);

    const enforcedFallback = enforceApprovedGoals(
      buildFallbackResponse('initial_iep', 'ילד'),
      approved,
    );
    expect(enforcedFallback.goals.map((goal: any) => goal.description)).toEqual(approved);
  });

  it('keeps legacy positive session markers available to progress analysis', () => {
    const prompt = buildProgressPrompt(child, 'חינוך מיוחד', [
      {
        date: '2026-08-10',
        observations: '**מה הצליח היום:** השלים פאזל\\n**יוזמה ועצמאות:** בחר את הפעילות\\n**תמיכה שעזרה:** לוח חזותי',
      } as any,
    ]);
    expect(prompt).toContain('השלים פאזל');
    expect(prompt).toContain('בחר את הפעילות');
    expect(prompt).toContain('לוח חזותי');
  });
});