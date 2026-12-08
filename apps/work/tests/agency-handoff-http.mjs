import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { neonConfig } from "@neondatabase/serverless";
import { handleWorkerRequest } from "../app/worker-server.ts";

const requireAgency = createRequire(new URL("../../agency/runtime/package.json", import.meta.url));
const { Pool } = requireAgency("pg");
const database = new URL(process.env.DATABASE_URL ?? "postgres://127.0.0.1/invalid");
assert.equal(database.hostname, "127.0.0.1", "Use the disposable local Postgres service");
assert.equal(database.pathname, "/nosmo_handoff_ci", "Use the dedicated handoff database");
assert.equal(database.search, "", "Use the local database without connection overrides");
assert.ok(["postgres:", "postgresql:"].includes(database.protocol));

process.env.NODE_ENV = "test";
process.env.VERCEL = "1";
process.env.NEXUS_IDENTITY_PEPPER = randomUUID();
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
    CREATE TABLE users (id varchar PRIMARY KEY);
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

let workerServer, agencyServer;
try {
  await seedDatabase();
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

  const { default: agencyApp } = await import("../../agency/runtime/server.js");
  agencyServer = createServer(agencyApp);
  const agencyBase = await listen(agencyServer);

  // Pre-provision test sessions and synthetic Worker identity claims on loopback only.
  const recruiters = [];
  for (const [id, name] of [["qa-a", "QA Leeds Joinery"], ["qa-b", "QA Bradford Fitout"]]) {
    const sid = randomUUID();
    await pool.query("INSERT INTO users (id) VALUES ($1)", [id]);
    await pool.query("INSERT INTO sessions VALUES ($1, $2, now() + interval '1 hour')", [sid, { user: { id } }]);
    const call = requestFor(agencyBase, { cookie: `sid=${sid}` });
    assert.equal((await call("GET", "/api/auth/user")).user.id, id);
    const account = await call("POST", "/api/person-card/agency/account", { agencyName: name }, 201);
    recruiters.push({ call, agencyId: account.agency.agencyId });
  }
  const [leeds, bradford] = recruiters;
  await requestFor(agencyBase)("GET", "/api/agency/candidates", undefined, 401);
  await requestFor(workerBase)("GET", "/api/worker/status", undefined, 401);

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
  const invite = async ({ call }) => {
    const result = await call("POST", "/api/agency/invites", { suggestedTrade: "Joiner" }, 201);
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
  const firstProfile = profileFor("QA Worker A");
  const secondProfile = profileFor("QA Worker B");
  const accept = (worker, token, profile, expected = 200) => worker("POST", "/api/worker/connection",
    { token, approveRecruiterSafeAccess: true, ...profile }, expected);

  const originalInvite = await invite(leeds);
  const preview = await firstWorker("POST", "/api/worker/connection/preview", { token: originalInvite });
  assert.equal(preview.agency.agencyId, leeds.agencyId);
  await firstWorker("POST", "/api/worker/connection", { token: originalInvite, approveRecruiterSafeAccess: false }, 400);
  assert.deepEqual(await candidateNames(leeds), []);
  await accept(firstWorker, originalInvite, firstProfile);
  await firstWorker("PATCH", "/api/worker/status", { ...firstProfile, status: "ready_on_date", availableFrom: "2030-06-03" });
  assert.deepEqual(await candidateNames(leeds), ["QA Worker A"]);
  assert.deepEqual(await candidateNames(bradford), []);
  const visibleProfile = (await leeds.call("GET", "/api/agency/candidates")).candidates[0];
  assert.equal(visibleProfile.primaryTrade, "Joiner");
  assert.equal(visibleProfile.availability.availableFrom, "2030-06-03");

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
  console.log("Worker/Agency HTTP passed: two tenants, consent, availability, revocation, fresh invite and private roster import.");
} finally {
  if (workerServer?.listening) await new Promise((resolve) => workerServer.close(resolve));
  if (agencyServer?.listening) await new Promise((resolve) => agencyServer.close(resolve));
  await pool.end();
}
