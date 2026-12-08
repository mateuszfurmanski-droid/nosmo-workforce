-- Apply after the canonical Person Card / Agency tables exist.
-- One-time use is enforced per token and invite. A worker can grant access
-- to several agencies and can accept a fresh invite after revoking a grant.
BEGIN;

CREATE INDEX IF NOT EXISTS nexus_person_onboarding_invite_claimed_person_idx
  ON public.nexus_person_onboarding_invites (claimed_person_id, agency_id, claimed_at DESC)
  WHERE claimed_person_id IS NOT NULL;

DROP INDEX IF EXISTS public.nexus_person_onboarding_invite_claimed_person_uq;

COMMIT;
