/**
 * מודלים לניהול נתונים באפליקציית StepUp
 */
import { formatAppDate } from "./utils";

export type SubscriptionTier = 'free' | 'small' | 'pro' | 'clinic';

export class Therapist {
  id: string;
  name: string;
  email: string;
  idNumber: string;
  birthDate?: string;
  profession?: string;
  licenseNumber?: string;
  institution?: string;
  subscriptionStatus: SubscriptionTier;

  constructor(data: any) {
    this.id = data.id;
    this.name = data.name || "";
    this.email = data.email || "";
    this.idNumber = data.id_number || "";
    this.birthDate = data.birth_date;
    this.profession = data.profession;
    this.licenseNumber = data.license_number;
    this.institution = data.institution;
    this.subscriptionStatus = data.subscription_status || 'free';
  }

  getFirstName(): string {
    return this.name.split(' ')[0];
  }

  getLimit(): number {
    switch (this.subscriptionStatus) {
      case 'free': return 1;
      case 'small': return 20;
      case 'pro': return 50;
      case 'clinic': return 999;
      default: return 1;
    }
  }

  isPaid(): boolean {
    return this.subscriptionStatus !== 'free';
  }

  getTierName(): string {
    switch (this.subscriptionStatus) {
      case 'free': return 'חינם';
      case 'small': return 'Small (20)';
      case 'pro': return 'Pro (50)';
      case 'clinic': return 'קליניקה';
      default: return 'חינם';
    }
  }
}

export interface ScheduleItem {
  day: string;
  startTime: string;
  endTime: string;
}

export interface YearlyGoal {
  id: string;
  description: string;
  status: 'not_started' | 'in_progress' | 'achieved';
  category: string;
}

export interface Session {
  id: string;
  child_id: string;
  date: string;
  observations: string;
  is_locked: boolean;
  created_at: string;
  children?: {
    name: string;
  };
}

export class Child {

  id: string;
  name: string;
  gender: 'זכר' | 'נקבה';
  age: number;
  diagnosis: string;
  background: string;
  
  sensoryStatus: string;
  sensoryNotes: string;
  motorGrossStatus: string;
  motorGrossNotes: string;
  motorFineStatus: string;
  motorFineNotes: string;
  socialStatus: string;
  socialNotes: string;
  cognitiveStatus: string;
  cognitiveNotes: string;
  adlStatus: string;
  adlNotes: string;
  strengths: string;
  adaptations: string;

  therapistId: string;
  createdAt: Date;
  schedule: ScheduleItem[];
  yearlyGoals: YearlyGoal[];
  isLocked: boolean;

  constructor(data: any) {
    this.id = data.id;
    this.name = data.name;
    this.gender = data.gender || 'זכר';
    this.age = data.age;
    this.diagnosis = data.diagnosis || "";
    this.background = data.background || "";
    
    this.sensoryStatus = data.sensory_status || "";
    this.sensoryNotes = data.sensory_notes || "";
    this.motorGrossStatus = data.motor_gross_status || "";
    this.motorGrossNotes = data.motor_gross_notes || "";
    this.motorFineStatus = data.motor_fine_status || "";
    this.motorFineNotes = data.motor_fine_notes || "";
    this.socialStatus = data.social_status || "";
    this.socialNotes = data.social_notes || "";
    this.cognitiveStatus = data.cognitive_status || "";
    this.cognitiveNotes = data.cognitive_notes || "";
    this.adlStatus = data.adl_status || "";
    this.adlNotes = data.adl_notes || "";
    this.strengths = data.strengths || "";
    this.adaptations = data.adaptations || "";

    this.therapistId = data.therapist_id;
    this.createdAt = new Date(data.created_at);
    this.schedule = data.schedule || [];
    this.yearlyGoals = data.yearly_goals || [];
    this.isLocked = data.is_locked || false;
  }

  getAgeDisplay(): string {
    return `גיל ${this.age}`;
  }

  getFormattedDate(): string {
    return formatAppDate(this.createdAt);
  }

  getInitial(): string {
    return this.name.charAt(0).toUpperCase();
  }

  isProfileComplete(): boolean {
    const functionalFields = [
      this.sensoryStatus,
      this.motorGrossStatus,
      this.motorFineStatus,
      this.socialStatus,
      this.cognitiveStatus,
      this.adlStatus
    ];
    const filledFields = functionalFields.filter(f => f && f.length > 0).length;
    return filledFields >= 3;
  }

  /** Serialize back to DB snake_case shape */
  toDb(): Record<string, any> {
    return {
      id: this.id,
      name: this.name,
      gender: this.gender,
      age: this.age,
      diagnosis: this.diagnosis,
      background: this.background,
      sensory_status: this.sensoryStatus,
      sensory_notes: this.sensoryNotes,
      motor_gross_status: this.motorGrossStatus,
      motor_gross_notes: this.motorGrossNotes,
      motor_fine_status: this.motorFineStatus,
      motor_fine_notes: this.motorFineNotes,
      social_status: this.socialStatus,
      social_notes: this.socialNotes,
      cognitive_status: this.cognitiveStatus,
      cognitive_notes: this.cognitiveNotes,
      adl_status: this.adlStatus,
      adl_notes: this.adlNotes,
      strengths: this.strengths,
      adaptations: this.adaptations,
      therapist_id: this.therapistId,
      schedule: this.schedule,
      yearly_goals: this.yearlyGoals,
      is_locked: this.isLocked,
      created_at: this.createdAt.toISOString(),
    };
  }
}