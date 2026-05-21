/**
 * OOP Models for StepUp Application
 */

export class Child {
  id: string;
  name: string;
  age: number;
  background: string;
  therapistId: string;
  createdAt: Date;

  constructor(id: string, name: string, age: number, therapistId: string, background: string = "") {
    this.id = id;
    this.name = name;
    this.age = age;
    this.therapistId = therapistId;
    this.background = background;
    this.createdAt = new Date();
  }

  getAgeDisplay(): string {
    return `${this.age} שנים`;
  }
}

export class Session {
  id: string;
  childId: string;
  date: Date;
  observations: string;
  goalsMet: string[];
  challenges: string;

  constructor(id: string, childId: string, observations: string = "") {
    this.id = id;
    this.childId = childId;
    this.date = new Date();
    this.observations = observations;
    this.goalsMet = [];
    this.challenges = "";
  }

  addGoal(goal: string) {
    this.goalsMet.push(goal);
  }
}

export class AssessmentReport {
  id: string;
  childId: string;
  type: 'initial' | 'summary' | 'tla'; // tla = תוכנית לימודים אישית
  content: string;
  aiInsights: string;
  createdAt: Date;

  constructor(id: string, childId: string, type: 'initial' | 'summary' | 'tla', content: string) {
    this.id = id;
    this.childId = childId;
    this.type = type;
    this.content = content;
    this.aiInsights = "";
    this.createdAt = new Date();
  }
}