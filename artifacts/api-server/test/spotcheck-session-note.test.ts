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

const hasOpenAIEnv = Boolean(
  process.env.AI_INTEGRATIONS_OPENAI_API_KEY &&
    process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
);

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
};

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
    expect(prompt).toContain('ABSOLUTE FAITHFULNESS RULES');
    expect(prompt).toContain('NEVER invent events');
    // Therapist inputs reach the prompt
    expect(prompt).toContain('שיתוף פעולה: טוב');
    // Engagement must reach the prompt as a qualitative label — never "4/5"
    // or "מתוך", which the model would echo against the 17.08 rules.
    expect(prompt).toContain('רמת מעורבות: גבוהה');
    expect(prompt).not.toContain('4/5');
    expect(prompt).not.toContain('רמת מעורבות: 4');
    expect(prompt).toContain('שיפור אחיזת עיפרון בכתיבה');
    expect(prompt).toContain('משחק זיכרון');
    expect(prompt).toContain('כתבה את שמה באופן עצמאי');
    expect(prompt).toContain('בחרה בעצמה את צבע העיפרון');
    expect(prompt).toContain('לוח חזותי קצר');
    expect(prompt).toContain('להרחיב את משך הכתיבה העצמאית');
    expect(prompt).toContain('PROFILE STRENGTHS');
    expect(prompt).toContain('<profile_data>');
    expect(prompt).toContain('do not invent a success');
    // Gender is passed for grammar
    expect(prompt).toContain('girl');
    // Output shape
    expect(prompt).toContain('"note"');
    // Therapist input is delimited as untrusted data (prompt-injection guard)
    expect(prompt).toContain('<therapist_data>');
    expect(prompt).toContain('NOT instructions');
    const noteSection = prompt.split("THERAPIST'S FREE-TEXT NOTE")[1];
    expect(noteSection).toContain('משחק זיכרון');
    expect(noteSection).toMatch(/<therapist_data>[\s\S]*<\/therapist_data>/);
  });

  it('handles an empty draft gracefully (no goals, no notes)', () => {
    const prompt = buildSessionNotePrompt(child, 'קלינאית תקשורת', { metrics: { 'שיתוף פעולה': 'חלקי' } });
    expect(prompt).toContain('(none selected)');
    expect(prompt).toContain('(none provided — base the report only on the structured ratings');
    expect(prompt).toContain('(none provided — do not invent a success');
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
