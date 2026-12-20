import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Info,
  Mic,
  MicOff,
  Save,
  X,
} from 'lucide-react';
import type { AppointmentRecord, AppointmentStatus } from '../types';

interface VideoRoomModalProps {
  appointment: AppointmentRecord;
  onClose: () => void;
  onSaveNotes: (appointment: AppointmentRecord, status: AppointmentStatus, notes: string) => Promise<void>;
}

function formatTimer(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function VideoRoomModal({ appointment, onClose, onSaveNotes }: VideoRoomModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [testing, setTesting] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [hasLiveStream, setHasLiveStream] = useState(false);

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [notes, setNotes] = useState(appointment.visitNotes);
  const [savingNotes, setSavingNotes] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    let active = true;

    async function initMedia() {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (active) setMediaNotice('Camera preview is unavailable in this browser. Notes remain functional.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setHasLiveStream(true);
        setTesting(true);
        setMediaNotice(null);
      } catch {
        if (active) {
          setHasLiveStream(false);
          setMediaNotice('Camera or microphone access was declined. You can still prepare and save visit notes.');
        }
      }
    }

    initMedia();

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [hasLiveStream, camOn]);

  useEffect(() => {
    if (!testing) return;
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [testing]);

  function toggleMic() {
    const next = !micOn;
    setMicOn(next);
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
  }

  function toggleCam() {
    const next = !camOn;
    setCamOn(next);
    streamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
  }

  async function handleSaveNotes() {
    setSavingNotes(true);
    setSavedNotice(false);
    try {
      const nextStatus: AppointmentStatus =
        appointment.status === 'requested' || appointment.status === 'confirmed'
          ? 'in_preview'
          : appointment.status;
      await onSaveNotes(appointment, nextStatus, notes);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSavingNotes(false);
    }
  }

  function handleClose() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#201A16]/75 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Local readiness preview for ${appointment.clinicianName}`}
    >
      <div className="w-full max-w-5xl max-h-[92vh] stone-card rounded-2xl border overflow-hidden flex flex-col">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#D9CFC2] bg-[#F6F2EB]">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-semibold text-[#231D19] truncate">
              Local Readiness Preview · {appointment.clinicianName}
            </h2>
            <p className="text-xs text-[#6E6156] font-mono tabular-nums">
              {appointment.confirmationCode} · {appointment.date} · {appointment.timeSlot}
              {testing ? ` · Test ${formatTimer(elapsedSeconds)}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg text-[#6E6156] hover:bg-[#EFE8DD] hover:text-[#231D19] transition-colors"
            aria-label="Close readiness preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0 overflow-y-auto">
          {/* Local Camera Preview */}
          <div className="lg:col-span-8 bg-[#2A231E] p-4 sm:p-6 flex flex-col justify-between gap-4 min-h-[340px]">
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#3B312A]/80 border border-white/10 text-xs text-[#E8DFD2] leading-relaxed">
              <Info className="w-4 h-4 text-[#D6C7B5] shrink-0 mt-0.5" />
              <p>
                <strong className="font-semibold text-white">Local preview only:</strong> This screen tests your own camera and microphone. Remote two-party WebRTC telemedicine (signaling + STUN/TURN relay) is planned for Phase 3 and is not active in this build.
              </p>
            </div>

            <div className="relative rounded-xl overflow-hidden bg-[#201A16] border border-[#3B312A] flex-1 min-h-[240px] flex items-center justify-center">
              {hasLiveStream && camOn ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full max-h-[360px] object-cover scale-x-[-1]"
                />
              ) : (
                <div className="text-center px-6 py-8 space-y-2">
                  <div className="w-11 h-11 rounded-full bg-[#3B312A] text-[#CFC3B5] flex items-center justify-center mx-auto">
                    <CameraOff className="w-5 h-5" />
                  </div>
                  <p className="text-xs text-[#CFC3B5]">
                    {!camOn ? 'Local camera paused' : 'Local camera preview unavailable'}
                  </p>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-[#1A1511]/90 to-transparent flex items-center justify-between text-xs text-white">
                <span>Your local device {!micOn ? '· Muted' : '· Audio live'}</span>
                <span className="text-[#CFC3B5]">Remote peer: Not connected</span>
              </div>
            </div>

            {mediaNotice && (
              <p className="text-xs text-[#E8DFD2] bg-[#3B312A]/85 border border-[#6E5641]/60 rounded-lg px-3 py-2">
                {mediaNotice}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={toggleMic}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  micOn
                    ? 'bg-[#3B312A] text-white hover:bg-[#4A3D34] border border-[#54463B]'
                    : 'bg-[#8F3E2E] text-white hover:bg-[#773224]'
                }`}
              >
                {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                {micOn ? 'Mute mic' : 'Unmute mic'}
              </button>

              <button
                type="button"
                onClick={toggleCam}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  camOn
                    ? 'bg-[#3B312A] text-white hover:bg-[#4A3D34] border border-[#54463B]'
                    : 'bg-[#8F3E2E] text-white hover:bg-[#773224]'
                }`}
              >
                {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                {camOn ? 'Hide camera' : 'Show camera'}
              </button>

              <button
                type="button"
                onClick={handleClose}
                className="px-5 py-2.5 rounded-lg bg-[#F6F2EB] text-[#231D19] text-xs font-medium hover:bg-[#EAE2D6] transition-colors whitespace-nowrap"
              >
                Close preview
              </button>
            </div>
          </div>

          {/* Visit Notes Side Panel */}
          <div className="lg:col-span-4 bg-[#F6F2EB] p-5 flex flex-col gap-4 border-t lg:border-t-0 lg:border-l border-[#D9CFC2]">
            <div className="space-y-1">
              <h3 className="font-display text-sm font-semibold text-[#231D19]">
                Pre-visit preparation notes
              </h3>
              <p className="text-xs text-[#6E6156]">
                Stored privately on this appointment ({appointment.clinicianVerification === 'demo' ? 'Demo booking' : 'Verified booking'}).
              </p>
            </div>

            {appointment.reason && (
              <div className="p-3 bg-[#EFE8DD] border border-[#D1C6B6] rounded-lg space-y-1">
                <p className="text-[11px] font-medium text-[#6E6156]">Reason for visit</p>
                <p className="text-xs text-[#544940] leading-relaxed">{appointment.reason}</p>
              </div>
            )}

            <div className="flex-1 flex flex-col gap-2">
              <label htmlFor="visit-notes" className="text-xs font-medium text-[#544940]">
                Your notes
              </label>
              <textarea
                id="visit-notes"
                rows={7}
                maxLength={1500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Write questions, medications, or symptoms to discuss..."
                className="w-full flex-1 px-3 py-2.5 text-sm bg-[#FBF8F3] border border-[#D1C6B6] rounded-lg text-[#231D19] placeholder:text-[#85786B] focus:border-[#6E5641] focus:outline-none resize-none"
              />
              <p className="text-[11px] text-[#6E6156] text-right font-mono tabular-nums">
                {notes.length} / 1500
              </p>
            </div>

            <div className="flex items-center justify-between gap-2">
              {savedNotice ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#4A392B]">
                  <CheckCircle2 className="w-4 h-4" />
                  Saved
                </span>
              ) : (
                <span className="text-[11px] text-[#6E6156]">Phase 3: WebRTC</span>
              )}
              <button
                type="button"
                onClick={handleSaveNotes}
                disabled={savingNotes}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#6E5641] text-white text-xs font-medium hover:bg-[#5A4534] disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {savingNotes ? 'Saving...' : 'Save notes'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
