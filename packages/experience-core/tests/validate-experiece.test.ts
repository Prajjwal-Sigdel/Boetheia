import test from "node:test";
import assert from "node:assert/strict";
import { validateExperience } from "../src/validation/validate-experience.js";

const good = {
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