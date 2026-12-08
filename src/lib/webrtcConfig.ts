export interface WebRtcIceBundle {
  config: RTCConfiguration;
  hasTurnRelay: boolean;
  summary: string;
}

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

/**
 * Builds the WebRTC RTCPeerConnection ICE configuration.
 * Reads optional comma-separated TURN URLs + credentials from Vite environment variables
 * so production mobile deployments work reliably behind carrier CGNAT / symmetric NATs.
 */
export function buildWebRtcIceConfig(): WebRtcIceBundle {
  const rawTurnUrls = (import.meta.env.VITE_TURN_URLS as string | undefined)?.trim() ?? '';
  const turnUsername = (import.meta.env.VITE_TURN_USERNAME as string | undefined)?.trim() ?? '';
  const turnCredential =
    (import.meta.env.VITE_TURN_CREDENTIAL as string | undefined)?.trim() ?? '';

  const iceServers: RTCIceServer[] = [...DEFAULT_STUN_SERVERS];
  let hasTurnRelay = false;

  if (rawTurnUrls.length > 0) {
    const parsedUrls = rawTurnUrls
      .split(',')
      .map((u) => u.trim())
      .filter((u) => /^turns?:/i.test(u));

    if (parsedUrls.length > 0) {
      const turnEntry: RTCIceServer = { urls: parsedUrls };
      if (turnUsername) turnEntry.username = turnUsername;
      if (turnCredential) turnEntry.credential = turnCredential;
      iceServers.push(turnEntry);
      hasTurnRelay = true;
    }
  }

  return {
    config: {
      iceServers,
      iceCandidatePoolSize: 4,
    },
    hasTurnRelay,
    summary: hasTurnRelay ? 'STUN + TURN 4G/5G Relay' : 'STUN-Only (Configure TURN for CGNAT)',
  };
}
