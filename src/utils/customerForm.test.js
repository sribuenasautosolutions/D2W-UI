import test from "node:test";
import assert from "node:assert/strict";
import {
    changeCustomerField, customerFormErrors, customerPayload, customerToForm, gstLookupError, gstLookupMessage,
    mergeGstDetails, rememberGstDetails,
} from "./customerForm.js";
import { GSTIN_ERROR } from "./gstin.js";

// The business, the addresses and the GSTINs are made up.
const GSTIN = "36ABCDE1234F1Z1";
const ADDRESS = "12-3, Main Road, Hyderabad, PIN: 500001";
const DETAILS = {
    gstin: GSTIN, legalName: "EXAMPLE PARTS PRIVATE LIMITED", tradeName: "Example Auto Parts", state: "Telangana",
    principalAddress: ADDRESS, pincode: "500001",
};
const OTHER = { ...DETAILS, gstin: "27ABCDE1234F1Z0", legalName: "OTHER LIMITED", tradeName: "Other", state: "Maharashtra", principalAddress: "9, Hill Road, Mumbai, PIN: 400050" };

const saved = (values = {}) => customerToForm({
    customerName: "Ravi", mobileNumber: "9876543210", gstRegistrationType: "REGISTERED", gstin: GSTIN,
    billingAddress: "Billing street", shippingAddress: "Billing street", ...values,
});
const edit = (form, key, value, details) => changeCustomerField(form, key, value, details).form;

test("empty names and state are filled, and nothing else", () => {
    const form = saved();
    const result = mergeGstDetails(form, DETAILS);
    assert.deepEqual(result.form, { ...form, legalName: DETAILS.legalName, tradeName: DETAILS.tradeName, state: "Telangana" });
    assert.deepEqual(result.filled, ["legalName", "tradeName", "state"]);
});

test("an empty party name becomes the legal name", () => {
    const result = mergeGstDetails(saved({ customerName: "" }), { ...DETAILS, tradeName: null });
    assert.equal(result.form.customerName, DETAILS.legalName);
    assert.equal(result.form.legalName, DETAILS.legalName);
    assert.match(gstLookupMessage(result), /Filled: Party name, Legal name, State\./);
    assert.deepEqual(customerFormErrors(result.form), {});
});

test("another GSTIN replaces a party name from GST, not one that the user typed", () => {
    const first = mergeGstDetails(saved({ customerName: "" }), DETAILS).form;
    const earlier = rememberGstDetails({}, DETAILS);
    assert.equal(mergeGstDetails(first, OTHER, earlier).form.customerName, "OTHER LIMITED");
    const typed = mergeGstDetails(edit(first, "customerName", "Ravi Motors"), OTHER, earlier);
    assert.equal(typed.form.customerName, "Ravi Motors");
    assert.deepEqual(typed.kept, []);
});

test("a legal name over 150 characters is neither cut nor used as the party name", () => {
    const long = { ...DETAILS, legalName: "x".repeat(151) };
    const result = mergeGstDetails(saved({ customerName: "" }), long);
    assert.equal(result.form.customerName, "");
    assert.equal(result.form.legalName, long.legalName);
});

test("billing address, GSTIN and a customer name that is there never change", () => {
    for (const billingAddress of ["", "Billing street"]) {
        const form = edit(saved({ billingAddress, shippingAddress: "" }), "differentShipping", true);
        const next = mergeGstDetails(form, { ...DETAILS, billingAddress: "wrong", customerName: "wrong", gstin: "wrong" }).form;
        assert.equal(next.billingAddress, billingAddress);
        assert.equal(next.gstin, GSTIN);
        assert.equal(next.customerName, "Ravi");
    }
});

test("the shipping checkbox is never ticked by a lookup", () => {
    const result = mergeGstDetails(saved(), DETAILS);
    assert.equal(result.form.differentShipping, false);
    assert.equal(result.form.shippingAddress, "Billing street");
    assert.equal(result.shipping, "NOT_TICKED");
    assert.match(gstLookupMessage(result), /Tick "Ship to a different address"/);
});

test("a ticked shipping address that is empty or a copy of billing is filled", () => {
    for (const shippingAddress of ["", "Billing street"]) {
        const result = mergeGstDetails(edit(saved({ shippingAddress }), "differentShipping", true), DETAILS);
        assert.equal(result.form.shippingAddress, ADDRESS);
        assert.match(gstLookupMessage(result), /Filled: .*Shipping address/);
    }
});

test("a copy of the saved billing address is still a copy after billing is edited", () => {
    const form = edit(edit(saved(), "billingAddress", "New billing"), "differentShipping", true);
    const next = mergeGstDetails(form, DETAILS).form;
    assert.equal(next.shippingAddress, ADDRESS);
    assert.equal(next.billingAddress, "New billing");
});

test("ticking after a lookup uses the loaded details", () => {
    const form = mergeGstDetails(saved(), DETAILS).form;
    const result = changeCustomerField(form, "differentShipping", true, DETAILS);
    assert.equal(result.form.shippingAddress, ADDRESS);
    assert.equal(result.shipping, "FILLED");
    // Unticking and ticking again changes nothing more.
    const again = changeCustomerField(edit(result.form, "differentShipping", false, DETAILS), "differentShipping", true, DETAILS);
    assert.deepEqual(again.form, result.form);
});

test("ticking without loaded details fills nothing", () => {
    const result = changeCustomerField(saved(), "differentShipping", true, null);
    assert.equal(result.form.shippingAddress, "Billing street");
    assert.equal(result.shipping, null);
});

test("a typed shipping address is kept, also when it equals billing or is ticked again", () => {
    for (const typed of ["My godown", "Billing street"]) {
        let form = edit(edit(saved(), "differentShipping", true), "shippingAddress", typed);
        const result = mergeGstDetails(form, DETAILS);
        assert.equal(result.form.shippingAddress, typed);
        assert.match(gstLookupMessage(result), /Kept as entered: Shipping address/);
        form = edit(edit(result.form, "differentShipping", false, DETAILS), "differentShipping", true, DETAILS);
        assert.equal(form.shippingAddress, typed);
    }
});

test("a different shipping address saved earlier is kept", () => {
    const form = saved({ shippingAddress: "Saved godown" });
    assert.equal(form.differentShipping, true);
    assert.equal(mergeGstDetails(form, DETAILS).form.shippingAddress, "Saved godown");
});

test("a shipping address that the user emptied can be filled", () => {
    const form = edit(saved({ shippingAddress: "Saved godown" }), "shippingAddress", " ");
    assert.equal(mergeGstDetails(form, DETAILS).form.shippingAddress, ADDRESS);
});

test("a GST address over 500 characters is neither cut nor filled", () => {
    const form = edit(saved(), "differentShipping", true);
    assert.equal(mergeGstDetails(form, { ...DETAILS, principalAddress: "x".repeat(500) }).form.shippingAddress.length, 500);
    const result = mergeGstDetails(form, { ...DETAILS, principalAddress: "x".repeat(501) });
    assert.equal(result.form.shippingAddress, "Billing street");
    assert.match(gstLookupMessage(result), /longer than 500 characters/);
});

test("typed names and state are kept and named", () => {
    const form = saved({ legalName: "Typed name", tradeName: "Typed trade", state: "telangana" });
    const result = mergeGstDetails(form, DETAILS);
    assert.deepEqual(result.form, form);
    assert.deepEqual(result.kept, ["legalName", "tradeName"]);
    assert.match(gstLookupMessage(result), /Nothing was changed\. Kept as entered: Legal name, Trade name\./);
});

test("missing optional details clear nothing", () => {
    const form = edit(saved({ tradeName: "Typed trade", state: "Goa", shippingAddress: "Saved godown" }), "legalName", "Typed");
    const result = mergeGstDetails(form, { gstin: GSTIN, legalName: "Typed", tradeName: null, state: null, principalAddress: null });
    assert.deepEqual(result.form, form);
    assert.deepEqual(result.outdated, []);
});

test("a second GSTIN replaces untouched GST values and keeps changed ones", () => {
    const first = mergeGstDetails(edit(saved(), "differentShipping", true), DETAILS);
    const form = edit(first.form, "tradeName", "Changed by user");
    const second = mergeGstDetails(form, OTHER, rememberGstDetails({}, DETAILS)).form;
    assert.equal(second.legalName, "OTHER LIMITED");
    assert.equal(second.state, "Maharashtra");
    assert.equal(second.shippingAddress, OTHER.principalAddress);
    assert.equal(second.tradeName, "Changed by user");
});

test("a value of the first GSTIN that the second lacks stays, with a request to check it", () => {
    const form = mergeGstDetails(saved(), DETAILS).form;
    const earlier = rememberGstDetails({}, DETAILS);
    const second = mergeGstDetails(form, { ...OTHER, tradeName: null }, earlier);
    assert.equal(second.form.tradeName, DETAILS.tradeName);
    assert.match(gstLookupMessage(second), /please check: Trade name/);
    // A third GSTIN can still replace it.
    const third = mergeGstDetails(second.form, DETAILS, { ...rememberGstDetails(earlier, { ...OTHER, tradeName: null }), tradeName: DETAILS.tradeName });
    assert.equal(third.form.legalName, DETAILS.legalName);
    assert.equal(rememberGstDetails(earlier, { ...OTHER, tradeName: null }).tradeName, DETAILS.tradeName);
});

test("saving: unticked shipping follows billing, and no extra field is sent", () => {
    const form = mergeGstDetails(saved(), DETAILS).form;
    const payload = customerPayload(form);
    assert.equal(payload.shippingAddress, "Billing street");
    assert.deepEqual(Object.keys(payload).sort(), [
        "billingAddress", "customerName", "email", "gstRegistrationType", "gstin", "legalName", "mobileNumber",
        "shippingAddress", "state", "tradeName",
    ]);
    assert.equal(customerPayload(edit(form, "differentShipping", true, DETAILS)).shippingAddress, ADDRESS);
});

test("a customer can be saved without a lookup", () => {
    assert.deepEqual(customerFormErrors(saved({ legalName: "Typed by hand" })), {});
    assert.deepEqual(customerFormErrors({ ...customerToForm(), customerName: "Ravi", mobileNumber: "9876543210" }), {});
});

test("failed lookups have a clear message", () => {
    const unavailable = "GST details are not available right now. Enter the details yourself";
    const answer = (status, message) => ({ message: "Request failed", response: { status, data: { message } } });
    assert.equal(gstLookupError(new Error(GSTIN_ERROR)), GSTIN_ERROR);
    assert.equal(gstLookupError(answer(404, "No GST registration was found")), "No GST registration was found");
    assert.equal(gstLookupError(answer(503, unavailable)), unavailable);
    assert.equal(gstLookupError(answer(403, "Access denied")), "You do not have permission to verify GST details for this store");
    assert.equal(gstLookupError(answer(500, "An unexpected error occurred")), unavailable);
    assert.equal(gstLookupError(new Error("Network Error")), unavailable);
    assert.equal(gstLookupError(new Error("timeout of 30000ms exceeded")), unavailable);
});
