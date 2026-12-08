import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parseWorkerInviteToken, readWorkerInvite } from "../app/worker-invite.ts";

const testInvite = suffix => readWorkerInvite(new URL(suffix, "https://worker.example.test"));

test("signed Agency invitations longer than 300 bytes retain their original digest", () => {
  const payload = Buffer.from(JSON.stringify({
    schema: "nexus-person-onboarding-invite/v1",
    agency: "Synthetic Test Agency",
    inviteId: "synthetic-invite",
    recruiterName: "Test Recruiter",
    trade: "Joinery",
    location: "Test Location",
    message: "x".repeat(240),
    issuedAt: 1,
    expiresAt: 2,
  })).toString("base64url");
  const signed = payload + "." + createHmac("sha256", "synthetic-test-only-key").update(payload).digest("base64url");
  assert.ok(signed.length > 300);
  assert.equal(parseWorkerInviteToken(signed), signed);
  assert.equal(testInvite("?inviteToken=" + encodeURIComponent(signed) + "&agency=Synthetic").token, signed);
  assert.equal(testInvite("?connect=" + signed).token, signed);
});

test("opaque links remain valid; malformed, oversized and ambiguous credentials fail closed", () => {
  assert.equal(testInvite("?connect=opaque-test_123").token, "opaque-test_123");
  for (const value of [undefined, null, 7, "", " abc", "abc ", "abc\n", "a.b.c", ".abc", "abc.", "a/b", "a".repeat(8001)]) {
    assert.equal(parseWorkerInviteToken(value), null);
  }
  for (const search of ["", "?connect=", "?connect=a&connect=b", "?connect=a&inviteToken=b", "?inviteToken=a&inviteToken=a"]) {
    assert.equal(testInvite(search).token, null);
  }
});

test("canonical Worker preview and acceptance use exact tokens; acceptance requires explicit consent", async () => {
  const source = await readFile(new URL("../app/worker-server.ts", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(source, /asRecord\(await request.json\(\)\.catch\(\(\) => null\)\)\.token/);
  assert.match(source, /method === "POST" && route === "connection\/preview"/);
  assert.match(source, /parseWorkerInviteToken\(body\.token\)/);
  const accept = source.slice(source.indexOf("async function acceptConnection("), source.indexOf("function assertSameOrigin("));
  assert.ok(accept.indexOf("body.approveRecruiterSafeAccess !== true") >= 0);
  assert.ok(accept.indexOf("body.approveRecruiterSafeAccess !== true") < accept.indexOf("const sql = getSql()"));
  assert.match(page, /readWorkerInvite\(new URL\(window.location.href\)\)/);
  assert.match(page, /workerApi<[\s\S]+?>\("\/connection\/preview", \{/);
  assert.doesNotMatch(page, /\/connection\?token=|return_to=.+connect=/);
  assert.match(page, /approveRecruiterSafeAccess: true/);
  const claim = accept.slice(accept.indexOf("WITH claimed_invite AS"), accept.indexOf("RETURNING invite_id"));
  assert.match(claim, /AND token_digest = \$\{invite\.tokenDigest\}/);
  assert.match(claim, /AND agency_id = \$\{invite\.agencyId\}/);
  assert.match(claim, /AND claimed_person_id IS NULL/);
  assert.match(claim, /AND expires_at > clock_timestamp\(\)/);
  assert.match(claim, /agency\.status = 'ACTIVE'/);
});

test("new invite fragments are scrubbed and older query links preserve unrelated navigation", () => {
  assert.deepEqual(testInvite("/?lang=pl#connect=opaque_123"), {
    token: "opaque_123", cleanUrl: "/?lang=pl",
  });
  assert.deepEqual(testInvite("/?inviteToken=legacy_123&agency=Demo&lang=pl#notes"), {
    token: "legacy_123", cleanUrl: "/?lang=pl#notes",
  });
  assert.deepEqual(testInvite("/?connect=query_123#connect=fragment_123"), {
    token: null, cleanUrl: "/",
  });
  assert.deepEqual(testInvite("/?lang=pl#notes"), { token: null, cleanUrl: null });
});
