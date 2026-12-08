// SQL fragments use aliases from the calling SQL, never request values.
export function activeRecruiterGrant(agency, person) {
  return `exists (
    select 1 from nexus_person_agency_access_grants grant_row
    where grant_row.agency_id = ${agency} and grant_row.person_id = ${person}
      and grant_row.scope = 'RECRUITER_SAFE' and grant_row.status = 'ACTIVE'
  )`;
}

// Applications based on the agency's own roster have no Worker person ID.
export const visibleApplication = `(a.person_id is null or ${activeRecruiterGrant("a.agency_id", "a.person_id")})`;

export const visiblePlacement = `exists (
  select 1 from nexus_person_agency_applications a
  where a.agency_id = p.agency_id and a.application_id = p.application_id and ${visibleApplication}
)`;

export const visiblePipelineEvent = `(
  e.application_id is null or exists (
    select 1 from nexus_person_agency_applications a
    where a.agency_id = e.agency_id and a.application_id = e.application_id and ${visibleApplication}
  )
) and (
  e.placement_id is null or exists (
    select 1 from nexus_person_agency_placements p
    where p.agency_id = e.agency_id and p.placement_id = e.placement_id and ${visiblePlacement}
  )
)`;
