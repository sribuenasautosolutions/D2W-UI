import test from "node:test";
import assert from "node:assert/strict";
import { cleanVendorPhone, isValidVendorPhone } from "./vendorPhone.js";

test("mobiles and landlines are accepted, with or without the area code", () => {
    for (const phone of ["9000000001", "04027000001", "4027000001", "27000001", "270001", "919000000001"]) {
        assert.equal(isValidVendorPhone(phone), true, phone);
    }
});

test("an empty, very short or very long phone is refused", () => {
    for (const phone of ["", "12345", "1".repeat(16)]) assert.equal(isValidVendorPhone(phone), false, phone);
});

test("a pasted landline keeps only its digits", () => {
    assert.equal(cleanVendorPhone("040-2700 0001"), "04027000001");
    assert.equal(cleanVendorPhone("(040) 27000001"), "04027000001");
});
