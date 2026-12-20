import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Calendar,
  Clock,
  Lock,
  Search,
  Video,
  X,
} from 'lucide-react';
import {
  CLINICIANS,
  getClinicianById,
  getNextSevenDays,
  SPECIALTIES,
} from '../data/clinicians';
import {
  fetchClinicianAvailability,
  listBookedSlotsForClinician,
  saveClinicianAvailability,
} from '../lib/db';
import { SafeImage } from './SafeImage';
import type {
  AppointmentRecord,
  AppointmentStatus,
  BookingHandoff,
  Clinician,
  ClinicianAvailability,
  ClinicianVerification,
  Specialty,
  UserRoleInfo,
} from '../types';

interface TelemedicineViewProps {
  userUid: string | null;
  isSignedIn: boolean;
  userRole: UserRoleInfo;
  onSignIn: () => void;
  appointments: AppointmentRecord[];
  clinicianAppointments: AppointmentRecord[];
  handoff: BookingHandoff | null;
  onClearHandoff: () => void;
  onBookAppointment: (payload: {
    clinicianId: string;
    clinicianUid: string;
    clinicianName: string;
    clinicianVerification: ClinicianVerification;
    specialty: Specialty;
    date: string;
    timeSlot: string;
    durationMinutes: number;
    reason: string;
  }) => Promise<void>;
  onReschedule: (
    apt: AppointmentRecord,
    date: string,
    timeSlot: string,
    reason: string
  ) => Promise<void>;
  onUpdateStatus: (
    apt: AppointmentRecord,
    status: AppointmentStatus,
    notes: string
  ) => Promise<void>;
  onJoinVisit: (apt: AppointmentRecord) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const STATUS_LABEL: Record<AppointmentStatus, string> = {
  requested: 'Requested',
  confirmed: 'Confirmed (in-app)',
  in_preview: 'Readiness checked',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const STATUS_CLASS: Record<AppointmentStatus, string> = {
  requested: 'text-[#5A4534]',
  confirmed: 'text-[#6E5641]',
  in_preview: 'text-[#6E5641]',
  completed: 'text-[#4A392B]',
  cancelled: 'text-[#6E6156]',
};

const DEFAULT_SLOTS = [
  '08:45 AM',
  '09:30 AM',
  '10:30 AM',
  '11:45 AM',
  '01:00 PM',
  '02:15 PM',
  '03:30 PM',
  '04:45 PM',
];

export function TelemedicineView({
  userUid,
  isSignedIn,
  userRole,
  onSignIn,
  appointments,
  clinicianAppointments,
  handoff,
  onClearHandoff,
  onBookAppointment,
  onReschedule,
  onUpdateStatus,
  onJoinVisit,
  onNotify,
}: TelemedicineViewProps) {
  const [activeTab, setActiveTab] = useState<'directory' | 'appointments' | 'clinician'>('directory');
  const [selectedSpecialty, setSelectedSpecialty] = useState<Specialty | 'All'>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [bookingClinician, setBookingClinician] = useState<Clinician | null>(null);
  const [rescheduling, setRescheduling] = useState<AppointmentRecord | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  const days = useMemo(() => getNextSevenDays(), []);
  const [selectedDate, setSelectedDate] = useState(days[0].value);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [reason, setReason] = useState('');
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Clinician schedule state (only active if userRole.role === 'clinician' && userRole.verified)
  const isVerifiedClinician =
    userRole.role === 'clinician' && userRole.verified && Boolean(userRole.clinicianId);
  const [availability, setAvailability] = useState<ClinicianAvailability | null>(null);
  const [savingAvail, setSavingAvail] = useState(false);
  const [blockDateInput, setBlockDateInput] = useState(days[1].value);

  useEffect(() => {
    if (handoff) {
      setActiveTab('directory');
      if (handoff.specialty) setSelectedSpecialty(handoff.specialty);
      if (handoff.reason) setReason(handoff.reason);
      const match = CLINICIANS.find((c) => c.specialty === handoff.specialty);
      if (match) {
        setBookingClinician(match);
        setSelectedDate(days[0].value);
        setSelectedSlot(match.slots[0]);
      }
      onClearHandoff();
    }
  }, [handoff, onClearHandoff, days]);

  useEffect(() => {
    if (!bookingClinician || !isSignedIn) {
      setBookedSlots([]);
      return;
    }
    let active = true;
    setLoadingSlots(true);
    listBookedSlotsForClinician(bookingClinician.id, selectedDate)
      .then((taken) => {
        if (!active) return;
        // Allow keeping own slot while rescheduling
        const filtered = rescheduling
          ? taken.filter((s) => !(rescheduling.date === selectedDate && rescheduling.timeSlot === s))
          : taken;
        setBookedSlots(filtered);
        setSelectedSlot((prev) => {
          if (filtered.includes(prev)) {
            return bookingClinician.slots.find((s) => !filtered.includes(s)) ?? '';
          }
          return prev;
        });
      })
      .catch(() => {
        if (active) setBookedSlots([]);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [bookingClinician, selectedDate, isSignedIn, rescheduling]);

  useEffect(() => {
    if (!isVerifiedClinician || !userRole.clinicianId || !userUid) return;
    let active = true;
    fetchClinicianAvailability(userRole.clinicianId).then((avail) => {
      if (!active) return;
      setAvailability(
        avail ?? {
          clinicianId: userRole.clinicianId!,
          ownerUid: userUid,
          blockedDates: [],
          availableSlots: DEFAULT_SLOTS.slice(0, 5),
          acceptingBookings: true,
          updatedAtMs: Date.now(),
        }
      );
    });
    return () => {
      active = false;
    };
  }, [isVerifiedClinician, userRole.clinicianId, userUid]);

  const filteredClinicians = CLINICIANS.filter((doc) => {
    const matchesSpec = selectedSpecialty === 'All' || doc.specialty === selectedSpecialty;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      doc.name.toLowerCase().includes(q) ||
      doc.specialty.toLowerCase().includes(q) ||
      doc.focusAreas.some((f) => f.toLowerCase().includes(q)) ||
      doc.languages.some((l) => l.toLowerCase().includes(q));
    return matchesSpec && matchesQuery;
  });

  function openBookingModal(clinician: Clinician) {
    setRescheduling(null);
    setBookingError(null);
    setBookingClinician(clinician);
    setSelectedDate(days[0].value);
    setSelectedSlot(clinician.slots[0]);
  }

  function openRescheduleModal(apt: AppointmentRecord) {
    const doc = getClinicianById(apt.clinicianId) ?? CLINICIANS[0];
    setBookingError(null);
    setBookingClinician(doc);
    setRescheduling(apt);
    setSelectedDate(apt.date);
    setSelectedSlot(apt.timeSlot);
    setReason(apt.reason);
  }

  function closeModal() {
    setBookingClinician(null);
    setRescheduling(null);
    setBookingError(null);
  }

  async function handleConfirm(e: FormEvent) {
    e.preventDefault();
    if (!bookingClinician || !selectedDate || !selectedSlot) return;

    if (!isSignedIn) {
      onSignIn();
      return;
    }

    setBookingError(null);
    setSubmitting(true);
    try {
      if (rescheduling) {
        await onReschedule(rescheduling, selectedDate, selectedSlot, reason.trim());
        onNotify(`Appointment rescheduled to ${selectedDate} at ${selectedSlot}.`);
      } else {
        await onBookAppointment({
          clinicianId: bookingClinician.id,
          clinicianUid: bookingClinician.clinicianUid,
          clinicianName: bookingClinician.name,
          clinicianVerification: bookingClinician.verificationStatus,
          specialty: bookingClinician.specialty,
          date: selectedDate,
          timeSlot: selectedSlot,
          durationMinutes: bookingClinician.consultationMinutes,
          reason: reason.trim(),
        });
        onNotify(`In-app demo booking confirmed with ${bookingClinician.name}.`);
        setReason('');
      }
      closeModal();
      setActiveTab('appointments');
    } catch (err) {
      if (err instanceof Error && err.message === 'SLOT_TAKEN') {
        setBookingError('That time slot was just reserved. Please pick another open slot.');
        const taken = await listBookedSlotsForClinician(bookingClinician.id, selectedDate).catch(
          () => []
        );
        setBookedSlots(taken);
      } else {
        setBookingError('Unable to save appointment right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelVisit(apt: AppointmentRecord) {
    try {
      await onUpdateStatus(apt, 'cancelled', apt.visitNotes);
      setConfirmCancelId(null);
      onNotify('Appointment cancelled and slot released.', 'info');
    } catch {
      onNotify('Could not cancel appointment right now.', 'error');
    }
  }

  async function handleSaveAvailability() {
    if (!availability || !userUid || !userRole.clinicianId) return;
    setSavingAvail(true);
    try {
      await saveClinicianAvailability(userUid, userRole.clinicianId, {
        blockedDates: availability.blockedDates,
        availableSlots: availability.availableSlots,
        acceptingBookings: availability.acceptingBookings,
      });
      onNotify('Clinician availability saved.');
    } catch {
      onNotify('Could not save availability.', 'error');
    } finally {
      setSavingAvail(false);
    }
  }

  const activeCount = appointments.filter(
    (a) => a.status === 'requested' || a.status === 'confirmed' || a.status === 'in_preview'
  ).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#231D19] tracking-tight">
            Telemedicine Booking
          </h1>
          <p className="text-sm text-[#544940] max-w-2xl leading-relaxed">
            Reserve slots with transactional conflict prevention and prepare notes inside the local camera readiness preview. Remote WebRTC video is planned for Phase 3.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E2D9CC] border border-[#D1C6B6] rounded-lg self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('directory')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'directory'
                ? 'bg-[#F6F2EB] text-[#231D19] shadow-sm'
                : 'text-[#544940] hover:text-[#231D19]'
            }`}
          >
            Clinicians ({CLINICIANS.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('appointments')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'appointments'
                ? 'bg-[#F6F2EB] text-[#231D19] shadow-sm'
                : 'text-[#544940] hover:text-[#231D19]'
            }`}
          >
            My visits ({isSignedIn ? activeCount : 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('clinician')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'clinician'
                ? 'bg-[#F6F2EB] text-[#231D19] shadow-sm'
                : 'text-[#544940] hover:text-[#231D19]'
            }`}
          >
            Clinician schedule
          </button>
        </div>
      </div>

      {/* Explicit Demo Notice */}
      {activeTab === 'directory' && (
        <div className="flex items-start gap-2.5 px-4 py-3 bg-[#EFE8DD] border border-[#D1C6B6] rounded-lg text-xs text-[#544940] leading-relaxed">
          <AlertCircle className="w-4 h-4 text-[#6E5641] shrink-0 mt-0.5" />
          <p>
            <strong className="font-semibold text-[#231D19]">Demo Profiles:</strong> The clinicians listed below are sample profiles used to demonstrate specialty filtering, real Firestore slot conflict locking, and in-app confirmation codes. They are not licensed remote providers and do not send email or SMS reminders.
          </p>
        </div>
      )}

      {activeTab === 'directory' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedSpecialty('All')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  selectedSpecialty === 'All'
                    ? 'bg-[#2A231E] text-white border-[#2A231E]'
                    : 'bg-[#F6F2EB] text-[#544940] border-[#D1C6B6] hover:bg-[#EFE8DD]'
                }`}
              >
                All specialties
              </button>
              {SPECIALTIES.map((spec) => (
                <button
                  key={spec}
                  type="button"
                  onClick={() => setSelectedSpecialty(spec)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    selectedSpecialty === spec
                      ? 'bg-[#6E5641] text-white border-[#6E5641]'
                      : 'bg-[#F6F2EB] text-[#544940] border-[#D1C6B6] hover:bg-[#EFE8DD]'
                  }`}
                >
                  {spec}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-64 shrink-0">
              <Search className="w-4 h-4 text-[#6E6156] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name or focus..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#F6F2EB] border border-[#D1C6B6] rounded-lg text-[#231D19] placeholder:text-[#85786B] focus:border-[#6E5641] focus:outline-none"
              />
            </div>
          </div>

          {filteredClinicians.length === 0 ? (
            <div className="stone-card border rounded-xl p-10 text-center space-y-2">
              <p className="text-sm font-medium text-[#231D19]">No clinicians match your filter</p>
              <button
                type="button"
                onClick={() => {
                  setSelectedSpecialty('All');
                  setSearchQuery('');
                }}
                className="text-sm font-medium text-[#6E5641] hover:text-[#5A4534]"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredClinicians.map((doc) => (
                <article
                  key={doc.id}
                  className="stone-card border rounded-xl p-6 flex flex-col justify-between gap-5"
                >
                  <div className="flex items-start gap-4">
                    <SafeImage
                      src={doc.avatarUrl}
                      alt={`${doc.name}, ${doc.specialty}`}
                      className="w-16 h-16 rounded-xl object-cover object-top shrink-0 border border-[#D1C6B6]"
                      fallbackLabel={doc.name}
                    />
                    <div className="min-w-0 space-y-1">
                      <h2 className="font-display text-base font-semibold text-[#231D19] truncate">
                        {doc.name}, {doc.credentials}
                      </h2>
                      <p className="text-xs text-[#6E5641] font-medium">
                        {doc.specialty}
                        <span aria-hidden="true" className="mx-1.5 text-[#BFB2A0]">·</span>
                        <span className="text-[#6E6156] font-normal">
                          {doc.verificationStatus === 'verified' ? 'Verified' : 'Demo Profile'}
                        </span>
                      </p>
                      <p className="text-xs text-[#6E6156]">
                        {doc.yearsExperience} yrs exp · {doc.languages.join(', ')}
                      </p>
                    </div>
                  </div>

                  <p className="text-sm text-[#544940] leading-relaxed">{doc.bio}</p>

                  <p className="text-xs text-[#6E6156]">Focus: {doc.focusAreas.join(' · ')}</p>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#D9CFC2]">
                    <div className="flex items-center gap-2 text-xs text-[#544940] font-mono tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-[#6E6156]" />
                      <span>{doc.nextAvailableLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{doc.consultationMinutes}m</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openBookingModal(doc)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#6E5641] text-white text-xs font-medium hover:bg-[#5A4534] transition-colors whitespace-nowrap"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      Reserve slot
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* My Appointments Tab */}
      {activeTab === 'appointments' && (
        <div className="space-y-4">
          {!isSignedIn ? (
            <div className="stone-card border rounded-xl p-10 text-center space-y-4">
              <div className="w-11 h-11 rounded-lg bg-[#ECE4D8] border border-[#CFC1AE] text-[#6E5641] flex items-center justify-center mx-auto">
                <Calendar className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-base font-semibold text-[#231D19]">
                  Sign in to view your appointments
                </h2>
                <p className="text-sm text-[#544940] max-w-md mx-auto">
                  Bookings, confirmation codes, and private notes are isolated to your verified account.
                </p>
              </div>
              <button
                type="button"
                onClick={onSignIn}
                className="px-5 py-2.5 rounded-lg bg-[#6E5641] text-white text-sm font-medium hover:bg-[#5A4534] transition-colors whitespace-nowrap"
              >
                Sign in with Google
              </button>
            </div>
          ) : appointments.length === 0 ? (
            <div className="stone-card border rounded-xl p-10 text-center space-y-3">
              <h2 className="font-display text-base font-semibold text-[#231D19]">
                No appointments reserved yet
              </h2>
              <p className="text-sm text-[#544940]">
                Choose a clinician profile to test transactional slot reservation.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('directory')}
                className="px-5 py-2.5 rounded-lg bg-[#6E5641] text-white text-sm font-medium hover:bg-[#5A4534] transition-colors whitespace-nowrap"
              >
                Browse clinicians
              </button>
            </div>
          ) : (
            <div className="stone-card border rounded-xl overflow-hidden divide-y divide-[#D9CFC2]">
              {appointments.map((apt) => {
                const isActive =
                  apt.status === 'requested' ||
                  apt.status === 'confirmed' ||
                  apt.status === 'in_preview';
                return (
                  <div
                    key={apt.id}
                    className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`font-semibold ${STATUS_CLASS[apt.status]}`}>
                          {STATUS_LABEL[apt.status]}
                        </span>
                        <span aria-hidden="true" className="text-[#BFB2A0]">·</span>
                        <span className="font-mono tabular-nums text-[#231D19] font-medium">
                          {apt.confirmationCode}
                        </span>
                        <span aria-hidden="true" className="text-[#BFB2A0]">·</span>
                        <span className="font-mono tabular-nums text-[#544940]">
                          {apt.date} at {apt.timeSlot}
                        </span>
                        <span aria-hidden="true" className="text-[#BFB2A0]">·</span>
                        <span className="text-[#6E6156]">
                          {apt.clinicianVerification === 'verified' ? 'Verified' : 'Demo Profile'}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-[#231D19]">
                        {apt.clinicianName} · {apt.specialty}
                      </h3>
                      {apt.reason && (
                        <p className="text-sm text-[#544940] line-clamp-2 max-w-2xl">
                          {apt.reason}
                        </p>
                      )}
                      <p className="text-[11px] text-[#6E6156]">
                        In-app confirmation only (no SMS/email sent)
                        {apt.visitNotes ? ' · Preparation notes saved' : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isActive && (
                        <>
                          <button
                            type="button"
                            onClick={() => onJoinVisit(apt)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#6E5641] text-white text-xs font-medium hover:bg-[#5A4534] transition-colors whitespace-nowrap"
                          >
                            <Video className="w-3.5 h-3.5" />
                            Device preview
                          </button>
                          <button
                            type="button"
                            onClick={() => openRescheduleModal(apt)}
                            className="px-3.5 py-2 rounded-lg border border-[#D1C6B6] bg-[#FBF8F3] text-xs font-medium text-[#544940] hover:bg-[#EFE8DD] transition-colors whitespace-nowrap"
                          >
                            Reschedule
                          </button>
                          {confirmCancelId === apt.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCancelVisit(apt)}
                                className="px-3 py-2 rounded-lg bg-[#8F3E2E] text-white text-xs font-medium hover:bg-[#773224] whitespace-nowrap"
                              >
                                Confirm cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(null)}
                                className="px-2.5 py-2 text-xs text-[#544940] hover:text-[#231D19]"
                              >
                                Keep
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(apt.id)}
                              className="px-3 py-2 rounded-lg text-xs font-medium text-[#544940] hover:text-[#8F3E2E] transition-colors whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Role-Gated Clinician Schedule Tab */}
      {activeTab === 'clinician' && (
        <div className="space-y-6">
          {!isVerifiedClinician ? (
            <div className="stone-card border rounded-xl p-8 max-w-3xl space-y-4">
              <div className="w-10 h-10 rounded-lg bg-[#E2D9CC] text-[#4A392B] flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-lg font-semibold text-[#231D19]">
                  Verified clinician access required
                </h2>
                <p className="text-sm text-[#544940] leading-relaxed">
                  To prevent unauthorized role escalation, patients cannot self-assign clinician permissions from the browser. Verified clinicians are provisioned externally via a trusted role document (<span className="font-mono text-xs">/roles/{'{uid}'}</span> with <span className="font-mono text-xs">role: "clinician"</span> and <span className="font-mono text-xs">verified: true</span>).
                </p>
              </div>
              <p className="text-xs text-[#6E6156]">
                Current account role: <strong className="font-mono text-[#231D19]">{isSignedIn ? userRole.role : 'guest'}</strong>
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {availability && (
                <section className="lg:col-span-5 stone-card border rounded-xl p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-[#231D19]">
                      Availability settings
                    </h2>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={availability.acceptingBookings}
                      onClick={() =>
                        setAvailability((prev) =>
                          prev ? { ...prev, acceptingBookings: !prev.acceptingBookings } : prev
                        )
                      }
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        availability.acceptingBookings ? 'bg-[#6E5641]' : 'bg-[#BFB2A0]'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-[#FBF8F3] transition-transform ${
                          availability.acceptingBookings ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-[#544940]">Open time slots</span>
                    <div className="flex flex-wrap gap-2">
                      {DEFAULT_SLOTS.map((slot) => {
                        const active = availability.availableSlots.includes(slot);
                        return (
                          <button
                            key={slot}
                            type="button"
                            onClick={() =>
                              setAvailability((prev) => {
                                if (!prev) return prev;
                                const next = active
                                  ? prev.availableSlots.filter((s) => s !== slot)
                                  : [...prev.availableSlots, slot];
                                return { ...prev, availableSlots: next };
                              })
                            }
                            className={`px-3 py-1.5 rounded-lg border text-xs font-mono tabular-nums ${
                              active
                                ? 'bg-[#ECE4D8] border-[#6E5641] text-[#5A4534]'
                                : 'bg-[#FBF8F3] border-[#D1C6B6] text-[#544940]'
                            }`}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-[#544940]">Block a date</span>
                    <div className="flex gap-2">
                      <input
                        type="date"
                        value={blockDateInput}
                        onChange={(e) => setBlockDateInput(e.target.value)}
                        className="flex-1 px-3 py-2 text-xs font-mono bg-[#FBF8F3] border border-[#D1C6B6] rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setAvailability((prev) => {
                            if (!prev || prev.blockedDates.includes(blockDateInput)) return prev;
                            return { ...prev, blockedDates: [...prev.blockedDates, blockDateInput] };
                          })
                        }
                        className="px-3 py-2 text-xs font-medium border border-[#D1C6B6] bg-[#FBF8F3] rounded-lg hover:bg-[#EFE8DD]"
                      >
                        Add
                      </button>
                    </div>
                    {availability.blockedDates.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {availability.blockedDates.map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() =>
                              setAvailability((prev) =>
                                prev
                                  ? { ...prev, blockedDates: prev.blockedDates.filter((x) => x !== d) }
                                  : prev
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono bg-[#E2D9CC] rounded text-[#544940] hover:bg-[#F5ECE8] hover:text-[#8F3E2E]"
                          >
                            {d} <X className="w-3 h-3" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={savingAvail}
                    onClick={handleSaveAvailability}
                    className="w-full px-4 py-2.5 rounded-lg bg-[#6E5641] text-white text-sm font-medium hover:bg-[#5A4534] disabled:opacity-60"
                  >
                    {savingAvail ? 'Saving...' : 'Save schedule'}
                  </button>
                </section>
              )}

              <section className="lg:col-span-7 stone-card border rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[#D9CFC2]">
                  <h2 className="font-display text-sm font-semibold text-[#231D19]">
                    Assigned patient bookings ({clinicianAppointments.length})
                  </h2>
                </div>
                {clinicianAppointments.length === 0 ? (
                  <p className="p-8 text-sm text-[#6E6156] text-center">
                    No patient bookings assigned yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[#D9CFC2]">
                    {clinicianAppointments.map((apt) => (
                      <div key={apt.id} className="p-5 flex items-center justify-between gap-4">
                        <div className="space-y-1">
                          <p className="text-xs font-mono tabular-nums text-[#6E6156]">
                            {apt.confirmationCode} · {apt.date} · {apt.timeSlot} · {STATUS_LABEL[apt.status]}
                          </p>
                          <p className="text-sm text-[#231D19]">{apt.reason || 'General consultation'}</p>
                        </div>
                        {apt.status === 'requested' && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(apt, 'confirmed', apt.visitNotes)}
                            className="px-3 py-1.5 rounded-lg bg-[#6E5641] text-white text-xs font-medium hover:bg-[#5A4534] whitespace-nowrap"
                          >
                            Confirm
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {/* Booking / Reschedule Modal */}
      {bookingClinician && (
        <div
          className="fixed inset-0 z-50 bg-[#201A16]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Reserve slot with ${bookingClinician.name}`}
        >
          <form
            onSubmit={handleConfirm}
            className="w-full max-w-lg stone-card border rounded-2xl overflow-hidden flex flex-col max-h-[92vh]"
          >
            <div className="px-6 py-4 border-b border-[#D9CFC2] flex items-center justify-between gap-4 bg-[#F6F2EB]">
              <div>
                <h2 className="font-display text-base font-semibold text-[#231D19]">
                  {rescheduling ? 'Reschedule slot' : 'Reserve demo slot'}
                </h2>
                <p className="text-xs text-[#6E6156]">
                  {bookingClinician.name} · {bookingClinician.specialty} ·{' '}
                  {bookingClinician.verificationStatus === 'verified' ? 'Verified' : 'Demo Profile'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-2 rounded-lg text-[#6E6156] hover:bg-[#EFE8DD] hover:text-[#231D19]"
                aria-label="Close scheduling dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
              <div className="space-y-2">
                <span className="block text-xs font-medium text-[#544940]">Select date</span>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  {days.map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() => setSelectedDate(d.value)}
                      className={`py-2 px-1 rounded-lg border text-center transition-colors ${
                        selectedDate === d.value
                          ? 'bg-[#ECE4D8] border-[#6E5641] text-[#5A4534]'
                          : 'bg-[#FBF8F3] border-[#D1C6B6] text-[#544940] hover:bg-[#EFE8DD]'
                      }`}
                    >
                      <span className="block text-[10px] font-medium">{d.weekday}</span>
                      <span className="block text-sm font-mono tabular-nums font-semibold mt-0.5">
                        {d.dayNum}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#544940]">Available times</span>
                  {loadingSlots && <span className="text-[11px] text-[#6E6156]">Checking locks...</span>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {bookingClinician.slots.map((slot) => {
                    const taken = bookedSlots.includes(slot);
                    return (
                      <button
                        key={slot}
                        type="button"
                        disabled={taken}
                        onClick={() => setSelectedSlot(slot)}
                        className={`px-3.5 py-2 rounded-lg border text-xs font-mono tabular-nums font-medium transition-colors whitespace-nowrap ${
                          taken
                            ? 'bg-[#E2D9CC] border-[#D1C6B6] text-[#85786B] line-through cursor-not-allowed'
                            : selectedSlot === slot
                            ? 'bg-[#6E5641] border-[#6E5641] text-white'
                            : 'bg-[#FBF8F3] border-[#D1C6B6] text-[#544940] hover:bg-[#EFE8DD]'
                        }`}
                      >
                        {taken ? `${slot} (Booked)` : slot}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="visit-reason" className="block text-xs font-medium text-[#544940]">
                  Reason for visit (optional)
                </label>
                <textarea
                  id="visit-reason"
                  rows={3}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Share symptoms or goals for preparation..."
                  className="w-full px-3 py-2 text-sm bg-[#FBF8F3] border border-[#D1C6B6] rounded-lg text-[#231D19] placeholder:text-[#85786B] focus:border-[#6E5641] focus:outline-none resize-none"
                />
              </div>

              {bookingError && (
                <div className="px-3.5 py-2.5 bg-[#F5ECE8] border border-[#DEC4BC] rounded-lg text-xs text-[#7A3325]">
                  {bookingError}
                </div>
              )}

              <p className="text-[11px] text-[#6E6156] leading-relaxed">
                Slot reservation executes inside a Firestore transaction locking <span className="font-mono">slotLocks</span> to prevent double-booking. Confirmation is stored in-app only (no SMS or email sent).
              </p>
            </div>

            <div className="px-6 py-4 border-t border-[#D9CFC2] flex items-center justify-end gap-3 bg-[#EFE8DD]">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 rounded-lg border border-[#D1C6B6] bg-[#FBF8F3] text-sm font-medium text-[#544940] hover:bg-[#F6F2EB] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedSlot}
                className="px-5 py-2 rounded-lg bg-[#6E5641] text-white text-sm font-medium hover:bg-[#5A4534] disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {submitting
                  ? 'Reserving...'
                  : isSignedIn
                  ? rescheduling
                    ? 'Save new slot'
                    : 'Confirm in-app booking'
                  : 'Sign in & reserve'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
