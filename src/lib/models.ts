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
  expenses: number;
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
    this.expenses = data.expenses || 0;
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
}

export class Session {
  id: string;
  childId: string;
  observations: string;
  date: Date;

  constructor(data: any) {
    this.id = data.id;
    this.childId = data.child_id;
    this.observations = data.observations;
    this.date = new Date(data.date);
  }

  getFormattedDate(): string {
    return formatAppDate(this.date);
  }
}