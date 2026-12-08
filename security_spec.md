# Bastonyx Messenger Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Zero Plaintext in Cloud**: Firestore `packets` only store AES-256-GCM ciphertext, IV, salt, and ECDSA P-384 signature metadata—never plaintext bodies or unencrypted attachments.
2. **Master Gate Membership**: No user can read, list, create, or delete `packets` or `callSignals` under `/relayRooms/{roomId}` unless `/relayRooms/{roomId}/members/{request.auth.uid}` exists.
3. **Invite-Bound Room Entry**: A non-owner can only create their own membership doc under `/relayRooms/{roomId}/members/{uid}` by referencing an existing, `active` `/roomInvites/{inviteCode}` whose `roomId` matches.
4. **Non-Enumerable Invites**: `/roomInvites` forbids `list` queries so callers cannot enumerate invite tokens.
5. **PII Isolation**: `/profiles/{userId}` contains strictly public cryptographic keys and display names—zero email addresses, phone numbers, or private credentials.
6. **Temporal & Identity Integrity**: All `createdAt`/`updatedAt`/`joinedAt` fields must equal `request.time`; author/owner UIDs must match `request.auth.uid`; immutable fields (`id`, `roomId`, `ownerUid`, `createdAt`) cannot be altered on update.
7. **Terminal State Locking**: Once a `/roomInvites/{inviteCode}` reaches `status == 'revoked'`, no further updates are permitted.

## 2. The "Dirty Dozen" Payloads (Must Return PERMISSION_DENIED)

1. **Unauthenticated Read**: Anonymous client attempts `get` on `/relayRooms/room_1/packets/pkt_1`.
2. **Unverified Email Write**: Signed-in user with `email_verified: false` attempts to create `/profiles/{uid}`.
3. **Identity Spoofing on Packet**: Member A attempts to create a packet with `senderUid: "user_b"`.
4. **Shadow Field Injection**: Owner attempts to create `/relayRooms/room_1` with an extra ghost field `{ isAdmin: true }`.
5. **Non-Member Packet Read**: Authenticated user not in `/relayRooms/room_1/members` attempts `list` on `/relayRooms/room_1/packets`.
6. **Unauthorized Room Join**: Authenticated user tries to create `/relayRooms/room_1/members/{uid}` with a fabricated `inviteCode` that does not exist in `/roomInvites`.
7. **Privilege Escalation on Join**: Invited user tries to join `/relayRooms/room_1/members/{uid}` with `role: "owner"`.
8. **Invite Scraping (`list`)**: Authenticated user attempts `list` on `/roomInvites`.
9. **Terminal State Violation**: Owner tries to re-activate a `revoked` `/roomInvites/{code}` back to `status: "active"`.
10. **Path ID Poisoning**: Attacker attempts `create` with a 200-character document ID containing spaces/slashes.
11. **Timestamp Forgery**: Member sends `createdAt: Timestamp.fromMillis(1000)` instead of `serverTimestamp()`.
12. **Oversized Value Poisoning**: Member sends `ciphertextBase64` exceeding `32768` characters or `title` exceeding `120` characters.
