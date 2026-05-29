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
  age: number;
  diagnosis: string;
  background: string;
  
  // Structured fields
  sensoryStatus: string;
  motorGrossStatus: string;
  motorFineStatus: string;
  socialStatus: string;
  cognitiveStatus: string;
  adlStatus: string;
  strengths: string;
  adaptations: string;

  therapistId: string;
  createdAt: Date;
  schedule: ScheduleItem[];
  yearlyGoals: YearlyGoal[];

  constructor(data: any) {
    this.id = data.id;
    this.name = data.name;
    this.age = data.age;
    this.diagnosis = data.diagnosis || "";
    this.background = data.background || "";
    
    this.sensoryStatus = data.sensory_status || "";
    this.motorGrossStatus = data.motor_gross_status || "";
    this.motorFineStatus = data.motor_fine_status || "";
    this.socialStatus = data.social_status || "";
    this.cognitiveStatus = data.cognitive_status || "";
    this.adlStatus = data.adl_status || "";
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
    return !!(this.diagnosis && this.sensoryStatus && this.motorGrossStatus && this.motorFineStatus);
  }
}

export class Session {
  id: string;
  childId: string;
  observations: string;
  worksheetName?: string;
  date: Date;

  constructor(data: any) {
    this.id = data.id;
    this.childId = data.child_id;
    this.observations = data.observations;
    this.worksheetName = data.worksheet_name;
    this.date = new Date(data.date);
  }

  getFormattedDate(): string {
    return formatAppDate(this.date);
  }
}