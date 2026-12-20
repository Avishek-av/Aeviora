import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { buildSlotLockId, generateConfirmationCode } from '../data/clinicians';
import type {
  AppointmentRecord,
  AppointmentStatus,
  BreathingSessionRecord,
  BreathingTechnique,
  ClinicianAvailability,
  ClinicianVerification,
  DurationOption,
  MoodEntryRecord,
  MoodLabel,
  Severity,
  Specialty,
  ThoughtEntryRecord,
  TriageLogRecord,
  TriageResult,
  UserProfile,
  UserRoleInfo,
} from '../types';

function toMillis(value: unknown): number {
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as Timestamp).toMillis === 'function'
  ) {
    return (value as Timestamp).toMillis();
  }
  return Date.now();
}

function clampStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function clampArr(arr: string[], maxItems: number, maxLen: number): string[] {
  return arr.map((s) => s.trim().slice(0, maxLen)).filter(Boolean).slice(0, maxItems);
}

export function todayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function ensureUserProfile(
  userId: string,
  displayName: string,
  email: string
): Promise<UserProfile> {
  const path = `users/${userId}`;
  const ref = doc(db, 'users', userId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        userId: String(data.userId ?? userId),
        displayName: String(data.displayName ?? displayName),
        email: String(data.email ?? email),
        saveTriageHistory: Boolean(data.saveTriageHistory),
      };
    }
    // Privacy-first default: triage history saving starts OFF until user opts in
    const safeProfile = {
      userId,
      displayName: clampStr(displayName || 'Patient', 100),
      email: clampStr(email || 'patient@example.com', 160),
      saveTriageHistory: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, safeProfile);
    return {
      userId,
      displayName: safeProfile.displayName,
      email: safeProfile.email,
      saveTriageHistory: false,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchUserRole(userId: string): Promise<UserRoleInfo> {
  const path = `roles/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'roles', userId));
    if (!snap.exists()) {
      return { role: 'patient', verified: false };
    }
    const data = snap.data();
    return {
      role: data.role === 'clinician' || data.role === 'admin' ? data.role : 'patient',
      clinicianId: typeof data.clinicianId === 'string' ? data.clinicianId : undefined,
      verified: Boolean(data.verified),
    };
  } catch {
    return { role: 'patient', verified: false };
  }
}

export async function updateTriageConsent(
  userId: string,
  saveTriageHistory: boolean
): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      saveTriageHistory,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// Fetch currently locked slot IDs for a clinician on a specific date
export async function listBookedSlotsForClinician(
  clinicianId: string,
  date: string
): Promise<string[]> {
  const path = 'slotLocks';
  try {
    const q = query(
      collection(db, path),
      where('clinicianId', '==', clinicianId),
      where('date', '==', date),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => String(d.data().timeSlot));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchClinicianAvailability(
  clinicianId: string
): Promise<ClinicianAvailability | null> {
  const path = `clinicianAvailability/${clinicianId}`;
  try {
    const snap = await getDoc(doc(db, 'clinicianAvailability', clinicianId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      clinicianId: String(data.clinicianId),
      ownerUid: String(data.ownerUid),
      blockedDates: Array.isArray(data.blockedDates) ? data.blockedDates : [],
      availableSlots: Array.isArray(data.availableSlots) ? data.availableSlots : [],
      acceptingBookings: Boolean(data.acceptingBookings),
      updatedAtMs: toMillis(data.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function saveClinicianAvailability(
  ownerUid: string,
  clinicianId: string,
  payload: {
    blockedDates: string[];
    availableSlots: string[];
    acceptingBookings: boolean;
  }
): Promise<void> {
  const path = `clinicianAvailability/${clinicianId}`;
  try {
    await setDoc(doc(db, 'clinicianAvailability', clinicianId), {
      clinicianId,
      ownerUid,
      blockedDates: clampArr(payload.blockedDates, 60, 10),
      availableSlots: clampArr(payload.availableSlots, 24, 20),
      acceptingBookings: payload.acceptingBookings,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function mapAppointmentDoc(id: string, data: Record<string, unknown>): AppointmentRecord {
  return {
    id,
    patientUid: String(data.patientUid),
    clinicianUid: String(data.clinicianUid),
    clinicianId: String(data.clinicianId),
    clinicianName: String(data.clinicianName),
    clinicianVerification: data.clinicianVerification === 'verified' ? 'verified' : 'demo',
    specialty: data.specialty as Specialty,
    date: String(data.date),
    timeSlot: String(data.timeSlot),
    slotLockId: String(data.slotLockId),
    durationMinutes: Number(data.durationMinutes),
    confirmationCode: String(data.confirmationCode),
    status: data.status as AppointmentStatus,
    reason: String(data.reason ?? ''),
    visitNotes: String(data.visitNotes ?? ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export async function listPatientAppointments(userId: string): Promise<AppointmentRecord[]> {
  const path = 'appointments';
  try {
    const q = query(
      collection(db, path),
      where('patientUid', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapAppointmentDoc(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listClinicianAppointments(clinicianUid: string): Promise<AppointmentRecord[]> {
  const path = 'appointments';
  try {
    const q = query(
      collection(db, path),
      where('clinicianUid', '==', clinicianUid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapAppointmentDoc(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// Atomic transactional booking with deterministic slotLock conflict prevention
export async function bookAppointmentTransaction(
  patientUid: string,
  payload: {
    clinicianId: string;
    clinicianUid: string;
    clinicianName: string;
    clinicianVerification: ClinicianVerification;
    specialty: Specialty;
    date: string;
    timeSlot: string;
    durationMinutes: number;
    reason: string;
  }
): Promise<AppointmentRecord> {
  const appointmentRef = doc(collection(db, 'appointments'));
  const slotLockId = buildSlotLockId(payload.clinicianId, payload.date, payload.timeSlot);
  const lockRef = doc(db, 'slotLocks', slotLockId);
  const confirmationCode = generateConfirmationCode();
  const safeReason = clampStr(payload.reason, 500);
  const safeName = clampStr(payload.clinicianName, 100);
  const safeSlot = clampStr(payload.timeSlot, 20);
  const safeDuration = Math.min(120, Math.max(10, Math.round(payload.durationMinutes)));
  const initialStatus: AppointmentStatus =
    payload.clinicianVerification === 'verified' ? 'requested' : 'confirmed';

  try {
    await runTransaction(db, async (tx) => {
      const existingLock = await tx.get(lockRef);
      if (existingLock.exists()) {
        throw new Error('SLOT_TAKEN');
      }

      tx.set(lockRef, {
        clinicianId: payload.clinicianId.slice(0, 64),
        date: payload.date,
        timeSlot: safeSlot,
        patientUid,
        appointmentId: appointmentRef.id,
        createdAt: serverTimestamp(),
      });

      tx.set(appointmentRef, {
        patientUid,
        clinicianUid: payload.clinicianUid.slice(0, 128),
        clinicianId: payload.clinicianId.slice(0, 64),
        clinicianName: safeName,
        clinicianVerification: payload.clinicianVerification,
        specialty: payload.specialty,
        date: payload.date,
        timeSlot: safeSlot,
        slotLockId,
        durationMinutes: safeDuration,
        confirmationCode,
        status: initialStatus,
        reason: safeReason,
        visitNotes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const now = Date.now();
    return {
      id: appointmentRef.id,
      patientUid,
      clinicianUid: payload.clinicianUid,
      clinicianId: payload.clinicianId,
      clinicianName: safeName,
      clinicianVerification: payload.clinicianVerification,
      specialty: payload.specialty,
      date: payload.date,
      timeSlot: safeSlot,
      slotLockId,
      durationMinutes: safeDuration,
      confirmationCode,
      status: initialStatus,
      reason: safeReason,
      visitNotes: '',
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'SLOT_TAKEN') {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `appointments/${appointmentRef.id}`);
  }
}

export async function rescheduleAppointmentTransaction(
  patientUid: string,
  appointment: AppointmentRecord,
  newDate: string,
  newTimeSlot: string,
  newReason: string
): Promise<{ date: string; timeSlot: string; slotLockId: string; reason: string }> {
  const safeSlot = clampStr(newTimeSlot, 20);
  const safeReason = clampStr(newReason, 500);
  const newLockId = buildSlotLockId(appointment.clinicianId, newDate, safeSlot);
  const aptRef = doc(db, 'appointments', appointment.id);
  const oldLockRef = doc(db, 'slotLocks', appointment.slotLockId);
  const newLockRef = doc(db, 'slotLocks', newLockId);

  try {
    await runTransaction(db, async (tx) => {
      if (newLockId !== appointment.slotLockId) {
        const check = await tx.get(newLockRef);
        if (check.exists()) {
          throw new Error('SLOT_TAKEN');
        }
        tx.delete(oldLockRef);
        tx.set(newLockRef, {
          clinicianId: appointment.clinicianId,
          date: newDate,
          timeSlot: safeSlot,
          patientUid,
          appointmentId: appointment.id,
          createdAt: serverTimestamp(),
        });
      }
      tx.update(aptRef, {
        date: newDate,
        timeSlot: safeSlot,
        slotLockId: newLockId,
        reason: safeReason,
        updatedAt: serverTimestamp(),
      });
    });

    return { date: newDate, timeSlot: safeSlot, slotLockId: newLockId, reason: safeReason };
  } catch (err) {
    if (err instanceof Error && err.message === 'SLOT_TAKEN') {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${appointment.id}`);
  }
}

export async function updateAppointmentStatusAndNotes(
  appointment: AppointmentRecord,
  status: AppointmentStatus,
  visitNotes: string
): Promise<void> {
  const safeNotes = clampStr(visitNotes, 1500);
  const aptRef = doc(db, 'appointments', appointment.id);
  const lockRef = doc(db, 'slotLocks', appointment.slotLockId);

  try {
    if (status === 'cancelled') {
      await runTransaction(db, async (tx) => {
        tx.update(aptRef, {
          status: 'cancelled',
          visitNotes: safeNotes,
          updatedAt: serverTimestamp(),
        });
        tx.delete(lockRef);
      });
    } else {
      await updateDoc(aptRef, {
        status,
        visitNotes: safeNotes,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${appointment.id}`);
  }
}

export async function listTriageLogs(userId: string): Promise<TriageLogRecord[]> {
  const path = `users/${userId}/triageLogs`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId),
        area: String(data.area),
        severity: data.severity as Severity,
        duration: data.duration as DurationOption,
        symptoms: String(data.symptoms),
        urgencyLevel: data.urgencyLevel,
        urgencyLabel: String(data.urgencyLabel),
        headline: String(data.headline),
        summary: String(data.summary),
        recommendedSpecialty: data.recommendedSpecialty as Specialty,
        possibleConsiderations: Array.isArray(data.possibleConsiderations)
          ? data.possibleConsiderations
          : [],
        redFlags: Array.isArray(data.redFlags) ? data.redFlags : [],
        selfCareSteps: Array.isArray(data.selfCareSteps) ? data.selfCareSteps : [],
        followUpQuestions: Array.isArray(data.followUpQuestions) ? data.followUpQuestions : [],
        uncertaintyNote: String(data.uncertaintyNote ?? ''),
        preScreened: Boolean(data.preScreened),
        createdAtMs: toMillis(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveTriageLog(
  userId: string,
  intake: { area: string; severity: Severity; duration: DurationOption; symptoms: string },
  result: TriageResult
): Promise<TriageLogRecord> {
  const path = `users/${userId}/triageLogs`;
  const newRef = doc(collection(db, path));
  const payload = {
    userId,
    area: clampStr(intake.area || 'General', 80),
    severity: intake.severity,
    duration: intake.duration,
    symptoms: clampStr(intake.symptoms, 1200),
    urgencyLevel: result.urgencyLevel,
    urgencyLabel: clampStr(result.urgencyLabel, 120),
    headline: clampStr(result.headline, 240),
    summary: clampStr(result.summary, 1200),
    recommendedSpecialty: result.recommendedSpecialty,
    possibleConsiderations: clampArr(result.possibleConsiderations, 4, 240),
    redFlags: clampArr(result.redFlags, 4, 240),
    selfCareSteps: clampArr(result.selfCareSteps, 4, 240),
    followUpQuestions: clampArr(result.followUpQuestions, 3, 240),
    uncertaintyNote: clampStr(result.uncertaintyNote || '', 400),
    preScreened: Boolean(result.preScreened),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(newRef, payload);
    return {
      id: newRef.id,
      ...payload,
      createdAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${path}/${newRef.id}`);
  }
}

export async function deleteTriageLog(userId: string, logId: string): Promise<void> {
  const path = `users/${userId}/triageLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'triageLogs', logId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listMoodEntries(userId: string): Promise<MoodEntryRecord[]> {
  const path = `users/${userId}/moodEntries`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId),
        dateKey: String(data.dateKey),
        score: Number(data.score),
        label: data.label as MoodLabel,
        factors: Array.isArray(data.factors) ? data.factors : [],
        note: String(data.note ?? ''),
        createdAtMs: toMillis(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createMoodEntry(
  userId: string,
  payload: { score: number; label: MoodLabel; factors: string[]; note: string; dateKey?: string }
): Promise<MoodEntryRecord> {
  const path = `users/${userId}/moodEntries`;
  const newRef = doc(collection(db, path));
  const dateKey = payload.dateKey || todayDateKey();
  const safeScore = Math.min(5, Math.max(1, Math.round(payload.score)));
  const safeFactors = clampArr(payload.factors, 8, 40);
  const safeNote = clampStr(payload.note, 800);
  try {
    await setDoc(newRef, {
      userId,
      dateKey,
      score: safeScore,
      label: payload.label,
      factors: safeFactors,
      note: safeNote,
      createdAt: serverTimestamp(),
    });
    return {
      id: newRef.id,
      userId,
      dateKey,
      score: safeScore,
      label: payload.label,
      factors: safeFactors,
      note: safeNote,
      createdAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${path}/${newRef.id}`);
  }
}

export async function deleteMoodEntry(userId: string, entryId: string): Promise<void> {
  const path = `users/${userId}/moodEntries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'moodEntries', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listBreathingSessions(userId: string): Promise<BreathingSessionRecord[]> {
  const path = `users/${userId}/breathingSessions`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId),
        technique: data.technique as BreathingTechnique,
        cyclesCompleted: Number(data.cyclesCompleted),
        durationSeconds: Number(data.durationSeconds),
        createdAtMs: toMillis(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createBreathingSession(
  userId: string,
  payload: { technique: BreathingTechnique; cyclesCompleted: number; durationSeconds: number }
): Promise<BreathingSessionRecord> {
  const path = `users/${userId}/breathingSessions`;
  const newRef = doc(collection(db, path));
  const safeCycles = Math.min(100, Math.max(1, Math.round(payload.cyclesCompleted)));
  const safeSeconds = Math.min(7200, Math.max(5, Math.round(payload.durationSeconds)));
  try {
    await setDoc(newRef, {
      userId,
      technique: payload.technique,
      cyclesCompleted: safeCycles,
      durationSeconds: safeSeconds,
      createdAt: serverTimestamp(),
    });
    return {
      id: newRef.id,
      userId,
      technique: payload.technique,
      cyclesCompleted: safeCycles,
      durationSeconds: safeSeconds,
      createdAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${path}/${newRef.id}`);
  }
}

export async function listThoughtEntries(userId: string): Promise<ThoughtEntryRecord[]> {
  const path = `users/${userId}/thoughtEntries`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId),
        situation: String(data.situation),
        automaticThought: String(data.automaticThought),
        balancedPerspective: String(data.balancedPerspective),
        createdAtMs: toMillis(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createThoughtEntry(
  userId: string,
  payload: { situation: string; automaticThought: string; balancedPerspective: string }
): Promise<ThoughtEntryRecord> {
  const path = `users/${userId}/thoughtEntries`;
  const newRef = doc(collection(db, path));
  const safeSituation = clampStr(payload.situation, 300);
  const safeThought = clampStr(payload.automaticThought, 400);
  const safeBalanced = clampStr(payload.balancedPerspective, 500);
  try {
    await setDoc(newRef, {
      userId,
      situation: safeSituation,
      automaticThought: safeThought,
      balancedPerspective: safeBalanced,
      createdAt: serverTimestamp(),
    });
    return {
      id: newRef.id,
      userId,
      situation: safeSituation,
      automaticThought: safeThought,
      balancedPerspective: safeBalanced,
      createdAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${path}/${newRef.id}`);
  }
}

export async function deleteThoughtEntry(userId: string, entryId: string): Promise<void> {
  const path = `users/${userId}/thoughtEntries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'thoughtEntries', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function clearAllUserRecords(userId: string): Promise<void> {
  const subcollections = ['triageLogs', 'moodEntries', 'breathingSessions', 'thoughtEntries'];
  try {
    for (const sub of subcollections) {
      const path = `users/${userId}/${sub}`;
      const q = query(collection(db, path), where('userId', '==', userId), limit(100));
      const snap = await getDocs(q);
      if (snap.empty) continue;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    const aptQ = query(
      collection(db, 'appointments'),
      where('patientUid', '==', userId),
      limit(100)
    );
    const aptSnap = await getDocs(aptQ);
    if (!aptSnap.empty) {
      const batch = writeBatch(db);
      aptSnap.docs.forEach((d) => {
        const lockId = d.data().slotLockId;
        if (typeof lockId === 'string' && lockId) {
          batch.delete(doc(db, 'slotLocks', lockId));
        }
        batch.delete(d.ref);
      });
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${userId}`);
  }
}
