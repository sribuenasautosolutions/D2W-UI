import test from "node:test";
import assert from "node:assert/strict";
import { ALL, NO_FILTERS, matchesFilters, valuesOf } from "./approvalFilters.js";

const full = { productName: "Hose", partNumber: "A1", brand: "Maruti", category: "Cooling", master: "Hose", hsnCode: "4009", inCatalogue: false };
const known = { ...full, partNumber: "B2", brand: "MARUTI ", inCatalogue: true };
const poor = { ...full, partNumber: "C3", brand: "", hsnCode: null };
const pick = (filters) => [full, known, poor].filter((p) => matchesFilters(p, { ...NO_FILTERS, ...filters })).map((p) => p.partNumber);

test("brands are listed once whatever the capitals, missing last", () => {
  assert.deepEqual(valuesOf([poor, full, known], "brand"), [{ value: "maruti", label: "Maruti (2)" }, { value: "NONE", label: "Not given (1)" }]);
});

test("each filter keeps the right rows", () => {
  assert.deepEqual(pick({}), ["A1", "B2", "C3"]);
  assert.deepEqual(pick({ brand: "maruti" }), ["A1", "B2"]);
  assert.deepEqual(pick({ brand: "NONE" }), ["C3"]);
  assert.deepEqual(pick({ kind: "MERGE" }), ["B2"]);
  assert.deepEqual(pick({ kind: "NEW" }), ["A1", "C3"]);
  assert.deepEqual(pick({ kind: "MISSING" }), ["C3"]);
  assert.deepEqual(pick({ brand: "maruti", kind: "MERGE", category: ALL }), ["B2"]);
});
