export interface WebRtcIceBundle {
  config: RTCConfiguration;
  summary: string;
}

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

/**
 * Builds the WebRTC RTCPeerConnection ICE configuration using direct STUN discovery.
 */
export function buildWebRtcIceConfig(): WebRtcIceBundle {
  return {
    config: {
      iceServers: DEFAULT_STUN_SERVERS,
      iceCandidatePoolSize: 4,
    },
    summary: 'Direct P2P (STUN)',
  };
}

/** Extracts normalized DTLS certificate fingerprint lines (`a=fingerprint:...`) from an SDP blob. */
export function extractSdpFingerprints(sdp: string | null | undefined): string[] {
  if (!sdp) return [];
  const matches = new Set<string>();
  for (const rawLine of sdp.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.toLowerCase().startsWith('a=fingerprint:')) {
      matches.add(line.slice('a=fingerprint:'.length).trim().toUpperCase());
    }
  }
  return Array.from(matches).sort();
}

/**
 * Derives a deterministic, symmetrical 12-hex Short Authentication String (SAS) (`XXXX-XXXX-XXXX`)
 * from sorted local and remote DTLS-SRTP SDP certificate fingerprints using SHA-256,
 * or falls back to the thread's static P-384 safety number until peer SDP arrives.
 */
export async function deriveCallSasCode(params: {
  localSdp?: string | null;
  remoteSdp?: string | null;
  fallbackSafetyNumber: string;
}): Promise<{ sas: string; verifiedByDtls: boolean }> {
  const localFps = extractSdpFingerprints(params.localSdp);
  const remoteFps = extractSdpFingerprints(params.remoteSdp);

  if (localFps.length > 0 && remoteFps.length > 0) {
    const combined = [...localFps, ...remoteFps].sort().join('|');
    const bytes = new TextEncoder().encode(`bastonyx-dtls-sas-v1|${combined}`);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', copy.buffer));
    const hex = Array.from(digest.slice(0, 6))
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join('');
    return {
      sas: `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`,
      verifiedByDtls: true,
    };
  }

  const clean = params.fallbackSafetyNumber.replace(/[^0-9A-F]/gi, '').toUpperCase().padEnd(12, '0');
  return {
    sas: `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}`,
    verifiedByDtls: false,
  };
}

