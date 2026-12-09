import assert from "node:assert/strict";
import test from "node:test";
import { agencyToolIds } from "../app/agency-work-tools.ts";

test("free tools differ by trade and follow a recognised placement role first", () => {
  assert.deepEqual(agencyToolIds("Joinery"), ["drawings", "snags", "camera", "diary"]);
  assert.deepEqual(agencyToolIds("Joinery", "Electrician"), ["drawings", "safety", "diary"]);
  assert.deepEqual(agencyToolIds("Painter", "General operative"), ["snags", "camera", "diary"]);
  assert.deepEqual(agencyToolIds("Delivery driver"), ["diary", "safety"]);
  assert.deepEqual(agencyToolIds(null, "Unknown role"), ["diary", "camera", "safety"]);
});
