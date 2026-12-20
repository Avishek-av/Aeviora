import { useState } from 'react';
import { Download, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import type {
  AppointmentRecord,
  BreathingSessionRecord,
  MoodEntryRecord,
  ThoughtEntryRecord,
  TriageLogRecord,
  UserProfile,
} from '../types';

interface PrivacyViewProps {
  isSignedIn: boolean;
  profile: UserProfile | null;
  onSignIn: () => void;
  onToggleTriageConsent: (enabled: boolean) => Promise<void>;
  onClearAllRecords: () => Promise<void>;
  appointments: AppointmentRecord[];
  triageLogs: TriageLogRecord[];
  moodEntries: MoodEntryRecord[];
  breathingSessions: BreathingSessionRecord[];
  thoughtEntries: ThoughtEntryRecord[];
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

export function PrivacyView({
  isSignedIn,
  profile,
  onSignIn,
  onToggleTriageConsent,
  onClearAllRecords,
  appointments,
  triageLogs,
  moodEntries,
  breathingSessions,
  thoughtEntries,
  onNotify,
}: PrivacyViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleToggle() {
    if (!profile) return;
    setBusy(true);
    try {
      const next = !profile.saveTriageHistory;
      await onToggleTriageConsent(next);
      onNotify(
        next
          ? 'Opt-in enabled: future triage summaries will be saved privately.'
          : 'Triage saving disabled. Symptom checks remain stateless.',
        'info'
      );
    } catch {
      onNotify('Unable to update consent setting right now.', 'error');
    } finally {
      setBusy(false);
    }
  }

  function handleExportJson() {
    const bundle = {
      exportedAt: new Date().toISOString(),
      service: 'Clearpath Health',
      profile: profile
        ? {
            displayName: profile.displayName,
            email: profile.email,
            saveTriageHistory: profile.saveTriageHistory,
          }
        : null,
      appointments,
      triageLogs,
      moodEntries,
      breathingSessions,
      thoughtEntries,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clearpath-health-records-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('Health record export downloaded as JSON.');
  }

  async function handleClearConfirm() {
    setBusy(true);
    try {
      await onClearAllRecords();
      setConfirmClear(false);
      onNotify('All personal health records have been permanently deleted.', 'info');
    } catch {
      onNotify('Unable to clear all records right now.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#231D19] tracking-tight">
          Privacy & Security Controls
        </h1>
        <p className="text-sm text-[#544940] leading-relaxed max-w-2xl">
          Clearpath Health implements privacy-first engineering practices—including server-side token verification, rate limiting, stateless AI calls, and per-user database rules. Full regulatory compliance (e.g., HIPAA/local health law certification) requires legal review and an upgraded production cloud environment.
        </p>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-3 border rounded-xl stone-card divide-y md:divide-y-0 md:divide-x divide-[#D9CFC2] overflow-hidden">
        <div className="p-6 space-y-2">
          <div className="w-9 h-9 rounded-lg bg-[#ECE4D8] border border-[#CFC1AE] text-[#6E5641] flex items-center justify-center mb-3">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h2 className="font-display text-sm font-semibold text-[#231D19]">
            Verified & stateless AI
          </h2>
          <p className="text-xs text-[#544940] leading-relaxed">
            Every triage request verifies your Firebase ID token server-side, enforces per-user rate limits, disables model storage, and never logs symptom text.
          </p>
        </div>

        <div className="p-6 space-y-2">
          <div className="w-9 h-9 rounded-lg bg-[#EFE8DD] border border-[#D1C5B4] text-[#6E5641] flex items-center justify-center mb-3">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="font-display text-sm font-semibold text-[#231D19]">
            Rules-enforced isolation
          </h2>
          <p className="text-xs text-[#544940] leading-relaxed">
            Personal wellness logs and opt-in triage records are restricted to your verified UID via Firestore Security Rules, with zero browser access to Admin SDK.
          </p>
        </div>

        <div className="p-6 space-y-2">
          <div className="w-9 h-9 rounded-lg bg-[#ECE4D8] border border-[#CFC1AE] text-[#6E5641] flex items-center justify-center mb-3">
            <Download className="w-5 h-5" />
          </div>
          <h2 className="font-display text-sm font-semibold text-[#231D19]">
            User portability
          </h2>
          <p className="text-xs text-[#544940] leading-relaxed">
            Export all stored records as JSON or delete every appointment, mood log, thought reflection, breathing session, and saved triage summary at any time.
          </p>
        </div>
      </section>

      {!isSignedIn ? (
        <section className="stone-card border rounded-xl p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-[#231D19]">
              Sign in to manage personal record settings
            </h2>
            <p className="text-sm text-[#544940]">
              Consent toggles, record exports, and deletion apply strictly to your authenticated account.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="px-5 py-2.5 rounded-lg bg-[#6E5641] text-white text-sm font-medium hover:bg-[#5A4534] transition-colors whitespace-nowrap shrink-0"
          >
            Sign in with Google
          </button>
        </section>
      ) : (
        <section className="stone-card border rounded-xl divide-y divide-[#D9CFC2] overflow-hidden">
          <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <h2 className="font-display text-sm font-semibold text-[#231D19]">
                Save AI triage summaries to my record (opt-in)
              </h2>
              <p className="text-xs text-[#544940] leading-relaxed">
                Starts disabled for privacy. When enabled, completed triage assessments are stored under your account so you can revisit or attach them to bookings.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(profile?.saveTriageHistory)}
              disabled={busy}
              onClick={handleToggle}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors shrink-0 ${
                profile?.saveTriageHistory ? 'bg-[#6E5641]' : 'bg-[#BFB2A0]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-[#FBF8F3] transition-transform ${
                  profile?.saveTriageHistory ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="p-6 grid grid-cols-2 sm:grid-cols-5 gap-4 bg-[#EFE8DD]/75">
            <div>
              <p className="text-xs text-[#6E6156]">Bookings</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-[#231D19] mt-0.5">
                {appointments.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6E6156]">Triage</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-[#231D19] mt-0.5">
                {triageLogs.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6E6156]">Mood logs</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-[#231D19] mt-0.5">
                {moodEntries.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6E6156]">Breathing</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-[#231D19] mt-0.5">
                {breathingSessions.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6E6156]">Reframes</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-[#231D19] mt-0.5">
                {thoughtEntries.length}
              </p>
            </div>
          </div>

          <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-display text-sm font-semibold text-[#231D19]">
                Export your health data
              </h3>
              <p className="text-xs text-[#544940]">
                Downloads your profile preferences, bookings, triage checks, Aura mood logs, breathing logs, and thought reframes.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#D1C6B6] bg-[#FBF8F3] text-sm font-medium text-[#231D19] hover:bg-[#EFE8DD] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Export JSON
            </button>
          </div>

          <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-display text-sm font-semibold text-[#7A3325]">
                Clear all personal records
              </h3>
              <p className="text-xs text-[#544940]">
                Permanently deletes your personal records and releases any active booking slot locks.
              </p>
            </div>
            {confirmClear ? (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleClearConfirm}
                  className="px-4 py-2 rounded-lg bg-[#8F3E2E] text-white text-xs font-medium hover:bg-[#773224] disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  Confirm delete all
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-2 text-xs font-medium text-[#544940] hover:text-[#231D19] whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#DEC4BC] bg-[#FBF8F3] text-sm font-medium text-[#8F3E2E] hover:bg-[#F5ECE8] transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-4 h-4" />
                Delete records
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
