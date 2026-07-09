"use client";

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import {
  Activity,
  Target,
  Wand2,
  Save,
  Loader2,
  Plus,
  Trash2,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  MessageSquare,
  ListChecks,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { invokeSmartContentAsync, resumePendingJob, getPendingJob, type GenerationStage } from '@/lib/smartContent';
import GenerationProgress from '@/components/GenerationProgress';
import { showSuccess, showError } from '@/utils/toast';
import { Child } from '@/lib/models';
import { getProfessionFormConfig } from '@/utils/profession-form-config';
import { fetchGoalBankFromDB } from '@/utils/goal-bank';
import { getCurrentSchoolYear } from '@/lib/utils';

type WizardStep = 'profile' | 'goals' | 'review';

interface OnboardingWizardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  child: Child;
  profession?: string | null;
  /** 'profile' = full flow (new child); 'goals' = new annual תל"א (skip profile) */
  startStep?: 'profile' | 'goals';
  /** Goals from the most recent prior תל"א, used to pre-fill the goal-approval step */
  priorGoals?: string[];
  onComplete: () => void;
}

const DOMAIN_STATE_KEYS = ['sensory', 'motorGross', 'motorFine', 'social', 'cognitive', 'adl'] as const;
const DOMAIN_NOTES_KEYS = ['sensoryNotes', 'motorGrossNotes', 'motorFineNotes', 'socialNotes', 'cognitiveNotes', 'adlNotes'] as const;

const OnboardingWizard = ({
  open,
  onOpenChange,
  child,
  profession,
  startStep = 'profile',
  priorGoals,
  onComplete,
}: OnboardingWizardProps) => {
  const formConfig = getProfessionFormConfig(profession);
  const schoolYear = getCurrentSchoolYear();

  const [step, setStep] = useState<WizardStep>(startStep);
  const [savingProfile, setSavingProfile] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genStage, setGenStage] = useState<GenerationStage>('starting');

  const [formData, setFormData] = useState({
    diagnosis: '', background: '',
    sensory: [] as string[], sensoryNotes: '',
    motorGross: [] as string[], motorGrossNotes: '',
    motorFine: [] as string[], motorFineNotes: '',
    social: [] as string[], socialNotes: '',
    cognitive: [] as string[], cognitiveNotes: '',
    adl: [] as string[], adlNotes: '',
    strengths: '', adaptations: '',
  });

  // Goal approval state
  const [goalBank, setGoalBank] = useState<Record<string, string[]>>({});
  const [loadingBank, setLoadingBank] = useState(false);
  const [approvedGoals, setApprovedGoals] = useState<string[]>([]);
  const [prefilledFromPrior, setPrefilledFromPrior] = useState(false);

  // Result of generation
  const [result, setResult] = useState<any>(null);

  // Initialize form state from child whenever the wizard opens
  useEffect(() => {
    if (!open) return;
    setStep(startStep);
    setResult(null);
    const cleanedPrior = (priorGoals || [])
      .map(g => (typeof g === 'string' ? g.trim() : ''))
      .filter(Boolean);
    const usePrior = startStep === 'goals' && cleanedPrior.length > 0;
    setApprovedGoals(usePrior ? cleanedPrior : []);
    setPrefilledFromPrior(usePrior);
    setFormData({
      diagnosis: child.diagnosis || '',
      background: child.background || '',
      sensory: child.sensoryStatus ? child.sensoryStatus.split(', ').filter(Boolean) : [], sensoryNotes: child.sensoryNotes || '',
      motorGross: child.motorGrossStatus ? child.motorGrossStatus.split(', ').filter(Boolean) : [], motorGrossNotes: child.motorGrossNotes || '',
      motorFine: child.motorFineStatus ? child.motorFineStatus.split(', ').filter(Boolean) : [], motorFineNotes: child.motorFineNotes || '',
      social: child.socialStatus ? child.socialStatus.split(', ').filter(Boolean) : [], socialNotes: child.socialNotes || '',
      cognitive: child.cognitiveStatus ? child.cognitiveStatus.split(', ').filter(Boolean) : [], cognitiveNotes: child.cognitiveNotes || '',
      adl: child.adlStatus ? child.adlStatus.split(', ').filter(Boolean) : [], adlNotes: child.adlNotes || '',
      strengths: child.strengths || '', adaptations: child.adaptations || '',
    });
  }, [open, child, startStep]);

  // Resume an in-flight תל"א generation (page refreshed / wizard reopened mid-run).
  useEffect(() => {
    if (!open) return;
    if (!getPendingJob(child.id, 'initial_iep')) return;
    setStep('goals');
    setGenerating(true);
    setGenStage('collecting');
    resumePendingJob(child.id, 'initial_iep', setGenStage)
      .then((res) => {
        if (!res) return;
        if (res.error) throw res.error;
        const generated = res.data?.data;
        if (!generated) throw new Error(res.data?.error || 'לא התקבלו נתונים מהשרת');
        setResult(generated);
        setStep('review');
        showSuccess('התל"א נוצר בהצלחה');
      })
      .catch((err: any) => {
        console.error('IEP generation resume error:', err);
        showError(err?.message || 'שגיאה ביצירת התל"א');
      })
      .finally(() => setGenerating(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, child.id]);

  // Load profession+age filtered goal bank when entering the goals step
  useEffect(() => {
    if (!open || step !== 'goals') return;
    const load = async () => {
      setLoadingBank(true);
      try {
        const bank = await fetchGoalBankFromDB(supabase, profession || '');
        setGoalBank(bank);
      } catch {
        setGoalBank({});
      } finally {
        setLoadingBank(false);
      }
    };
    load();
  }, [open, step, profession]);

  const toggleOption = (field: keyof typeof formData, option: string) => {
    const current = formData[field] as string[];
    if (current.includes(option)) {
      setFormData({ ...formData, [field]: current.filter(o => o !== option) });
    } else {
      setFormData({ ...formData, [field]: [...current, option] });
    }
  };

  const toggleApproved = (goal: string) => {
    setApprovedGoals(prev =>
      prev.includes(goal) ? prev.filter(g => g !== goal) : [...prev, goal]
    );
  };

  const updateApproved = (index: number, text: string) => {
    setApprovedGoals(prev => prev.map((g, i) => (i === index ? text : g)));
  };

  const removeApproved = (index: number) => {
    setApprovedGoals(prev => prev.filter((_, i) => i !== index));
  };

  const addCustomApproved = () => {
    setApprovedGoals(prev => [...prev, '']);
  };

  // ── Step 1: save profile, advance to goals ──
  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      const { error } = await supabase
        .from('children')
        .update({
          diagnosis: formData.diagnosis,
          background: formData.background,
          sensory_status: formData.sensory.join(', '), sensory_notes: formData.sensoryNotes,
          motor_gross_status: formData.motorGross.join(', '), motor_gross_notes: formData.motorGrossNotes,
          motor_fine_status: formData.motorFine.join(', '), motor_fine_notes: formData.motorFineNotes,
          social_status: formData.social.join(', '), social_notes: formData.socialNotes,
          cognitive_status: formData.cognitive.join(', '), cognitive_notes: formData.cognitiveNotes,
          adl_status: formData.adl.join(', '), adl_notes: formData.adlNotes,
          strengths: formData.strengths, adaptations: formData.adaptations,
        })
        .eq('id', child.id);
      if (error) throw error;
      showSuccess('הפרופיל נשמר');
      setStep('goals');
    } catch (err: any) {
      showError(err.message || 'שגיאה בשמירת הפרופיל');
    } finally {
      setSavingProfile(false);
    }
  };

  // ── Step 2: generate from approved goals ──
  const handleGenerate = async () => {
    if (generating) return; // double-click guard (server also dedupes per child+type)
    const cleanedGoals = approvedGoals.map(g => g.trim()).filter(Boolean);
    if (cleanedGoals.length === 0) {
      showError('יש לאשר לפחות מטרה אחת מבנק המטרות');
      return;
    }
    setGenerating(true);
    setGenStage('starting');
    try {
      // Runs as a background job on the server with stage polling — survives
      // proxy timeouts, page refreshes and double-clicks on long AI calls.
      const { data, error } = await invokeSmartContentAsync(
        {
          type: 'initial_iep',
          childId: child.id,
          profession: profession || undefined,
          approvedGoals: cleanedGoals,
          force: true,
        },
        { onStage: setGenStage },
      );
      if (error) throw error;
      const generated = data?.data;
      if (!generated) {
        throw new Error(data?.error || 'לא התקבלו נתונים מהשרת');
      }
      setResult(generated);
      setStep('review');
      showSuccess('התל"א נוצר בהצלחה');
    } catch (err: any) {
      showError(err.message || 'שגיאה ביצירת התל"א');
    } finally {
      setGenerating(false);
    }
  };

  const handleFinish = () => {
    onOpenChange(false);
    onComplete();
  };

  const stepIndex = step === 'profile' ? 0 : step === 'goals' ? 1 : 2;
  const totalSteps = startStep === 'goals' ? 2 : 3;
  const displayIndex = startStep === 'goals' ? stepIndex - 1 : stepIndex;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[900px] w-[95vw] max-h-[92vh] overflow-y-auto p-0" dir="rtl">
        <div className="p-4 md:p-7 space-y-5">
          <DialogHeader>
            <DialogTitle className="text-xl md:text-2xl font-bold text-right flex items-center gap-2">
              <Wand2 className="text-primary w-5 h-5 md:w-6 md:h-6" />
              {startStep === 'goals' ? `תל"א חדש לשנת ${schoolYear}` : `אשף הקמת תל"א — ${child.name}`}
            </DialogTitle>
            <DialogDescription className="text-right text-xs md:text-sm">
              {step === 'profile' && 'שלב 1: מילוי פרופיל תפקודי מדויק עבור בניית התל"א.'}
              {step === 'goals' && 'אישור מטרות מתוך בנק המטרות. המערכת תנסח את התל"א רק על בסיס המטרות שתאשר/י.'}
              {step === 'review' && 'סקירת התל"א שנוצר. ניתן לצפות בו במלואו בכרטיסיית הניתוח החכם.'}
            </DialogDescription>
          </DialogHeader>

          {/* Stepper */}
          <div className="flex items-center gap-2">
            {Array.from({ length: totalSteps }).map((_, i) => (
              <div key={i} className="flex items-center gap-2 flex-1">
                <div className={`h-1.5 rounded-full flex-1 transition-colors ${i <= displayIndex ? 'bg-primary' : 'bg-slate-200'}`} />
              </div>
            ))}
          </div>

          {/* ── STEP: PROFILE ── */}
          {step === 'profile' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <Label className="text-xs md:text-sm">אבחנה פורמלית</Label>
                <Input value={formData.diagnosis} onChange={(e) => setFormData({ ...formData, diagnosis: e.target.value })} className="h-10 rounded-xl bg-slate-50 text-sm" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs md:text-sm">רקע כללי</Label>
                <Textarea value={formData.background} onChange={(e) => setFormData({ ...formData, background: e.target.value })} className="min-h-[70px] rounded-xl bg-slate-50 text-sm" />
              </div>

              <div className="space-y-4 border-t pt-4">
                <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm md:text-base">
                  <Activity className="w-4 h-4 md:w-5 md:h-5 text-primary" />
                  ניתוח תחומי תפקוד — {formConfig.professionLabel}
                </h3>
                <div className="space-y-5">
                  {formConfig.domains.map((domain, index) => {
                    const stateKey = DOMAIN_STATE_KEYS[index];
                    const notesKey = DOMAIN_NOTES_KEYS[index];
                    if (!stateKey) return null;
                    return (
                      <div key={domain.key + index} className="grid grid-cols-1 lg:grid-cols-2 gap-4 bg-slate-50/50 p-3 md:p-4 rounded-2xl border border-slate-100">
                        <div className="space-y-3">
                          <Label className="text-sm font-bold text-primary">{domain.label}</Label>
                          {domain.questions && domain.questions.length > 0 ? (
                            <div className="space-y-3">
                              {domain.questions.map((q) => (
                                <div key={q.id} className="space-y-1.5">
                                  <p className="text-[10px] md:text-xs font-semibold text-slate-500">{q.text}</p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 bg-white/60 p-3 rounded-xl border border-slate-100/80">
                                    {q.options.map(opt => (
                                      <div key={opt} className="flex items-start space-x-2 space-x-reverse group">
                                        <Checkbox
                                          id={`wiz-${domain.key}-${index}-${q.id}-${opt}`}
                                          checked={(formData[stateKey] as string[]).includes(opt)}
                                          onCheckedChange={() => toggleOption(stateKey, opt)}
                                          className="mt-0.5"
                                        />
                                        <label htmlFor={`wiz-${domain.key}-${index}-${q.id}-${opt}`} className="text-[10px] md:text-xs leading-tight text-slate-600 group-hover:text-primary cursor-pointer">
                                          {opt}
                                        </label>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 bg-white/60 p-3 rounded-xl border border-slate-100/80">
                              {domain.options.map(opt => (
                                <div key={opt} className="flex items-start space-x-2 space-x-reverse group">
                                  <Checkbox
                                    id={`wiz-${domain.key}-${index}-${opt}`}
                                    checked={(formData[stateKey] as string[]).includes(opt)}
                                    onCheckedChange={() => toggleOption(stateKey, opt)}
                                    className="mt-0.5"
                                  />
                                  <label htmlFor={`wiz-${domain.key}-${index}-${opt}`} className="text-[10px] md:text-xs leading-tight text-slate-600 group-hover:text-primary cursor-pointer">
                                    {opt}
                                  </label>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="space-y-2">
                          <Label className="text-[10px] md:text-xs font-bold text-slate-500 flex items-center gap-1">
                            <MessageSquare className="w-3 h-3" />הערות ידניות
                          </Label>
                          <Textarea
                            value={formData[notesKey] as string}
                            onChange={(e) => setFormData({ ...formData, [notesKey]: e.target.value })}
                            className="min-h-[90px] bg-white border-slate-200 rounded-xl text-xs"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t pt-4">
                <div className="space-y-2">
                  <Label className="text-xs md:text-sm">חוזקות</Label>
                  <Textarea value={formData.strengths} onChange={(e) => setFormData({ ...formData, strengths: e.target.value })} className="min-h-[70px] rounded-xl bg-slate-50 text-sm" />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs md:text-sm">התאמות סביבתיות</Label>
                  <Textarea value={formData.adaptations} onChange={(e) => setFormData({ ...formData, adaptations: e.target.value })} className="min-h-[70px] rounded-xl bg-slate-50 text-sm" />
                </div>
              </div>

              <div className="flex justify-between gap-3 pt-2 border-t sticky bottom-0 bg-white pb-1">
                <Button variant="outline" onClick={() => onOpenChange(false)} className="h-11 rounded-2xl text-sm">ביטול</Button>
                <Button onClick={handleSaveProfile} disabled={savingProfile} className="h-11 rounded-2xl gap-2 text-sm shadow-lg shadow-primary/20">
                  {savingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  שמירה והמשך לאישור מטרות
                  <ArrowLeft className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}

          {/* ── STEP: GOALS ── */}
          {step === 'goals' && (
            <div className="space-y-5">
              <div className="flex items-start gap-3 bg-amber-50 border border-amber-100 rounded-2xl p-3">
                <ListChecks className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-[11px] text-amber-800 leading-relaxed">
                  בחר/י מטרות רלוונטיות מבנק המטרות (מסונן לפי המקצוע והגיל). ניתן לערוך כל מטרה או להוסיף מטרה משלך.
                  <strong> המערכת תשתמש אך ורק במטרות שתאשר/י ולא תמציא מטרות חדשות.</strong>
                </div>
              </div>

              {prefilledFromPrior && (
                <div className="flex items-start gap-3 bg-primary/5 border border-primary/10 rounded-2xl p-3">
                  <ListChecks className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <div className="text-[11px] text-slate-600 leading-relaxed">
                    המטרות מהתל"א הקודם הוקדמו לרשימת המטרות המאושרות לשם המשכיות.
                    <strong> ניתן לערוך, להסיר או להוסיף מטרות לפני הפקת התל"א החדש.</strong>
                  </div>
                </div>
              )}

              {loadingBank ? (
                <div className="flex items-center justify-center py-10 text-slate-400 gap-2">
                  <Loader2 className="w-5 h-5 animate-spin" /><span className="text-sm">טוען בנק מטרות...</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* Bank */}
                  <div className="space-y-3 max-h-[45vh] overflow-y-auto pl-1">
                    {Object.entries(goalBank).map(([category, goals]) => (
                      <div key={category} className="space-y-1.5">
                        <h4 className="text-xs font-bold text-slate-700 sticky top-0 bg-white py-1">{category}</h4>
                        {goals.map((goal) => (
                          <div key={goal} className="flex items-start gap-2 bg-slate-50 rounded-xl p-2 border border-slate-100">
                            <Checkbox
                              id={`bank-${goal}`}
                              checked={approvedGoals.includes(goal)}
                              onCheckedChange={() => toggleApproved(goal)}
                              className="mt-0.5"
                            />
                            <label htmlFor={`bank-${goal}`} className="text-[11px] leading-tight text-slate-600 cursor-pointer">
                              {goal}
                            </label>
                          </div>
                        ))}
                      </div>
                    ))}
                    {Object.keys(goalBank).length === 0 && (
                      <p className="text-xs text-slate-400 text-center py-6">לא נמצאו מטרות בבנק. ניתן להוסיף מטרות ידנית.</p>
                    )}
                  </div>

                  {/* Approved */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-primary flex items-center gap-1.5">
                        <Target className="w-4 h-4" />
                        מטרות מאושרות ({approvedGoals.length})
                      </h4>
                      <Button type="button" variant="ghost" size="sm" onClick={addCustomApproved} className="text-primary gap-1 text-xs h-8">
                        <Plus className="w-3.5 h-3.5" />הוסף מטרה
                      </Button>
                    </div>
                    <div className="space-y-2 max-h-[40vh] overflow-y-auto">
                      {approvedGoals.length === 0 ? (
                        <div className="flex flex-col items-center py-8 text-slate-400 gap-2 border-2 border-dashed border-slate-100 rounded-xl">
                          <Target className="w-7 h-7 opacity-30" />
                          <p className="text-xs">עדיין לא אושרו מטרות</p>
                        </div>
                      ) : (
                        approvedGoals.map((goal, index) => (
                          <div key={index} className="flex items-center gap-2 bg-primary/5 p-2 rounded-xl border border-primary/10">
                            <Input
                              value={goal}
                              onChange={(e) => updateApproved(index, e.target.value)}
                              placeholder="נסח/י את המטרה..."
                              className="flex-1 bg-white border-none h-9 text-xs"
                            />
                            <Button type="button" variant="ghost" size="icon" onClick={() => removeApproved(index)} className="text-red-400 hover:text-red-600 h-8 w-8">
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {generating && <GenerationProgress stage={genStage} />}

              <div className="flex justify-between gap-3 pt-2 border-t sticky bottom-0 bg-white pb-1">
                {startStep === 'profile' ? (
                  <Button variant="outline" onClick={() => setStep('profile')} disabled={generating} className="h-11 rounded-2xl gap-2 text-sm">
                    <ArrowRight className="w-4 h-4" />חזרה לפרופיל
                  </Button>
                ) : (
                  <Button variant="outline" onClick={() => onOpenChange(false)} className="h-11 rounded-2xl text-sm">ביטול</Button>
                )}
                <Button onClick={handleGenerate} disabled={generating} className="h-11 rounded-2xl gap-2 text-sm shadow-lg shadow-primary/20">
                  {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                  {generating ? 'יוצר תל"א...' : 'הפק תל"א מהמטרות המאושרות'}
                </Button>
              </div>
            </div>
          )}

          {/* ── STEP: REVIEW ── */}
          {step === 'review' && result && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-100 rounded-2xl p-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div className="text-sm text-emerald-800 font-medium">
                  התל"א לשנת {result.school_year || schoolYear} נוצר ונשמר בהצלחה.
                </div>
              </div>

              <Card className="rounded-2xl border border-slate-100">
                <CardContent className="p-4 space-y-3 max-h-[50vh] overflow-y-auto">
                  <h3 className="font-bold text-slate-900 text-base">{result.title || 'תל"א'}</h3>
                  {result.summary && (
                    <div>
                      <p className="text-xs font-bold text-slate-700 mb-1">רקע ותקציר</p>
                      <p className="text-xs text-slate-600 leading-relaxed">{result.summary}</p>
                    </div>
                  )}
                  {result.present_level && (
                    <div>
                      <p className="text-xs font-bold text-slate-700 mb-1">תפקוד נוכחי לפי תחומים</p>
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">{result.present_level}</p>
                    </div>
                  )}
                  {Array.isArray(result.goals) && result.goals.length > 0 && (
                    <div>
                      <p className="text-xs font-bold text-slate-700 mb-1">מטרות שנתיות</p>
                      <ul className="space-y-1">
                        {result.goals.map((g: any, i: number) => (
                          <li key={i} className="text-xs text-slate-600">• {g.description || g}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {Array.isArray(result.recommendations) && result.recommendations.length > 0 && (
                    <div>
                      <p className="text-xs font-bold text-slate-700 mb-1">המלצות מקצועיות</p>
                      <ul className="space-y-1">
                        {result.recommendations.map((r: string, i: number) => (
                          <li key={i} className="text-xs text-slate-600">• {r}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {Array.isArray(result.parent_recommendations) && result.parent_recommendations.length > 0 && (
                    <div>
                      <p className="text-xs font-bold text-pink-700 mb-1">המלצות להורים/בית</p>
                      <ul className="space-y-1">
                        {result.parent_recommendations.map((r: string, i: number) => (
                          <li key={i} className="text-xs text-slate-600">• {r}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </CardContent>
              </Card>

              <div className="flex justify-end gap-3 pt-2 border-t">
                <Button onClick={handleFinish} className="h-11 rounded-2xl gap-2 text-sm shadow-lg shadow-primary/20">
                  <CheckCircle2 className="w-4 h-4" />סיום
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default OnboardingWizard;
