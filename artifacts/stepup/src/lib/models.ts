/**
 * מודלים לניהול נתונים באפליקציית StepUp
 */
import { formatAppDate } from "./utils";
import { DEFAULT_FREE_CHILD_LIMIT } from "./admin-catalog";
import { getDomainEvidenceQuestions, getProfessionFormConfig } from "@/utils/profession-form-config";
import {
  getCategoryNote,
  getCategoryQuestionNote,
  getSelectedDomainIdsFromNotes,
  getDomainStatusEntries,
  hasDomainClinicalEvidence,
  isPrimaryNotesCategory,
  parseStoredStatus,
  setSelectedDomainIdsInNotes,
  stripQuestionnaireMetadata,
} from "@/utils/questionnaire-storage";

export type SubscriptionTier = 'active' | 'expired' | 'cancelled' | 'free' | 'small' | 'pro' | 'clinic';

export class Therapist {
  id: string;
  name: string;
  email: string;
  idNumber: string;
  birthDate?: string;
  profession?: string;
  licenseNumber?: string;
  institution?: string;
  phone?: string;
  serviceUpdatesConsent: boolean;
  serviceUpdatesConsentAt?: string;
  subscriptionStatus: SubscriptionTier;
  isAdmin: boolean;
  organizationId?: string;
  organizationRole?: string;
  memberships: Array<{
    organizationId: string;
    organizationRole: string;
    organizationName?: string;
  }>;
  paymentExempt: boolean;
  paymentExemptReason?: string;
  paymentExemptUntil?: string;
  subscriptionExpiresAt?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  paymentNotes?: string;

  constructor(data: any) {
    this.id = data.id;
    this.name = data.name || "";
    this.email = data.email || "";
    this.idNumber = data.id_number || "";
    this.birthDate = data.birth_date;
    this.profession = data.profession;
    this.licenseNumber = data.license_number;
    this.institution = data.institution;
    this.phone = data.phone || undefined;
    this.serviceUpdatesConsent = data.service_updates_consent === true;
    this.serviceUpdatesConsentAt = data.service_updates_consent_at || undefined;
    this.subscriptionStatus = (data.subscription_status || 'free') as SubscriptionTier;
    this.isAdmin = data.is_admin || false;
    this.organizationId = data.organization_id;
    this.organizationRole = data.organization_role || undefined;
    this.memberships = Array.isArray(data.organization_memberships)
      ? data.organization_memberships.flatMap((membership: {
          organizationId?: string;
          organization_id?: string;
          organizationRole?: string;
          organization_role?: string;
          organizationName?: string;
          organization_name?: string;
        }) => {
          const organizationId = membership.organizationId || membership.organization_id;
          const organizationRole = membership.organizationRole || membership.organization_role;
          if (!organizationId || !organizationRole) return [];
          return [{
            organizationId,
            organizationRole,
            organizationName: membership.organizationName || membership.organization_name || undefined,
          }];
        })
      : [];
    this.paymentExempt = data.payment_exempt || false;
    this.paymentExemptReason = data.payment_exempt_reason;
    this.paymentExemptUntil = data.payment_exempt_until;
    this.subscriptionExpiresAt = data.subscription_expires_at;
    this.paymentMethod = data.payment_method;
    this.paymentStatus = data.payment_status;
    this.paymentNotes = data.payment_notes;
  }

  getFirstName(): string {
    const name = this.name.trim();
    if (!name || name.includes("[PATIENT_NAME]")) return "";
    return name.split(/\s+/)[0];
  }

  getLimit(freeChildLimit = DEFAULT_FREE_CHILD_LIMIT): number {
    switch (this.subscriptionStatus) {
      case 'small':
        return 10;
      case 'pro':
        return 25;
      case 'clinic':
      case 'active':
        return 1000;
      case 'free':
      default:
        return freeChildLimit;
    }
  }

  isPaid(): boolean {
    return this.subscriptionStatus !== 'free';
  }

  getTierName(): string {
    switch (this.subscriptionStatus) {
      case 'small':
        return 'חבילה קטנה';
      case 'pro':
        return 'חבילת פרו';
      case 'clinic':
        return 'חבילת קליניקה';
      case 'free':
      default:
        return 'חשבון חינמי';
    }
  }
}

export interface Organization {
  id: string;
  name: string;
  type: 'clinic' | 'school' | 'private';
  address?: string;
  phone?: string;
  contact_name?: string;
  contact_email?: string;
  max_therapists: number;
  max_children: number;
  subscription_status?: string;
  monthly_price?: number;
  created_at: string;
  therapist_count?: number;
  join_code?: string;
}

export interface BillingRecord {
  id: string;
  therapist_id?: string;
  organization_id?: string;
  action_type: string;
  old_value?: string;
  new_value?: string;
  amount?: number;
  notes?: string;
  created_at: string;
}

export interface AuditEntry {
  id: string;
  admin_id: string;
  action: string;
  target_type?: string;
  target_id?: string;
  details?: any;
  created_at: string;
  admin_name?: string;
}

export interface SystemMessage {
  id: string;
  admin_id: string;
  title: string;
  content: string;
  target_type: string;
  target_id?: string;
  is_urgent: boolean;
  created_at: string;
  admin_name?: string;
  read_count?: number;
}

export type AdminSupportMessageStatus = "open" | "in_progress" | "resolved";

export interface AdminSupportMessageReply {
  id: string;
  message_id: string;
  admin_id?: string | null;
  content: string;
  created_at: string;
  admin?: {
    full_name?: string;
  } | null;
}

export interface AdminSupportMessage {
  id: string;
  therapist_id?: string | null;
  subject: string;
  content: string;
  status: AdminSupportMessageStatus;
  admin_notes?: string | null;
  created_at: string;
  updated_at?: string;
  read_at?: string | null;
  resolved_at?: string | null;
  resolved_by?: string | null;
  replies?: AdminSupportMessageReply[];
  therapist?: {
    full_name?: string;
    email?: string;
    phone?: string;
  } | null;
}

export interface PriceQuote {
  id: string;
  admin_id?: string;
  organization_name?: string;
  type: 'clinic' | 'school' | 'private';
  therapist_count: number;
  child_count: number;
  tier: string;
  price_per_therapist: number;
  total_monthly: number;
  total_yearly: number;
  notes?: string;
  created_at: string;
}

export interface SystemSetting {
  key: string;
  value: string;
  updated_at: string;
}

export type MultiPatientUpgradePlan = "monthly" | "annual";
export type MultiPatientUpgradeRequestStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "resolved";

export interface MultiPatientUpgradeRequestDecision {
  id: string;
  request_id: string;
  acted_by?: string | null;
  acted_by_name?: string | null;
  acted_at: string;
  prior_status: MultiPatientUpgradeRequestStatus;
  new_status: MultiPatientUpgradeRequestStatus;
  admin_notes?: string | null;
}

export interface MultiPatientUpgradeRequest {
  id: string;
  therapist_id: string;
  plan: MultiPatientUpgradePlan;
  status: MultiPatientUpgradeRequestStatus;
  current_subscription_status: string;
  current_subscription_expires_at?: string | null;
  current_payment_exempt: boolean;
  current_is_admin: boolean;
  current_payment_status: string;
  admin_notes?: string | null;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  created_at: string;
  updated_at?: string;
  therapist_name?: string;
  therapist_profession?: string;
  decision_history?: MultiPatientUpgradeRequestDecision[];
}

export interface JoinRequest {
  id: string;
  full_name: string;
  email: string;
  phone?: string;
  profession: string;
  institution?: string;
  license_number?: string;
  notes?: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  reviewed_at?: string;
  reviewed_by?: string;
  user_id?: string | null;
  verification_status?: "verified" | "awaiting_verification" | "unavailable";
}

export interface AdminStats {
  totalTherapists: number;
  totalChildren: number | null;
  totalOrganizations: number;
  monthlyRevenue: number;
  therapistsByTier: Record<string, number>;
  revenueByMonth: { month: string; amount: number }[];
  recentTherapists: any[];
}

export interface ScheduleItem {
  day: string;
  startTime: string;
  endTime: string;
  /** Stable identity for dated occurrences; legacy rows are backfilled by migration. */
  occurrence_id?: string;
}

export interface YearlyGoal {
  id: string;
  description: string;
  status: 'not_started' | 'in_progress' | 'achieved';
  category: string;
  profession?: string;
  approvedGoalId?: string;
  environmentId?: string;
  environmentLabel?: string;
  overarchingGoalId?: string;
  objectives?: string[];
  successIndicator?: string;
  strategies?: string[];
  accommodations?: string[];
  timeline?: string;
}

export interface Session {
  id: string;
  child_id: string;
  therapist_id?: string;
  date: string;
  observations: string;
  is_locked: boolean;
  created_at: string;
  calendar_occurrence_id?: string | null;
  calendar_event_id?: string | null;
  worksheet_name?: string | null;
  children?: {
    name: string;
  };
}

export type CalendarAttendanceStatus = "scheduled" | "held" | "cancelled" | "no_show";

export interface CalendarTreatmentOccurrence {
  id: string;
  therapist_id: string;
  child_id: string;
  schedule_slot_id: string;
  occurrence_date: string;
  start_time: string;
  end_time: string | null;
  attendance_status: CalendarAttendanceStatus;
}

export type ParentConversationMethod = "in_person" | "phone";

export class Child {

  id: string;
  name: string;
  gender: 'זכר' | 'נקבה';
  age: number;
  birthDate?: string;
  diagnosis: string;
  background: string;
  initialObservation: string;
  parentConversationDate: string | null;
  parentConversationMethod: ParentConversationMethod | null;
  parentConversationNotes: string;
  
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
  selectedDomainIds: string[] | null;
  strengths: string;
  adaptations: string;

  therapistId: string;
  createdAt: Date;
  schedule: ScheduleItem[];
  yearlyGoals: YearlyGoal[];
  isLocked: boolean;
  organizationId?: string;
  isOrganizationChild: boolean;
  organizationName?: string;

  constructor(data: any) {
    this.id = data.id;
    this.name = data.name;
    this.gender = data.gender || 'זכר';
    this.age = data.age;
    this.birthDate =
      data.birth_date || data.birthDate || data.date_of_birth || data.dateOfBirth || data.dob || undefined;
    this.diagnosis = data.diagnosis || "";
    this.background = data.background || "";
    this.initialObservation = data.initial_observation || "";
    this.parentConversationDate = data.parent_conversation_date || null;
    this.parentConversationMethod =
      data.parent_conversation_method === "in_person" ||
      data.parent_conversation_method === "phone"
        ? data.parent_conversation_method
        : null;
    this.parentConversationNotes = data.parent_conversation_notes || "";
    
    this.sensoryStatus = data.sensory_status || "";
    const storedSensoryNotes = data.sensory_notes || "";
    this.selectedDomainIds = getSelectedDomainIdsFromNotes(storedSensoryNotes);
    this.sensoryNotes = stripQuestionnaireMetadata(storedSensoryNotes);
    this.motorGrossStatus = data.motor_gross_status || "";
    this.motorGrossNotes = stripQuestionnaireMetadata(data.motor_gross_notes || "");
    this.motorFineStatus = data.motor_fine_status || "";
    this.motorFineNotes = stripQuestionnaireMetadata(data.motor_fine_notes || "");
    this.socialStatus = data.social_status || "";
    this.socialNotes = stripQuestionnaireMetadata(data.social_notes || "");
    this.cognitiveStatus = data.cognitive_status || "";
    this.cognitiveNotes = stripQuestionnaireMetadata(data.cognitive_notes || "");
    this.adlStatus = data.adl_status || "";
    this.adlNotes = stripQuestionnaireMetadata(data.adl_notes || "");
    this.strengths = data.strengths || "";
    this.adaptations = data.adaptations || "";

    this.therapistId = data.therapist_id;
    this.createdAt = new Date(data.created_at);
    this.schedule = data.schedule || [];
    this.yearlyGoals = data.yearly_goals || [];
    this.isLocked = data.is_locked || false;
    this.organizationId = data.organization_id || undefined;
    this.isOrganizationChild = data.is_organization_child === true;
    this.organizationName = data.organization_name || undefined;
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

  isProfileComplete(profession?: string | null): boolean {
    const functionalFields = [
      this.sensoryStatus,
      this.motorGrossStatus,
      this.motorFineStatus,
      this.socialStatus,
      this.cognitiveStatus,
      this.adlStatus
    ];
    const filledFields = functionalFields.filter(f => f && f.length > 0).length;
    const hasValidAge = Number.isFinite(this.age) && this.age >= 0 && this.age <= 120;
    if (!hasValidAge) return false;

    if (this.selectedDomainIds !== null) {
      if (this.selectedDomainIds.length === 0 || !profession) return false;
      const config = getProfessionFormConfig(profession);
      const selected = config.domains.filter((domain) => this.selectedDomainIds?.includes(domain.id));
      if (selected.length !== this.selectedDomainIds.length) return false;
      return selected.every((domain) => {
        const notesValue = {
          sensory: this.sensoryNotes,
          motor_gross: this.motorGrossNotes,
          motor_fine: this.motorFineNotes,
          social: this.socialNotes,
          cognitive: this.cognitiveNotes,
          adl: this.adlNotes,
        }[domain.notesStorageKey];
        const index = config.domains.indexOf(domain);
        const primary = isPrimaryNotesCategory(config.domains, index);
        const domainNotes = [
          getCategoryNote(
            notesValue,
            config.professionKey,
            domain.id,
            primary,
          ),
          ...getDomainEvidenceQuestions(domain).map((question) =>
            getCategoryQuestionNote(
              notesValue,
              config.professionKey,
              domain.id,
              primary,
              question.id,
            ),
          ),
        ].join("\n");
        return hasDomainClinicalEvidence(
          domain,
          getDomainStatusEntries(domain, config.domains, (storageKey) => parseStoredStatus({
            sensory: this.sensoryStatus,
            motor_gross: this.motorGrossStatus,
            motor_fine: this.motorFineStatus,
            social: this.socialStatus,
            cognitive: this.cognitiveStatus,
            adl: this.adlStatus,
          }[storageKey])),
          domainNotes,
          primary,
        );
      });
    }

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
      initial_observation: this.initialObservation,
      parent_conversation_date: this.parentConversationDate,
      parent_conversation_method: this.parentConversationMethod,
      parent_conversation_notes: this.parentConversationNotes,
      sensory_status: this.sensoryStatus,
      sensory_notes: this.selectedDomainIds === null
        ? this.sensoryNotes
        : setSelectedDomainIdsInNotes(this.sensoryNotes, this.selectedDomainIds),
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