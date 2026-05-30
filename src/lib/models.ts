/**
 * מודלים לניהול נתונים באפליקציית StepUp
 */
import { formatAppDate } from "./utils";

export class Therapist {
  id: string;
  name: string;
  email: string;
  idNumber: string;
  birthDate?: string;
  profession?: string;
  licenseNumber?: string;
  institution?: string;

  constructor(data: any) {
    this.id = data.id;
    this.name = data.name || "";
    this.email = data.email || "";
    this.idNumber = data.id_number || "";
    this.birthDate = data.birth_date;
    this.profession = data.profession;
    this.licenseNumber = data.license_number;
    this.institution = data.institution;
  }

  getFirstName(): string {
    return this.name.split(' ')[0];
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
    // הפרופיל נחשב למספיק אם יש לפחות 3 תחומי תפקוד עם נתונים (גם אם אין אבחנה)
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
}