import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  Shield,
  Trash2,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { NEPAL_HELPLINES } from '../data/clinicians';
import type {
  BookingHandoff,
  DurationOption,
  Severity,
  TriageLogRecord,
  TriageResult,
  UrgencyLevel,
} from '../types';

interface TriageViewProps {
  isSignedIn: boolean;
  saveConsentEnabled: boolean;
  onSignIn: () => void;
  triageLogs: TriageLogRecord[];
  onSaveLog: (
    intake: { area: string; severity: Severity; duration: DurationOption; symptoms: string },
    result: TriageResult
  ) => Promise<void>;
  onDeleteLog: (id: string) => Promise<void>;
  onBookHandoff: (handoff: BookingHandoff) => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

const FOCUS_AREAS = [
  'General / Fever',
  'Head & Neck',
  'Chest & Breathing',
  'Stomach & Digestion',
  'Skin & Rash',
  'Mental Wellbeing',
  'Heart & Circulation',
  'Child Health',
];

const DURATIONS: { value: DurationOption; label: string }[] = [
  { value: 'just_started', label: 'Under 24 hrs' },
  { value: 'days', label: '1–7 days' },
  { value: 'weeks', label: '1–4 weeks' },
  { value: 'months', label: 'Over a month' },
];

const SEVERITIES: { value: Severity; label: string; hint: string }[] = [
  { value: 'mild', label: 'Mild', hint: 'Noticeable, manageable' },
  { value: 'moderate', label: 'Moderate', hint: 'Affecting daily routine' },
  { value: 'severe', label: 'Severe', hint: 'Intense or worsening' },
];

const URGENCY_STYLES: Record<
  UrgencyLevel,
  { container: string; labelColor: string; icon: typeof AlertTriangle; labelPrefix: string }
> = {
  emergency: {
    container: 'bg-[#F5ECE8] border-[#DEC4BC]',
    labelColor: 'text-[#7A3325]',
    icon: AlertTriangle,
    labelPrefix: 'Emergency Care',
  },
  urgent_care: {
    container: 'bg-[#F2EAE0] border-[#D9C7B0]',
    labelColor: 'text-[#6B4B2A]',
    icon: AlertTriangle,
    labelPrefix: 'Urgent Care',
  },
  same_day_telehealth: {
    container: 'bg-[#ECE4D8] border-[#CFC1AE]',
    labelColor: 'text-[#5A4534]',
    icon: Calendar,
    labelPrefix: 'Same-Day Telehealth',
  },
  routine_visit: {
    container: 'bg-[#EFE8DD] border-[#D1C6B6]',
    labelColor: 'text-[#4A392B]',
    icon: Clock,
    labelPrefix: 'Routine Visit',
  },
  self_care: {
    container: 'bg-[#EFE8DD] border-[#D1C5B4]',
    labelColor: 'text-[#5A4534]',
    icon: CheckCircle2,
    labelPrefix: 'Self-Care & Monitor',
  },
};

export function TriageView({
  isSignedIn,
  saveConsentEnabled,
  onSignIn,
  triageLogs,
  onSaveLog,
  onDeleteLog,
  onBookHandoff,
  onNotify,
}: TriageViewProps) {
  const [area, setArea] = useState(FOCUS_AREAS[0]);
  const [duration, setDuration] = useState<DurationOption>('days');
  const [severity, setSeverity] = useState<Severity>('moderate');
  const [ageGroup, setAgeGroup] = useState('Adult');
  const [symptoms, setSymptoms] = useState('');
  const [additionalContext, setAdditionalContext] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TriageResult | null>(null);
  const [savedCurrent, setSavedCurrent] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = symptoms.trim();
    if (trimmed.length < 5) {
      setError('Please describe your symptoms in at least a few words.');
      return;
    }

    if (!isSignedIn || !auth.currentUser) {
      onSignIn();
      return;
    }

    setError(null);
    setLoading(true);
    setSavedCurrent(false);

    try {
      const idToken = await auth.currentUser.getIdToken();
      const response = await fetch('/api/triage', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          area,
          duration,
          severity,
          ageGroup,
          symptoms: trimmed,
          additionalContext: additionalContext.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.result) {
        throw new Error(data.error || 'Unable to complete triage right now.');
      }

      const triageResult: TriageResult = data.result;
      setResult(triageResult);

      if (saveConsentEnabled) {
        try {
          await onSaveLog({ area, severity, duration, symptoms: trimmed }, triageResult);
          setSavedCurrent(true);
        } catch {
          // Manual save button remains available
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach triage service.');
    } finally {
      setLoading(false);
    }
  }

  async function handleManualSave() {
    if (!result || !isSignedIn) return;
    setSaving(true);
    try {
      await onSaveLog({ area, severity, duration, symptoms: symptoms.trim() }, result);
      setSavedCurrent(true);
      onNotify('Triage summary saved to your private record.');
    } catch {
      onNotify('Could not save triage summary right now.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const urgencyMeta = result ? URGENCY_STYLES[result.urgencyLevel] : null;
  const UrgencyIcon = urgencyMeta?.icon ?? Info;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#231D19] tracking-tight">
            AI Symptom Triage
          </h1>
          <p className="text-sm text-[#544940] max-w-2xl leading-relaxed">
            Conservative, non-diagnostic care navigation protected by verified authentication, rate limiting, deterministic emergency pre-screening, and stateless AI processing.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#544940] shrink-0">
          <Shield className="w-4 h-4 text-[#6E5641]" />
          <span>Educational · Not a diagnosis</span>
        </div>
      </div>

      {/* Nepal Emergency Banner */}
      <div className="p-4 bg-[#EFE8DD]/85 border border-[#D1C5B4] rounded-xl space-y-2.5">
        <div className="flex items-start gap-2.5 text-xs text-[#231D19]">
          <AlertTriangle className="w-4 h-4 text-[#6E5641] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="font-semibold text-[#231D19]">Nepal emergency & crisis numbers:</strong>{' '}
            Do not wait for online triage during chest pain, severe breathing trouble, stroke signs, heavy bleeding, or emotional crisis.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1.5 pl-6 text-xs text-[#544940]">
          {NEPAL_HELPLINES.map((line) => (
            <div key={line.number} className="truncate">
              <strong className="font-mono text-[#231D19]">{line.number}</strong>
              <span aria-hidden="true" className="mx-1.5 text-[#BFB2A0]">·</span>
              <span>{line.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 stone-card border rounded-xl p-6 space-y-5"
        >
          <h2 className="font-display text-base font-semibold text-[#231D19]">
            Tell us what you are experiencing
          </h2>

          <div className="space-y-2">
            <label htmlFor="triage-area" className="block text-xs font-medium text-[#544940]">
              Primary area or concern
            </label>
            <select
              id="triage-area"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#FBF8F3] border border-[#D1C6B6] rounded-lg text-[#231D19] focus:border-[#6E5641] focus:outline-none"
            >
              {FOCUS_AREAS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label htmlFor="triage-age" className="block text-xs font-medium text-[#544940]">
              Age group
            </label>
            <select
              id="triage-age"
              value={ageGroup}
              onChange={(e) => setAgeGroup(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#FBF8F3] border border-[#D1C6B6] rounded-lg text-[#231D19] focus:border-[#6E5641] focus:outline-none"
            >
              <option value="Child (under 12)">Child (under 12)</option>
              <option value="Teen (13–17)">Teen (13–17)</option>
              <option value="Adult">Adult (18–64)</option>
              <option value="Older Adult (65+)">Older Adult (65+)</option>
            </select>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#544940]">Duration</span>
            <div className="grid grid-cols-2 gap-2">
              {DURATIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDuration(opt.value)}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    duration === opt.value
                      ? 'bg-[#ECE4D8] border-[#6E5641] text-[#5A4534]'
                      : 'bg-[#FBF8F3] border-[#D1C6B6] text-[#544940] hover:bg-[#EFE8DD]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#544940]">Severity</span>
            <div className="grid grid-cols-3 gap-2">
              {SEVERITIES.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSeverity(opt.value)}
                  className={`px-2 py-2.5 text-center rounded-lg border transition-colors ${
                    severity === opt.value
                      ? 'bg-[#ECE4D8] border-[#6E5641] text-[#5A4534]'
                      : 'bg-[#FBF8F3] border-[#D1C6B6] text-[#544940] hover:bg-[#EFE8DD]'
                  }`}
                >
                  <span className="block text-xs font-semibold">{opt.label}</span>
                  <span className="block text-[11px] text-[#6E6156] mt-0.5 leading-tight hidden sm:block">
                    {opt.hint}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="triage-symptoms" className="block text-xs font-medium text-[#544940]">
              Describe your symptoms
            </label>
            <textarea
              id="triage-symptoms"
              rows={4}
              maxLength={1200}
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
              placeholder="Avoid personal names or IDs. Example: Dry cough and mild headache since Tuesday evening."
              className="w-full px-3 py-2.5 text-sm bg-[#FBF8F3] border border-[#D1C6B6] rounded-lg text-[#231D19] placeholder:text-[#85786B] focus:border-[#6E5641] focus:outline-none resize-none"
            />
            <p className="text-[11px] text-[#6E6156] text-right font-mono tabular-nums">
              {symptoms.length} / 1200
            </p>
          </div>

          <div className="space-y-2">
            <label htmlFor="triage-context" className="block text-xs font-medium text-[#544940]">
              Optional context (allergies, relevant conditions)
            </label>
            <input
              id="triage-context"
              type="text"
              maxLength={600}
              value={additionalContext}
              onChange={(e) => setAdditionalContext(e.target.value)}
              placeholder="Optional — omit personal identifiers"
              className="w-full px-3 py-2 text-sm bg-[#FBF8F3] border border-[#D1C6B6] rounded-lg text-[#231D19] placeholder:text-[#85786B] focus:border-[#6E5641] focus:outline-none"
            />
          </div>

          {!isSignedIn && (
            <p className="text-xs text-[#544940] bg-[#EFE8DD] border border-[#D1C6B6] rounded-lg px-3.5 py-2.5 leading-relaxed">
              Sign-in is required to protect the AI triage endpoint with verified authentication and rate limiting. Your text is not saved unless you opt in under Privacy.
            </p>
          )}

          {error && (
            <div className="px-3.5 py-2.5 bg-[#F5ECE8] border border-[#DEC4BC] rounded-lg text-xs text-[#7A3325] leading-relaxed">
              {error}
            </div>
          )}

          <div className="flex items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#6E5641] text-white text-sm font-medium hover:bg-[#5A4534] disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              {loading
                ? 'Evaluating...'
                : isSignedIn
                ? 'Evaluate symptoms'
                : 'Sign in & evaluate'}
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
            {result && (
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setError(null);
                  setSavedCurrent(false);
                }}
                className="px-4 py-2.5 rounded-lg border border-[#D1C6B6] bg-[#FBF8F3] text-sm font-medium text-[#544940] hover:bg-[#EFE8DD] transition-colors whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>
        </form>

        <div className="lg:col-span-7 space-y-6">
          {loading && (
            <div className="stone-card border rounded-xl p-6 space-y-5 animate-pulse">
              <div className="h-5 w-40 bg-[#E2D9CC] rounded" />
              <div className="h-7 w-3/4 bg-[#E2D9CC] rounded" />
              <div className="space-y-2">
                <div className="h-4 w-full bg-[#EFE8DD] rounded" />
                <div className="h-4 w-5/6 bg-[#EFE8DD] rounded" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="h-24 bg-[#EFE8DD] rounded-lg" />
                <div className="h-24 bg-[#EFE8DD] rounded-lg" />
              </div>
            </div>
          )}

          {!loading && !result && (
            <div className="stone-card border rounded-xl p-8 sm:p-10 space-y-5">
              <h2 className="font-display text-lg font-semibold text-[#231D19]">
                Conservative safety-first triage
              </h2>
              <p className="text-sm text-[#544940] leading-relaxed max-w-lg">
                Every submission first passes a deterministic emergency and crisis keyword screen before reaching the stateless AI model. Clearpath Health never claims to diagnose conditions and always favors cautious escalation when information is uncertain.
              </p>
              <div className="pt-5 border-t border-[#D9CFC2] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-[#544940]">
                <div>
                  <p className="font-medium text-[#231D19] mb-1">Pre-LLM red flags</p>
                  <p>Immediate escalation for chest pain, stroke signs, or crisis language.</p>
                </div>
                <div>
                  <p className="font-medium text-[#231D19] mb-1">Verified rate limit</p>
                  <p>10 checks per 10 minutes per authenticated account.</p>
                </div>
                <div>
                  <p className="font-medium text-[#231D19] mb-1">Opt-in history</p>
                  <p>Off by default—enable saving anytime under Privacy.</p>
                </div>
              </div>
            </div>
          )}

          {!loading && result && urgencyMeta && (
            <div className="stone-card border rounded-xl overflow-hidden">
              <div className={`p-6 border-b ${urgencyMeta.container}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className={`inline-flex items-center gap-2 text-xs font-semibold ${urgencyMeta.labelColor}`}>
                    <UrgencyIcon className="w-4 h-4" />
                    <span>{urgencyMeta.labelPrefix}</span>
                    <span aria-hidden="true">·</span>
                    <span>{result.urgencyLabel}</span>
                    {result.preScreened && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Automated safety alert</span>
                      </>
                    )}
                  </div>
                  <span className="text-xs text-[#544940]">
                    Suggested specialty:{' '}
                    <strong className="font-semibold text-[#231D19]">
                      {result.recommendedSpecialty}
                    </strong>
                  </span>
                </div>
                <h2 className="font-display text-xl font-semibold text-[#231D19] leading-snug">
                  {result.headline}
                </h2>
                <p className="text-sm text-[#463C34] leading-relaxed mt-2">{result.summary}</p>
              </div>

              <div className="p-6 space-y-6">
                {result.uncertaintyNote && (
                  <div className="px-4 py-3 bg-[#EFE8DD] border border-[#D1C6B6] rounded-lg text-xs text-[#544940] leading-relaxed">
                    <strong className="font-semibold text-[#231D19]">Uncertainty & limits: </strong>
                    {result.uncertaintyNote}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-[#231D19]">
                      Topics to discuss with a clinician
                    </h3>
                    <ul className="space-y-2 text-sm text-[#544940] leading-relaxed">
                      {result.possibleConsiderations.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-[#6E5641] font-mono text-xs mt-1">0{idx + 1}</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-[#7A3325]">
                      Warning signs / immediate action
                    </h3>
                    <ul className="space-y-2 text-sm text-[#544940] leading-relaxed">
                      {result.redFlags.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-[#8F3E2E] shrink-0 mt-1" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-5 border-t border-[#D9CFC2]">
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-[#231D19]">
                      General comfort & monitoring steps
                    </h3>
                    <ul className="space-y-1.5 text-sm text-[#544940] leading-relaxed list-disc pl-4">
                      {result.selfCareSteps.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-[#231D19]">
                      Questions to prepare
                    </h3>
                    <ul className="space-y-1.5 text-sm text-[#544940] leading-relaxed list-disc pl-4">
                      {result.followUpQuestions.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-5 border-t border-[#D9CFC2]">
                  <button
                    type="button"
                    onClick={() =>
                      onBookHandoff({
                        specialty: result.recommendedSpecialty,
                        reason: `${area} — ${symptoms.trim().slice(0, 320)}`,
                      })
                    }
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#6E5641] text-white text-sm font-medium hover:bg-[#5A4534] transition-colors whitespace-nowrap"
                  >
                    <Calendar className="w-4 h-4" />
                    Browse {result.recommendedSpecialty} profiles
                  </button>

                  {isSignedIn &&
                    (savedCurrent ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A392B]">
                        <BookmarkCheck className="w-4 h-4" />
                        Saved to your record
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleManualSave}
                        disabled={saving}
                        className="px-4 py-2.5 rounded-lg border border-[#D1C6B6] bg-[#FBF8F3] text-sm font-medium text-[#544940] hover:bg-[#EFE8DD] transition-colors whitespace-nowrap disabled:opacity-60"
                      >
                        {saving ? 'Saving...' : 'Save summary'}
                      </button>
                    ))}
                </div>

                <p className="text-[11px] text-[#6E6156] leading-relaxed">{result.disclaimer}</p>
              </div>
            </div>
          )}

          {isSignedIn && triageLogs.length > 0 && (
            <section className="stone-card border rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#D9CFC2] flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[#231D19]">
                  Recent saved triage checks
                </h3>
                <span className="text-xs text-[#6E6156] font-mono tabular-nums">
                  {triageLogs.length} saved
                </span>
              </div>
              <div className="divide-y divide-[#D9CFC2]">
                {triageLogs.map((log) => (
                  <div
                    key={log.id}
                    className="px-6 py-4 flex items-start justify-between gap-4 hover:bg-[#EFE8DD]/55 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E6156]">
                        <span className="font-medium text-[#231D19]">{log.urgencyLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{log.recommendedSpecialty}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {new Date(log.createdAtMs).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                      </div>
                      <p className="text-sm text-[#544940] truncate">{log.symptoms}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onBookHandoff({
                            specialty: log.recommendedSpecialty,
                            reason: `${log.area} — ${log.symptoms.slice(0, 320)}`,
                          })
                        }
                        className="text-xs font-medium text-[#6E5641] hover:text-[#5A4534] px-2 py-1 whitespace-nowrap"
                      >
                        Book
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteLog(log.id)}
                        className="p-1.5 text-[#6E6156] hover:text-[#8F3E2E] transition-colors"
                        aria-label="Delete triage summary"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
