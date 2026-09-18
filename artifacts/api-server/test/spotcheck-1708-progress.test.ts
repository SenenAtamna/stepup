// Task #69 regression check: progress/summary reports must follow the 17.08
// writing rules (שפה מקדמת, inviting recommendations, Hebrew-only, no
// over-technical metrics). Deterministic prompt assertions always run; the
// live-generation spot-check runs only when the OpenAI env is available
// (same gating pattern as the smart-content integration suite).
import { describe, expect, it } from 'vitest';
import {
  buildProgressPrompt,
  buildSystemPrompt,
  callOpenAIWithRetry,
  TaskConfig,
} from '../src/routes/smart-content/engine';

const hasOpenAIEnv =
  process.env.RUN_LIVE_AI_TESTS === "1" &&
  process.env.AI_LIVE_TESTS_DISABLED !== "1" &&
  Boolean(process.env.AI_INTEGRATIONS_OPENAI_API_KEY);

const child: any = {
  name: 'דניאל', gender: 'זכר', age: 8,
  diagnosis: 'ASD', background: 'תלמיד בכיתה תקשורתית',
  strengths: 'סקרן, אוהב בעלי חיים', adaptations: 'סדר יום חזותי',
  yearly_goals: [
    { description: 'שיפור מסוגלות התלמיד בארגון סביבת למידה אישית', category: 'תפקודים ניהוליים', status: 'in_progress' },
    { description: 'הרחבת ההשתתפות החברתית במשחק קבוצתי', category: 'חברתי', status: 'in_progress' },
  ],
};

// NOTE: compressSession reads `observations` (not `notes`).
const sessions: any[] = [
  { date: '2026-08-01', duration: 45, observations: 'תרגול פריקת ילקוט עם צ׳קליסט, נדרשו שתי תזכורות', progress_rating: 3 },
  { date: '2026-08-08', duration: 45, observations: 'משחק קופסה בקבוצה, המתין לתורו רוב הזמן, קושי בהפסד', progress_rating: 4 },
  {
    date: '2026-08-15',
    duration: 45,
    observations: '**הצלחה מרכזית במפגש:** ארגון שולחן עצמאי\n**יוזמה או עצמאות שנצפתה:** התחיל את המשימה ללא תזכורת\n**מה עזר להצלחה:** סדר יום חזותי',
    progress_rating: 4,
  },
];

// Phrases the 17.08 rules forbid in generated output.
const FORBIDDEN = [
  /יופעל/, /יוגדרו/, /יוטמע/, /תבוצע/,          // passive command verbs
  /לא מסוגל/, /אגרסיבי/, /סובל מ/,               // absolute deficit labels
  /\d+\s*מתוך\s*\d+/, /בדיוק של\s*\d+%/, /\d+%/,  // over-technical metrics
];

describe('17.08 writing rules — progress/summary prompts (deterministic)', () => {
  it('default prompt embeds the CORE REPORT WRITING RULES', () => {
    const prompt = buildProgressPrompt(child, 'מנתח/ת התנהגות', sessions);
    expect(prompt).toContain('CORE REPORT WRITING RULES');
    expect(prompt).toContain('שפה מקדמת');
    expect(prompt).toContain('HEBREW ONLY');
    expect(prompt).toContain('INVITING LANGUAGE, NOT PASSIVE COMMANDS');
    expect(prompt).toContain("PARENT'S mediating action");
    expect(prompt).toContain('VISIBLE STRENGTHS AND SUCCESSES CONTRACT');
    expect(prompt).toContain('סקרן, אוהב בעלי חיים');
    expect(prompt).toContain('"strengths_and_successes"');
    expect(prompt).toContain('return [] rather than generic praise');
    // Session context reaches the prompt (compressSession emits per-date
    // summaries; free-text observations only surface via structured fields).
    expect(prompt).toContain('RECENT SESSIONS');
    expect(prompt).toContain('ארגון שולחן עצמאי');
    expect(prompt).toContain('התחיל את המשימה ללא תזכורת');
    expect(prompt).toContain('סדר יום חזותי');
    // The in-prompt example must not model forbidden phrasing.
    expect(prompt).not.toMatch(/"recommendation":\s*"להמשיך/);
    expect(prompt).not.toContain('ב-3 המפגשים האחרונים');
    expect(prompt).not.toContain('למשך 10 דקות');
  });

  it('custom-template prompt embeds the rules too', () => {
    const prompt = buildProgressPrompt(child, 'קלינאית תקשורת', sessions, undefined, undefined, undefined, 'תבנית דוח: [פרטים]');
    expect(prompt).toContain('CORE REPORT WRITING RULES');
    expect(prompt).toContain('Apply the CORE REPORT WRITING RULES');
    expect(prompt).toContain('"strengths_and_successes"');
  });
});

describe.runIf(hasOpenAIEnv)('17.08 writing rules — live generation spot-check', () => {
  it('generated report avoids passive commands, absolute labels and technical metrics', async () => {
    const prompt = buildProgressPrompt(child, 'מנתח/ת התנהגות', sessions);
    const result = await callOpenAIWithRetry(
      buildSystemPrompt(),
      prompt,
      TaskConfig.progress_check,
      'progress_check',
      { childName: 'דניאל' }
    );
    const text = JSON.stringify(result);
    console.log('SAMPLE REPORT:', text.slice(0, 3000));

    for (const bad of FORBIDDEN) {
      expect(text).not.toMatch(bad);
    }
    // Recommendations exist and use inviting phrasing.
    const recs = (result.recommendations || []).join(' ');
    expect(recs.length).toBeGreaterThan(0);
    expect(recs).toMatch(/(מומלץ|חשוב|כדאי)/);
    // Narrative fields are written in Hebrew (contain Hebrew letters).
    const narrative = [
      ...(result.trends || []),
      recs,
      ...(result.goal_analysis || []).map((ga: any) => `${ga.evidence || ''} ${ga.recommendation || ''}`),
    ].join(' ');
    expect(narrative).toMatch(/[\u0590-\u05FF]/);
  }, 300000);
});
