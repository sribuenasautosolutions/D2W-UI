import test from "node:test";
import assert from "node:assert/strict";
import { differencesOf, findCandidates, findExactVariant } from "./boodmoMatching.js";

const variant = (id, over = {}) => ({ id, variantName: "1.2", fuelType: "PETROL", transmission: "MANUAL", engineCapacity: "1.2 L", active: true, ...over });
const loaders = {
  makes: async () => [{ id: 1, makeName: "Maruti" }],
  models: async () => [{ id: 2, modelName: "Swift" }],
  generations: async () => [{ id: 3, generationName: "II" }, { id: 4, generationName: "III" }, { id: 5, generationName: "Old", active: false }],
  variants: async (id) => ({ 3: [variant(31, { fuelType: "DIESEL" })], 4: [variant(41, { transmission: "AMT" }), variant(42, { active: false })], 5: [variant(51)] })[id],
};
const row = { make: "maruti", model: "SWIFT", generationName: "III", variantName: "1.2", fuel: "Petrol", transmission: "Manual", engineCapacity: "1197cc" };

test("a row without an exact match gets the model's active variants, closest first", async () => {
  assert.equal((await findExactVariant(row, loaders)).match, undefined);
  const { candidates } = await findCandidates(row, loaders);
  assert.deepEqual(candidates.map((c) => c.variant.id), [41, 31]);
  assert.deepEqual(candidates[0].differences.map((d) => d.key), ["transmission"]);
  assert.deepEqual(candidates[1].differences.map((d) => d.key), ["generation", "fuel"]);
});

test("an unknown make or model offers nothing to choose", async () => {
  assert.match((await findCandidates({ ...row, model: "Baleno" }, loaders)).reason, /No active model/);
  assert.match((await findCandidates({ ...row, make: null }, loaders)).reason, /gives no make/);
});

test("an agreeing variant has no differences", () => {
  assert.deepEqual(differencesOf(row, variant(1), { generationName: "iii" }), []);
});
