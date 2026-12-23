import { useEffect, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  ShieldCheck,
  Video,
  VideoOff,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { publishCallSignal, subscribeRoomCallSignals } from '../lib/relaySync';
import { buildWebRtcIceConfig, deriveCallSasCode } from '../lib/webrtcConfig';

interface EncryptedCallBarProps {
  threadId: string;
  threadTitle: string;
  isCloudRoom?: boolean;
  callerName: string;
  mode: 'voice' | 'video';
  safetyNumber: string;
  onEndCall: () => void;
}

const ICE_BUNDLE = buildWebRtcIceConfig();

export default function EncryptedCallBar({
  threadId,
  threadTitle,
  isCloudRoom,
  callerName,
  mode,
  safetyNumber,
  onEndCall,
}: EncryptedCallBarProps) {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [muted, setMuted] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(mode === 'video');
  const [privacyCurtain, setPrivacyCurtain] = useState(false);
  const [levels, setLevels] = useState<number[]>(() => Array.from({ length: 16 }, () => 18));
  const [mediaStatus, setMediaStatus] = useState<string>('Initializing encrypted media...');
  const [rtcState, setRtcState] = useState<string>(
    isCloudRoom ? 'WebRTC signaling ready' : 'Local isolated loop'
  );
  const [hasRemoteStream, setHasRemoteStream] = useState(false);
  const [localSdp, setLocalSdp] = useState<string | null>(null);
  const [remoteSdp, setRemoteSdp] = useState<string | null>(null);
  const [sasInfo, setSasInfo] = useState<{ sas: string; verifiedByDtls: boolean }>({
    sas: '----',
    verifiedByDtls: false,
  });

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const callIdRef = useRef<string>(`call_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    void deriveCallSasCode({
      localSdp,
      remoteSdp,
      fallbackSafetyNumber: safetyNumber,
    }).then((res) => {
      if (active) setSasInfo(res);
    });
    return () => {
      active = false;
    };
  }, [localSdp, remoteSdp, safetyNumber]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Toggle audio/video tracks when user clicks Mute or Camera
  useEffect(() => {
    const stream = streamRef.current;
    if (!stream) return;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
    stream.getVideoTracks().forEach((track) => {
      track.enabled = videoEnabled && !privacyCurtain;
    });
  }, [muted, videoEnabled, privacyCurtain]);

  // Capture local mic + optional camera and wire WebRTC signaling for cloud rooms
  useEffect(() => {
    let active = true;
    let fallbackInterval: number | null = null;
    let unsubSignals: (() => void) | null = null;
    const mountedAt = Date.now();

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

    const setupCall = async () => {
      let localStream: MediaStream | null = null;

      if (navigator.mediaDevices?.getUserMedia) {
        try {
          localStream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: mode === 'video',
          });
        } catch {
          if (mode === 'video') {
            try {
              localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
              setMediaStatus('Camera unavailable · encrypted audio active');
            } catch {
              setMediaStatus('Microphone/camera declined · local waveform monitor');
            }
          } else {
            setMediaStatus('Microphone declined · local waveform monitor');
          }
        }
      } else {
        setMediaStatus('Media devices unavailable in this browser context');
      }

      if (!active) {
        localStream?.getTracks().forEach((t) => t.stop());
        return;
      }

      if (localStream) {
        streamRef.current = localStream;
        setMediaStatus(
          localStream.getVideoTracks().length > 0
            ? 'Live camera & encrypted audio active'
            : 'Encrypted microphone active'
        );

        if (localVideoRef.current && localStream.getVideoTracks().length > 0) {
          localVideoRef.current.srcObject = localStream;
        }

        try {
          const ctx = new AudioContext();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(localStream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          source.connect(analyser);
          const bins = new Uint8Array(analyser.frequencyBinCount);

          const tick = () => {
            if (!active) return;
            analyser.getByteFrequencyData(bins);
            setLevels(
              Array.from({ length: 16 }, (_, i) => {
                const raw = bins[i % bins.length] ?? 0;
                return Math.max(12, Math.min(96, Math.round((raw / 255) * 96)));
              })
            );
            rafRef.current = window.requestAnimationFrame(tick);
          };
          tick();
        } catch {
          startFallbackWave();
        }
      } else {
        startFallbackWave();
      }

      // Wire real WebRTC signaling over Firestore if inside a Cloud Relay Room
      if (isCloudRoom && auth.currentUser && typeof RTCPeerConnection !== 'undefined') {
        const pc = new RTCPeerConnection(ICE_BUNDLE.config);
        pcRef.current = pc;

        if (localStream) {
          localStream.getTracks().forEach((track) => pc.addTrack(track, localStream!));
        }

        pc.ontrack = (ev) => {
          if (remoteVideoRef.current && ev.streams[0]) {
            remoteVideoRef.current.srcObject = ev.streams[0];
            setHasRemoteStream(true);
            setRtcState('DTLS-SRTP peer connected');
          }
        };

        pc.onicecandidate = (ev) => {
          if (ev.candidate) {
            void publishCallSignal({
              roomId: threadId,
              callId: callIdRef.current,
              senderName: callerName,
              signalType: 'ice',
              mode,
              payload: JSON.stringify(ev.candidate.toJSON()),
            }).catch(() => {});
          }
        };

        pc.onconnectionstatechange = () => {
          if (!active) return;
          setRtcState(`WebRTC: ${pc.connectionState}`);
        };

        const myUid = auth.currentUser.uid;
        unsubSignals = subscribeRoomCallSignals(threadId, async (sig) => {
          if (!active || sig.senderUid === myUid || sig.createdAtMs < mountedAt - 10_000) return;
          try {
            if (sig.signalType === 'offer' && pc.signalingState === 'stable') {
              callIdRef.current = sig.callId;
              const desc = JSON.parse(sig.payload) as RTCSessionDescriptionInit;
              await pc.setRemoteDescription(desc);
              if (active) setRemoteSdp(desc.sdp ?? null);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (active) setLocalSdp(answer.sdp ?? null);
              await publishCallSignal({
                roomId: threadId,
                callId: sig.callId,
                senderName: callerName,
                signalType: 'answer',
                mode,
                payload: JSON.stringify(answer),
              });
              setRtcState(`Answered ${sig.senderName}`);
            } else if (sig.signalType === 'answer' && pc.signalingState === 'have-local-offer') {
              const desc = JSON.parse(sig.payload) as RTCSessionDescriptionInit;
              await pc.setRemoteDescription(desc);
              if (active) setRemoteSdp(desc.sdp ?? null);
              setRtcState(`Connected with ${sig.senderName}`);
            } else if (sig.signalType === 'ice') {
              const candidate = JSON.parse(sig.payload) as RTCIceCandidateInit;
              await pc.addIceCandidate(candidate);
            } else if (sig.signalType === 'hangup') {
              setRtcState(`${sig.senderName} left the call`);
              setHasRemoteStream(false);
            }
          } catch {
            // Ignore stale signaling packets
          }
        });

        try {
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: mode === 'video',
          });
          await pc.setLocalDescription(offer);
          if (active) setLocalSdp(offer.sdp ?? null);
          await publishCallSignal({
            roomId: threadId,
            callId: callIdRef.current,
            senderName: callerName,
            signalType: 'offer',
            mode,
            payload: JSON.stringify(offer),
          });
          setRtcState('WebRTC SDP offer broadcast · awaiting peer');
        } catch {
          setRtcState('Local encrypted loop');
        }
      }
    };

    void setupCall();

    return () => {
      active = false;
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (fallbackInterval !== null) window.clearInterval(fallbackInterval);
      unsubSignals?.();
      if (isCloudRoom && auth.currentUser) {
        void publishCallSignal({
          roomId: threadId,
          callId: callIdRef.current,
          senderName: callerName,
          signalType: 'hangup',
          mode,
          payload: 'ended',
        }).catch(() => {});
      }
      pcRef.current?.close();
      pcRef.current = null;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      void audioCtxRef.current?.close();
      audioCtxRef.current = null;
    };
  }, [threadId, isCloudRoom, callerName, mode]);

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div className="border-b border-app-border bg-app-surface px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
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
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-app-muted">
              <span className="font-mono tabular-nums">SAS {sasInfo.sas}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <KeyRound className="h-3 w-3 text-app-accent" />
                {sasInfo.verifiedByDtls ? 'DTLS-SRTP Fingerprint' : 'DTLS-SRTP Ready'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Radio className="h-3 w-3 text-app-accent" />
                {rtcState}
              </span>
              {isCloudRoom && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{ICE_BUNDLE.summary}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Live Audio Waveform */}
        <div
          className="hidden h-9 items-end gap-1 px-2 lg:flex"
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
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              muted
                ? 'border-red-500/40 bg-red-500/10 text-red-400'
                : 'border-app-border bg-app-subtle text-app-ink hover:border-app-accent-border'
            }`}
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

      {/* Live Video Preview / Remote WebRTC Stage */}
      {mode === 'video' && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="relative aspect-video overflow-hidden rounded-lg border border-app-border bg-app-bg">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className={`h-full w-full object-cover ${
                privacyCurtain || !videoEnabled ? 'opacity-0' : 'opacity-100'
              }`}
            />
            {(privacyCurtain || !videoEnabled) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-app-bg p-4 text-center text-xs text-app-muted">
                <EyeOff className="h-5 w-5 text-app-accent" />
                <span className="mt-2 font-medium text-app-ink">
                  {privacyCurtain ? 'Privacy Curtain Active' : 'Local Camera Paused'}
                </span>
                <span className="mt-0.5">{mediaStatus}</span>
              </div>
            )}
            <div className="absolute bottom-2 left-2 rounded bg-black/70 px-2 py-0.5 text-[11px] text-white">
              You ({callerName})
            </div>
          </div>

          <div className="relative aspect-video overflow-hidden rounded-lg border border-app-border bg-app-bg">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className={`h-full w-full object-cover ${hasRemoteStream ? 'opacity-100' : 'opacity-0'}`}
            />
            {!hasRemoteStream && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-xs text-app-muted">
                <ShieldCheck className="h-5 w-5 text-app-accent" />
                <span className="mt-2 font-medium text-app-ink">Remote Peer Stream</span>
                <span className="mt-0.5">{rtcState}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
