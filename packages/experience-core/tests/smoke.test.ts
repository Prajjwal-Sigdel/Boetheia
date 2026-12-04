import test from "node:test";
import assert from "node:assert/strict";
import type { Experience } from "../src/types/experience.js";

test("smoke",() => {
    const e: Experience = {
        id: "a",
        title: "t",
        website: {domain: "x.gov"},
        goal: {intent: "i", synonyms: []},
        workflow: []
    };
assert.equal(e.id, "a");
});