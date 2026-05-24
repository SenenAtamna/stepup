/**
 * מודלים לניהול נתונים באפליקציית StepUp
 */

export class Therapist {
  id: string;
  name: string;
  email: string;
  idNumber: string;
  phone?: string;

  constructor(data: any) {
    this.id = data.id;
    this.name = data.name || "";
    this.email = data.email || "";
    this.idNumber = data.id_number || "";
    this.phone = data.phone;
  }

  getFirstName(): string {
    return this.name.split(' ')[0];
  }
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

  constructor(data: any) {
    this.id = data.id;
    this.name = data.name;
    this.age = data.age;
    this.diagnosis = data.diagnosis || "";
    this.background = data.background || "";
    this.expenses = data.expenses || 0;
    this.therapistId = data.therapist_id;
    this.createdAt = new Date(data.created_at);
  }

  getAgeDisplay(): string {
    return `גיל ${this.age}`;
  }

  getFormattedDate(): string {
    return this.createdAt.toLocaleDateString('he-IL');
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
    return this.date.toLocaleDateString('he-IL');
  }
}