# Bastonyx Messenger — Google Play Console Submission Dossier

Copy-paste metadata and compliance answers prepared for Google Play Console (`com.bastonyx.messenger`).

---

## 1. Store Listing Copy

- **App Name (max 30 chars):** `Bastonyx Messenger` (18 chars)
- **Short Description (max 80 chars):** `Zero-knowledge E2EE messenger with burn timers, voice notes & .bstx backups.` (76 chars)
- **Category:** `Communication`
- **Tags:** `Messaging`, `Encrypted`, `Privacy`, `Voice & Video`
- **Target Audience:** `18 and over` (or `13+` — not designed for children)

### Full Description (max 4,000 chars)
```text
Bastonyx Messenger is a private, memory-only encrypted messaging workspace built for users who want strict control over their conversations, keys, and backups.

ZERO-KNOWLEDGE END-TO-END ENCRYPTION
• Per-member ECDH P-384 key wrapping, HKDF-SHA384 key derivation, ECDSA P-384 ciphertext signing, and AES-256-GCM (128-bit authentication tag) using standard Web Crypto API primitives.
• Inspect every message's live cryptographic audit metadata (ciphertext hex, IV, 128-bit salt AAD, ECDSA signature, and key epoch).
• Local chats, decryption keys, and file attachments remain strictly in volatile memory (RAM) and vanish on reload or with one-tap Wipe RAM.

DISAPPEARING BURN TIMERS & MULTI-DEVICE CLOUD RELAY
• Set automatic disappearing burn timers from 1 minute to 1 hour, or burn any individual message immediately.
• Create optional multi-device Cloud Relay rooms and invite peers via zero-knowledge BSTX invite tokens where the decryption secret stays client-side.
• Rotate room keys on demand to upgrade the thread's cryptographic epoch.

VOICE NOTES & ENCRYPTED WEBRTC CALLS
• Record encrypted in-memory voice notes directly in any conversation.
• Launch voice or video calls with live camera preview, instant privacy curtain masking, SAS safety verification codes, and periodic key rotation.

PORTABLE .BSTX BACKUPS & GOOGLE DRIVE SYNC
• Seal conversations, attachments, and custom themes into encrypted .bstx archives protected by 600,000-iteration PBKDF2-SHA256 + AES-256-GCM.
• Verify backup passwords with non-destructive Dry-Run Inspection before restoring.
• Optionally sync encrypted .bstx archives to your own Google Drive using least-privilege drive.file access—OAuth tokens stay strictly in RAM.

LOCK SCREEN & PRIVACY SHIELD
• Protect your workspace with a local passphrase, 6-digit TOTP 2FA, and 8 single-use recovery codes.
• Automatic tab-switch privacy blur and global in-memory search across decrypted threads.
```

---

## 2. Google Play Console Data Safety Form Mapping

| Play Console Question | Answer |
| :--- | :--- |
| Does your app collect or share any required user data types? | **Yes** (only if user opts into optional Google Sign-In for Cloud Relay / Drive Backups) |
| Is all user data collected encrypted in transit? | **Yes** (HTTPS + WebRTC DTLS-SRTP + client-side AES-256-GCM) |
| Do you provide a way for users to request that their data is deleted? | **Yes** — In-app (`Privacy Shield -> Account & Data -> Delete Cloud Account`) and web URL (`https://<your-domain>/delete-account.html`) |
| **Personal info -> Name, Email address, User IDs** | Collected (Optional, Account management / App functionality). Not shared with third parties. |
| **Messages -> Other in-app messages** | Collected as client-side AES-256-GCM ciphertexts only (Optional, App functionality, ephemeral burn/TTL). Not shared with third parties. |
| **Audio / Photos & Videos** | Ephemeral only (runtime mic/camera permission for user-initiated voice notes & calls). Not collected on servers or shared. |
| **Files and docs** | User-initiated encrypted `.bstx` backup files stored in the user's own Google Drive (`drive.file` scope). |
| **Advertising / Analytics / Tracking** | **None.** Zero ads, zero third-party ad SDKs, zero cross-app tracking. |

---

## 3. App Access Instructions (For Google Play Reviewers)

Paste this into **Play Console -> Policy -> App content -> App access**:
> Core local encrypted messaging, contacts, voice notes, themes, and local `.bstx` encrypted backup export/restore work immediately without login.
> Optional multi-device Cloud Relay rooms and Google Drive `.bstx` backup sync use standard **Sign in with Google** (accessible under **Backups -> Sign in with Google**). To test permanent account & cloud data deletion, sign in with any Google test account, open **Privacy Shield** (bottom-left sidebar / mobile menu) -> **Account & Data** -> type `DELETE` and tap **Delete Cloud Account**.

---

## 4. Required Play Store Graphics Checklist (Upload in Play Console)

- [x] **App Icon (512 × 512 px, 32-bit PNG, < 1 MB)**: `public/pwa-512x512.png` (included in release package)
- [x] **Maskable Adaptive Icon (512 × 512 px)**: `public/pwa-maskable-512x512.png` (included in release package)
- [ ] **Feature Graphic (1024 × 500 px, PNG/JPEG)**: Create/export banner in Play Console branding dimensions
- [ ] **Phone Screenshots (minimum 2, 16:9 or 9:16, >= 320px, <= 3840px)**: Capture from your live production HTTPS URL on a phone viewport (recommended: Encrypted Chats, Cryptographic Audit Drawer, Backups & Google Drive Sync, Lock Screen)
- [ ] **7-inch & 10-inch Tablet Screenshots (recommended)**
