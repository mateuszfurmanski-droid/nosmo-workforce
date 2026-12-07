# Worker site evidence and safety — release gate

Scope: CompanyCam-style evidence and SiteDocs-style field records in existing Worker; Construction AI-style project administration belongs in Nexus Core. Keep Agency independently deployable.

## Implemented on this branch (not a release claim)
- Local photo records with site/object labels, notes, categories, timestamp, optional user-requested GPS at tagging, original download, JSON register and ZIP evidence pack.
- Local drafts for inspection/snag, near miss/incident, Toolbox Talk and RAMS review; JSON export. No approval, signatures, official reporting or compliance claim.
- Browser regression scenarios for imported photo and safety draft after reload.

## Mandatory before release
- Green CI for exact release commit; manually test real Android camera, gallery, permission denial, back navigation, Fold open/closed, offline save/reopen, quota errors, GPS removal/denial, ZIP integrity, and private data separation. Test WebView persistence across app restart and upgrades; never imply local data is backed up.
- Confirm privacy/export handling, authenticated user isolation and retention; do not collect GPS silently.
- Actual Nexus link: agree stable project/object IDs and versioned payloads, authenticate and scope access by company/project, explicit worker sharing, server-side validation, idempotent upload and retry, permission revocation and audit. Do not treat free-text labels as IDs or demo connector as production.
- Safety: approved and versioned RAMS, named competent reviewer, signatures and audit trail, corrective action ownership and closure, certificate verification and expiry, emergency/reporting policy. Drafts must remain visibly drafts. Never infer compliance from a local record.
- Later: image annotations, before/after pairs, PDF reports, voice capture/AI with review, multi-device sync, site diary. Test on real jobs before marketing claims.

No paid API, migration, production deployment or automatic external sharing in this branch.
