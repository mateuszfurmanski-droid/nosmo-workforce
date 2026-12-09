import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
const evidence = await readFile(new URL("../app/site-evidence.tsx", import.meta.url), "utf8");
const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
test("Work Camera opens the site evidence gallery", () => {
  assert.match(page, /import SiteEvidence from "\.\/site-evidence"/);
  assert.match(page, /<SiteEvidence initialSnag=\{workCameraModal === "snag"\}\/>/);
});
test("Photos and site metadata commit in the same IndexedDB record", () => {
  assert.match(evidence, /indexedDB\.open\(DB, 1\)/);
  assert.match(evidence, /site: site\.trim\(\) \|\| "Unassigned", object: object\.trim\(\), note: note\.trim\(\)/);
  assert.match(evidence, /await storeEvidence\(record\)/);
  assert.match(evidence, /tx\.oncomplete = \(\) => resolve\(req\.result\)/);
  assert.match(evidence, /store\.add\(record\)/);
});
test("Photo evidence stays local and deletion is explicit", () => {
  assert.doesNotMatch(evidence, /\bfetch\(|XMLHttpRequest|sendBeacon/);
  assert.match(evidence, /window\.confirm\(/);
  assert.match(evidence, /await deleteEvidence\(id\)/);
  assert.match(evidence, /URL\.revokeObjectURL/);
  assert.match(evidence, /Download original/);
});
