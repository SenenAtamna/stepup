// Task #75 regression check: the session-note polishing prompt (דיווח מפגש)
// must embed the 17.08 writing rules, forbid invented content, and the live
// generation must produce faithful, rule-compliant Hebrew prose.
import { describe, expect, it } from 'vitest';
import {
  buildSessionNotePrompt,
  buildSystemPrompt,
  callOpenAIWithRetry,
  TaskConfig,
} from '../src/routes/smart-content/engine';

const hasOpenAIEnv =
  process.env.RUN_LIVE_AI_TESTS === "1" &&
  process.env.AI_LIVE_TESTS_DISABLED !== "1" &&
  Boolean(process.env.AI_INTEGRATIONS_OPENAI_API_KEY);

const child: any = {
  name: 'נועה', gender: 'נקבה', age: 7,
  diagnosis: 'עיכוב התפתחותי', background: 'תלמידה בגן שפתי',
};

const draft = {
  metrics: {
    'שיתוף פעולה': 'טוב',
    'מיקוד וריכוז': 'בינוני',
    'רמת אנרגיה': 'רגועה',
    'התקדמות במפגש': 'מתונה',
  },
  engagement: 4,
  goals: ['שיפור אחיזת עיפרון בכתיבה'],
  worksheet: 'תרגילי כתיבה ראשוניים',
  notes: 'עבדנו על אחיזת עיפרון, נועה התקשתה בתחילת המפגש אבל אחרי תיווך קצר עבדה יפה. סיימנו עם משחק זיכרון.',
  success: 'כתבה את שמה באופן עצמאי',
  initiative: 'בחרה בעצמה את צבע העיפרון',
  helpfulSupport: 'לוח חזותי קצר',
  nextStep: 'להרחיב את משך הכתיבה העצמאית',
  observationLocation: 'קליניקה',
  sessionSetting: 'טיפול פרטני בקליניקה או בחדר טיפול',
};

describe('short report model routing', () => {
  it('uses the verified fast model consistently across text-generation tasks', () => {
    expect(TaskConfig.briefing.model).toBe('gpt-6-luna');
    expect(TaskConfig.parent_snapshot.model).toBe('gpt-6-luna');
    expect(TaskConfig.session_note_improvement.model).toBe('gpt-6-luna');
    expect(TaskConfig.progress_check.model).toBe('gpt-6-luna');
    expect(TaskConfig.initial_iep.model).toBe('gpt-6-luna');
  });
});

const FORBIDDEN = [
  /יופעל/, /יוגדרו/, /יוטמע/, /תבוצע/,
  /לא מסוגלת/, /אגרסיבי/, /סובלת מ/,
  /\d+\s*מתוך\s*\d+/, /בדיוק של\s*\d+%/,
];

describe('session note prompt (deterministic)', () => {
  it('embeds writing rules + faithfulness constraints + therapist input', () => {
    const prompt = buildSessionNotePrompt(child, 'ריפוי בעיסוק', draft);
    expect(prompt).toContain('CORE REPORT WRITING RULES');
    expect(prompt).toContain('שפה מקדמת');
    expect(prompt).toContain('ABSOLUTE SESSION-EVIDENCE RULES');
    expect(prompt).toContain('NEVER invent events');
    // Therapist inputs reach the prompt
    expect(prompt).toContain('"שיתוף פעולה":"טוב"');
    // Engagement must reach the prompt as a qualitative label — never "4/5"
    // or "מתוך", which the model would echo against the 17.08 rules.
    expect(prompt).toContain('"engagementLevel":"גבוהה"');
    expect(prompt).not.toContain('4/5');
    expect(prompt).not.toContain('רמת מעורבות: 4');
    expect(prompt).toContain('שיפור אחיזת עיפרון בכתיבה');
    expect(prompt).toContain('משחק זיכרון');
    expect(prompt).toContain('כתבה את שמה באופן עצמאי');
    expect(prompt).toContain('בחרה בעצמה את צבע העיפרון');
    expect(prompt).toContain('לוח חזותי קצר');
    expect(prompt).toContain('להרחיב את משך הכתיבה העצמאית');
    expect(prompt).toContain('"selectedGoalContext":["שיפור אחיזת עיפרון בכתיבה"]');
    expect(prompt).toContain('"sessionSetting":"טיפול פרטני בקליניקה או בחדר טיפול"');
    expect(prompt).toContain('not proof that a goal was worked on or achieved');
    expect(prompt).toContain('"observationLocation":"קליניקה"');
    expect(prompt).toContain('treat it as ecological context');
    expect(prompt).toContain('"profileContext"');
    expect(prompt).toContain('<session_data_json>');
    expect(prompt).toContain('do not invent a success');
    // Gender is passed for grammar
    expect(prompt).toContain('girl');
    // Output shape
    expect(prompt).toContain('"note"');
    // Therapist input is delimited as untrusted data (prompt-injection guard)
    expect(prompt).toContain('untrusted therapist-authored JSON data');
    expect(prompt.match(/<\/session_data_json>/g)).toHaveLength(1);
  });

  it('handles an empty draft gracefully (no goals, no notes)', () => {
    const prompt = buildSessionNotePrompt(child, 'קלינאית תקשורת', { metrics: { 'שיתוף פעולה': 'חלקי' } });
    expect(prompt).toContain('"selectedGoalContext":[]');
    expect(prompt).toContain('"freeTextNote":null');
    expect(prompt).toContain('"documentedSuccess":null');
  });

  it('passes occupational therapy session fields as therapist-reported evidence', () => {
    const prompt = buildSessionNotePrompt(child, 'ריפוי בעיסוק', {
      sessionFields: {
        'פורמט המפגש': 'פרטני בחדר טיפול',
        'מוקד העיסוק במפגש': ['גרפומוטוריקה, אחיזה ועיצוב אותיות'],
        'רמת עוררות וויסות חושי': 'מווסת ומאורגן למשימה',
        'איכות מוטורית וויסות כוח': 'שליטה ודיוק תואמי גיל',
        'רמת תיווך נדרשת': 'תיווך מילולי / סימון חזותי',
        'תיאור המפגש וההתערבות': 'תרגול כתיבה קצר.',
        'הנחיות ליישום בכיתה / בבית': 'שימוש בדף מודגש.',
      },
    });

    expect(prompt).toContain('"structuredSessionFields"');
    expect(prompt).toContain('"פורמט המפגש":"פרטני בחדר טיפול"');
    expect(prompt).toContain('"מוקד העיסוק במפגש":["גרפומוטוריקה, אחיזה ועיצוב אותיות"]');
    expect(prompt).toContain('שימוש בדף מודגש.');
  });
});

describe.runIf(hasOpenAIEnv)('session note live spot-check', () => {
  it('returns faithful Hebrew prose following the rules', async () => {
    const prompt = buildSessionNotePrompt(child, 'ריפוי בעיסוק', draft);
    const result = await callOpenAIWithRetry(
      buildSystemPrompt(),
      prompt,
      TaskConfig.session_note_improvement,
      'session_note_improvement',
    );
    console.log('SAMPLE NOTE:', JSON.stringify(result).slice(0, 2000));
    expect(typeof result.note).toBe('string');
    const note = result.note as string;
    expect(note.length).toBeGreaterThan(50);
    // Hebrew prose
    expect(note).toMatch(/[\u0590-\u05FF]/);
    // Faithful: mentions reported content (pencil grip work)
    expect(note).toMatch(/עיפרון|אחיז/);
    // Rule compliance
    for (const bad of FORBIDDEN) {
      expect(note).not.toMatch(bad);
    }
  }, 300000);
});
