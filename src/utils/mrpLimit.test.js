import test from "node:test";
import assert from "node:assert/strict";
import { stockPriceError } from "./mrpLimit.js";

test("the price with GST may not be more than the MRP", () => {
  for (const [gst, allowed, refused] of [[5, 190.48, 190.51], [12, 178.57, 178.61], [18, 169.49, 169.52], [28, 156.25, 156.27]]) {
    assert.equal(stockPriceError(allowed, gst, 200), "");
    assert.notEqual(stockPriceError(refused, gst, 200), "");
  }
  assert.equal(stockPriceError(190, 18, 200), "Selling price ₹224.20 including 18% GST cannot be more than the MRP ₹200.00");
});

test("a price equal to the MRP and a missing MRP are allowed", () => {
  assert.equal(stockPriceError("200", 18, "200"), "");
  assert.equal(stockPriceError(250, 18, 0), "");
});
