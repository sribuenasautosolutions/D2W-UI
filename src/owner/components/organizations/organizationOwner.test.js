import test from "node:test";
import assert from "node:assert/strict";
import { resolveOrganizationAccess } from "./organizationAccess.js";
import { describe, nameOf } from "./activityText.js";
import { accessWithoutOldRoles, removeStoreAccessQuestion } from "./storeAccessQuestion.js";
import { canGiveBack } from "../users/giveBack.js";

const accessOf = (flags, memberships = []) =>
    resolveOrganizationAccess({ organizationId: 5, flags: { isPlatformOwner: false, ...flags }, memberships, hasPermission: () => false });
const ownerOf5 = [{ organizationId: 5, status: "ACTIVE", isPrimaryAdmin: true }];

test("only the Platform Owner is offered the ownership transfer", () => {
    assert.equal(accessOf({ isPlatformOwner: true }).canTransferPrimaryAdmin, true);
    const owner = accessOf({}, ownerOf5);
    assert.equal(owner.canTransferPrimaryAdmin, false);
    assert.equal(owner.canAppointPrimaryAdmin, false);
    // Everything else the Organization Owner manages stays.
    assert.equal(owner.isPrimaryAdmin && owner.canAddMember && owner.canManageStoreAccess && owner.canManageStoreRoles, true);
    assert.equal(accessOf({}).canTransferPrimaryAdmin, false);
});

test("a transfer reads correctly for both people", () => {
    const line = (operation, targetUserName) => describe({ operation, targetUserName, summary: "Primary admin transferred from user 1 to user 2" }, "Acme");
    assert.equal(line("MEMBERSHIP_PRIMARY_ADMIN_TRANSFERRED", "Bina"), "Bina is now the Organization Owner of Acme");
    assert.equal(line("MEMBERSHIP_PRIMARY_ADMIN_REMOVED", "Asha"), "Asha is no longer the Organization Owner of Acme");
    assert.equal(nameOf("MEMBERSHIP_PRIMARY_ADMIN_REMOVED"), "Ownership ended");
});

test("removing and giving back access never promises the old roles", () => {
    const { message } = removeStoreAccessQuestion("Asha", "Store A");
    assert.match(message, /must be given again/);
    assert.doesNotMatch(message, /work again/);
    assert.match(accessWithoutOldRoles("Asha"), /do not come back/);
});

test("Give back is offered only for a role removed during the current access", () => {
    const access = { active: true, grantedAt: "2026-12-30T10:00:00.5" };
    const ended = (revokedAt) => ({ active: false, revokedAt });
    assert.equal(canGiveBack(ended("2026-12-30T11:00:00"), access), true);
    assert.equal(canGiveBack(ended("2026-12-30T10:00:00.123456"), access), false);
    assert.equal(canGiveBack(ended("2026-12-30T10:00:00"), access), false);
    assert.equal(canGiveBack(ended("2026-12-30T10:00:00.5"), access), false);
    assert.equal(canGiveBack(ended("2026-12-30T11:00:00"), { ...access, active: false }), false);
    // The Organization Owner needs no access record, so the server decides.
    assert.equal(canGiveBack(ended("2026-12-30T11:00:00"), undefined, true), true);
    assert.equal(canGiveBack(ended("2026-12-30T11:00:00"), { ...access, active: false }, true), true);
});
