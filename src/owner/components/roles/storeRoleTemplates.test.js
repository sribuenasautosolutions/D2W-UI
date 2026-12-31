import test from "node:test";
import assert from "node:assert/strict";
import { mayPutInRole, newStoreHint, storesWithoutTemplate } from "./roleRules.js";
import { endedRoles, organizationAccessOf, storeAccessOf } from "../organizations/memberAccess.js";
import { resolveOrganizationAccess } from "../organizations/organizationAccess.js";
import { describe, nameOf } from "../organizations/activityText.js";

const accessOf = (flags, memberships = [], organizationPermissions = []) =>
    resolveOrganizationAccess({
        organizationId: 5,
        flags: { isPlatformOwner: false, isPlatformAdmin: false, ...flags },
        memberships,
        organizationPermissions,
        hasPermission: () => false,
    });

test("sensitive permissions are offered in store roles to the Owner and the Platform Owner only", () => {
    const refund = { code: "SALES.RETURN", sensitive: true };
    assert.equal(mayPutInRole(refund, { scope: "STORE", managesSensitive: true }), true);
    assert.equal(mayPutInRole(refund, { scope: "STORE" }), false);
    assert.equal(mayPutInRole(refund, { scope: "ORGANIZATION", managesSensitive: true }), false);
});

test("a store's own role manager is offered only what they hold", () => {
    const view = { code: "SALES.VIEW", sensitive: false };
    assert.equal(mayPutInRole(view, { scope: "STORE", heldCodes: ["SALES.VIEW"] }), true);
    assert.equal(mayPutInRole(view, { scope: "STORE", heldCodes: [] }), false);
    assert.equal(mayPutInRole(view, { scope: "STORE" }), true);
});

test("only the Organization Owner and the Platform Owner see the shared store roles", () => {
    const owner = [{ organizationId: 5, status: "ACTIVE", isPrimaryAdmin: true }];
    const member = [{ organizationId: 5, status: "ACTIVE", isPrimaryAdmin: false }];
    assert.equal(accessOf({ isPlatformOwner: true }).canManageStoreRoleTemplates, true);
    assert.equal(accessOf({}, owner).canManageStoreRoleTemplates, true);
    assert.equal(accessOf({}, member, ["ORG_ROLES.MANAGE", "ORG_ROLES.VIEW"]).canManageStoreRoleTemplates, false);
    assert.equal(accessOf({}, [{ ...owner[0], organizationId: 6 }]).canManageStoreRoleTemplates, false);
    assert.equal(accessOf({}, [{ ...owner[0], status: "SUSPENDED" }]).canManageStoreRoleTemplates, false);
});

test("stores that already have the shared role are not offered again", () => {
    const template = { stores: [{ storeId: 1 }] };
    assert.deepEqual(storesWithoutTemplate([{ id: 1 }, { id: 2 }], template), [{ id: 2 }]);
});

test("organization access and store access are shown apart", () => {
    const member = {
        organizationRoles: ["Regional Helper"],
        storeRoles: [
            { storeId: 1, storeName: "A", roles: ["Cashier"] },
            { storeId: 2, storeName: "B", roles: ["Manager", "Viewer"] },
            { storeId: 3, storeName: "C", roles: [] },
        ],
    };
    assert.equal(organizationAccessOf(member), "Regional Helper");
    assert.deepEqual(storeAccessOf(member).map((s) => `${s.store}: ${s.roles}`), ["A: Cashier", "B: Manager, Viewer", "C: "]);
});

test("the Owner has automatic access, a former Owner has none", () => {
    const owner = { isPrimaryAdmin: true, organizationRoles: [], storeRoles: [{ storeId: 1, storeName: "A", roles: ["Manager"] }] };
    assert.equal(organizationAccessOf(owner), "Organization Owner");
    assert.deepEqual(storeAccessOf(owner), [{ key: "all", store: "All stores", roles: "Automatic" }]);
    const former = { isPrimaryAdmin: false, organizationRoles: [], storeRoles: [] };
    assert.equal(organizationAccessOf(former), "None");
    assert.deepEqual(storeAccessOf(former), []);
});

test("earlier roles are only the ended ones, newest first", () => {
    const rows = [
        { id: 1, active: false, revokedAt: "2026-12-01T10:00:00" },
        { id: 2, active: true },
        { id: 3, active: false, revokedAt: "2026-12-30T10:00:00" },
    ];
    assert.deepEqual(endedRoles(rows).map((r) => r.id), [3, 1]);
});

test("shared role changes read plainly in the activity list", () => {
    const line = (operation, summary) => describe({ operation, summary }, "Acme");
    assert.equal(nameOf("STORE_ROLE_TEMPLATE_CREATED"), "Shared store role created");
    assert.equal(line("STORE_ROLE_TEMPLATE_UPDATED", "Store role template updated: Billing"), "Shared store role updated: Billing");
    assert.equal(line("ROLE_CREATED", "Role added to the store from the store role template: Billing"), "Shared role added: Billing");
});

test("the shared role says whether new stores get it", () => {
    assert.match(newStoreHint({ name: "Cashier", active: true }), /^New stores get this role automatically/);
    assert.match(newStoreHint({ name: "Cashier", active: false }), /do not get it/);
    assert.match(newStoreHint({ name: "manager", active: true }), /not added to it automatically/);
});
