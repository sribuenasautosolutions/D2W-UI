import test from "node:test";
import assert from "node:assert/strict";
import { roleLabelOf } from "./roleLabel.js";

const user = { role: "Invoice Manager", organizationMemberships: [{ organizationId: 5, status: "ACTIVE", isPrimaryAdmin: false }] };
const accessibleStores = [
    { id: 1, organizationId: 5, roleNames: ["Invoice Manager"] },
    { id: 2, organizationId: 5, roleNames: ["Cashier", "Inventory Manager"] },
    { id: 3, organizationId: 5, roleNames: [] },
];

test("the role follows the selected store, not the sign-in role", () => {
    assert.equal(roleLabelOf({ user, activeStoreId: 1, accessibleStores }), "Invoice Manager");
    assert.equal(roleLabelOf({ user, activeStoreId: 2, accessibleStores }), "Cashier, Inventory Manager");
    assert.equal(roleLabelOf({ user, activeStoreId: 3, accessibleStores }), "No role in this store");
});

test("no other store's role is shown while the stores load", () => {
    assert.equal(roleLabelOf({ user, activeStoreId: 2, storesLoading: true }), "");
});

test("without a selected store, or with an older server, the sign-in role stays", () => {
    assert.equal(roleLabelOf({ user, activeStoreId: null, accessibleStores }), "Invoice Manager");
    assert.equal(roleLabelOf({ user, activeStoreId: 1, accessibleStores: [{ id: 1, organizationId: 5 }] }), "Invoice Manager");
    assert.equal(roleLabelOf({ user: {}, activeStoreId: null }), "User");
});

test("Organization Owner is shown only in the stores of the organization they own", () => {
    const owner = { role: "Manager", organizationMemberships: [{ organizationId: 5, status: "ACTIVE", isPrimaryAdmin: true }] };
    const flags = { isActivePrimaryAdmin: true };
    const stores = [accessibleStores[2], { id: 9, organizationId: 8, roleNames: ["Cashier"] }];
    assert.equal(roleLabelOf({ user: owner, flags, activeStoreId: 3, accessibleStores: stores }), "Organization Owner");
    assert.equal(roleLabelOf({ user: owner, flags, activeStoreId: 9, accessibleStores: stores }), "Cashier");
    assert.equal(roleLabelOf({ user: owner, flags, activeStoreId: null, accessibleStores: stores }), "Organization Owner");
});

test("platform roles do not change with the store", () => {
    assert.equal(roleLabelOf({ user, flags: { isPlatformOwner: true }, activeStoreId: 1, accessibleStores }), "Platform Owner");
    assert.equal(roleLabelOf({ user, flags: { isPlatformAdmin: true }, activeStoreId: 1, accessibleStores }), "Platform Admin");
});
