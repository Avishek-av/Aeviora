import { ArrowRight, Calendar, ShieldCheck, Stethoscope, Wind } from 'lucide-react';
import { HERO_IMAGE_URL } from '../data/clinicians';
import { SafeImage } from './SafeImage';
import type {
  AppointmentRecord,
  BreathingSessionRecord,
  MoodEntryRecord,
  PortalView,
  TriageLogRecord,
} from '../types';

interface OverviewViewProps {
  userName: string | null;
  isSignedIn: boolean;
  onSignIn: () => void;
  onNavigate: (view: PortalView) => void;
  appointments: AppointmentRecord[];
  triageLogs: TriageLogRecord[];
  moodEntries: MoodEntryRecord[];
  breathingSessions: BreathingSessionRecord[];
  onJoinVisit: (apt: AppointmentRecord) => void;
}

export function OverviewView({
  userName,
  isSignedIn,
  onSignIn,
  onNavigate,
  appointments,
  triageLogs,
  moodEntries,
  breathingSessions,
  onJoinVisit,
}: OverviewViewProps) {
  const upcomingAppointments = appointments
    .filter((a) => a.status === 'requested' || a.status === 'confirmed' || a.status === 'in_preview')
    .sort((a, b) => a.date.localeCompare(b.date));
  const nextVisit = upcomingAppointments[0] ?? null;

  const latestMood = moodEntries[0] ?? null;
  const recentMoodAvg =
    moodEntries.length > 0
      ? (
          moodEntries.slice(0, 7).reduce((sum, entry) => sum + entry.score, 0) /
          Math.min(7, moodEntries.length)
        ).toFixed(1)
      : null;

  const totalBreathingMinutes = Math.round(
    breathingSessions.reduce((acc, s) => acc + s.durationSeconds, 0) / 60
  );

  const firstName = userName ? userName.split(' ')[0] : null;

  return (
    <div className="space-y-9">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-0 rounded-2xl overflow-hidden border border-[#3B312A]/40 shadow-[0_18px_40px_-20px_rgba(32,26,22,0.35)] items-stretch">
        <div className="lg:col-span-7 hero-navy-surface p-7 sm:p-11 flex flex-col justify-between gap-8 text-white">
          <div className="space-y-4">
            <p className="text-xs font-medium text-[#D6C7B5] tracking-wide">
              {isSignedIn && firstName
                ? `Welcome back, ${firstName}`
                : 'Clearpath Health Portal'}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight leading-[1.14] [text-wrap:balance]">
              Calm, connected care designed around your privacy.
            </h1>
            <p className="text-[15px] text-[#CFC3B5] leading-relaxed max-w-xl">
              Navigate symptoms conservatively with Nepal emergency escalation, reserve conflict-checked slots, and care for emotional wellbeing inside the dedicated Aura Mental Health section.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('triage')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#6E5641] text-white text-sm font-medium hover:bg-[#5A4534] transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              Start symptom check
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('aura')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white/10 border border-white/20 text-white text-sm font-medium hover:bg-[#FBF8F3]/15 transition-colors whitespace-nowrap shrink-0"
            >
              Open Aura Mental Health
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[260px] lg:min-h-full bg-[#2B231D]">
          <SafeImage
            src={HERO_IMAGE_URL}
            alt="Serene Clearpath Health lounge with warm limewash plaster walls, curved taupe bouclé sofa, walnut side table, and matte ceramic vessel"
            className="w-full h-full object-cover lg:h-full"
            fallbackLabel="Clearpath Virtual Clinic"
            variant="banner"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#201A16]/80 via-[#201A16]/20 to-transparent flex items-end p-6">
            <p className="text-xs text-[#F6F2EB]/95 leading-relaxed">
              Stateless AI triage · Slot-lock booking · Local camera readiness preview
            </p>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border rounded-xl stone-card divide-y sm:divide-y-0 sm:divide-x divide-[#D9CFC2] overflow-hidden">
        <div className="p-5 sm:p-6 space-y-1.5">
          <p className="text-xs font-medium text-[#6E6156]">Reserved visits</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#231D19]">
            {isSignedIn ? upcomingAppointments.length : '—'}
          </p>
          <p className="text-xs text-[#6E6156] truncate">
            {isSignedIn
              ? nextVisit
                ? `${nextVisit.confirmationCode} · ${nextVisit.date}`
                : 'No visits reserved'
              : 'Sign in to view schedule'}
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-1.5">
          <p className="text-xs font-medium text-[#6E6156]">Aura 7-day mood</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#231D19]">
            {isSignedIn && recentMoodAvg ? `${recentMoodAvg} / 5` : '—'}
          </p>
          <p className="text-xs text-[#6E6156] truncate">
            {isSignedIn
              ? latestMood
                ? `Latest: ${latestMood.label}`
                : 'Log your first check-in'
              : 'Private daily mood journal'}
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-1.5">
          <p className="text-xs font-medium text-[#6E6156]">Mindful breathing</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#231D19]">
            {isSignedIn ? `${totalBreathingMinutes} min` : '—'}
          </p>
          <p className="text-xs text-[#6E6156] truncate">
            {isSignedIn
              ? `${breathingSessions.length} session${breathingSessions.length === 1 ? '' : 's'} logged`
              : 'Box · 4-7-8 · Resonant'}
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-1.5">
          <p className="text-xs font-medium text-[#6E6156]">Saved triage checks</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#231D19]">
            {isSignedIn ? triageLogs.length : '—'}
          </p>
          <p className="text-xs text-[#6E6156] truncate">
            {isSignedIn ? 'Opt-in only · User owned' : 'Off by default'}
          </p>
        </div>
      </section>

      {isSignedIn && nextVisit && (
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 stone-card border rounded-xl">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#6E5641]">
              Next reserved booking · {nextVisit.clinicianVerification === 'verified' ? 'Verified' : 'Demo Profile'}
            </p>
            <h2 className="font-display text-lg font-semibold text-[#231D19]">
              {nextVisit.clinicianName} · {nextVisit.specialty}
            </h2>
            <p className="text-sm text-[#544940] font-mono tabular-nums">
              {nextVisit.confirmationCode} · {nextVisit.date} · {nextVisit.timeSlot}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('telemedicine')}
              className="px-4 py-2 text-sm font-medium text-[#231D19] bg-[#EFE8DD] border border-[#D1C6B6] rounded-lg hover:bg-[#E2D9CC] transition-colors whitespace-nowrap"
            >
              Manage
            </button>
            <button
              type="button"
              onClick={() => onJoinVisit(nextVisit)}
              className="px-4 py-2 text-sm font-medium text-white bg-[#6E5641] rounded-lg hover:bg-[#5A4534] transition-colors whitespace-nowrap"
            >
              Device preview
            </button>
          </div>
        </section>
      )}

      <section className="space-y-5">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-xl font-semibold text-[#231D19]">Core care pathways</h2>
          {!isSignedIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="text-sm font-medium text-[#6E5641] hover:text-[#5A4534] transition-colors whitespace-nowrap"
            >
              Sign in to sync records
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <button
            type="button"
            onClick={() => onNavigate('triage')}
            className="text-left p-6 stone-card border rounded-xl hover:border-[#6E5641]/50 hover:-translate-y-0.5 transition-all flex flex-col justify-between gap-5 group"
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-lg bg-[#ECE4D8] border border-[#CFC1AE] text-[#6E5641] flex items-center justify-center">
                <Stethoscope className="w-5 h-5" />
              </div>
              <h3 className="font-display text-base font-semibold text-[#231D19]">
                01. AI Symptom Triage
              </h3>
              <p className="text-sm text-[#544940] leading-relaxed">
                Non-diagnostic guidance with deterministic emergency pre-screening and verified Nepal helplines.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#6E5641] group-hover:translate-x-0.5 transition-transform">
              Check symptoms <ArrowRight className="w-4 h-4" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('telemedicine')}
            className="text-left p-6 stone-card border rounded-xl hover:border-[#6E5641]/55 hover:-translate-y-0.5 transition-all flex flex-col justify-between gap-5 group"
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-lg bg-[#EFE8DD] border border-[#D1C5B4] text-[#6E5641] flex items-center justify-center">
                <Calendar className="w-5 h-5" />
              </div>
              <h3 className="font-display text-base font-semibold text-[#231D19]">
                02. Telemedicine Booking
              </h3>
              <p className="text-sm text-[#544940] leading-relaxed">
                Demo clinician profiles with atomic slot-lock booking, confirmation codes, and local camera readiness checks.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5A4534] group-hover:translate-x-0.5 transition-transform">
              Browse profiles <ArrowRight className="w-4 h-4" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('aura')}
            className="text-left p-6 stone-card border rounded-xl hover:border-[#6E5641]/50 hover:-translate-y-0.5 transition-all flex flex-col justify-between gap-5 group"
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-lg bg-[#ECE4D8] border border-[#CFC1AE] text-[#6E5641] flex items-center justify-center">
                <Wind className="w-5 h-5" />
              </div>
              <h3 className="font-display text-base font-semibold text-[#231D19]">
                03. Aura Mental Health
              </h3>
              <p className="text-sm text-[#544940] leading-relaxed">
                Dedicated emotional wellbeing tools: mood tracking, guided breathing, 5-4-3-2-1 grounding, and thought reframing.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#6E5641] group-hover:translate-x-0.5 transition-transform">
              Open Aura section <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      </section>

      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-xl bg-[#E2D9CC]/70 border border-[#CBC0AE]">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#4A392B] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-[#231D19]">
              Nepal emergency numbers & clinical safety
            </p>
            <p className="text-xs text-[#544940] leading-relaxed max-w-2xl">
              Ambulance: <strong className="font-mono text-[#231D19]">102</strong> · Police: <strong className="font-mono text-[#231D19]">100</strong> · Fire: <strong className="font-mono text-[#231D19]">101</strong> · National Suicide Prevention Helpline: <strong className="font-mono text-[#231D19]">1166</strong> (24/7). This portal provides educational tools and is not a substitute for professional medical care.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('privacy')}
          className="text-sm font-medium text-[#6E5641] hover:text-[#5A4534] transition-colors whitespace-nowrap shrink-0"
        >
          Privacy controls
        </button>
      </section>
    </div>
  );
}
