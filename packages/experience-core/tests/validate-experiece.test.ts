import test from "node:test";
import assert from "node:assert/strict";
import { validateExperience } from "../src/validation/validate-experience.js";

const good = {
  schema_version: "1.0",
  id: "exp_renew",
  title: "Renew a driving licence",
  website: { domain: "transport.example.gov" },
  goal: { intent: "renew licence", synonyms: ["licence renewal"] },
  workflow: [{ step_id: "step_001", description: "Open Citizen Services." }]
};

test("accepts a valid experience", () => {
  assert.equal(validateExperience(good).valid, true);
});

test("rejects a missing title", () => {
  const { title, ...noTitle } = good;
  assert.equal(validateExperience(noTitle).valid, false);
});

test("rejects an unknown extra field", () => {
  assert.equal(validateExperience({ ...good, titel: "typo" }).valid, false);
});

test("rejects a wrong type", () => {
  assert.equal(validateExperience({ ...good, id: 123 }).valid, false);
});
test("rejects a missing schema_version", () => {
  const { schema_version, ...withoutVersion } = good;
  const result = validateExperience(withoutVersion);
  assert.equal(result.valid, false);
});

test("rejects a wrong schema_version", () => {
  const result = validateExperience({ ...good, schema_version: "2.0" });
  assert.equal(result.valid, false);
});