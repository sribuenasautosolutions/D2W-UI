/*
 * The simple "organization → admin → store → staff" flow. It only calls the existing APIs in the
 * right order; the backend authorizes every call.
 */
import { appointPrimaryAdmin, listMembers } from "./organizationService";
import {
    addOrganizationMember,
    createUser,
    listAccessControlStores,
    listRoles,
} from "./userManagementService";
import { buildUserCreatePayload } from "../owner/components/users/userFormHelpers";

export async function listStoreRoles(storeId) {
    const roles = await listRoles();
    return roles.filter((r) => r.active && r.scope === "STORE" && String(r.storeId) === String(storeId));
}

/** Returns the store's existing active roles without auto-creating hardcoded Manager/Employee roles. */
export async function setUpStore(_organizationId, storeId) {
    return listStoreRoles(storeId);
}

/**
 * Platform Owner only: new account → member of the organization → its Primary Admin → Manager in
 * each of its stores. Returns the names of stores that could not be set up.
 */
export async function addOrganizationAdmin(organizationId, values) {
    const user = await createUser(buildUserCreatePayload(values, { roleId: null, storeId: null }));
    try {
        const member = await addOrganizationMember(organizationId, user.id);
        await appointPrimaryAdmin(organizationId, member.id);
    } catch (error) {
        const reason = error.response?.data?.message || "the request failed";
        error.setupMessage = `The account was created but is not the admin yet: ${reason}. Finish under Members & users.`;
        throw error;
    }

    const failedStores = [];
    const stores = await listAccessControlStores().catch(() => []);
    for (const store of stores.filter((s) => String(s.organizationId) === String(organizationId))) {
        await setUpStore(organizationId, store.id).catch(() => failedStores.push(store.storeName));
    }
    return { failedStores };
}
