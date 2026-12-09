import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { neonConfig } from "@neondatabase/serverless";
import { handleWorkerRequest } from "../app/worker-server.ts";
import { startLocalOidc } from "../../agency/runtime/tests/local-oidc.mjs";

const requireAgency = createRequire(new URL("../../agency/runtime/package.json", import.meta.url));
const { Pool } = requireAgency("pg");
const database = new URL(process.env.DATABASE_URL ?? "postgres://127.0.0.1/invalid");
assert.equal(database.hostname, "127.0.0.1", "Use the disposable local Postgres service");
const restoring = database.pathname === "/nosmo_handoff_restore_ci";
assert.ok(restoring || database.pathname === "/nosmo_handoff_ci", "Use a dedicated handoff database");
const fixturePath = process.env.HANDOFF_RESTORE_FIXTURE;
if (restoring || fixturePath) {
  assert.ok(fixturePath, "Provide the temporary restore fixture path");
  assert.ok(process.env.HANDOFF_IDENTITY_PEPPER, "Use the same synthetic identity pepper across the drill");
}
assert.equal(database.search, "", "Use the local database without connection overrides");
assert.ok(["postgres:", "postgresql:"].includes(database.protocol));

process.env.NODE_ENV = "test";
process.env.VERCEL = "1";
process.env.NEXUS_IDENTITY_PEPPER = process.env.HANDOFF_IDENTITY_PEPPER || randomUUID();
process.env.NEXUS_ONBOARDING_INVITE_SECRET = randomUUID();
const pool = new Pool({ connectionString: database.href });

// Translate only the Neon transport. Both apps execute their real SQL against the same database.
neonConfig.fetchFunction = async (_url, options) => {
  const request = JSON.parse(options.body);
  const run = async (client, { query, params }) => {
    const { fields, rows, rowCount, command } = await client.query({
      text: query, values: params, rowMode: "array", types: { getTypeParser: () => (value) => value },
    });
    return { fields, rows, rowCount, command };
  };
  if (!request.queries) return Response.json(await run(pool, request));
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const results = [];
    for (const query of request.queries) results.push(await run(client, query));
    await client.query("COMMIT");
    return Response.json({ results });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return `http://127.0.0.1:${server.address().port}`;
}

function requestFor(base, headers = {}) {
  return async (method, path, body, expected = 200) => {
    const response = await fetch(`${base}${path}`, {
      method, headers: { origin: base, "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    assert.equal(response.status, expected, `${method} ${path}`);
    return response.json();
  };
}

async function seedDatabase() {
  await pool.query(`
    CREATE TABLE users (id varchar PRIMARY KEY, email varchar, first_name varchar, last_name varchar,
      profile_image_url varchar, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL);
    CREATE TABLE sessions (sid varchar PRIMARY KEY, sess jsonb NOT NULL, expire timestamptz NOT NULL);
    CREATE TABLE nexus_pm_people (person_id text PRIMARY KEY, display_name text NOT NULL,
      person_type text NOT NULL, status text NOT NULL, record_json jsonb NOT NULL, persisted_at timestamptz NOT NULL);
    CREATE TABLE nexus_identity_bindings (binding_id text PRIMARY KEY, provider text NOT NULL,
      provider_subject_digest text NOT NULL, person_id text NOT NULL REFERENCES nexus_pm_people(person_id),
      status text NOT NULL, verified_at timestamptz NOT NULL, created_at timestamptz NOT NULL,
      UNIQUE (provider, provider_subject_digest));
  `);
  const migrations = [
    "legacy/v1.0024/database/001-person-card-agency-persistence.sql",
    "legacy/v1.0024/database/002-agency-v1-roster-pipeline.sql",
    "runtime/migrations/001-multi-agency-invite-history.sql",
  ];
  for (const file of migrations) {
    await pool.query(await readFile(new URL(`../../agency/${file}`, import.meta.url), "utf8"));
  }
}

let workerServer, agencyServer, oidc;
async function runHandoff() {
  if (!restoring) await seedDatabase();
  let workerBase;
  workerServer = createServer(async (incoming, outgoing) => {
    const url = new URL(incoming.url, workerBase);
    const body = incoming.method === "GET" ? undefined : await new Response(incoming).text();
    const request = new Request(url, { method: incoming.method, headers: incoming.headers, body });
    const response = await handleWorkerRequest(request, url.pathname.split("/").slice(3));
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(await response.text());
  });
  workerBase = await listen(workerServer);
  process.env.WORK_APP_BASE_URL = workerBase;
  oidc = await startLocalOidc();
  process.env.ISSUER_URL = oidc.issuer;
  process.env.OIDC_CLIENT_ID = oidc.clientId;

  const { default: agencyApp } = await import("../../agency/runtime/server.js");
  agencyServer = createServer(agencyApp);
  const agencyBase = await listen(agencyServer);

  // The recruiters use the real callback and session lifecycle with a loopback-only identity provider.
  const recruiters = [];
  for (const [id, name] of [["qa-a", "QA Leeds Joinery"], ["qa-b", "QA Bradford Fitout"]]) {
    const sid = await oidc.signIn(agencyBase, id);
    const call = requestFor(agencyBase, { cookie: `sid=${sid}` });
    assert.equal((await call("GET", "/api/auth/user")).user.id, id);
    const account = restoring
      ? await call("GET", "/api/person-card/agency/account")
      : await call("POST", "/api/person-card/agency/account", { agencyName: name }, 201);
    recruiters.push({ call, sid, agencyId: account.agency.agencyId });
  }
  const [leeds, bradford] = recruiters;
  await requestFor(agencyBase)("GET", "/api/agency/candidates", undefined, 401);
  await requestFor(workerBase)("GET", "/api/worker/status", undefined, 401);
  await requestFor(workerBase)("GET", "/api/worker/agency-work", undefined, 401);

  const candidateNames = async ({ call }) => {
    const result = await call("GET", "/api/agency/candidates");
    assert.ok(result.recruiterSafeProjection);
    for (const candidate of result.candidates) {
      assert.equal(candidate.privateFieldsIncluded, false);
      for (const field of ["email", "phone", "contact", "cvText", "documents"]) {
        assert.equal(Object.hasOwn(candidate, field), false, field);
      }
    }
    return result.candidates.map((candidate) => candidate.displayName).sort();
  };
  const invite = async ({ call }, fields = {}) => {
    const result = await call("POST", "/api/agency/invites", { suggestedTrade: "Joiner", ...fields }, 201);
    assert.equal(result.consentGranted, false);
    const url = new URL(result.connectUrl);
    assert.ok(!url.search);
    const token = new URLSearchParams(url.hash.slice(1)).get("connect");
    assert.ok(token, "Expected an invite in the fragment");
    return token;
  };
  const profileFor = (displayName) => ({ displayName, primaryTrade: "Joiner", location: "Leeds" });
  const workerFor = (id) => requestFor(workerBase, { "oai-authenticated-user-email": `${id}@example.invalid` });
  const firstWorker = workerFor("qa-worker-a");
  const secondWorker = workerFor("qa-worker-b");
  const workFor = async (worker) => (await worker("GET", "/api/worker/agency-work")).work;
  const firstProfile = profileFor("QA Worker A");
  const secondProfile = profileFor("QA Worker B");
  const accept = (worker, token, profile, expected = 200) => worker("POST", "/api/worker/connection",
    { token, approveRecruiterSafeAccess: true, ...profile }, expected);

  const matchJoiners = async (recruiter, startDate) => {
    const { request } = await recruiter.call("POST", "/api/agency/requests", {
      request: { role: "Joiner", client: "QA Fitout Project", location: "Leeds", status: "OPEN", startDate },
    }, 201);
    const path = `/api/person-card/agency/v1/requests/${request.requestId}`;
    const matches = await recruiter.call("POST", `${path}/match`);
    assert.ok(matches.explainable);
    const { applications } = await recruiter.call("GET", `${path}/applications`);
    return applications;
  };

  if (restoring) {
    const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
    assert.deepEqual([leeds.agencyId, bradford.agencyId], fixture.agencyIds);
    const { profile, connectedAgencies } = await firstWorker("GET", "/api/worker/status");
    assert.equal(profile.availability.availableFrom, "2030-06-03");
    assert.equal(connectedAgencies.length, 2);
    const secondStatus = await secondWorker("GET", "/api/worker/status");
    assert.deepEqual(secondStatus.connectedAgencies.map(({ agencyId }) => agencyId), [bradford.agencyId]);
    assert.deepEqual(await candidateNames(leeds), ["QA Worker A"]);
    assert.deepEqual(await candidateNames(bradford), ["QA Worker A", "QA Worker B"]);

    const leedsRoster = await leeds.call("GET", "/api/agency/roster");
    assert.equal(leedsRoster.count, 5);
    assert.equal((await bradford.call("GET", "/api/agency/roster")).count, 0);
    const leedsPipeline = await leeds.call("GET", "/api/agency/pipeline");
    assert.deepEqual(leedsPipeline.placements.map(({ placementId }) => placementId), [fixture.rosterPlacementId]);
    assert.ok(!leedsPipeline.applications.some(({ applicationId }) => applicationId === fixture.workerApplicationId));
    assert.ok(!leedsPipeline.events.some(({ applicationId }) => applicationId === fixture.workerApplicationId));
    const bradfordPipeline = await bradford.call("GET", "/api/agency/pipeline");
    assert.deepEqual(bradfordPipeline.placements.map(({ placementId }) => placementId), [fixture.bradfordPlacementId]);

    await accept(secondWorker, await invite(leeds), secondProfile);
    const reconnected = await leeds.call("GET", "/api/agency/pipeline");
    assert.ok(reconnected.placements.some(({ placementId }) => placementId === fixture.workerPlacementId));
    assert.ok(reconnected.applications.some(({ applicationId, stage }) => applicationId === fixture.workerApplicationId && stage === "PLACED"));
    console.log("Worker/Agency restore passed: profiles, roster, placements and agency-scoped consent survived restoration.");
    return;
  }

  const agencyHttp = (path, headers = {}, method = "GET") => fetch(`${agencyBase}${path}`, {
    headers, method, redirect: "manual", signal: AbortSignal.timeout(8000),
  });
  const portal = await agencyHttp("/api/pilot");
  assert.equal(portal.status, 200);
  assert.equal(portal.headers.get("cache-control"), "no-store");
  assert.equal(portal.headers.get("clear-site-data"), null);
  const signInPage = await portal.text();
  assert.ok(signInPage.includes('href="/api/login?returnTo=%2Fapi%2Fpilot"'));
  assert.ok(!signInPage.includes("Open Agency workspace"));

  const signedInPortal = await agencyHttp("/api/pilot", { cookie: `sid=${leeds.sid}` });
  assert.equal(signedInPortal.status, 200);
  assert.equal(signedInPortal.headers.get("clear-site-data"), null);
  const workspacePage = await signedInPortal.text();
  assert.ok(workspacePage.includes('href="/">Open Agency workspace'));
  assert.ok(workspacePage.includes('action="/api/pilot/sign-out" method="post"'));

  const failedCallback = await agencyHttp("/api/callback", {
    cookie: "agency_state=qa; agency_code_verifier=qa; agency_return_to=/",
  });
  assert.equal(failedCallback.status, 401, "An incomplete sign-in must stop and allow a manual retry");
  assert.equal(failedCallback.headers.get("location"), null);
  assert.equal(failedCallback.headers.get("cache-control"), "no-store");
  assert.match(await failedCallback.text(), /href="\/api\/login">Try signing in again/);
  for (const name of ["agency_code_verifier", "agency_nonce", "agency_state", "agency_return_to"]) {
    assert.ok(failedCallback.headers.getSetCookie().some((cookie) => cookie.startsWith(`${name}=;`)), name);
  }
  const failedPortalCallback = await agencyHttp("/api/callback", {
    cookie: "agency_return_to=/api/pilot",
  });
  assert.equal(failedPortalCallback.status, 401);
  assert.ok((await failedPortalCallback.text()).includes('href="/api/login?returnTo=%2Fapi%2Fpilot"'));
  const activeSession = await agencyHttp("/api/auth/user", { cookie: `sid=${leeds.sid}` });
  assert.equal(activeSession.status, 200);
  assert.equal(activeSession.headers.get("cache-control"), "no-store");
  assert.equal((await activeSession.json()).user.id, "qa-a");

  const originalInvite = await invite(leeds);
  const preview = await firstWorker("POST", "/api/worker/connection/preview", { token: originalInvite });
  assert.equal(preview.agency.agencyId, leeds.agencyId);
  await firstWorker("POST", "/api/worker/connection", { token: originalInvite, approveRecruiterSafeAccess: false }, 400);
  assert.deepEqual(await candidateNames(leeds), []);
  assert.deepEqual(await workFor(firstWorker), []);
  await accept(firstWorker, originalInvite, firstProfile);
  assert.deepEqual(await workFor(firstWorker), [{
    agencyId: leeds.agencyId, agencyName: "QA Leeds Joinery", trade: "Joiner", location: null, job: null,
  }]);
  await firstWorker("PATCH", "/api/worker/status", { ...firstProfile, status: "ready_on_date", availableFrom: "2030-06-03" });
  assert.deepEqual(await candidateNames(leeds), ["QA Worker A"]);
  assert.deepEqual(await candidateNames(bradford), []);
  const visibleProfile = (await leeds.call("GET", "/api/agency/candidates")).candidates[0];
  assert.equal(visibleProfile.primaryTrade, "Joiner");
  assert.equal(visibleProfile.availability.availableFrom, "2030-06-03");

  await firstWorker("PATCH", "/api/worker/status", {
    displayName: "QA Worker A", primaryTrade: "Painter", targetRoles: ["Painter"], location: "Dundee",
    preferredShifts: "Nights", preferredWork: "Contract", status: "available",
    email: "private@example.invalid", documents: ["private-photo.pdf"],
  });
  await firstWorker("PATCH", "/api/worker/status", { status: "busy" });
  const updatedProfile = (await leeds.call("GET", "/api/agency/candidates")).candidates[0];
  assert.deepEqual(updatedProfile.locations, ["Dundee"]);
  assert.equal(updatedProfile.displayName, "QA Worker A");
  assert.equal(updatedProfile.primaryTrade, "Painter");
  assert.deepEqual(updatedProfile.preferences.targetRoles, ["Painter"]);
  assert.deepEqual(updatedProfile.preferences.employmentTypes, ["Contract"]);
  assert.deepEqual(updatedProfile.availability.shifts, ["Nights"]);
  assert.equal(updatedProfile.availability.status, "busy");
  assert.doesNotMatch(JSON.stringify(updatedProfile), /private@example\.invalid|private-photo\.pdf/);
  await firstWorker("PATCH", "/api/worker/status", { ...firstProfile, status: "ready_on_date", availableFrom: "2030-06-03" });

  await accept(firstWorker, await invite(bradford), firstProfile);
  await accept(secondWorker, await invite(leeds), secondProfile);
  await secondWorker("PATCH", "/api/worker/status", { ...secondProfile, status: "available" });
  assert.deepEqual(await candidateNames(leeds), ["QA Worker A", "QA Worker B"]);
  assert.deepEqual(await candidateNames(bradford), ["QA Worker A"]);
  const persisted = await workerFor("qa-worker-a")("GET", "/api/worker/status");
  assert.equal(persisted.profile.availability.availableFrom, "2030-06-03");
  assert.equal(persisted.connectedAgencies.length, 2);

  const revoke = () => firstWorker("POST", "/api/worker/connection/revoke", { agencyId: leeds.agencyId });
  assert.equal((await revoke()).revoked, true);
  assert.equal((await revoke()).revoked, false);
  await accept(firstWorker, originalInvite, firstProfile, 409);
  assert.deepEqual(await candidateNames(leeds), ["QA Worker B"]);
  assert.deepEqual(await candidateNames(bradford), ["QA Worker A"]);
  const remaining = await workerFor("qa-worker-a")("GET", "/api/worker/status");
  assert.deepEqual(remaining.connectedAgencies.map(({ agencyId }) => agencyId), [bradford.agencyId]);
  assert.deepEqual((await matchJoiners(leeds, "2030-06-03")).map(({ displayName }) => displayName), ["QA Worker B"]);
  const [bradfordMatch] = await matchJoiners(bradford, "2030-06-03");
  assert.equal(bradfordMatch.displayName, "QA Worker A");
  assert.equal(bradfordMatch.readinessStatus, "READY");
  await accept(firstWorker, await invite(leeds), firstProfile);
  assert.deepEqual(await candidateNames(leeds), ["QA Worker A", "QA Worker B"]);

  const workers = [{ name: "QA Imported Worker", trade: "Joiner", location: "Leeds" }];
  await leeds.call("POST", "/api/agency/roster/import", { confirmed: false, workers }, 400);
  assert.equal((await leeds.call("GET", "/api/agency/roster")).count, 0);
  const imported = await leeds.call("POST", "/api/agency/roster/import", { confirmed: true, workers }, 201);
  assert.equal(imported.created, 1);
  assert.equal(imported.workerAppConfirmed, false);
  assert.equal((await leeds.call("GET", "/api/agency/roster")).count, 1);
  assert.equal((await bradford.call("GET", "/api/agency/roster")).count, 0);
  assert.deepEqual(await candidateNames(leeds), ["QA Worker A", "QA Worker B"]);

  const roster = [
    { name: "QA Unavailable", availability: "Unavailable" },
    { name: "QA Missing Date", availability: "Ready on date" },
    { name: "QA Invalid Date", availability: "Ready on date", availableFrom: "2030-02-30" },
    { name: "QA Other Location", availability: "Available now", location: "Bradford" },
  ];
  await leeds.call("POST", "/api/agency/roster/import", {
    confirmed: true, workers: roster.map((worker) => ({ trade: "Joiner", location: "Leeds", ...worker })),
  }, 201);
  const applications = await matchJoiners(leeds, "2030-06-01");
  const byName = new Map(applications.map((application) => [application.displayName, application]));
  assert.deepEqual(Object.fromEntries(applications.map(({ displayName, readinessStatus }) => [displayName, readinessStatus])), {
    "QA Worker A": "BLOCKED", "QA Worker B": "READY", "QA Imported Worker": "CHECK",
    "QA Unavailable": "BLOCKED", "QA Missing Date": "CHECK", "QA Invalid Date": "CHECK", "QA Other Location": "CHECK",
  });
  assert.match(byName.get("QA Worker A").matchGaps.join(" "), /after requested start/);
  assert.match(byName.get("QA Invalid Date").matchGaps.join(" "), /Availability date needs confirmation/);

  const placementPath = (name) => `/api/agency/applications/${byName.get(name).applicationId}/placement`;
  const blocked = await leeds.call("POST", placementPath("QA Unavailable"), { readinessConfirmed: true }, 409);
  assert.equal(blocked.error, "NEXUS_PLACEMENT_READINESS_BLOCKED");
  assert.ok(blocked.readiness.reasons.includes("Availability is Unavailable"));
  const review = await leeds.call("POST", placementPath("QA Invalid Date"), {}, 409);
  assert.equal(review.error, "NEXUS_PLACEMENT_READINESS_REVIEW_REQUIRED");
  assert.ok(review.readiness.reasons.includes("Availability date needs confirmation"));
  const workerApplication = byName.get("QA Worker B");
  await leeds.call("PATCH", `/api/agency/applications/${workerApplication.applicationId}`, { stage: "SHORTLISTED" });
  await leeds.call("POST", `/api/person-card/agency/candidates/${workerApplication.personId}/actions`, { actionType: "PROFILE_VIEWED" }, 201);
  const placed = await leeds.call("POST", placementPath("QA Worker B"), { startDate: "2030-06-01" }, 201);
  assert.equal(placed.placement.status, "PLACED");
  assert.deepEqual(await workFor(secondWorker), [{
    agencyId: leeds.agencyId, agencyName: "QA Leeds Joinery", trade: "Joiner", location: "Leeds",
    job: { id: placed.placement.placementId, role: "Joiner" },
  }]);
  assert.ok((await workFor(firstWorker)).every(({ job }) => job === null));
  assert.equal((await leeds.call("GET", "/api/agency/pipeline")).placements.length, 1);
  assert.deepEqual((await bradford.call("GET", "/api/agency/pipeline")).placements, []);

  const rosterPlacement = await leeds.call("POST", placementPath("QA Imported Worker"), { readinessConfirmed: true }, 201);
  await accept(secondWorker, await invite(bradford), secondProfile);
  const otherApplication = (await matchJoiners(bradford, "2030-06-03")).find(({ displayName }) => displayName === "QA Worker B");
  const otherPlacement = await bradford.call("POST", `/api/agency/applications/${otherApplication.applicationId}/placement`, {}, 201);
  assert.equal((await secondWorker("POST", "/api/worker/connection/revoke", { agencyId: leeds.agencyId })).revoked, true);

  assert.deepEqual((await workFor(secondWorker)).map(({ agencyId, job }) => [agencyId, job?.id]), [
    [bradford.agencyId, otherPlacement.placement.placementId],
  ]);
  assert.ok((await workFor(firstWorker)).every(({ job }) => job === null));

  const rosterWorker = (await leeds.call("GET", "/api/agency/roster")).workers
    .find(({ name }) => name === "QA Imported Worker");
  await accept(firstWorker, await invite(leeds, { rosterWorkerId: rosterWorker.rosterWorkerId }), firstProfile);
  assert.equal((await workFor(firstWorker)).find(({ agencyId }) => agencyId === leeds.agencyId).job.id,
    rosterPlacement.placement.placementId);
  assert.ok(!(await workFor(secondWorker)).some(({ job }) => job?.id === rosterPlacement.placement.placementId));

  const leedsPipeline = () => leeds.call("GET", "/api/agency/pipeline");
  const requestPath = `/api/person-card/agency/v1/requests/${placed.placement.requestId}/applications`;
  const revokedPipeline = await leedsPipeline();
  assert.ok(!revokedPipeline.applications.some(({ applicationId }) => applicationId === workerApplication.applicationId));
  assert.ok(!revokedPipeline.events.some(({ applicationId }) => applicationId === workerApplication.applicationId));
  assert.deepEqual(revokedPipeline.placements.map(({ placementId }) => placementId), [rosterPlacement.placement.placementId]);
  assert.ok(!(await leeds.call("GET", requestPath)).applications.some(({ displayName }) => displayName === "QA Worker B"));
  assert.ok(!(await leeds.call("GET", "/api/agency/activity")).activity.some(({ personId }) => personId === workerApplication.personId));
  const ask = await leeds.call("POST", "/api/agency/nexus/query", { query: "Show matches" });
  assert.ok(!ask.evidence.some(({ displayName }) => displayName === "QA Worker B"));
  assert.deepEqual((await bradford.call("GET", "/api/agency/pipeline")).placements.map(({ placementId }) => placementId), [otherPlacement.placement.placementId]);

  await accept(secondWorker, await invite(leeds), secondProfile);
  const restored = await leedsPipeline();
  assert.ok(restored.placements.some(({ placementId }) => placementId === placed.placement.placementId));
  assert.ok(restored.applications.some(({ applicationId, stage }) => applicationId === workerApplication.applicationId && stage === "PLACED"));
  assert.ok(restored.events.some(({ applicationId }) => applicationId === workerApplication.applicationId));
  assert.ok((await leeds.call("GET", "/api/agency/activity")).activity.some(({ personId }) => personId === workerApplication.personId));
  const leedsCookie = { cookie: `sid=${leeds.sid}` };
  const rejectedLogout = await agencyHttp("/api/logout", leedsCookie, "POST");
  assert.equal(rejectedLogout.status, 403);
  await rejectedLogout.body.cancel();
  assert.equal((await leeds.call("GET", "/api/auth/user")).user.id, "qa-a");

  const logout = await agencyHttp("/api/logout", { ...leedsCookie, origin: agencyBase }, "POST");
  assert.equal(logout.status, 200);
  assert.equal(logout.headers.get("cache-control"), "no-store");
  assert.ok(logout.headers.getSetCookie().some((cookie) => cookie.startsWith("sid=;")));
  oidc.checkLogout((await logout.json()).redirectUrl, agencyBase);
  assert.equal((await leeds.call("GET", "/api/auth/user")).user, null);
  await leeds.call("GET", "/api/agency/pipeline", undefined, 401);
  assert.equal((await bradford.call("GET", "/api/auth/user")).user.id, "qa-b");
  assert.deepEqual((await bradford.call("GET", "/api/agency/pipeline")).placements.map(({ placementId }) => placementId), [otherPlacement.placement.placementId]);

  const pilotSid = await oidc.signIn(agencyBase, "qa-a");
  const pilotCookie = { cookie: `sid=${pilotSid}` };
  const rejectedPilotLogout = await agencyHttp("/api/pilot/sign-out", pilotCookie, "POST");
  assert.equal(rejectedPilotLogout.status, 403);
  await rejectedPilotLogout.body.cancel();
  assert.equal((await requestFor(agencyBase, pilotCookie)("GET", "/api/auth/user")).user.id, "qa-a");

  const pilotLogout = await agencyHttp("/api/pilot/sign-out", { ...pilotCookie, origin: agencyBase }, "POST");
  assert.equal(pilotLogout.status, 303);
  oidc.checkLogout(pilotLogout.headers.get("location"), agencyBase + "/api/pilot");
  assert.equal(pilotLogout.headers.get("clear-site-data"), '"storage"');
  assert.ok(pilotLogout.headers.getSetCookie().some((cookie) => cookie.startsWith("sid=;")));
  await pilotLogout.body.cancel();
  await requestFor(agencyBase, pilotCookie)("GET", "/api/agency/pipeline", undefined, 401);
  assert.equal((await bradford.call("GET", "/api/auth/user")).user.id, "qa-b");

  console.log("Worker/Agency HTTP passed: OIDC sign-in, session logout, consent, matching and tenant-scoped placements.");
  if (fixturePath) {
    // Back up while Leeds access is revoked and Bradford access remains active.
    assert.equal((await secondWorker("POST", "/api/worker/connection/revoke", { agencyId: leeds.agencyId })).revoked, true);
    await writeFile(fixturePath, JSON.stringify({
      agencyIds: [leeds.agencyId, bradford.agencyId],
      rosterPlacementId: rosterPlacement.placement.placementId,
      bradfordPlacementId: otherPlacement.placement.placementId,
      workerPlacementId: placed.placement.placementId,
      workerApplicationId: workerApplication.applicationId,
    }), { flag: "wx", mode: 0o600 });
  }
}

try {
  await runHandoff();
} finally {
  if (workerServer?.listening) await new Promise((resolve) => workerServer.close(resolve));
  if (agencyServer?.listening) await new Promise((resolve) => agencyServer.close(resolve));
  await pool.end();
  await oidc?.close();
}
