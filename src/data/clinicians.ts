import type { Clinician, Specialty } from '../types';

export const HERO_IMAGE_URL = '/src/assets/images/hero_clearpath_warm_1797782400989.jpg';

export const SPECIALTIES: Specialty[] = [
  'Primary Care',
  'Mental Health',
  'Cardiology',
  'Dermatology',
  'Pediatrics',
];

export const NEPAL_HELPLINES = [
  { number: '102', label: 'Ambulance Service', detail: 'Medical emergencies & transport' },
  { number: '100', label: 'Nepal Police', detail: 'Rescue & immediate danger' },
  { number: '101', label: 'Fire Brigade', detail: 'Fire & structural emergencies' },
  { number: '103', label: 'Traffic Police', detail: 'Road accidents & highway rescue' },
  {
    number: '1166',
    label: 'National Suicide Prevention Helpline',
    detail: '24/7 free & confidential (Mental Hospital Lagankhel / TPO Nepal)',
  },
  {
    number: '1660-01-02005',
    label: 'Psychosocial Support Helpline',
    detail: 'Toll-free counseling (Nepal Telecom)',
  },
];

// All built-in directory entries are clearly marked verificationStatus: 'demo'
export const CLINICIANS: Clinician[] = [
  {
    id: 'dr-anya-sharma',
    clinicianUid: 'demo-dr-anya-sharma',
    name: 'Dr. Anya Sharma',
    credentials: 'MD, FAAFP',
    specialty: 'Primary Care',
    verificationStatus: 'demo',
    focusAreas: ['Preventive Care', 'Acute Symptoms', 'Chronic Conditions'],
    bio: 'Sample family physician profile for demonstrating triage-to-booking workflow and slot conflict prevention.',
    languages: ['English', 'Hindi'],
    yearsExperience: 12,
    consultationMinutes: 20,
    nextAvailableLabel: 'Demo slots open',
    avatarUrl: '/src/assets/images/doc_elena_rostova_1797779946736.jpg',
    slots: ['09:00 AM', '10:30 AM', '01:15 PM', '03:00 PM', '04:45 PM'],
  },
  {
    id: 'dr-marcus-chen',
    clinicianUid: 'demo-dr-marcus-chen',
    name: 'Dr. Marcus Chen',
    credentials: 'MD, Psychiatrist',
    specialty: 'Mental Health',
    verificationStatus: 'demo',
    focusAreas: ['Anxiety & Stress', 'Sleep Health', 'Mood Disorders'],
    bio: 'Sample psychiatry profile showcasing Aura Mental Health handoff and appointment readiness previews.',
    languages: ['English', 'Mandarin'],
    yearsExperience: 9,
    consultationMinutes: 30,
    nextAvailableLabel: 'Demo slots open',
    avatarUrl: '/src/assets/images/doc_marcus_chen_1797779947858.jpg',
    slots: ['09:30 AM', '11:00 AM', '01:00 PM', '02:30 PM', '04:00 PM'],
  },
  {
    id: 'dr-priya-sharma',
    clinicianUid: 'demo-dr-priya-sharma',
    name: 'Dr. Priya Sharma',
    credentials: 'MD, FACC',
    specialty: 'Cardiology',
    verificationStatus: 'demo',
    focusAreas: ['Heart Rhythm', 'Blood Pressure', 'Preventive Cardiology'],
    bio: 'Sample cardiology profile demonstrating specialty filtering and atomic slot-lock scheduling.',
    languages: ['English', 'Tamil'],
    yearsExperience: 14,
    consultationMinutes: 25,
    nextAvailableLabel: 'Demo slots open',
    avatarUrl: '/src/assets/images/doc_priya_nair_1797779948022.jpg',
    slots: ['09:15 AM', '10:45 AM', '01:30 PM', '03:15 PM'],
  },
  {
    id: 'dr-david-okonkwo',
    clinicianUid: 'demo-dr-david-okonkwo',
    name: 'Dr. David Okonkwo',
    credentials: 'MD, FAAD',
    specialty: 'Dermatology',
    verificationStatus: 'demo',
    focusAreas: ['Rashes & Eczema', 'Acne Care', 'Skin Screening'],
    bio: 'Sample dermatology profile for demonstrating virtual intake notes and booking management.',
    languages: ['English'],
    yearsExperience: 8,
    consultationMinutes: 15,
    nextAvailableLabel: 'Demo slots open',
    avatarUrl: '/src/assets/images/doc_david_okonkwo_1797779948805.jpg',
    slots: ['08:45 AM', '10:00 AM', '12:15 PM', '02:15 PM', '04:30 PM'],
  },
  {
    id: 'dr-claire-bennett',
    clinicianUid: 'demo-dr-claire-bennett',
    name: 'Dr. Claire Bennett',
    credentials: 'MD, FAAP',
    specialty: 'Pediatrics',
    verificationStatus: 'demo',
    focusAreas: ['Childhood Fever', 'Growth & Nutrition', 'Family Guidance'],
    bio: 'Sample pediatrics profile illustrating family symptom navigation and schedule reservation.',
    languages: ['English', 'Spanish'],
    yearsExperience: 7,
    consultationMinutes: 20,
    nextAvailableLabel: 'Demo slots open',
    avatarUrl: '/src/assets/images/doc_claire_bennett_1797779948001.jpg',
    slots: ['09:00 AM', '11:45 AM', '01:45 PM', '03:30 PM', '05:00 PM'],
  },
];

export function getClinicianById(id: string): Clinician | undefined {
  return CLINICIANS.find((c) => c.id === id);
}

export function buildSlotLockId(clinicianId: string, date: string, timeSlot: string): string {
  const safeSlot = timeSlot.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `${clinicianId}_${date}_${safeSlot}`;
}

export function generateConfirmationCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `CPH-${suffix}`;
}

export function getNextSevenDays(): { value: string; weekday: string; dayNum: string; label: string }[] {
  const days: { value: string; weekday: string; dayNum: string; label: string }[] = [];
  const today = new Date();
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    days.push({
      value: `${yyyy}-${mm}-${dd}`,
      weekday: i === 0 ? 'Today' : i === 1 ? 'Tmrw' : d.toLocaleDateString('en-US', { weekday: 'short' }),
      dayNum: String(d.getDate()),
      label: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
    });
  }
  return days;
}
