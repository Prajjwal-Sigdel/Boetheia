import test from "node:test";
import assert from "node:assert/strict";
import { JsonRepository } from "../src/repository/json-repository.js";

const repo = new JsonRepository("data/experiences/examples");

test("getAll returns both sample experiences", async () => {
  assert.equal((await repo.getAll()).length, 2);
});

test("getById finds a known id", async () => {
  const exp = await repo.getById("exp_renew_driving_licence");
  assert.equal(exp?.title, "Find the driving licence renewal service");
});

test("getById returns null for an unknown id", async () => {
  assert.equal(await repo.getById("nope"), null);
});

test("getByDomain returns both experiences for the exact domain", async () => {
  assert.equal((await repo.getByDomain("transport.example.gov")).length, 2);
});

test("getByDomain ignores case and spaces", async () => {
  assert.equal((await repo.getByDomain(" Transport.Example.GOV ")).length, 2);
});

test("getByDomain returns [] for an unrelated domain", async () => {
  assert.deepEqual(await repo.getByDomain("google.com"), []);
});

test("lookalike domain does not match", async () => {
  assert.deepEqual(await repo.getByDomain("nottransport.example.gov"), []);
  assert.deepEqual(await repo.getByDomain("example.gov"), []);
});