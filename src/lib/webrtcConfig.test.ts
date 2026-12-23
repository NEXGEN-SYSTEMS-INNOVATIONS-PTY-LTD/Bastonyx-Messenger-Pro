import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWebRtcIceConfig,
  deriveCallSasCode,
  extractSdpFingerprints,
} from './webrtcConfig';

test('buildWebRtcIceConfig returns STUN-only P2P config without TURN servers', () => {
  const bundle = buildWebRtcIceConfig();

  assert.equal(bundle.summary, 'Direct P2P (STUN)');
  assert.equal(bundle.config.iceCandidatePoolSize, 4);
  assert.ok(Array.isArray(bundle.config.iceServers));
  assert.equal(bundle.config.iceServers.length, 1);

  const urls = bundle.config.iceServers[0].urls;
  assert.ok(Array.isArray(urls));
  assert.deepEqual(urls, [
    'stun:stun.l.google.com:19302',
    'stun:stun1.l.google.com:19302',
  ]);
  for (const url of urls) {
    assert.ok(!/^turns?:/i.test(url), `Unexpected TURN URL: ${url}`);
  }
});

test('extractSdpFingerprints normalizes and deduplicates DTLS SDP fingerprints', () => {
  const sampleSdp = [
    'v=0',
    'o=- 4611731400430051336 2 IN IP4 127.0.0.1',
    'a=fingerprint:sha-256 aa:bb:cc:dd:ee:ff:00:11',
    'a=fingerprint:SHA-256 AA:BB:CC:DD:EE:FF:00:11',
  ].join('\r\n');

  const extracted = extractSdpFingerprints(sampleSdp);
  assert.deepEqual(extracted, ['SHA-256 AA:BB:CC:DD:EE:FF:00:11']);
});

test('deriveCallSasCode produces symmetrical DTLS SAS for both call peers and falls back pre-answer', async () => {
  const aliceSdp = 'v=0\r\na=fingerprint:sha-256 11:22:33:44:55:66:77:88:99:aa:bb:cc\r\n';
  const bobSdp = 'v=0\r\na=fingerprint:sha-256 ff:ee:dd:cc:bb:aa:99:88:77:66:55:44\r\n';

  const aliceView = await deriveCallSasCode({
    localSdp: aliceSdp,
    remoteSdp: bobSdp,
    fallbackSafetyNumber: 'ABCD-1234-EF56',
  });
  const bobView = await deriveCallSasCode({
    localSdp: bobSdp,
    remoteSdp: aliceSdp,
    fallbackSafetyNumber: 'ABCD-1234-EF56',
  });

  assert.equal(aliceView.verifiedByDtls, true);
  assert.equal(bobView.verifiedByDtls, true);
  assert.equal(aliceView.sas, bobView.sas);
  assert.match(aliceView.sas, /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert.notEqual(aliceView.sas, 'ABCD-1234-EF56');

  const preAnswer = await deriveCallSasCode({
    localSdp: aliceSdp,
    remoteSdp: null,
    fallbackSafetyNumber: 'abcd-1234-ef56',
  });
  assert.equal(preAnswer.verifiedByDtls, false);
  assert.equal(preAnswer.sas, 'ABCD-1234-EF56');
});
