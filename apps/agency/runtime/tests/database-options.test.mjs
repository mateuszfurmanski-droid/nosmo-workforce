import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { agencyDatabaseOptions } from "../database-options.js";

test("production overrides insecure PostgreSQL URL TLS modes", () => {
  for (const mode of ["disable", "allow", "prefer", "require", "verify-ca", "no-verify", "verify-full"]) {
    const original = `postgresql://runtime@db.example.invalid/nosmo?sslmode=${mode}&ssl=false&application_name=pilot`;
    const options = agencyDatabaseOptions({ NODE_ENV: "production", DATABASE_URL: original });
    const url = new URL(options.connectionString);
    assert.equal(url.searchParams.get("sslmode"), "verify-full");
    assert.equal(url.searchParams.has("ssl"), false);
    assert.equal(url.searchParams.get("application_name"), "pilot");
    assert.equal(url.hostname, "db.example.invalid");
    assert.deepEqual(options.ssl, { rejectUnauthorized: true });
  }
});
test("production handles absent mode and URL without disabling certificate checks", () => {
  assert.equal(new URL(agencyDatabaseOptions({ NODE_ENV: "production", DATABASE_URL: "postgres://db.example.invalid/nosmo" }).connectionString).searchParams.get("sslmode"), "verify-full");
  assert.deepEqual(agencyDatabaseOptions({ NODE_ENV: "production" }).ssl, { rejectUnauthorized: true });
});
test("invalid production URL reports a stable error without echoing it", () => {
  for (const value of ["not a URL", "https://db.example.invalid/nosmo"]) {
    assert.throws(() => agencyDatabaseOptions({ NODE_ENV: "production", DATABASE_URL: value }), { message: "NOSMO_DATABASE_URL_INVALID" });
  }
});
test("local development settings remain unchanged", () => {
  const connectionString = "postgresql://localhost/nosmo?sslmode=disable";
  assert.deepEqual(agencyDatabaseOptions({ NODE_ENV: "test", DATABASE_URL: connectionString }), { connectionString });
});
test("all three Agency runtime pool entry points use shared TLS policy", () => {
  for (const path of ["../server.js", "../api/person-card/onboarding/[...path].js", "../api/person-card/onboarding/availability.js"]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    assert.match(source, /new Pool\(agencyDatabaseOptions\(\)\)/);
    assert.doesNotMatch(source, /rejectUnauthorized\s*:\s*false/);
  }
});
