import test from "node:test";
import assert from "node:assert/strict";
import { COMPANY_DETAILS, DEFAULT_COMPANY_DETAILS, invoiceStoreBlock, readCompanyDetails } from "./invoiceCompanyDetails.js";

const invoice = {
  storeName: "Store A", storeAddress: "12 Main Road", storePhone: "9000000000", storeEmail: "a@example.com",
  storeGstno: "36AAAAA0000A1Z5", storeState: "Telangana", storePincode: "500001",
};
const allOn = Object.fromEntries(COMPANY_DETAILS.map(({ field }) => [field, true]));
const allOff = Object.fromEntries(COMPANY_DETAILS.map(({ field }) => [field, false]));

test("defaults give the invoice as it was before the setting", () => {
  const before = { name: "Store A", hideName: false, lines: ["12 Main Road", "Phone: 9000000000  |  Email: a@example.com", "GSTIN: 36AAAAA0000A1Z5", "State: Telangana"] };
  assert.deepEqual(invoiceStoreBlock(invoice, undefined), before);
  assert.deepEqual(invoiceStoreBlock(invoice, DEFAULT_COMPANY_DETAILS), before);
});

test("each switch hides only its own detail, label included", () => {
  const printed = { showAddress: "12 Main Road", showPhone: "Phone: 9000000000", showEmail: "Email: a@example.com", showGstin: "GSTIN: 36AAAAA0000A1Z5", showState: "State: Telangana", showPincode: "Pincode: 500001" };
  for (const { field } of COMPANY_DETAILS) {
    const block = invoiceStoreBlock(invoice, { ...allOn, [field]: false });
    assert.equal(block.hideName, field === "showName");
    const parts = block.lines.flatMap((line) => line.split("  |  "));
    assert.deepEqual(parts, Object.keys(printed).filter((key) => key !== field).map((key) => printed[key]));
  }
});

test("everything off leaves no lines", () => {
  assert.deepEqual(invoiceStoreBlock(invoice, allOff).lines, []);
});

test("missing and damaged values count as the default", () => {
  for (const saved of [null, undefined, "x", [], {}, { showName: "no", showPincode: 1, showPhone: null }]) {
    assert.deepEqual(readCompanyDetails(saved), DEFAULT_COMPANY_DETAILS);
  }
  assert.deepEqual(readCompanyDetails({ showEmail: false }), { ...DEFAULT_COMPANY_DETAILS, showEmail: false });
});
