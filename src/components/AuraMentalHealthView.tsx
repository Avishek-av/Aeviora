import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  Pause,
  PhoneCall,
  Play,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import type {
  BreathingSessionRecord,
  BreathingTechnique,
  MoodEntryRecord,
  MoodLabel,
  ThoughtEntryRecord,
} from '../types';

interface AuraMentalHealthViewProps {
  isSignedIn: boolean;
  onSignIn: () => void;
  moodEntries: MoodEntryRecord[];
  breathingSessions: BreathingSessionRecord[];
  thoughtEntries: ThoughtEntryRecord[];
  onLogMood: (payload: {
    score: number;
    label: MoodLabel;
    factors: string[];
    note: string;
  }) => Promise<void>;
  onDeleteMood: (id: string) => Promise<void>;
  onLogBreathing: (payload: {
    technique: BreathingTechnique;
    cyclesCompleted: number;
    durationSeconds: number;
  }) => Promise<void>;
  onCreateThought: (payload: {
    situation: string;
    automaticThought: string;
    balancedPerspective: string;
  }) => Promise<void>;
  onDeleteThought: (id: string) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

type AuraTab = 'mood' | 'breathing' | 'grounding' | 'reframe';

const MOOD_OPTIONS: { score: number; label: MoodLabel; description: string }[] = [
  { score: 1, label: 'Struggling', description: 'Overwhelmed or heavy' },
  { score: 2, label: 'Low', description: 'Tired or unsettled' },
  { score: 3, label: 'Steady', description: 'Balanced and neutral' },
  { score: 4, label: 'Good', description: 'Calm and engaged' },
  { score: 5, label: 'Thriving', description: 'Energized and clear' },
];

const FACTOR_OPTIONS = [
  'Sleep',
  'Work',
  'Stress',
  'Social',
  'Exercise',
  'Nutrition',
  'Health',
  'Rest',
];

interface BreathingPattern {
  id: BreathingTechnique;
  name: string;
  ratio: string;
  description: string;
  phases: { label: string; seconds: number; scale: number }[];
}

const BREATHING_PATTERNS: BreathingPattern[] = [
  {
    id: 'box',
    name: 'Box Breathing',
    ratio: '4 · 4 · 4 · 4',
    description: 'Steadies heart rate and sharpens focus during acute stress.',
    phases: [
      { label: 'Inhale', seconds: 4, scale: 1.24 },
      { label: 'Hold', seconds: 4, scale: 1.24 },
      { label: 'Exhale', seconds: 4, scale: 0.92 },
      { label: 'Hold', seconds: 4, scale: 0.92 },
    ],
  },
  {
    id: '4-7-8',
    name: '4-7-8 Calm',
    ratio: '4 · 7 · 8',
    description: 'Extended exhale helps downshift the nervous system before sleep.',
    phases: [
      { label: 'Inhale', seconds: 4, scale: 1.24 },
      { label: 'Hold', seconds: 7, scale: 1.24 },
      { label: 'Exhale', seconds: 8, scale: 0.92 },
    ],
  },
  {
    id: 'resonant',
    name: 'Resonant Pace',
    ratio: '5 · 5',
    description: 'Even five-second breaths for gentle, sustainable relaxation.',
    phases: [
      { label: 'Inhale', seconds: 5, scale: 1.24 },
      { label: 'Exhale', seconds: 5, scale: 0.92 },
    ],
  },
];

const GROUNDING_STEPS = [
  { count: 5, sense: 'See', prompt: 'Name five calm, ordinary objects visible around you.' },
  { count: 4, sense: 'Touch', prompt: 'Notice four physical sensations (feet on floor, chair back, air temperature).' },
  { count: 3, sense: 'Hear', prompt: 'Listen for three distinct sounds near or far.' },
  { count: 2, sense: 'Smell', prompt: 'Identify two subtle scents or take two slow breaths through your nose.' },
  { count: 1, sense: 'Taste', prompt: 'Notice one taste in your mouth or sip a glass of cool water.' },
];

function playSoftChime(enabled: boolean, pitch = 440) {
  if (!enabled) return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = pitch;
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  } catch {
    // Audio optional
  }
}

export function AuraMentalHealthView({
  isSignedIn,
  onSignIn,
  moodEntries,
  breathingSessions,
  thoughtEntries,
  onLogMood,
  onDeleteMood,
  onLogBreathing,
  onCreateThought,
  onDeleteThought,
  onNotify,
}: AuraMentalHealthViewProps) {
  const [activeTab, setActiveTab] = useState<AuraTab>('mood');

  // Mood state
  const [selectedScore, setSelectedScore] = useState<number>(4);
  const [selectedFactors, setSelectedFactors] = useState<string[]>(['Sleep']);
  const [note, setNote] = useState('');
  const [rangeDays, setRangeDays] = useState<7 | 30>(7);
  const [savingMood, setSavingMood] = useState(false);

  // Breathing state
  const [patternId, setPatternId] = useState<BreathingTechnique>('box');
  const [targetCycles, setTargetCycles] = useState(4);
  const [running, setRunning] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(4);
  const [completedCycles, setCompletedCycles] = useState(0);
  const [totalElapsed, setTotalElapsed] = useState(0);
  const [sessionDone, setSessionDone] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const loggedSessionRef = useRef(false);

  // Grounding state
  const [groundStepIdx, setGroundStepIdx] = useState(0);
  const [groundDone, setGroundDone] = useState(false);

  // Thought reframe state
  const [situation, setSituation] = useState('');
  const [autoThought, setAutoThought] = useState('');
  const [balanced, setBalanced] = useState('');
  const [savingThought, setSavingThought] = useState(false);

  const activePattern =
    BREATHING_PATTERNS.find((p) => p.id === patternId) ?? BREATHING_PATTERNS[0];
  const currentPhase = activePattern.phases[phaseIdx] ?? activePattern.phases[0];

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setTotalElapsed((t) => t + 1);
      setSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        const nextPhaseIdx = (phaseIdx + 1) % activePattern.phases.length;
        if (nextPhaseIdx === 0) {
          const nextCycles = completedCycles + 1;
          setCompletedCycles(nextCycles);
          if (nextCycles >= targetCycles) {
            setRunning(false);
            setSessionDone(true);
            playSoftChime(soundOn, 523.25);
            return 0;
          }
        }
        setPhaseIdx(nextPhaseIdx);
        playSoftChime(soundOn, nextPhaseIdx === 0 ? 440 : 392);
        return activePattern.phases[nextPhaseIdx].seconds;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running, phaseIdx, completedCycles, targetCycles, activePattern, soundOn]);

  useEffect(() => {
    if (sessionDone && !loggedSessionRef.current && totalElapsed >= 5) {
      loggedSessionRef.current = true;
      if (isSignedIn) {
        onLogBreathing({
          technique: activePattern.id,
          cyclesCompleted: Math.max(1, targetCycles),
          durationSeconds: Math.max(5, totalElapsed),
        })
          .then(() => onNotify(`${activePattern.name} session logged.`))
          .catch(() => onNotify('Could not log session right now.', 'error'));
      }
    }
  }, [sessionDone, isSignedIn, activePattern, targetCycles, totalElapsed, onLogBreathing, onNotify]);

  function selectPattern(id: BreathingTechnique) {
    const p = BREATHING_PATTERNS.find((x) => x.id === id) ?? BREATHING_PATTERNS[0];
    setPatternId(id);
    setRunning(false);
    setPhaseIdx(0);
    setSecondsLeft(p.phases[0].seconds);
    setCompletedCycles(0);
    setTotalElapsed(0);
    setSessionDone(false);
    loggedSessionRef.current = false;
  }

  function toggleRun() {
    if (sessionDone) {
      selectPattern(patternId);
      setRunning(true);
      playSoftChime(soundOn, 440);
      return;
    }
    if (!running) playSoftChime(soundOn, 440);
    setRunning((r) => !r);
  }

  function toggleFactor(factor: string) {
    setSelectedFactors((prev) =>
      prev.includes(factor) ? prev.filter((f) => f !== factor) : [...prev, factor]
    );
  }

  async function handleMoodSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    const chosen = MOOD_OPTIONS.find((m) => m.score === selectedScore) ?? MOOD_OPTIONS[2];
    setSavingMood(true);
    try {
      await onLogMood({
        score: chosen.score,
        label: chosen.label,
        factors: selectedFactors,
        note: note.trim(),
      });
      setNote('');
      onNotify('Mood check-in saved privately.');
    } catch {
      onNotify('Could not save mood check-in.', 'error');
    } finally {
      setSavingMood(false);
    }
  }

  async function handleThoughtSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    if (!situation.trim() || !autoThought.trim() || !balanced.trim()) {
      onNotify('Please complete all three thought reflection fields.', 'info');
      return;
    }
    setSavingThought(true);
    try {
      await onCreateThought({
        situation: situation.trim(),
        automaticThought: autoThought.trim(),
        balancedPerspective: balanced.trim(),
      });
      setSituation('');
      setAutoThought('');
      setBalanced('');
      onNotify('Thought reframe saved privately.');
    } catch {
      onNotify('Could not save thought reframe.', 'error');
    } finally {
      setSavingThought(false);
    }
  }

  const chartData = useMemo(() => {
    const cutoff = Date.now() - rangeDays * 86400000;
    return moodEntries
      .filter((entry) => entry.createdAtMs >= cutoff)
      .slice()
      .reverse()
      .map((entry) => ({
        date: entry.dateKey.slice(5),
        score: entry.score,
        label: entry.label,
      }));
  }, [moodEntries, rangeDays]);

  const activeScale = running ? currentPhase.scale : 1;
  const currentGround = GROUNDING_STEPS[groundStepIdx];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#6E5641]">Dedicated wellness space</p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#231D19] tracking-tight">
            Aura Mental Health
          </h1>
          <p className="text-sm text-[#544940] max-w-2xl leading-relaxed">
            Daily mood check-ins, guided breathing, sensory grounding, and thought reframing—designed inside Clearpath Health. Share your Aura mobile screenshots anytime if you would like this adapted to match specific mobile screens.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E2D9CC] border border-[#D1C6B6] rounded-lg self-start lg:self-auto">
          {(
            [
              { id: 'mood', label: 'Mood' },
              { id: 'breathing', label: 'Breathing' },
              { id: 'grounding', label: 'Grounding' },
              { id: 'reframe', label: 'Thought Reframe' },
            ] as { id: AuraTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-[#F6F2EB] text-[#231D19] shadow-sm'
                  : 'text-[#544940] hover:text-[#231D19]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mood Tab */}
      {activeTab === 'mood' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={handleMoodSubmit}
            className="lg:col-span-5 stone-card border rounded-xl p-6 space-y-5"
          >
            <h2 className="font-display text-base font-semibold text-[#231D19]">
              How are you feeling right now?
            </h2>

            <div className="space-y-2">
              {MOOD_OPTIONS.map((opt) => (
                <button
                  key={opt.score}
                  type="button"
                  onClick={() => setSelectedScore(opt.score)}
                  className={`w-full flex items-center justify-between px-4 py-3 rounded-lg border text-left transition-colors ${
                    selectedScore === opt.score
                      ? 'bg-[#ECE4D8] border-[#6E5641] text-[#4A392B]'
                      : 'bg-[#FBF8F3] border-[#D1C6B6] text-[#544940] hover:bg-[#EFE8DD]'
                  }`}
                >
                  <div>
                    <span className="text-sm font-semibold block">{opt.label}</span>
                    <span className="text-xs text-[#6E6156]">{opt.description}</span>
                  </div>
                  <span className="font-mono tabular-nums text-sm font-semibold">
                    {opt.score} / 5
                  </span>
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#544940]">Contributing factors</span>
              <div className="flex flex-wrap gap-2">
                {FACTOR_OPTIONS.map((factor) => {
                  const active = selectedFactors.includes(factor);
                  return (
                    <button
                      key={factor}
                      type="button"
                      onClick={() => toggleFactor(factor)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#2A231E] border-[#2A231E] text-white'
                          : 'bg-[#FBF8F3] border-[#D1C6B6] text-[#544940] hover:bg-[#EFE8DD]'
                      }`}
                    >
                      {factor}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="mood-note" className="block text-xs font-medium text-[#544940]">
                Reflection note (optional)
              </label>
              <textarea
                id="mood-note"
                rows={3}
                maxLength={800}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="What shaped your mood today?"
                className="w-full px-3 py-2 text-sm bg-[#FBF8F3] border border-[#D1C6B6] rounded-lg text-[#231D19] placeholder:text-[#85786B] focus:border-[#6E5641] focus:outline-none resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingMood}
              className="w-full px-5 py-2.5 rounded-lg bg-[#6E5641] text-white text-sm font-medium hover:bg-[#5A4534] disabled:opacity-60 transition-colors"
            >
              {savingMood
                ? 'Saving...'
                : isSignedIn
                ? 'Save check-in'
                : 'Sign in & save check-in'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-6">
            <section className="stone-card border rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-base font-semibold text-[#231D19]">
                  Mood trend
                </h2>
                <div className="inline-flex items-center p-0.5 bg-[#E2D9CC] border border-[#D1C6B6] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setRangeDays(7)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      rangeDays === 7 ? 'bg-[#F6F2EB] text-[#231D19] shadow-sm' : 'text-[#544940]'
                    }`}
                  >
                    7 days
                  </button>
                  <button
                    type="button"
                    onClick={() => setRangeDays(30)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      rangeDays === 30 ? 'bg-[#F6F2EB] text-[#231D19] shadow-sm' : 'text-[#544940]'
                    }`}
                  >
                    30 days
                  </button>
                </div>
              </div>

              {chartData.length < 2 ? (
                <div className="h-52 flex flex-col items-center justify-center text-center border border-dashed border-[#BFB2A0] bg-[#EFE8DD]/55 rounded-lg px-6">
                  <p className="text-sm font-medium text-[#231D19]">
                    {isSignedIn
                      ? 'Log at least two check-ins to see your trend'
                      : 'Sign in to build your personal mood trend'}
                  </p>
                  <p className="text-xs text-[#6E6156] mt-1">
                    Entries are strictly isolated inside your account.
                  </p>
                </div>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                      <defs>
                        <linearGradient id="moodGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#6E5641" stopOpacity={0.25} />
                          <stop offset="95%" stopColor="#6E5641" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#D1C6B6" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 11, fill: '#6E6156', fontFamily: 'IBM Plex Mono' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[1, 5]}
                        ticks={[1, 2, 3, 4, 5]}
                        tick={{ fontSize: 11, fill: '#6E6156', fontFamily: 'IBM Plex Mono' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '8px',
                          backgroundColor: '#F6F2EB',
                          border: '1px solid #D1C6B6',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="score"
                        stroke="#6E5641"
                        strokeWidth={2}
                        fill="url(#moodGradient)"
                        dot={{ r: 3.5, fill: '#6E5641', stroke: '#F6F2EB', strokeWidth: 2 }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="stone-card border rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#D9CFC2] flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[#231D19]">
                  Recent check-ins
                </h3>
                <span className="text-xs text-[#6E6156] font-mono tabular-nums">
                  {moodEntries.length} total
                </span>
              </div>

              {moodEntries.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#6E6156]">
                  Your saved mood entries will appear here.
                </div>
              ) : (
                <div className="divide-y divide-[#D9CFC2]">
                  {moodEntries.slice(0, 12).map((entry) => (
                    <div
                      key={entry.id}
                      className="px-6 py-4 flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-[#231D19]">{entry.label}</span>
                          <span className="font-mono tabular-nums text-[#6E5641]">
                            {entry.score} / 5
                          </span>
                          <span aria-hidden="true" className="text-[#BFB2A0]">·</span>
                          <span className="font-mono tabular-nums text-[#6E6156]">
                            {entry.dateKey}
                          </span>
                        </div>
                        {entry.factors.length > 0 && (
                          <p className="text-xs text-[#6E6156]">{entry.factors.join(' · ')}</p>
                        )}
                        {entry.note && (
                          <p className="text-sm text-[#544940] leading-relaxed">{entry.note}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteMood(entry.id)}
                        className="p-1.5 text-[#6E6156] hover:text-[#8F3E2E] transition-colors shrink-0"
                        aria-label="Delete mood entry"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Guided Breathing Tab */}
      {activeTab === 'breathing' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-5">
            <div className="stone-card border rounded-xl p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-[#231D19]">
                Choose a pacing pattern
              </h2>
              <div className="space-y-2.5">
                {BREATHING_PATTERNS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectPattern(p.id)}
                    className={`w-full text-left p-4 rounded-xl border transition-colors ${
                      patternId === p.id
                        ? 'bg-[#ECE4D8] border-[#6E5641]'
                        : 'bg-[#FBF8F3] border-[#D1C6B6] hover:bg-[#EFE8DD]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-display text-sm font-semibold text-[#231D19]">
                        {p.name}
                      </span>
                      <span className="font-mono tabular-nums text-xs text-[#6E5641]">
                        {p.ratio}
                      </span>
                    </div>
                    <p className="text-xs text-[#544940] leading-relaxed">{p.description}</p>
                  </button>
                ))}
              </div>

              <div className="pt-3 border-t border-[#D9CFC2] flex items-center justify-between gap-4">
                <span className="text-xs font-medium text-[#544940]">Target cycles</span>
                <div className="inline-flex items-center gap-1 bg-[#E2D9CC] border border-[#D1C6B6] p-1 rounded-lg">
                  {[3, 4, 6, 8].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => {
                        setTargetCycles(n);
                        setSessionDone(false);
                      }}
                      className={`w-8 h-7 text-xs font-mono tabular-nums rounded-md transition-colors ${
                        targetCycles === n
                          ? 'bg-[#F6F2EB] text-[#231D19] shadow-sm font-semibold'
                          : 'text-[#544940]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {isSignedIn && breathingSessions.length > 0 && (
              <div className="stone-card border rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[#D9CFC2] flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold text-[#231D19]">
                    Recent sessions
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-[#6E6156]">
                    {breathingSessions.length}
                  </span>
                </div>
                <div className="divide-y divide-[#D9CFC2]">
                  {breathingSessions.slice(0, 5).map((s) => (
                    <div
                      key={s.id}
                      className="px-6 py-3 flex items-center justify-between text-xs text-[#544940]"
                    >
                      <span className="font-medium text-[#231D19]">
                        {s.technique === 'box'
                          ? 'Box Breathing'
                          : s.technique === 'resonant'
                          ? 'Resonant Pace'
                          : '4-7-8 Calm'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {s.cyclesCompleted} cycles · {Math.round(s.durationSeconds)}s
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 aura-stage-texture border border-[#D1C5B4] rounded-xl p-8 sm:p-12 flex flex-col items-center justify-center text-center gap-8 min-h-[440px] shadow-[0_12px_30px_-18px_rgba(42,35,30,0.14)]">
            <div className="flex items-center justify-between w-full text-xs text-[#544940]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#4A392B]">
                <Wind className="w-4 h-4 text-[#6E5641]" />
                {activePattern.name}
              </span>
              <span className="font-mono tabular-nums">
                Cycle {Math.min(completedCycles + (sessionDone ? 0 : 1), targetCycles)} of{' '}
                {targetCycles}
              </span>
            </div>

            <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
              <div
                className="absolute inset-0 rounded-full bg-[#E5DACB]/85 border border-[#C9B8A3] transition-transform duration-1000 ease-in-out"
                style={{ transform: `scale(${activeScale})` }}
              />
              <div
                className="absolute inset-6 rounded-full bg-[#D8CBB8]/75 border border-[#B8A58E] transition-transform duration-1000 ease-in-out"
                style={{ transform: `scale(${running ? activeScale * 0.96 : 1})` }}
              />
              <div className="relative z-10 w-36 h-36 rounded-full bg-[#F6F2EB] border border-[#D1C6B6] flex flex-col items-center justify-center shadow-sm">
                <span className="font-display text-sm font-semibold text-[#6E5641]">
                  {sessionDone ? 'Complete' : running ? currentPhase.label : 'Ready'}
                </span>
                <span className="font-mono tabular-nums text-4xl font-semibold text-[#231D19] mt-1">
                  {sessionDone ? 'Done' : secondsLeft}
                </span>
                {!sessionDone && <span className="text-[11px] text-[#6E6156] mt-1">seconds</span>}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={toggleRun}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#6E5641] text-white text-sm font-medium hover:bg-[#5A4534] transition-colors whitespace-nowrap shadow-sm"
              >
                {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {sessionDone ? 'Restart session' : running ? 'Pause' : 'Start breathing'}
              </button>

              <button
                type="button"
                onClick={() => selectPattern(patternId)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#D1C6B6] bg-[#F6F2EB] text-sm font-medium text-[#544940] hover:bg-[#FBF8F3] transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                Reset
              </button>

              <button
                type="button"
                onClick={() => setSoundOn((s) => !s)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#D1C6B6] bg-[#F6F2EB] text-sm font-medium text-[#544940] hover:bg-[#FBF8F3] transition-colors whitespace-nowrap"
              >
                {soundOn ? (
                  <Volume2 className="w-4 h-4 text-[#6E5641]" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
                {soundOn ? 'Chime on' : 'Chime off'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5-4-3-2-1 Grounding Tab */}
      {activeTab === 'grounding' && (
        <div className="max-w-3xl stone-card border rounded-xl p-8 space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#231D19]">
                5-4-3-2-1 Sensory Grounding
              </h2>
              <p className="text-xs text-[#6E6156] mt-1">
                A brief offline exercise to anchor your attention when feeling anxious or overwhelmed.
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs text-[#6E5641] font-medium">
              {groundDone ? 'Done' : `Step ${groundStepIdx + 1} / 5`}
            </span>
          </div>

          <div className="flex gap-2">
            {GROUNDING_STEPS.map((s, idx) => (
              <div
                key={s.count}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  groundDone || idx <= groundStepIdx ? 'bg-[#6E5641]' : 'bg-[#D9CFC2]'
                }`}
              />
            ))}
          </div>

          {groundDone ? (
            <div className="py-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-[#ECE4D8] text-[#6E5641] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-base font-semibold text-[#231D19]">
                  Grounding complete
                </h3>
                <p className="text-sm text-[#544940] max-w-md mx-auto">
                  Take one more gentle breath. Repeat anytime or switch to a guided breathing session.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setGroundStepIdx(0);
                  setGroundDone(false);
                }}
                className="px-5 py-2.5 rounded-lg border border-[#D1C6B6] bg-[#FBF8F3] text-sm font-medium text-[#544940] hover:bg-[#EFE8DD]"
              >
                Start again
              </button>
            </div>
          ) : (
            <div className="py-6 space-y-6">
              <div className="space-y-2">
                <p className="font-mono tabular-nums text-4xl font-semibold text-[#6E5641]">
                  {currentGround.count} · {currentGround.sense}
                </p>
                <p className="text-base text-[#544940] leading-relaxed max-w-xl">
                  {currentGround.prompt}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (groundStepIdx < GROUNDING_STEPS.length - 1) {
                      setGroundStepIdx((i) => i + 1);
                    } else {
                      setGroundDone(true);
                    }
                  }}
                  className="px-5 py-2.5 rounded-lg bg-[#6E5641] text-white text-sm font-medium hover:bg-[#5A4534] transition-colors"
                >
                  {groundStepIdx < GROUNDING_STEPS.length - 1 ? 'Next sense' : 'Finish exercise'}
                </button>
                {groundStepIdx > 0 && (
                  <button
                    type="button"
                    onClick={() => setGroundStepIdx((i) => Math.max(0, i - 1))}
                    className="px-4 py-2.5 rounded-lg border border-[#D1C6B6] bg-[#FBF8F3] text-sm font-medium text-[#544940] hover:bg-[#EFE8DD]"
                  >
                    Previous
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Thought Reframe Tab */}
      {activeTab === 'reframe' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={handleThoughtSubmit}
            className="lg:col-span-5 stone-card border rounded-xl p-6 space-y-4"
          >
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-[#231D19]">
                Thought reframe note
              </h2>
              <p className="text-xs text-[#6E6156]">
                A structured three-step check to examine stressful thoughts privately.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="thought-sit" className="block text-xs font-medium text-[#544940]">
                1. Situation
              </label>
              <input
                id="thought-sit"
                type="text"
                maxLength={300}
                value={situation}
                onChange={(e) => setSituation(e.target.value)}
                placeholder="What happened?"
                className="w-full px-3 py-2 text-sm bg-[#FBF8F3] border border-[#D1C6B6] rounded-lg text-[#231D19] focus:border-[#6E5641] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="thought-auto" className="block text-xs font-medium text-[#544940]">
                2. Automatic thought
              </label>
              <textarea
                id="thought-auto"
                rows={3}
                maxLength={400}
                value={autoThought}
                onChange={(e) => setAutoThought(e.target.value)}
                placeholder="What went through your mind first?"
                className="w-full px-3 py-2 text-sm bg-[#FBF8F3] border border-[#D1C6B6] rounded-lg text-[#231D19] focus:border-[#6E5641] focus:outline-none resize-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="thought-bal" className="block text-xs font-medium text-[#544940]">
                3. Balanced perspective
              </label>
              <textarea
                id="thought-bal"
                rows={3}
                maxLength={500}
                value={balanced}
                onChange={(e) => setBalanced(e.target.value)}
                placeholder="What is a kinder, more realistic view?"
                className="w-full px-3 py-2 text-sm bg-[#FBF8F3] border border-[#D1C6B6] rounded-lg text-[#231D19] focus:border-[#6E5641] focus:outline-none resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingThought}
              className="w-full px-5 py-2.5 rounded-lg bg-[#6E5641] text-white text-sm font-medium hover:bg-[#5A4534] disabled:opacity-60 transition-colors"
            >
              {savingThought
                ? 'Saving...'
                : isSignedIn
                ? 'Save reflection'
                : 'Sign in & save reflection'}
            </button>
          </form>

          <div className="lg:col-span-7 stone-card border rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#D9CFC2] flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#231D19]">
                Saved thought reframes
              </h3>
              <span className="font-mono tabular-nums text-xs text-[#6E6156]">
                {thoughtEntries.length} total
              </span>
            </div>
            {thoughtEntries.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#6E6156]">
                Your private thought reflections will appear here once saved.
              </div>
            ) : (
              <div className="divide-y divide-[#D9CFC2]">
                {thoughtEntries.map((item) => (
                  <div key={item.id} className="p-6 flex items-start justify-between gap-4">
                    <div className="space-y-2 min-w-0">
                      <p className="text-xs font-mono tabular-nums text-[#6E6156]">
                        {new Date(item.createdAtMs).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </p>
                      <p className="text-sm font-semibold text-[#231D19]">{item.situation}</p>
                      <p className="text-xs text-[#6E6156]">
                        Thought: <span className="text-[#544940]">{item.automaticThought}</span>
                      </p>
                      <p className="text-xs text-[#6E5641]">
                        Balanced: <span className="text-[#231D19]">{item.balancedPerspective}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteThought(item.id)}
                      className="p-1.5 text-[#6E6156] hover:text-[#8F3E2E] shrink-0"
                      aria-label="Delete reflection"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Nepal Crisis & Mental Health Support Strip */}
      <section className="p-5 bg-[#EFE8DD]/85 border border-[#D1C5B4] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <PhoneCall className="w-4 h-4 text-[#6E5641] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#231D19]">
              Free & confidential mental health crisis support in Nepal
            </p>
            <p className="text-xs text-[#544940] leading-relaxed">
              Call <strong className="font-mono text-[#231D19]">1166</strong> (National Suicide Prevention Helpline, 24/7, Lagankhel Mental Hospital / TPO Nepal) ·{' '}
              <strong className="font-mono text-[#231D19]">1660-01-02005</strong> (Nepal Telecom Psychosocial Support) ·{' '}
              <strong className="font-mono text-[#231D19]">102</strong> (Ambulance) ·{' '}
              <strong className="font-mono text-[#231D19]">100</strong> (Police)
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
