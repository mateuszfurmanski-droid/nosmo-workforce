import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parseAvailabilityDate } from "../app/availability-date.ts";

test("real calendar dates survive unchanged, including leap days", () => {
  for (const value of ["2028-02-29", "2000-02-29", "2026-12-31", "2027-01-01"]) {
    assert.equal(parseAvailabilityDate(value), value);
  }
});

test("invalid dates and non-date input are rejected instead of normalized", () => {
  for (const value of ["2026-02-29", "1900-02-29", "2026-04-31", "2026-00-01",
    "2026-13-01", "2026-12-00", "2026-12-32", "0000-01-01",
    "2026-12-08T00:00:00Z", "2026-12-08junk", "2026-12-08\n",
    " 2026-12-08", "2026-1-01", "", null, undefined, 20261208, {}]) {
    assert.equal(parseAvailabilityDate(value), null, String(value));
  }
});

test("Worker rejects invalid ready dates before accessing the database", async () => {
  const source = await readFile(new URL("../app/worker-server.ts", import.meta.url), "utf8");
  const update = source.slice(source.indexOf("async function updateStatus("), source.indexOf("async function inviteFromToken("));
  const validation = update.indexOf("parseAvailabilityDate(body.availableFrom)");
  const error = update.indexOf('throw new WorkerHttpError(400, "NEXUS_AVAILABILITY_DATE_REQUIRED")');
  const database = update.indexOf("const sql = getSql()");
  assert.ok(validation >= 0 && validation < error && error < database);
  assert.match(update, /status === "ready_on_date" \? parseAvailabilityDate\(body.availableFrom\) : null/);
});
