# NOSMO Work + Agency — data encryption and privacy requirements

**Status:** Required security work; this document is a specification, not evidence that the requirements are implemented.  
**Products:** NOSMO Work and NOSMO Agency.  
**Applies to:** Current deployments and all future releases. The repository currently records Work V1.0101 and Agency V1.0024 baselines; the iPad screenshot showed WorkSuit Web V1.0218. Reconcile deployed code with the canonical repository before implementation or making security claims.

## Goal

Protect worker personal information, documents, photos, contact details, work history, availability and agency-sharing records. Make the data flow understandable to the worker and ensure that access follows explicit, revocable permission.

The target is encryption in transit and at rest for all sensitive data. Where the product promises that NOSMO cannot read private worker data, use end-to-end encryption (E2EE): NOSMO-operated services must not receive the decryption keys or plaintext for that data. An agency may read only the specific fields the worker has approved for that agency. Do not claim that Agency-shared data is visible only on the worker's phone.

## Observed states that must be reconciled

These are observations from the WorkSuit Web V1.0218 and Agency screens during the 9–10 December 2026 device test, not a full technical audit:

- Work settings describe data as “Local by default” and say cloud backup is saved only when chosen.
- The Work settings screen offers a profile-and-permissions JSON export and explicitly says that JSON is not encrypted.
- Agency says its roster is private to that agency and syncs across signed-in devices.
- Agency says Worker App fields appear only after worker permission.
- The Worker's Share action opened a plain-text email summary, not an authenticated Worker–Agency link or QR pairing flow.
- The current live Web version shown in the screenshots is ahead of the retained Work baseline in this repository.

These observations do not prove which encryption is currently used by the client, transport, database, storage, backup or logs. Audit each layer before describing it to users.

## Data-flow inventory required before implementation

Create and maintain a data-flow inventory covering at least:

1. Worker profile fields, availability, job history, CVs, identity/right-to-work documents, certificates, photos, contacts and imported content.
2. Agency roster entries, notes, messages, requests, matches and the exact Worker fields shared with each agency.
3. Browser storage, IndexedDB/local storage, service-worker caches, device files and offline queues.
4. API requests, authentication/session data, database rows, object storage, backups, analytics, crash reporting and operational logs.
5. Email, QR, links, CSV/XLSX/JSON, VCF, clipboard, print and other export/share routes.
6. Data copied between devices and the behavior when permission is revoked, an account is removed, or a device is lost.

For each flow record the data, source, destination, purpose, retention, encryption boundary, key holder, authorised readers, consent action and deletion behavior. Minimise metadata and never place document contents, tokens, passwords, decryption keys or unnecessary personal data in logs.

## Required security properties

### Encryption and keys

- Require HTTPS for every production API, upload, download and share endpoint; reject insecure transport. Use modern TLS configuration and secure cookies/tokens.
- Encrypt sensitive data at rest in databases, object storage, backups and offline queues. Use authenticated encryption and managed key rotation. Never hard-code cryptographic keys in application code or ship a shared key to every client.
- For fields or documents promised to be unreadable by NOSMO, encrypt on the Worker device before upload and decrypt only on an authorised Worker device or explicitly approved Agency recipient. Services must store ciphertext and must not have a decryption key.
- Design per-user/per-device keys and recipient-specific sharing. A share to one agency must not grant another agency or a different account access. Revocation must stop future access and sync; document the limits for plaintext already viewed, downloaded or copied by an authorised recipient.
- Use platform-protected key storage in native apps where available. For browser/PWA use, explicitly handle key protection and recovery; do not imply browser storage is equivalent to a hardware-backed keystore. A user-controlled recovery secret must never be sent to NOSMO.
- Encrypt backups before upload. Restore must require the user's recovery key/secret; NOSMO must not be able to decrypt an E2EE backup.
- Treat encryption format, algorithms, key derivation parameters, nonce generation, rotation, device enrollment, recovery and migration as versioned security contracts. Use maintained, reviewed cryptographic libraries rather than custom cryptography.

### Worker–Agency permission boundary

- Keep Worker and Agency as separate applications and security principals.
- Make sharing field-scoped, purpose-specific, agency-specific and opt-in. Private documents must never be shared by default.
- Show the Worker exactly which fields/documents will be shared and with which agency before consent. Record consent, time, scope and recipient; allow the Worker to review and revoke it.
- Agency roster data may sync across that agency's authorised devices, but must remain inaccessible to other agencies and unauthorised accounts. Enforce this in server-side authorisation and, for E2EE fields, recipient encryption—not just in the UI.
- A QR or invite token must contain no personal data. Use short-lived, single-use, revocable opaque tokens; require the Worker to review the proposed recipient and approve the exact data scope before anything is shared.
- A plain-text email summary is an export/share action, not an authenticated connection. Label it as such and never describe it as a secure Worker–Agency link.

### Exports and imports

- Replace the current unencrypted profile/permissions JSON export with an encrypted export by default, or clearly separate a user-requested plaintext export behind an explicit warning and confirmation.
- Clearly label exported files as sensitive, include only the selected data, and offer a user-controlled encryption secret. Do not email documents or plaintext profile data automatically.
- Import previews must show what will be saved, where it will be saved, and whether it leaves the device. Require the user's action before import or upload.

## User-facing privacy notices

Place short notices at the point of collection, import, backup, share, QR/invite, sync and export. Keep these statements precise and consistent:

- **Private on this device:** say this only for data that remains on the device and is not uploaded by that feature.
- **Encrypted backup:** state whether encryption happens on the device, who holds the recovery key, and whether NOSMO can decrypt it. Do not call a backup end-to-end encrypted if NOSMO can decrypt it.
- **Share with an agency:** identify the agency and exact fields/documents, explain that the agency can read and may retain or copy what it receives, and provide revoke controls.
- **NOSMO cannot read this:** use only for data whose E2EE design and implementation have been audited and verified. Server-side encryption alone does not support this statement.
- **Plaintext export:** disclose that the exported file is not encrypted and can be read by anyone who obtains it.

Do not use broad promises such as “all data stays on your phone”, “nobody can see your data”, or “everything is encrypted” until every relevant data path and exception has been verified.

## Acceptance criteria

Security work is complete only when all of the following are evidenced for Work and Agency:

- A reviewed data-flow inventory exists and matches the deployed source.
- Sensitive data is encrypted in transit and at rest, including backups and offline caches; E2EE claims are verified with key-flow review.
- A storage inspection finds no sensitive plaintext in browser/device storage where ciphertext is required.
- Network inspection confirms only the approved minimum fields leave the device, and E2EE payloads contain ciphertext.
- API tests reject cross-account and cross-agency reads/writes; Agency access is scoped to the intended roster and consent.
- Worker consent is required before Agency data becomes visible; revocation blocks subsequent reads and sync.
- Logs, telemetry, URLs, QR payloads, emails and error messages contain no secrets or unnecessary personal data.
- Export/import tests cover encrypted export, the explicit plaintext-export warning, data minimisation and restore.
- Lost-device/session revocation and key rotation/recovery behavior are documented and tested.
- Privacy labels match actual behavior on iPad Safari/PWA, Android/PWA and the installed Android app.
- An independent security review is completed before publishing claims that NOSMO cannot access user data.

## Immediate blockers from the device test

1. The Worker–Agency QR/consent connection is not visible in the iPad Web V1.0218 screens reviewed; the Share action produced plain text, while Agency displayed an Imported roster entry rather than a Worker-shared profile.
2. Work profile/permissions JSON is labelled unencrypted.
3. The deployed Web version and canonical repository baselines are not aligned.

Do not solve these blockers by adding stronger privacy wording alone. Verify the code and data paths, implement the security behavior, then update the UI wording.


## Initial source review (partial; main branch)

This is a limited code-path review, not a complete security audit. It was checked against repository `main` at commit `92532e70867d36ce33d4d2e832255c77da044d1f` on 10 December 2026:

- In `apps/work/app/worker-server.ts`, the Work server serializes worker/person and work-profile data with `JSON.stringify` and writes it to Postgres `jsonb` columns (`nexus_pm_people.record_json` and `nexus_person_work_profiles.record_json`). The reviewed paths therefore expose plaintext to the application/server and database query layer; database-provider disk encryption, if enabled, would not be E2EE. We have not verified the provider's encryption-at-rest or transport configuration.
- In Agency runtime onboarding, `apps/agency/runtime/api/person-card/onboarding/[...path].js` writes person/work-profile JSON into the same JSONB tables. The availability endpoint reads and updates `record_json` in `apps/agency/runtime/api/person-card/onboarding/availability.js`. This is further evidence that this path is server-readable; it is not proof about every Agency route or the deployed build.
- The Work server uses a SHA-256 digest for an identity lookup. Hashing an identifier is not encryption of the profile or document data and does not make those JSON records unreadable to the server.
- A repository-wide code search for `crypto.subtle encrypt` returned no matches. This search alone cannot rule out other libraries, native code, generated assets or deployment-side encryption, so inspect dependencies and all storage paths before concluding there is no encryption anywhere.

**Current conclusion:** The reviewed Worker–Agency profile/availability persistence path is not end-to-end encrypted in the checked source. Do not tell users that NOSMO cannot read these fields or that they exist only on the phone. First reconcile this source with the live V1.0218 screens, inventory every data path, verify platform TLS and provider at-rest encryption, then design and implement field/document encryption and recipient key sharing. This document records a security gap and target requirements; it does not itself encrypt data.
