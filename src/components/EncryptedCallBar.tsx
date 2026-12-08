import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EyeOff,
  Eye,
  KeyRound,
  Mic,
  MicOff,
  PhoneOff,
  ShieldCheck,
  Video,
  VideoOff,
} from 'lucide-react';

interface EncryptedCallBarProps {
  threadTitle: string;
  mode: 'voice' | 'video';
  safetyNumber: string;
  onEndCall: () => void;
}

const KEY_ROTATION_SECONDS = 15;

export default function EncryptedCallBar({
  threadTitle,
  mode,
  safetyNumber,
  onEndCall,
}: EncryptedCallBarProps) {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [rotationCountdown, setRotationCountdown] = useState(KEY_ROTATION_SECONDS);
  const [keyEpoch, setKeyEpoch] = useState(1);
  const [muted, setMuted] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(mode === 'video');
  const [privacyCurtain, setPrivacyCurtain] = useState(false);
  const [levels, setLevels] = useState<number[]>(() => Array.from({ length: 18 }, () => 18));
  const [micNote, setMicNote] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const sasCode = useMemo(() => {
    const clean = safetyNumber.replace(/[^0-9A-F]/gi, '').toUpperCase();
    const a = clean.slice(0, 4) || '7F4A';
    const b = clean.slice(4, 8) || '92C1';
    const c = (keyEpoch * 137 + 0x1a2b).toString(16).toUpperCase().slice(-4);
    return `${a}-${b}-${c}`;
  }, [safetyNumber, keyEpoch]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
      setRotationCountdown((prev) => {
        if (prev <= 1) {
          setKeyEpoch((epoch) => epoch + 1);
          return KEY_ROTATION_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    let fallbackInterval: number | null = null;

    const startFallbackWave = () => {
      fallbackInterval = window.setInterval(() => {
        if (!active) return;
        setLevels((prev) =>
          prev.map((_, idx) => {
            if (muted) return 10;
            const wave = Math.sin(Date.now() / 180 + idx * 0.65) * 0.5 + 0.5;
            const jitter = ((idx * 17 + Math.floor(Date.now() / 120)) % 11) / 11;
            return Math.round(14 + (wave * 0.6 + jitter * 0.4) * 76);
          })
        );
      }, 110);
    };

    const initMic = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicNote('Simulated local audio monitor (microphone unavailable)');
        startFallbackWave();
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const bins = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          if (!active) return;
          analyser.getByteFrequencyData(bins);
          setLevels(
            Array.from({ length: 18 }, (_, i) => {
              if (muted) return 10;
              const raw = bins[i % bins.length] ?? 0;
              return Math.max(12, Math.min(96, Math.round((raw / 255) * 96)));
            })
          );
          rafRef.current = window.requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setMicNote('Microphone permission declined · local waveform preview active');
        startFallbackWave();
      }
    };

    void initMic();

    return () => {
      active = false;
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (fallbackInterval !== null) window.clearInterval(fallbackInterval);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      void audioCtxRef.current?.close();
      audioCtxRef.current = null;
    };
  }, [muted]);

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div className="border-b border-app-border bg-app-surface px-5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-app-accent-border bg-app-accent-soft text-app-accent">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-app-ink">
              <span className="truncate">
                {mode === 'video' ? 'Encrypted Video Call' : 'Encrypted Voice Call'} · {threadTitle}
              </span>
              <span className="font-mono text-xs font-normal text-app-accent tabular-nums">
                {mins}:{secs}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-app-muted">
              <span className="font-mono tabular-nums">SAS {sasCode}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <KeyRound className="h-3 w-3 text-app-accent" />
                Epoch {keyEpoch} (rotates in {rotationCountdown}s)
              </span>
              {micNote && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{micNote}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Live Audio Waveform */}
        <div
          className="hidden h-9 items-end gap-1 px-2 sm:flex"
          aria-label="Encrypted audio waveform"
        >
          {levels.map((pct, i) => (
            <span
              key={i}
              className="w-1 rounded-full bg-app-accent transition-all duration-100"
              style={{ height: `${Math.max(12, pct)}%`, opacity: muted ? 0.3 : 0.85 }}
            />
          ))}
        </div>

        {/* Call Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              muted
                ? 'border-red-500/40 bg-red-500/10 text-red-400'
                : 'border-app-border bg-app-subtle text-app-ink hover:border-app-accent-border'
            }`}
            aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            {muted ? 'Muted' : 'Mute'}
          </button>

          {mode === 'video' && (
            <button
              type="button"
              onClick={() => setVideoEnabled((v) => !v)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                !videoEnabled
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                  : 'border-app-border bg-app-subtle text-app-ink hover:border-app-accent-border'
              }`}
            >
              {videoEnabled ? <Video className="h-3.5 w-3.5" /> : <VideoOff className="h-3.5 w-3.5" />}
              {videoEnabled ? 'Camera On' : 'Camera Off'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setPrivacyCurtain((c) => !c)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              privacyCurtain
                ? 'border-app-accent-border bg-app-accent-soft text-app-accent'
                : 'border-app-border bg-app-subtle text-app-ink hover:border-app-accent-border'
            }`}
          >
            {privacyCurtain ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            {privacyCurtain ? 'Lift Curtain' : 'Curtain'}
          </button>

          <button
            type="button"
            onClick={onEndCall}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-xs font-medium text-white transition-colors hover:bg-red-500 whitespace-nowrap shrink-0"
          >
            <PhoneOff className="h-3.5 w-3.5" />
            End Call
          </button>
        </div>
      </div>

      {privacyCurtain && (
        <div className="mt-3 flex items-center justify-between rounded-lg border border-app-border bg-app-bg px-4 py-3 text-xs text-app-muted">
          <span>
            Privacy curtain active · video frame masked while CNSA P-384 audio stream stays encrypted.
          </span>
          <button
            type="button"
            onClick={() => setPrivacyCurtain(false)}
            className="font-medium text-app-accent hover:underline whitespace-nowrap shrink-0"
          >
            Reveal
          </button>
        </div>
      )}
    </div>
  );
}
