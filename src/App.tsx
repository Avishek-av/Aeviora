import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  Calendar,
  LogIn,
  LogOut,
  Menu,
  ShieldCheck,
  Stethoscope,
  Wind,
  X,
} from 'lucide-react';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import {
  bookAppointmentTransaction,
  clearAllUserRecords,
  createBreathingSession,
  createMoodEntry,
  createThoughtEntry,
  deleteMoodEntry,
  deleteThoughtEntry,
  deleteTriageLog,
  ensureUserProfile,
  fetchUserRole,
  listBreathingSessions,
  listClinicianAppointments,
  listMoodEntries,
  listPatientAppointments,
  listThoughtEntries,
  listTriageLogs,
  rescheduleAppointmentTransaction,
  saveTriageLog,
  updateAppointmentStatusAndNotes,
  updateTriageConsent,
} from './lib/db';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewView } from './components/OverviewView';
import { TriageView } from './components/TriageView';
import { TelemedicineView } from './components/TelemedicineView';
import { AuraMentalHealthView } from './components/AuraMentalHealthView';
import { PrivacyView } from './components/PrivacyView';
import { VideoRoomModal } from './components/VideoRoomModal';
import { ToastHost } from './components/ToastHost';
import type {
  AppointmentRecord,
  AppointmentStatus,
  BookingHandoff,
  BreathingSessionRecord,
  BreathingTechnique,
  ClinicianVerification,
  DurationOption,
  MoodEntryRecord,
  MoodLabel,
  PortalView,
  Severity,
  Specialty,
  ThoughtEntryRecord,
  ToastMessage,
  TriageLogRecord,
  TriageResult,
  UserProfile,
  UserRoleInfo,
} from './types';

const NAV_ITEMS: { id: PortalView; label: string; icon: typeof Activity }[] = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'triage', label: 'Symptom Triage', icon: Stethoscope },
  { id: 'telemedicine', label: 'Telemedicine', icon: Calendar },
  { id: 'aura', label: 'Aura Mental Health', icon: Wind },
  { id: 'privacy', label: 'Privacy', icon: ShieldCheck },
];

const VIEW_TITLES: Record<PortalView, string> = {
  overview: 'Overview',
  triage: 'AI Symptom Triage',
  telemedicine: 'Telemedicine Booking',
  aura: 'Aura Mental Health',
  privacy: 'Privacy & Security',
};

function PortalShell() {
  const [activeView, setActiveView] = useState<PortalView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [userRole, setUserRole] = useState<UserRoleInfo>({ role: 'patient', verified: false });

  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [clinicianAppointments, setClinicianAppointments] = useState<AppointmentRecord[]>([]);
  const [triageLogs, setTriageLogs] = useState<TriageLogRecord[]>([]);
  const [moodEntries, setMoodEntries] = useState<MoodEntryRecord[]>([]);
  const [breathingSessions, setBreathingSessions] = useState<BreathingSessionRecord[]>([]);
  const [thoughtEntries, setThoughtEntries] = useState<ThoughtEntryRecord[]>([]);

  const [handoff, setHandoff] = useState<BookingHandoff | null>(null);
  const [activeVideoVisit, setActiveVideoVisit] = useState<AppointmentRecord | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((message: string, tone: 'success' | 'info' | 'error' = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (!currentUser) {
        setProfile(null);
        setUserRole({ role: 'patient', verified: false });
        setAppointments([]);
        setClinicianAppointments([]);
        setTriageLogs([]);
        setMoodEntries([]);
        setBreathingSessions([]);
        setThoughtEntries([]);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;

    async function loadUserData(uid: string) {
      try {
        const [userProf, roleInfo, apts, logs, moods, breaths, thoughts] = await Promise.all([
          ensureUserProfile(uid, user?.displayName ?? 'Patient', user?.email ?? ''),
          fetchUserRole(uid),
          listPatientAppointments(uid),
          listTriageLogs(uid),
          listMoodEntries(uid),
          listBreathingSessions(uid),
          listThoughtEntries(uid),
        ]);
        if (!active) return;
        setProfile(userProf);
        setUserRole(roleInfo);
        setAppointments(apts);
        setTriageLogs(logs);
        setMoodEntries(moods);
        setBreathingSessions(breaths);
        setThoughtEntries(thoughts);

        if (roleInfo.role === 'clinician' && roleInfo.verified) {
          const assigned = await listClinicianAppointments(uid).catch(() => []);
          if (active) setClinicianAppointments(assigned);
        }
      } catch (err) {
        console.error('Failed loading user data:', err);
        if (active) {
          notify('Unable to sync your records right now.', 'error');
        }
      }
    }

    loadUserData(user.uid);
    return () => {
      active = false;
    };
  }, [authReady, user, notify]);

  async function handleSignIn() {
    try {
      await signInWithGoogle();
      notify('Signed in to Clearpath Health.');
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== 'auth/popup-closed-by-user') {
        notify('Sign-in was unable to complete. Please try again.', 'error');
      }
    }
  }

  async function handleSignOut() {
    try {
      await signOutUser();
      setActiveVideoVisit(null);
      notify('Signed out safely.', 'info');
    } catch {
      notify('Could not sign out right now.', 'error');
    }
  }

  function navigateTo(view: PortalView) {
    setActiveView(view);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleBookHandoff(nextHandoff: BookingHandoff) {
    setHandoff(nextHandoff);
    navigateTo('telemedicine');
  }

  async function handleSaveTriageLog(
    intake: { area: string; severity: Severity; duration: DurationOption; symptoms: string },
    result: TriageResult
  ) {
    if (!user) return;
    const saved = await saveTriageLog(user.uid, intake, result);
    setTriageLogs((prev) => [saved, ...prev]);
  }

  async function handleDeleteTriageLog(id: string) {
    if (!user) return;
    await deleteTriageLog(user.uid, id);
    setTriageLogs((prev) => prev.filter((item) => item.id !== id));
    notify('Triage summary removed.', 'info');
  }

  async function handleBookAppointment(payload: {
    clinicianId: string;
    clinicianUid: string;
    clinicianName: string;
    clinicianVerification: ClinicianVerification;
    specialty: Specialty;
    date: string;
    timeSlot: string;
    durationMinutes: number;
    reason: string;
  }) {
    if (!user) return;
    const created = await bookAppointmentTransaction(user.uid, payload);
    setAppointments((prev) => [created, ...prev]);
  }

  async function handleReschedule(
    apt: AppointmentRecord,
    date: string,
    timeSlot: string,
    reason: string
  ) {
    if (!user) return;
    const updated = await rescheduleAppointmentTransaction(user.uid, apt, date, timeSlot, reason);
    setAppointments((prev) =>
      prev.map((a) =>
        a.id === apt.id ? { ...a, ...updated, updatedAtMs: Date.now() } : a
      )
    );
  }

  async function handleUpdateAppointmentStatusAndNotes(
    apt: AppointmentRecord,
    status: AppointmentStatus,
    visitNotes: string
  ) {
    if (!user) return;
    await updateAppointmentStatusAndNotes(apt, status, visitNotes);
    setAppointments((prev) =>
      prev.map((a) =>
        a.id === apt.id ? { ...a, status, visitNotes, updatedAtMs: Date.now() } : a
      )
    );
    setClinicianAppointments((prev) =>
      prev.map((a) =>
        a.id === apt.id ? { ...a, status, visitNotes, updatedAtMs: Date.now() } : a
      )
    );
    setActiveVideoVisit((prev) =>
      prev && prev.id === apt.id ? { ...prev, status, visitNotes } : prev
    );
  }

  async function handleLogMood(payload: {
    score: number;
    label: MoodLabel;
    factors: string[];
    note: string;
  }) {
    if (!user) return;
    const entry = await createMoodEntry(user.uid, payload);
    setMoodEntries((prev) => [entry, ...prev]);
  }

  async function handleDeleteMood(id: string) {
    if (!user) return;
    await deleteMoodEntry(user.uid, id);
    setMoodEntries((prev) => prev.filter((e) => e.id !== id));
    notify('Mood entry removed.', 'info');
  }

  async function handleLogBreathing(payload: {
    technique: BreathingTechnique;
    cyclesCompleted: number;
    durationSeconds: number;
  }) {
    if (!user) return;
    const session = await createBreathingSession(user.uid, payload);
    setBreathingSessions((prev) => [session, ...prev]);
  }

  async function handleCreateThought(payload: {
    situation: string;
    automaticThought: string;
    balancedPerspective: string;
  }) {
    if (!user) return;
    const entry = await createThoughtEntry(user.uid, payload);
    setThoughtEntries((prev) => [entry, ...prev]);
  }

  async function handleDeleteThought(id: string) {
    if (!user) return;
    await deleteThoughtEntry(user.uid, id);
    setThoughtEntries((prev) => prev.filter((e) => e.id !== id));
    notify('Reflection removed.', 'info');
  }

  async function handleToggleTriageConsent(enabled: boolean) {
    if (!user) return;
    await updateTriageConsent(user.uid, enabled);
    setProfile((prev) => (prev ? { ...prev, saveTriageHistory: enabled } : prev));
  }

  async function handleClearAllRecords() {
    if (!user) return;
    await clearAllUserRecords(user.uid);
    setAppointments([]);
    setTriageLogs([]);
    setMoodEntries([]);
    setBreathingSessions([]);
    setThoughtEntries([]);
  }

  return (
    <div className="min-h-screen portal-canvas text-[#231D19] flex relative">
      {/* Desktop Sidebar — Deep Maritime Navy */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 sidebar-texture border-r border-white/10 z-30">
        <div className="h-16 px-6 flex items-center border-b border-white/10">
          <button
            type="button"
            onClick={() => navigateTo('overview')}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            Clearpath Health
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1.5" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#6E5641]/25 text-white border border-[#C9B8A3]/30'
                    : 'text-[#CFC3B5] border border-transparent hover:bg-[#FBF8F3]/5 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#D6C7B5]' : 'text-[#B4A696]'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10">
          {user ? (
            <div className="space-y-3">
              <div className="px-2">
                <p className="text-sm font-medium text-white truncate">
                  {user.displayName || 'Patient'}
                </p>
                <p className="text-xs text-[#B4A696] truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-white/15 bg-white/5 text-xs font-medium text-[#E8DFD2] hover:bg-[#FBF8F3]/10 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#6E5641] text-white text-sm font-medium hover:bg-[#5A4534] transition-colors whitespace-nowrap shadow-sm"
            >
              <LogIn className="w-4 h-4" />
              Sign in
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#201A16]/65 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] sidebar-texture h-full border-r border-white/10 flex flex-col z-10">
            <div className="h-14 px-5 flex items-center justify-between border-b border-white/10">
              <span className="font-display text-base font-bold text-white">
                Clearpath Health
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-[#CFC3B5] hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#6E5641]/25 text-white border border-[#C9B8A3]/30'
                        : 'text-[#CFC3B5] border border-transparent hover:bg-[#FBF8F3]/5 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-[#D6C7B5]' : 'text-[#B4A696]'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleSignOut();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-white/15 bg-white/5 text-sm font-medium text-[#E8DFD2]"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleSignIn();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#6E5641] text-white text-sm font-medium"
                >
                  <LogIn className="w-4 h-4" />
                  Sign in with Google
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 relative z-10">
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-[#EAE2D6]/85 backdrop-blur-md border-b border-[#D1C6B6] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#544940] hover:text-[#231D19]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm text-[#6E6156] hidden sm:inline">Portal</span>
            <span className="text-sm text-[#BFB2A0] hidden sm:inline" aria-hidden="true">/</span>
            <span className="font-display text-sm font-semibold text-[#231D19] truncate">
              {VIEW_TITLES[activeView]}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigateTo(activeView === 'triage' ? 'telemedicine' : 'triage')}
              className="px-4 py-2 rounded-lg bg-[#6E5641] text-white text-xs font-medium hover:bg-[#5A4534] transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              {activeView === 'triage' ? 'Book slot' : 'Check symptoms'}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-8 sm:py-10">
          {activeView === 'overview' && (
            <OverviewView
              userName={user?.displayName ?? null}
              isSignedIn={Boolean(user)}
              onSignIn={handleSignIn}
              onNavigate={navigateTo}
              appointments={appointments}
              triageLogs={triageLogs}
              moodEntries={moodEntries}
              breathingSessions={breathingSessions}
              onJoinVisit={setActiveVideoVisit}
            />
          )}

          {activeView === 'triage' && (
            <TriageView
              isSignedIn={Boolean(user)}
              saveConsentEnabled={Boolean(profile?.saveTriageHistory)}
              onSignIn={handleSignIn}
              triageLogs={triageLogs}
              onSaveLog={handleSaveTriageLog}
              onDeleteLog={handleDeleteTriageLog}
              onBookHandoff={handleBookHandoff}
              onNotify={notify}
            />
          )}

          {activeView === 'telemedicine' && (
            <TelemedicineView
              userUid={user?.uid ?? null}
              isSignedIn={Boolean(user)}
              userRole={userRole}
              onSignIn={handleSignIn}
              appointments={appointments}
              clinicianAppointments={clinicianAppointments}
              handoff={handoff}
              onClearHandoff={() => setHandoff(null)}
              onBookAppointment={handleBookAppointment}
              onReschedule={handleReschedule}
              onUpdateStatus={handleUpdateAppointmentStatusAndNotes}
              onJoinVisit={setActiveVideoVisit}
              onNotify={notify}
            />
          )}

          {activeView === 'aura' && (
            <AuraMentalHealthView
              isSignedIn={Boolean(user)}
              onSignIn={handleSignIn}
              moodEntries={moodEntries}
              breathingSessions={breathingSessions}
              thoughtEntries={thoughtEntries}
              onLogMood={handleLogMood}
              onDeleteMood={handleDeleteMood}
              onLogBreathing={handleLogBreathing}
              onCreateThought={handleCreateThought}
              onDeleteThought={handleDeleteThought}
              onNotify={notify}
            />
          )}

          {activeView === 'privacy' && (
            <PrivacyView
              isSignedIn={Boolean(user)}
              profile={profile}
              onSignIn={handleSignIn}
              onToggleTriageConsent={handleToggleTriageConsent}
              onClearAllRecords={handleClearAllRecords}
              appointments={appointments}
              triageLogs={triageLogs}
              moodEntries={moodEntries}
              breathingSessions={breathingSessions}
              thoughtEntries={thoughtEntries}
              onNotify={notify}
            />
          )}
        </main>

        <footer className="border-t border-[#D1C6B6] px-4 sm:px-8 py-5 text-xs text-[#6E6156] flex flex-col sm:flex-row items-center justify-between gap-2 bg-[#E2D9CC]/55">
          <span className="font-medium text-[#544940]">Clearpath Health</span>
          <span>Nepal Emergency: 102 Ambulance · 100 Police · 1166 Crisis Helpline</span>
        </footer>
      </div>

      {activeVideoVisit && (
        <VideoRoomModal
          appointment={activeVideoVisit}
          onClose={() => setActiveVideoVisit(null)}
          onSaveNotes={handleUpdateAppointmentStatusAndNotes}
        />
      )}

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PortalShell />
    </ErrorBoundary>
  );
}
