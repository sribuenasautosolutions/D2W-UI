import test from "node:test";
import assert from "node:assert/strict";
import { priceGstNote } from "./priceGst.js";
import { billStatusTone, displayBillStatus } from "./vendorBillStatus.js";

test("a price is before GST unless it equals the MRP", () => {
  assert.equal(priceGstNote({ sellingPrice: 160, mrp: 200, gstPercentage: 18 }), "+ 18% GST");
  assert.equal(priceGstNote({ sellingPrice: "200.00", mrp: 200, gstPercentage: 18 }), "incl. GST");
  assert.equal(priceGstNote({ sellingPrice: 160, mrp: null, gstPercentage: null }), "+ GST");
});

test("a saved bill shows its payment status, a draft shows DRAFT", () => {
  assert.equal(displayBillStatus({ status: "OPEN", paymentStatus: "PARTIALLY_PAID" }), "PARTIALLY_PAID");
  assert.equal(displayBillStatus({ status: "OPEN" }), "UNPAID");
  assert.equal(displayBillStatus({ status: "DRAFT", paymentStatus: "UNPAID" }), "DRAFT");
});

test("unpaid is never shown in the paid colour", () => {
  assert.equal(billStatusTone("UNPAID"), "danger");
  assert.equal(billStatusTone("PARTIALLY_PAID"), "warn");
  assert.equal(billStatusTone("PAID"), "ok");
});
