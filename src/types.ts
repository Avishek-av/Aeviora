export type Specialty =
  | 'Primary Care'
  | 'Mental Health'
  | 'Cardiology'
  | 'Dermatology'
  | 'Pediatrics';

export type UrgencyLevel =
  | 'emergency'
  | 'urgent_care'
  | 'same_day_telehealth'
  | 'routine_visit'
  | 'self_care';

export type Severity = 'mild' | 'moderate' | 'severe';
export type DurationOption = 'just_started' | 'days' | 'weeks' | 'months';
export type AppointmentStatus =
  | 'requested'
  | 'confirmed'
  | 'in_preview'
  | 'completed'
  | 'cancelled';
export type ClinicianVerification = 'demo' | 'verified';
export type MoodLabel = 'Struggling' | 'Low' | 'Steady' | 'Good' | 'Thriving';
export type BreathingTechnique = 'box' | '4-7-8' | 'resonant';
export type PortalView = 'overview' | 'triage' | 'telemedicine' | 'aura' | 'privacy';

export interface Clinician {
  id: string;
  clinicianUid: string;
  name: string;
  credentials: string;
  specialty: Specialty;
  verificationStatus: ClinicianVerification;
  focusAreas: string[];
  bio: string;
  languages: string[];
  yearsExperience: number;
  consultationMinutes: number;
  nextAvailableLabel: string;
  avatarUrl: string;
  slots: string[];
}

export interface UserRoleInfo {
  role: 'patient' | 'clinician' | 'admin';
  clinicianId?: string;
  verified: boolean;
}

export interface ClinicianAvailability {
  clinicianId: string;
  ownerUid: string;
  blockedDates: string[];
  availableSlots: string[];
  acceptingBookings: boolean;
  updatedAtMs: number;
}

export interface UserProfile {
  userId: string;
  displayName: string;
  email: string;
  saveTriageHistory: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppointmentRecord {
  id: string;
  patientUid: string;
  clinicianUid: string;
  clinicianId: string;
  clinicianName: string;
  clinicianVerification: ClinicianVerification;
  specialty: Specialty;
  date: string;
  timeSlot: string;
  slotLockId: string;
  durationMinutes: number;
  confirmationCode: string;
  status: AppointmentStatus;
  reason: string;
  visitNotes: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TriageResult {
  urgencyLevel: UrgencyLevel;
  urgencyLabel: string;
  headline: string;
  summary: string;
  recommendedSpecialty: Specialty;
  uncertaintyNote: string;
  possibleConsiderations: string[];
  redFlags: string[];
  selfCareSteps: string[];
  followUpQuestions: string[];
  disclaimer: string;
  preScreened: boolean;
}

export interface TriageLogRecord {
  id: string;
  userId: string;
  area: string;
  severity: Severity;
  duration: DurationOption;
  symptoms: string;
  urgencyLevel: UrgencyLevel;
  urgencyLabel: string;
  headline: string;
  summary: string;
  recommendedSpecialty: Specialty;
  possibleConsiderations: string[];
  redFlags: string[];
  selfCareSteps: string[];
  followUpQuestions: string[];
  uncertaintyNote: string;
  preScreened: boolean;
  createdAtMs: number;
}

export interface MoodEntryRecord {
  id: string;
  userId: string;
  dateKey: string;
  score: number;
  label: MoodLabel;
  factors: string[];
  note: string;
  createdAtMs: number;
}

export interface BreathingSessionRecord {
  id: string;
  userId: string;
  technique: BreathingTechnique;
  cyclesCompleted: number;
  durationSeconds: number;
  createdAtMs: number;
}

export interface ThoughtEntryRecord {
  id: string;
  userId: string;
  situation: string;
  automaticThought: string;
  balancedPerspective: string;
  createdAtMs: number;
}

export interface BookingHandoff {
  specialty?: Specialty;
  reason?: string;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone?: 'success' | 'info' | 'error';
}
