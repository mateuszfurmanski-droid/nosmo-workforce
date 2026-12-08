import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, createPublicKey, randomUUID, sign } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getCACertificates, setDefaultCACertificates } from "node:tls";

const clientId = "nosmo-agency-qa";
const encode = (data) => Buffer.from(JSON.stringify(data)).toString("base64url");
const fetchLocal = (url, options) => fetch(url, {
  ...options, redirect: "manual", signal: AbortSignal.timeout(8000),
});

export async function startLocalOidc() {
  const directory = await mkdtemp(join(tmpdir(), "agency-oidc-"));
  let key, cert;
  try {
    execFileSync("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
      "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1",
      "-keyout", join(directory, "key.pem"), "-out", join(directory, "cert.pem"),
    ], { stdio: "ignore" });
    [key, cert] = await Promise.all(["key.pem", "cert.pem"].map((file) => readFile(join(directory, file), "utf8")));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }

  const priorCAs = getCACertificates("default");
  const codes = new Map();
  const publicKey = { ...createPublicKey(key).export({ format: "jwk" }), kid: "qa", alg: "RS256", use: "sig" };
  let issuer;

  const server = createServer({ key, cert }, async (req, res) => {
    const url = new URL(req.url, issuer);
    const json = (value, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(value));
    };
    if (req.method === "GET" && url.pathname === "/.well-known/openid-configuration") {
      json({
        issuer,
        authorization_endpoint: issuer + "/authorize",
        token_endpoint: issuer + "/token",
        end_session_endpoint: issuer + "/end-session",
        jwks_uri: issuer + "/keys",
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code"],
        token_endpoint_auth_methods_supported: ["none"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
        code_challenge_methods_supported: ["S256"],
      });
    } else if (req.method === "GET" && url.pathname === "/keys") {
      json({ keys: [publicKey] });
    } else if (req.method === "POST" && url.pathname === "/token") {
      const form = new URLSearchParams(await new Response(req).text());
      const code = form.get("code");
      const claim = codes.get(code);
      codes.delete(code);
      const proof = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
      if (!claim || claim.challenge !== proof || claim.redirect !== form.get("redirect_uri") ||
          form.get("client_id") !== clientId || form.get("grant_type") !== "authorization_code") {
        json({ error: "invalid_grant" }, 400);
        return;
      }
      const iat = Math.floor(Date.now() / 1000);
      const payload = encode({
        iss: issuer, sub: claim.subject, aud: clientId, iat, exp: iat + 600, nonce: claim.nonce,
        email: claim.subject + "@example.invalid", first_name: "QA", last_name: "Recruiter",
      });
      const jwt = encode({ alg: "RS256", kid: "qa" }) + "." + payload;
      json({ id_token: jwt + "." + sign("sha256", Buffer.from(jwt), key).toString("base64url"),
        access_token: randomUUID(), token_type: "Bearer", expires_in: 600 });
    } else {
      res.writeHead(404).end();
    }
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  issuer = "https://127.0.0.1:" + server.address().port;
  setDefaultCACertificates([...priorCAs, cert]);

  return {
    issuer,
    clientId,
    async signIn(agencyBase, subject) {
      const login = await fetchLocal(agencyBase + "/api/login?returnTo=%2Fapi%2Fpilot");
      assert.equal(login.status, 302);
      const authorize = new URL(login.headers.get("location"));
      await login.body.cancel();
      assert.equal(authorize.origin + authorize.pathname, issuer + "/authorize");
      assert.equal(authorize.searchParams.get("client_id"), clientId);
      assert.equal(authorize.searchParams.get("response_type"), "code");
      assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
      for (const field of ["state", "nonce", "code_challenge"]) {
        assert.ok(authorize.searchParams.get(field), `Expected ${field} on the authorization request`);
      }
      const cookies = login.headers.getSetCookie().map((header) => header.split(";")[0]).join("; ");
      assert.ok(cookies.includes("agency_code_verifier="));

      // Simulate the provider's successful identity selection, then let the real app handle the callback.
      const redirect = authorize.searchParams.get("redirect_uri");
      assert.equal(redirect, agencyBase + "/api/callback");
      const code = randomUUID();
      codes.set(code, { subject, redirect, nonce: authorize.searchParams.get("nonce"),
        challenge: authorize.searchParams.get("code_challenge") });
      const callback = new URL(redirect);
      callback.searchParams.set("code", code);
      callback.searchParams.set("state", authorize.searchParams.get("state"));
      const result = await fetchLocal(callback, { headers: { cookie: cookies } });
      assert.equal(result.status, 302, "Agency must exchange the code and return to the pilot");
      assert.equal(result.headers.get("location"), "/api/pilot");
      assert.equal(result.headers.get("clear-site-data"), '"storage"');
      const sid = result.headers.getSetCookie().find((header) => header.startsWith("sid="));
      assert.ok(sid?.includes("HttpOnly"), "Expected a browser session cookie");
      await result.body.cancel();
      return sid.split(";")[0].slice("sid=".length);
    },
    checkLogout(location, returnTo) {
      const url = new URL(location);
      assert.equal(url.origin + url.pathname, issuer + "/end-session");
      assert.equal(url.searchParams.get("client_id"), clientId);
      assert.equal(url.searchParams.get("post_logout_redirect_uri"), returnTo);
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
      setDefaultCACertificates(priorCAs);
    },
  };
}
