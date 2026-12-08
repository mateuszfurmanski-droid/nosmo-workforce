-- Synthetic data only. Run on a disposable database after the two schema and
-- migration files referenced by the handoff workflow.
INSERT INTO users (id) VALUES ('qa-recruiter-a'), ('qa-recruiter-b');
INSERT INTO nexus_pm_people (person_id) VALUES ('qa-worker-a'), ('qa-worker-b');
INSERT INTO nexus_person_agencies (agency_id, name, created_by_user_id)
VALUES ('qa-agency-a', 'Synthetic Leeds Joinery', 'qa-recruiter-a'),
       ('qa-agency-b', 'Synthetic Bradford Fitout', 'qa-recruiter-b');

INSERT INTO nexus_person_onboarding_invites
  (invite_id, token_digest, agency, agency_id, status, expires_at, claimed_person_id, claimed_at)
VALUES ('qa-claim-1', 'qa-digest-1', 'Synthetic Leeds Joinery', 'qa-agency-a', 'CLAIMED', now() + interval '1 day', 'qa-worker-a', now()),
       ('qa-claim-2', 'qa-digest-2', 'Synthetic Bradford Fitout', 'qa-agency-b', 'CLAIMED', now() + interval '1 day', 'qa-worker-a', now()),
       ('qa-claim-3', 'qa-digest-3', 'Synthetic Leeds Joinery', 'qa-agency-a', 'CLAIMED', now() + interval '1 day', 'qa-worker-b', now());

INSERT INTO nexus_person_agency_access_grants
  (agency_id, person_id, source_invite_id, scope, status, consent_source, record_json)
VALUES ('qa-agency-a', 'qa-worker-a', 'qa-claim-1', 'RECRUITER_SAFE', 'ACTIVE', 'WORKER_INVITE_ACCEPTED', '{}'),
       ('qa-agency-b', 'qa-worker-a', 'qa-claim-2', 'RECRUITER_SAFE', 'ACTIVE', 'WORKER_INVITE_ACCEPTED', '{}'),
       ('qa-agency-a', 'qa-worker-b', 'qa-claim-3', 'RECRUITER_SAFE', 'ACTIVE', 'WORKER_INVITE_ACCEPTED', '{}');

UPDATE nexus_person_agency_access_grants
SET status = 'REVOKED', revoked_at = now(), updated_at = now()
WHERE person_id = 'qa-worker-a' AND agency_id = 'qa-agency-a'
  AND scope = 'RECRUITER_SAFE' AND status = 'ACTIVE';

DO $$
BEGIN
  IF (SELECT count(*) FROM nexus_person_agency_access_grants
      WHERE status = 'ACTIVE' AND scope = 'RECRUITER_SAFE'
        AND ((agency_id = 'qa-agency-a' AND person_id = 'qa-worker-b')
          OR (agency_id = 'qa-agency-b' AND person_id = 'qa-worker-a'))) <> 2
     OR NOT EXISTS (SELECT 1 FROM nexus_person_agency_access_grants
                    WHERE agency_id = 'qa-agency-a' AND person_id = 'qa-worker-a'
                      AND status = 'REVOKED' AND revoked_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Revoking one consent changed a different consent or failed';
  END IF;

  BEGIN
    INSERT INTO nexus_person_onboarding_invites (invite_id, token_digest, agency, expires_at)
    VALUES ('qa-duplicate', 'qa-digest-1', 'Synthetic Leeds Joinery', now() + interval '1 day');
    RAISE EXCEPTION 'Duplicate invite token was accepted';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
END $$;

INSERT INTO nexus_person_onboarding_invites
  (invite_id, token_digest, agency, agency_id, status, expires_at, claimed_person_id, claimed_at)
VALUES ('qa-claim-4', 'qa-digest-4', 'Synthetic Leeds Joinery', 'qa-agency-a', 'CLAIMED',
        now() + interval '1 day', 'qa-worker-a', now());

DO $$
BEGIN
  IF (SELECT count(*) FROM nexus_person_onboarding_invites WHERE claimed_person_id = 'qa-worker-a') <> 3 THEN
    RAISE EXCEPTION 'A worker could not keep invite history after reconnecting';
  END IF;
END $$;
