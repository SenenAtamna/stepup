/**
 * OOP Models for StepUp Application
 */

export class Therapist {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;

  constructor(data: { id: string; name: string; email?: string; phone?: string; role?: string }) {
    this.id = data.id;
    this.name = data.name;
    this.email = data.email || "";
    this.phone = data.phone || "";
    this.role = data.role || "occupational_therapist";
  }

  getFirstName(): string {
    return this.name.split(' ')[0];
  }
}

export class Child {
  id: string;
  name: string;
  age: number;
  background: string;
  diagnosis: string;
  expenses: number;
  therapistId: string;
  createdAt: Date;

  constructor(data: { 
    id: string; 
    name: string; 
    age: number; 
    therapist_id: string; 
    background?: string; 
    diagnosis?: string;
    expenses?: number;
    created_at?: string 
  }) {
    this.id = data.id;
    this.name = data.name;
    this.age = data.age;
    this.therapistId = data.therapist_id;
    this.background = data.background || "";
    this.diagnosis = data.diagnosis || "";
    this.expenses = data.expenses || 0;
    this.createdAt = data.created_at ? new Date(data.created_at) : new Date();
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
  date: Date;
  observations: string;

  constructor(data: { id: string; child_id: string; observations: string; date?: string }) {
    this.id = data.id;
    this.childId = data.child_id;
    this.observations = data.observations;
    this.date = data.date ? new Date(data.date) : new Date();
  }

  getFormattedDate(): string {
    return this.date.toLocaleDateString('he-IL');
  }
}