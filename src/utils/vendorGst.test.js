import test from "node:test";
import assert from "node:assert/strict";
import { NO_GST, gstVendorName, mergeVendorGst, staleGstMessage, syncVendorGst, vendorGstMessage } from "./vendorGst.js";

// The businesses and addresses are made up.
const EMPTY = { vendorName: "", phone: "", contactPerson: "", email: "", gstNumber: "36ABCDE1234F1Z1", state: "", pincode: "", address: "" };
const DETAILS = {
    gstin: "36ABCDE1234F1Z1", legalName: "EXAMPLE PARTS PRIVATE LIMITED", tradeName: "Example Auto Parts",
    state: "Telangana", principalAddress: "12-3, Main Road, Hyderabad, PIN: 500001", pincode: "500001",
};
const OTHER = {
    gstin: "27ABCDE1234F1Z0", legalName: "OTHER LIMITED", tradeName: "Other", state: "Maharashtra",
    principalAddress: "9, Hill Road, Mumbai, PIN: 400050", pincode: "400050",
};
const pick = ({ vendorName, state, address, pincode }) => ({ vendorName, state, address, pincode });
const FILLED = { vendorName: "Example Auto Parts", state: "Telangana", address: DETAILS.principalAddress, pincode: "500001" };

/** The form as the screen uses it: every change is synced, and a lookup of the form's GST number writes what it fills. */
function screen(start = EMPTY) {
    const self = {
        form: start, gst: NO_GST, removed: [],
        type(key, value) {
            const next = syncVendorGst(self.gst, { ...self.form, [key]: value });
            Object.assign(self, { form: next.form, gst: next.state, removed: next.removed, stale: next.stale });
            return self;
        },
        verify(details) {
            if (self.form.gstNumber !== details.gstin) self.type("gstNumber", details.gstin);
            self.result = mergeVendorGst(self.form, details, self.gst.edited);
            self.message = vendorGstMessage(self.result, details);
            const filled = Object.fromEntries(self.result.filled.map((key) => [key, self.result.form[key]]));
            self.gst = { ...self.gst, written: { ...self.gst.written, ...filled }, gstin: details.gstin };
            const next = syncVendorGst(self.gst, self.result.form);
            assert.equal(next.form, self.result.form);
            self.form = next.form;
            self.gst = next.state;
            return self;
        },
    };
    return self;
}

test("untouched empty fields are filled, and nothing else changes", () => {
    const form = { ...EMPTY, phone: "9000000001", contactPerson: "Asha", email: "a@example.test" };
    const page = screen(form).verify(DETAILS);
    assert.deepEqual(page.form, { ...form, ...FILLED });
    assert.deepEqual(page.gst.edited, {});
    assert.equal(page.message, "");
});

test("the vendor name is the trade name, otherwise the legal name", () => {
    assert.equal(gstVendorName(DETAILS), "Example Auto Parts");
    for (const tradeName of [null, "", "  "]) assert.equal(gstVendorName({ ...DETAILS, tradeName }), DETAILS.legalName);
});

test("a second lookup updates fields that only GST has filled", () => {
    const page = screen().verify(DETAILS).verify(OTHER);
    assert.deepEqual(pick(page.form), { vendorName: "Other", state: "Maharashtra", address: OTHER.principalAddress, pincode: "400050" });
});

test("typed values are never overwritten", () => {
    const typed = { vendorName: "My name", state: "Goa", address: "My address", pincode: "403001" };
    const page = screen();
    for (const [key, value] of Object.entries(typed)) page.type(key, value);
    page.verify(DETAILS).verify(OTHER);
    assert.deepEqual(pick(page.form), typed);
    assert.equal(page.message, "GST details found. Nothing was changed. Kept as entered: Vendor name, State, Address, Pincode.");
});

test("a cleared field stays empty, whether it was typed or filled by GST", () => {
    for (const key of ["vendorName", "state", "address", "pincode"]) {
        const typed = screen().type(key, "1").type(key, "").verify(DETAILS);
        assert.equal(typed.form[key], "");
        const filled = screen().verify(DETAILS).type(key, "").verify(DETAILS).verify(OTHER);
        assert.equal(filled.form[key], "");
        assert.ok(filled.result.kept.includes(key));
    }
});

test("a GST value that the user edited is kept, also when the same text is typed back", () => {
    const changed = screen().verify(DETAILS).type("vendorName", "Example Auto").verify(OTHER);
    assert.equal(changed.form.vendorName, "Example Auto");
    assert.equal(changed.form.state, "Maharashtra");
    const typedBack = screen().verify(DETAILS).type("vendorName", "Example").type("vendorName", "Example Auto Parts").verify(OTHER);
    assert.equal(typedBack.form.vendorName, "Example Auto Parts");
});

test("typed text that equals the GST value is still the user's", () => {
    const page = screen().type("vendorName", "Example Auto Parts").verify(DETAILS).verify(OTHER);
    assert.equal(page.form.vendorName, "Example Auto Parts");
});

test("no pincode is filled when the user entered the address", () => {
    const typed = screen().type("address", "My address").verify(DETAILS);
    assert.equal(typed.form.pincode, "");
    assert.match(typed.message, /Kept as entered: Address\. Pincode was not filled because you entered the address\./);
    // An address changed, not cleared, after a lookup keeps its pincode until the GST number changes.
    const later = screen().verify(DETAILS).type("address", "My address");
    assert.equal(later.form.pincode, "500001");
    later.verify(OTHER);
    assert.deepEqual([later.form.address, later.form.pincode], ["My address", ""]);
});

test("an address over 500 characters is neither cut nor filled", () => {
    assert.equal(screen().verify({ ...DETAILS, principalAddress: "x".repeat(500) }).form.address.length, 500);
    const page = screen().verify({ ...DETAILS, principalAddress: "x".repeat(540) });
    assert.equal(page.form.address, "");
    assert.equal(page.form.pincode, "500001");
    assert.match(page.message, /The GST address has 540 characters\. The limit is 500\. Please enter a shorter address\./);
});

test("a name over 150 characters is neither cut nor filled", () => {
    assert.equal(screen().verify({ ...DETAILS, tradeName: "x".repeat(150) }).form.vendorName.length, 150);
    const page = screen().verify({ ...DETAILS, tradeName: "x".repeat(151) });
    assert.equal(page.form.vendorName, "");
    assert.match(page.message, /The GST name has 151 characters\. The limit is 150/);
});

test("missing details clear nothing and ask for a check of earlier GST values", () => {
    const page = screen().verify(DETAILS).verify({ gstin: DETAILS.gstin, legalName: "OTHER LIMITED", tradeName: null, state: null, principalAddress: null, pincode: null });
    assert.deepEqual(pick(page.form), { ...FILLED, vendorName: "OTHER LIMITED" });
    assert.match(page.message, /please check: State, Address, Pincode/);
});

const NOTHING = { vendorName: "", state: "", address: "", pincode: "" };

test("another GST number removes the details of the previous one at once", () => {
    const page = screen({ ...EMPTY, phone: "9000000001" }).verify(DETAILS).type("gstNumber", OTHER.gstin);
    assert.deepEqual(page.form, { ...EMPTY, ...NOTHING, phone: "9000000001", gstNumber: OTHER.gstin });
    assert.equal(page.stale, true);
    assert.equal(staleGstMessage(page.removed),
        "The GST number changed. Removed: Vendor name, State, Address, Pincode. Verify the new number, or enter the details yourself.");
    // One removed character is enough, and typing the first number again does not bring the details back.
    const back = screen().verify(DETAILS).type("gstNumber", DETAILS.gstin.slice(0, 14)).type("gstNumber", DETAILS.gstin);
    assert.deepEqual(pick(back.form), NOTHING);
});

test("after another GST number, its own details are filled", () => {
    const page = screen().verify(DETAILS).type("gstNumber", OTHER.gstin).verify({ ...OTHER, state: null });
    assert.deepEqual(pick(page.form), { vendorName: "Other", state: "", address: OTHER.principalAddress, pincode: "400050" });
});

test("another GST number keeps what the user typed, edited or cleared", () => {
    const page = screen().type("vendorName", "Mine").verify(DETAILS).type("state", "Goa").type("pincode", "").type("gstNumber", OTHER.gstin);
    assert.deepEqual(pick(page.form), { vendorName: "Mine", state: "Goa", address: "", pincode: "" });
    assert.deepEqual(page.removed, ["address"]);
    const manual = screen().type("vendorName", "Mine").type("address", "Here").type("gstNumber", OTHER.gstin);
    assert.deepEqual(pick(manual.form), { ...NOTHING, vendorName: "Mine", address: "Here" });
    assert.equal(manual.stale, false);
});

test("details typed after the GST number changed are the user's", () => {
    const page = screen().verify(DETAILS).type("gstNumber", OTHER.gstin).type("vendorName", "Example Auto Parts").verify(OTHER);
    assert.equal(page.form.vendorName, "Example Auto Parts");
    assert.equal(page.form.state, "Maharashtra");
});

test("clearing a GST address clears its GST pincode, which stays empty", () => {
    const page = screen().verify(DETAILS).type("address", "");
    assert.deepEqual(pick(page.form), { ...FILLED, address: "", pincode: "" });
    assert.deepEqual(pick(page.verify(DETAILS).form), { ...FILLED, address: "", pincode: "" });
    // Also when the address is deleted letter by letter.
    assert.equal(screen().verify(DETAILS).type("address", "1").type("address", "").form.pincode, "");
});

test("clearing a GST address keeps a pincode that the user edited", () => {
    assert.equal(screen().verify(DETAILS).type("pincode", "500002").type("address", "").form.pincode, "500002");
    const typed = screen().type("pincode", "403001").type("address", "Here").type("address", "");
    assert.equal(typed.form.pincode, "403001");
    const after = screen().verify(DETAILS).type("address", "").type("pincode", "500003").type("address", "New").type("address", "");
    assert.equal(after.form.pincode, "500003");
});
