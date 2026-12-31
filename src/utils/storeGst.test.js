import test from "node:test";
import assert from "node:assert/strict";
import { clearStoreGst, fillStoreGst, storeNameTaken } from "./storeGst.js";

// The businesses and addresses are made up.
const EMPTY = { storeName: "", gstno: "36ABCDE1234F1Z1", pincode: "", address: "", phone: "9000000001" };
const DETAILS = { legalName: "EXAMPLE PARTS PRIVATE LIMITED", tradeName: "Example Auto Parts", principalAddress: "12-3, Main Road, Hyderabad, PIN: 500001", pincode: "500001" };
const OTHER = { legalName: "OTHER LIMITED", tradeName: null, principalAddress: "9, Hill Road, Mumbai, PIN: 400050", pincode: "400050" };
const FILLED = { storeName: DETAILS.legalName, address: DETAILS.principalAddress, pincode: "500001" };

test("the legal name, address and pincode are filled, and nothing else", () => {
    const result = fillStoreGst(EMPTY, DETAILS);
    assert.deepEqual(result.form, { ...EMPTY, ...FILLED });
    assert.deepEqual(result.written, FILLED);
    assert.equal(result.message, "");
});

test("typed values are kept, and a typed address gets no GST pincode", () => {
    const form = { ...EMPTY, storeName: "Hitech City", address: "My address" };
    const result = fillStoreGst(form, DETAILS);
    assert.deepEqual(result.form, form);
    assert.equal(result.message, "Kept as entered: Store name, Address.");
});

test("another GST number removes the old details, but not what the user changed", () => {
    const { form, written } = fillStoreGst(EMPTY, DETAILS);
    assert.deepEqual(clearStoreGst(form, written), EMPTY);
    const changed = clearStoreGst({ ...form, storeName: "Hitech City" }, written);
    assert.deepEqual(changed, { ...EMPTY, storeName: "Hitech City" });
    assert.deepEqual(clearStoreGst(EMPTY, {}), EMPTY);
});

test("a second lookup replaces untouched GST values", () => {
    const first = fillStoreGst(EMPTY, DETAILS);
    const second = fillStoreGst(first.form, OTHER, first.written);
    assert.deepEqual([second.form.storeName, second.form.address, second.form.pincode], ["OTHER LIMITED", OTHER.principalAddress, "400050"]);
});

test("a name or address over the limit is neither cut nor filled", () => {
    assert.equal(fillStoreGst(EMPTY, { ...DETAILS, legalName: "x".repeat(100), principalAddress: "y".repeat(250) }).message, "");
    const result = fillStoreGst(EMPTY, { ...DETAILS, legalName: "x".repeat(101), principalAddress: "y".repeat(251) });
    assert.deepEqual([result.form.storeName, result.form.address, result.form.pincode], ["", "", "500001"]);
    assert.match(result.message, /The GST store name is longer than 100 characters\. Enter a shorter one\. The GST address is longer than 250 characters\. Enter a shorter one: y+$/);
});

test("missing details clear nothing", () => {
    const first = fillStoreGst(EMPTY, DETAILS);
    assert.deepEqual(fillStoreGst(first.form, { legalName: DETAILS.legalName }, first.written).form, first.form);
    assert.equal(fillStoreGst(EMPTY, {}).message, "GST details found, but no name or address.");
});

test("a name that another store has is noticed", () => {
    const stores = [{ storeName: "Example Parts Private Limited" }];
    assert.equal(storeNameTaken(" EXAMPLE  parts private limited ", stores), true);
    assert.equal(storeNameTaken("Example Parts, Hitech City", stores), false);
    assert.equal(storeNameTaken("", stores), false);
});
